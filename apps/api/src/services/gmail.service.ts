import { db, gmailConnections, gmailProcessedMessages, owners, financialAccounts } from '@momoney/db'
import { eq, and, inArray } from 'drizzle-orm'
import { getParser, StatementPasswordError } from '@momoney/parsers'
import { decryptSecret, encryptSecret, signOAuthState } from '../lib/crypto.js'
import { importParsedStatement } from './statement-import.service.js'

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ')

const GMAIL_SEARCH_QUERY = 'has:attachment filename:pdf (statement OR "credit card" OR "savings")'

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env['GOOGLE_CLIENT_ID'] && process.env['GOOGLE_CLIENT_SECRET'])
}

function getGoogleOAuthConfig() {
  const clientId = process.env['GOOGLE_CLIENT_ID']
  const clientSecret = process.env['GOOGLE_CLIENT_SECRET']
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth is not configured (missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET)')
  }
  const apiUrl = (process.env['BETTER_AUTH_URL'] ?? process.env['AUTH_BASE_URL'] ?? 'http://localhost:3001').replace(/\/$/, '')
  const redirectUri = process.env['GOOGLE_REDIRECT_URI'] ?? `${apiUrl}/v1/gmail/callback`
  return { clientId, clientSecret, redirectUri }
}

export function buildGmailAuthUrl(userId: string): string {
  const { clientId, redirectUri } = getGoogleOAuthConfig()
  const state = signOAuthState({ userId, iat: Date.now() })

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GMAIL_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    state,
  })

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

export async function exchangeCodeAndSaveConnection(userId: string, code: string) {
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig()

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })

  if (!tokenRes.ok) {
    const errText = await tokenRes.text()
    throw new Error(`Failed to exchange Google OAuth code: ${errText}`)
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string
    refresh_token?: string
    expires_in: number
    scope?: string
  }

  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  })
  if (!userInfoRes.ok) {
    throw new Error('Failed to fetch Google account email')
  }
  const userInfo = (await userInfoRes.json()) as { email: string }

  const existing = await db.query.gmailConnections.findFirst({
    where: eq(gmailConnections.userId, userId),
  })

  const refreshToken = tokenData.refresh_token
    ? encryptSecret(tokenData.refresh_token)
    : existing?.refreshToken

  if (!refreshToken) {
    throw new Error('Google did not return a refresh token. Please revoke access and reconnect.')
  }

  const tokenExpiresAt = new Date(Date.now() + tokenData.expires_in * 1000)
  const encryptedAccess = encryptSecret(tokenData.access_token)

  if (existing) {
    await db
      .update(gmailConnections)
      .set({
        googleEmail: userInfo.email,
        accessToken: encryptedAccess,
        refreshToken,
        tokenExpiresAt,
        scope: tokenData.scope ?? GMAIL_SCOPES,
        isEnabled: true,
        updatedAt: new Date(),
      })
      .where(eq(gmailConnections.id, existing.id))
  } else {
    await db.insert(gmailConnections).values({
      userId,
      googleEmail: userInfo.email,
      accessToken: encryptedAccess,
      refreshToken,
      tokenExpiresAt,
      scope: tokenData.scope ?? GMAIL_SCOPES,
      isEnabled: true,
    })
  }

  return { googleEmail: userInfo.email }
}

async function getValidAccessToken(conn: typeof gmailConnections.$inferSelect): Promise<string> {
  if (conn.tokenExpiresAt.getTime() > Date.now() + 60_000) {
    return decryptSecret(conn.accessToken)
  }

  const { clientId, clientSecret } = getGoogleOAuthConfig()
  const refreshToken = decryptSecret(conn.refreshToken)

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Failed to refresh Gmail token for ${conn.googleEmail}: ${text}`)
  }

  const data = (await res.json()) as { access_token: string; expires_in: number }
  const tokenExpiresAt = new Date(Date.now() + data.expires_in * 1000)

  await db
    .update(gmailConnections)
    .set({
      accessToken: encryptSecret(data.access_token),
      tokenExpiresAt,
      updatedAt: new Date(),
    })
    .where(eq(gmailConnections.id, conn.id))

  return data.access_token
}

interface GmailMessagePart {
  filename?: string
  mimeType?: string
  body?: { attachmentId?: string; data?: string }
  parts?: GmailMessagePart[]
}

function collectPdfAttachments(
  part: GmailMessagePart | undefined,
  acc: Array<{ filename: string; attachmentId: string }> = []
) {
  if (!part) return acc
  if (part.filename && part.filename.toLowerCase().endsWith('.pdf') && part.body?.attachmentId) {
    acc.push({ filename: part.filename, attachmentId: part.body.attachmentId })
  }
  if (part.parts) {
    for (const child of part.parts) {
      collectPdfAttachments(child, acc)
    }
  }
  return acc
}

export interface GmailSyncSummary {
  sourcesSynced: number
  imported: number
  locked: number
  skipped: number
  errors: string[]
}

/**
 * Syncs statement PDFs from the user's own connected Gmail AND any linked
 * household members who have opted into `gmailSyncShared`.
 */
export async function syncHouseholdGmailStatements(householdUserId: string): Promise<GmailSyncSummary> {
  const summary: GmailSyncSummary = {
    sourcesSynced: 0,
    imported: 0,
    locked: 0,
    skipped: 0,
    errors: [],
  }

  // 1. Collect eligible user IDs: self + linked household members with gmailSyncShared = true
  const householdOwners = await db.query.owners.findMany({
    where: eq(owners.userId, householdUserId),
  })

  const eligibleUserIds = new Set<string>([householdUserId])
  for (const owner of householdOwners) {
    if (owner.linkedUserId && owner.gmailSyncShared) {
      eligibleUserIds.add(owner.linkedUserId)
    }
  }

  const connections = await db.query.gmailConnections.findMany({
    where: and(
      inArray(gmailConnections.userId, Array.from(eligibleUserIds)),
      eq(gmailConnections.isEnabled, true)
    ),
  })

  if (connections.length === 0) {
    return summary
  }

  const userAccounts = await db.query.financialAccounts.findMany({
    where: and(eq(financialAccounts.userId, householdUserId), eq(financialAccounts.isDeleted, false)),
  })

  for (const conn of connections) {
    summary.sourcesSynced++
    try {
      const accessToken = await getValidAccessToken(conn)

      const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
      listUrl.searchParams.set('q', GMAIL_SEARCH_QUERY)
      listUrl.searchParams.set('maxResults', '25')

      const listRes = await fetch(listUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!listRes.ok) {
        summary.errors.push(`Gmail list failed for ${conn.googleEmail}: ${listRes.status}`)
        continue
      }

      const listJson = (await listRes.json()) as { messages?: Array<{ id: string }> }
      const messageIds = (listJson.messages ?? []).map((m) => m.id)
      if (messageIds.length === 0) {
        await db.update(gmailConnections).set({ lastSyncedAt: new Date() }).where(eq(gmailConnections.id, conn.id))
        continue
      }

      const existingProcessed = await db.query.gmailProcessedMessages.findMany({
        where: and(
          eq(gmailProcessedMessages.gmailConnectionId, conn.id),
          inArray(gmailProcessedMessages.messageId, messageIds)
        ),
      })
      const processedMap = new Map(existingProcessed.map((p) => [p.messageId, p]))

      for (const messageId of messageIds) {
        const prev = processedMap.get(messageId)
        if (prev && prev.status !== 'locked') {
          continue
        }

        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        )
        if (!msgRes.ok) continue

        const msg = (await msgRes.json()) as {
          internalDate?: string
          payload?: GmailMessagePart & { headers?: Array<{ name: string; value: string }> }
        }

        const headers = msg.payload?.headers ?? []
        const subject = headers.find((h) => h.name.toLowerCase() === 'subject')?.value ?? ''
        const fromEmail = headers.find((h) => h.name.toLowerCase() === 'from')?.value ?? ''
        const receivedAt = msg.internalDate ? new Date(Number(msg.internalDate)) : new Date()
        const pdfs = collectPdfAttachments(msg.payload)

        if (pdfs.length === 0) {
          summary.skipped++
          await upsertProcessedMessage(conn.id, messageId, {
            subject,
            fromEmail,
            receivedAt,
            status: 'skipped',
          })
          continue
        }

        let importedAny = false
        let lockedError: string | null = null

        for (const pdf of pdfs) {
          const attRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/attachments/${pdf.attachmentId}`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
          )
          if (!attRes.ok) continue

          const attJson = (await attRes.json()) as { data?: string }
          if (!attJson.data) continue

          const nodeBuf = Buffer.from(attJson.data, 'base64url')
          const arrayBuffer = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength)

          // Prioritize accounts whose cardLast4 matches the filename or subject
          const rankedAccounts = [...userAccounts].sort((a, b) => {
            const aMatch = a.cardLast4 && (`${pdf.filename} ${subject}`).includes(a.cardLast4) ? 1 : 0
            const bMatch = b.cardLast4 && (`${pdf.filename} ${subject}`).includes(b.cardLast4) ? 1 : 0
            return bMatch - aMatch
          })

          for (const account of rankedAccounts) {
            const parser = getParser(account.bankId)
            if (!parser) continue

            const password = account.pdfPassword ? decryptSecret(account.pdfPassword) : undefined
            try {
              const parsedTxns = await parser.parse(arrayBuffer.slice(0), password ? { password } : undefined)
              if (parsedTxns.length > 0) {
                const imported = await importParsedStatement({
                  userId: householdUserId,
                  accountId: account.id,
                  bankId: account.bankId,
                  parsedTxns,
                })
                importedAny = true
                summary.imported++
                await upsertProcessedMessage(conn.id, messageId, {
                  subject,
                  fromEmail,
                  receivedAt,
                  status: 'imported',
                  statementId: imported.statementId,
                })
                break
              }
            } catch (err) {
              if (err instanceof StatementPasswordError) {
                lockedError = err.message
              }
            }
          }
        }

        if (!importedAny) {
          if (lockedError) {
            summary.locked++
            await upsertProcessedMessage(conn.id, messageId, {
              subject,
              fromEmail,
              receivedAt,
              status: 'locked',
              errorMessage: lockedError,
            })
          } else {
            summary.skipped++
            await upsertProcessedMessage(conn.id, messageId, {
              subject,
              fromEmail,
              receivedAt,
              status: 'skipped',
            })
          }
        }
      }

      await db.update(gmailConnections).set({ lastSyncedAt: new Date() }).where(eq(gmailConnections.id, conn.id))
    } catch (err: any) {
      summary.errors.push(`${conn.googleEmail}: ${err?.message ?? 'Unknown sync error'}`)
    }
  }

  return summary
}

async function upsertProcessedMessage(
  gmailConnectionId: string,
  messageId: string,
  data: {
    subject: string
    fromEmail: string
    receivedAt: Date
    status: 'imported' | 'locked' | 'skipped' | 'failed'
    statementId?: string
    errorMessage?: string
  }
) {
  const existing = await db.query.gmailProcessedMessages.findFirst({
    where: and(
      eq(gmailProcessedMessages.gmailConnectionId, gmailConnectionId),
      eq(gmailProcessedMessages.messageId, messageId)
    ),
  })

  if (existing) {
    await db
      .update(gmailProcessedMessages)
      .set({
        status: data.status,
        statementId: data.statementId ?? null,
        errorMessage: data.errorMessage ?? null,
      })
      .where(eq(gmailProcessedMessages.id, existing.id))
  } else {
    await db.insert(gmailProcessedMessages).values({
      gmailConnectionId,
      messageId,
      subject: data.subject,
      fromEmail: data.fromEmail,
      receivedAt: data.receivedAt,
      status: data.status,
      statementId: data.statementId ?? null,
      errorMessage: data.errorMessage ?? null,
    })
  }
}
