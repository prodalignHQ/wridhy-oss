import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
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

export class GmailReconnectError extends Error {
  readonly googleEmail: string
  constructor(googleEmail: string) {
    super(`Gmail authorization for ${googleEmail} expired or was revoked. Please reconnect Gmail in Settings.`)
    this.name = 'GmailReconnectError'
    this.googleEmail = googleEmail
  }
}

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
        needsReconnect: false,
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
      needsReconnect: false,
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
    if (res.status === 400 || res.status === 401 || /invalid_grant/i.test(text)) {
      await db
        .update(gmailConnections)
        .set({ needsReconnect: true, isEnabled: false, updatedAt: new Date() })
        .where(eq(gmailConnections.id, conn.id))
      throw new GmailReconnectError(conn.googleEmail)
    }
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
  body?: { attachmentId?: string; data?: string; size?: number }
  parts?: GmailMessagePart[]
}

function collectPdfAttachments(
  part: GmailMessagePart | undefined,
  acc: Array<{ filename: string; attachmentId: string; size: number }> = []
) {
  if (!part) return acc
  if (part.filename && part.filename.toLowerCase().endsWith('.pdf') && part.body?.attachmentId) {
    acc.push({
      filename: part.filename,
      attachmentId: part.body.attachmentId,
      size: part.body.size ?? 0,
    })
  }
  if (part.parts) {
    for (const child of part.parts) {
      collectPdfAttachments(child, acc)
    }
  }
  return acc
}

function extractTextSnippet(part: GmailMessagePart | undefined, acc: string[] = []): string {
  if (!part) return acc.join(' ')
  if (part.mimeType === 'text/plain' && part.body?.data) {
    acc.push(Buffer.from(part.body.data, 'base64url').toString('utf8'))
  }
  if (part.parts) {
    for (const child of part.parts) {
      if (acc.join(' ').length > 2000) break
      extractTextSnippet(child, acc)
    }
  }
  return acc.join(' ').slice(0, 2000)
}

async function getEligibleConnections(householdUserId: string) {
  const householdOwners = await db.query.owners.findMany({
    where: eq(owners.userId, householdUserId),
  })

  const eligibleUserIds = new Set<string>([householdUserId])
  for (const owner of householdOwners) {
    if (owner.linkedUserId && owner.gmailSyncShared) {
      eligibleUserIds.add(owner.linkedUserId)
    }
  }

  return db.query.gmailConnections.findMany({
    where: and(
      inArray(gmailConnections.userId, Array.from(eligibleUserIds)),
      eq(gmailConnections.isEnabled, true)
    ),
  })
}

function scoreAccountMatch(
  account: typeof financialAccounts.$inferSelect,
  searchText: string
): { score: number; reasons: string[] } {
  const text = searchText.toLowerCase()
  let score = 0
  const reasons: string[] = []

  if (account.cardLast4 && text.includes(account.cardLast4.toLowerCase())) {
    score += 4
    reasons.push(`Last 4: ${account.cardLast4}`)
  }
  if (account.cardFirst4 && text.includes(account.cardFirst4.toLowerCase())) {
    score += 3
    reasons.push(`First 4: ${account.cardFirst4}`)
  }
  if (account.cardKind && text.includes(account.cardKind.trim().toLowerCase())) {
    score += 3
    reasons.push(`Kind: ${account.cardKind.trim()}`)
  }

  const bankToken = account.bankId.split('_')[0]?.toLowerCase()
  if (bankToken && text.includes(bankToken)) {
    score += 1
    reasons.push(`Bank: ${bankToken.toUpperCase()}`)
  }
  if (account.accountType === 'credit_card' && text.includes('credit card')) {
    score += 1
  } else if (account.accountType === 'bank' && (text.includes('savings') || text.includes('bank account'))) {
    score += 1
  }

  return { score, reasons }
}

export interface GmailScanCandidate {
  connectionId: string
  sourceEmail: string
  messageId: string
  subject: string
  fromEmail: string
  receivedAt: string
  snippet: string
  attachmentId: string
  filename: string
  size: number
  matchedAccountId: string | null
  matchedAccountName: string | null
  matchScore: number
  matchReasons: string[]
  alreadyImported: boolean
}

/**
 * Scans eligible household Gmail inboxes for a specific YYYY-MM month,
 * filtering for emails containing "Statement" with PDF attachments, and matches
 * them against accounts using cardKind, cardFirst4, cardLast4, and bank name.
 */
export async function scanHouseholdGmailForMonth(params: {
  householdUserId: string
  month: string // YYYY-MM
  accountId?: string
}): Promise<{ candidates: GmailScanCandidate[]; sourcesScanned: number; needsReconnectEmails: string[] }> {
  const { householdUserId, month, accountId } = params
  const [yearStr, monthStr] = month.split('-')
  const year = Number(yearStr)
  const mon = Number(monthStr)
  const nextMonthDate = new Date(Date.UTC(year, mon, 1))
  const afterStr = `${yearStr}/${monthStr}/01`
  const beforeStr = `${nextMonthDate.getUTCFullYear()}/${String(nextMonthDate.getUTCMonth() + 1).padStart(2, '0')}/01`
  const query = `Statement has:attachment filename:pdf after:${afterStr} before:${beforeStr}`

  const connections = await getEligibleConnections(householdUserId)
  if (connections.length === 0) {
    return { candidates: [], sourcesScanned: 0, needsReconnectEmails: [] }
  }

  const allAccounts = await db.query.financialAccounts.findMany({
    where: and(eq(financialAccounts.userId, householdUserId), eq(financialAccounts.isDeleted, false)),
  })
  const targetAccounts = accountId ? allAccounts.filter((a) => a.id === accountId) : allAccounts

  const candidates: GmailScanCandidate[] = []
  const needsReconnectEmails: string[] = []
  let sourcesScanned = 0

  for (const conn of connections) {
    let accessToken: string
    try {
      accessToken = await getValidAccessToken(conn)
      sourcesScanned++
    } catch (err) {
      if (err instanceof GmailReconnectError) {
        needsReconnectEmails.push(err.googleEmail)
      }
      continue
    }

    const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
    listUrl.searchParams.set('q', query)
    listUrl.searchParams.set('maxResults', '30')

    const listRes = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!listRes.ok) continue

    const listJson = (await listRes.json()) as { messages?: Array<{ id: string }> }
    const messageIds = (listJson.messages ?? []).map((m) => m.id)
    if (messageIds.length === 0) continue

    const existingProcessed = await db.query.gmailProcessedMessages.findMany({
      where: and(
        eq(gmailProcessedMessages.gmailConnectionId, conn.id),
        inArray(gmailProcessedMessages.messageId, messageIds)
      ),
    })
    const importedSet = new Set(
      existingProcessed.filter((p) => p.status === 'imported').map((p) => p.messageId)
    )

    for (const messageId of messageIds) {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      )
      if (!msgRes.ok) continue

      const msg = (await msgRes.json()) as {
        internalDate?: string
        snippet?: string
        payload?: GmailMessagePart & { headers?: Array<{ name: string; value: string }> }
      }

      const headers = msg.payload?.headers ?? []
      const subject = headers.find((h) => h.name.toLowerCase() === 'subject')?.value ?? '(No subject)'
      const fromEmail = headers.find((h) => h.name.toLowerCase() === 'from')?.value ?? ''
      const receivedAt = msg.internalDate ? new Date(Number(msg.internalDate)) : new Date()
      const bodySnippet = extractTextSnippet(msg.payload) || msg.snippet || ''
      const pdfs = collectPdfAttachments(msg.payload)

      for (const pdf of pdfs) {
        const searchText = `${subject} ${fromEmail} ${pdf.filename} ${bodySnippet}`
        let bestAccount: typeof financialAccounts.$inferSelect | null = null
        let bestScore = 0
        let bestReasons: string[] = []

        for (const acc of targetAccounts) {
          const { score, reasons } = scoreAccountMatch(acc, searchText)
          if (score > bestScore) {
            bestScore = score
            bestAccount = acc
            bestReasons = reasons
          }
        }

        // If user filtered to a specific account, default to it even if score is 0
        if (!bestAccount && accountId && targetAccounts[0]) {
          bestAccount = targetAccounts[0]
        }

        candidates.push({
          connectionId: conn.id,
          sourceEmail: conn.googleEmail,
          messageId,
          subject,
          fromEmail,
          receivedAt: receivedAt.toISOString(),
          snippet: (msg.snippet ?? '').slice(0, 160),
          attachmentId: pdf.attachmentId,
          filename: pdf.filename,
          size: pdf.size,
          matchedAccountId: bestAccount?.id ?? null,
          matchedAccountName: bestAccount?.accountName ?? null,
          matchScore: bestScore,
          matchReasons: bestReasons,
          alreadyImported: importedSet.has(messageId),
        })
      }
    }
  }

  candidates.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore
    return new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()
  })

  return { candidates, sourcesScanned, needsReconnectEmails }
}

export interface GmailImportItem {
  connectionId: string
  messageId: string
  attachmentId: string
  filename: string
  accountId: string
  subject?: string | undefined
  fromEmail?: string | undefined
  receivedAt?: string | undefined
  password?: string | undefined
  savePassword?: boolean | undefined
}

export interface GmailImportItemResult {
  messageId: string
  filename: string
  status: 'imported' | 'locked' | 'failed'
  code?: 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD'
  error?: string
  statementId?: string
  statementMonth?: string
  importedCount?: number
  duplicatesSkipped?: number
}

/**
 * Downloads selected Gmail PDF attachments to a temporary directory, parses them
 * (with optional password), auto-tags statementMonth to the last transaction's month,
 * imports transactions, and cleans up the temporary files.
 */
export async function importSelectedGmailAttachments(
  householdUserId: string,
  items: GmailImportItem[]
): Promise<GmailImportItemResult[]> {
  const eligibleConnections = await getEligibleConnections(householdUserId)
  const connMap = new Map(eligibleConnections.map((c) => [c.id, c]))

  const userAccounts = await db.query.financialAccounts.findMany({
    where: and(eq(financialAccounts.userId, householdUserId), eq(financialAccounts.isDeleted, false)),
  })
  const accountMap = new Map(userAccounts.map((a) => [a.id, a]))

  const results: GmailImportItemResult[] = []

  for (const item of items) {
    const conn = connMap.get(item.connectionId)
    const account = accountMap.get(item.accountId)
    if (!conn || !account) {
      results.push({
        messageId: item.messageId,
        filename: item.filename,
        status: 'failed',
        error: 'Invalid Gmail connection or target account.',
      })
      continue
    }

    const parser = getParser(account.bankId)
    if (!parser) {
      results.push({
        messageId: item.messageId,
        filename: item.filename,
        status: 'failed',
        error: `No parser registered for bank "${account.bankId}".`,
      })
      continue
    }

    let tempDir: string | null = null
    try {
      const accessToken = await getValidAccessToken(conn)
      const attRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.messageId}/attachments/${item.attachmentId}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      )
      if (!attRes.ok) {
        throw new Error(`Failed to download attachment (${attRes.status})`)
      }

      const attJson = (await attRes.json()) as { data?: string }
      if (!attJson.data) {
        throw new Error('Attachment payload was empty')
      }

      // Download temporarily to disk, then read & parse
      tempDir = await mkdtemp(path.join(os.tmpdir(), 'wridhy-stmt-'))
      const safeName = path.basename(item.filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'statement.pdf'
      const tempFilePath = path.join(tempDir, safeName)
      await writeFile(tempFilePath, Buffer.from(attJson.data, 'base64url'))

      const fileBuf = await readFile(tempFilePath)
      const arrayBuffer = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength)

      const password = item.password?.trim() || (account.pdfPassword ? decryptSecret(account.pdfPassword) : undefined)
      const parsedTxns = await parser.parse(arrayBuffer, password ? { password } : undefined)

      if (parsedTxns.length === 0) {
        results.push({
          messageId: item.messageId,
          filename: item.filename,
          status: 'failed',
          error: 'No transactions could be parsed from this PDF for the selected account.',
        })
        continue
      }

      if (item.password?.trim() && item.savePassword) {
        await db
          .update(financialAccounts)
          .set({ pdfPassword: encryptSecret(item.password.trim()), updatedAt: new Date() })
          .where(eq(financialAccounts.id, account.id))
      }

      const imported = await importParsedStatement({
        userId: householdUserId,
        accountId: account.id,
        bankId: account.bankId,
        parsedTxns,
      })

      await upsertProcessedMessage(conn.id, item.messageId, {
        subject: item.subject ?? item.filename,
        fromEmail: item.fromEmail ?? conn.googleEmail,
        receivedAt: item.receivedAt ? new Date(item.receivedAt) : new Date(),
        status: 'imported',
        statementId: imported.statementId,
      })

      await db.update(gmailConnections).set({ lastSyncedAt: new Date() }).where(eq(gmailConnections.id, conn.id))

      results.push({
        messageId: item.messageId,
        filename: item.filename,
        status: 'imported',
        statementId: imported.statementId,
        statementMonth: imported.statementMonth,
        importedCount: imported.importedCount,
        duplicatesSkipped: imported.duplicatesSkipped,
      })
    } catch (err: any) {
      if (err instanceof StatementPasswordError) {
        await upsertProcessedMessage(conn.id, item.messageId, {
          subject: item.subject ?? item.filename,
          fromEmail: item.fromEmail ?? conn.googleEmail,
          receivedAt: item.receivedAt ? new Date(item.receivedAt) : new Date(),
          status: 'locked',
          errorMessage: err.message,
        })
        results.push({
          messageId: item.messageId,
          filename: item.filename,
          status: 'locked',
          code: err.reason === 'required' ? 'PASSWORD_REQUIRED' : 'INVALID_PASSWORD',
          error: err.message,
        })
      } else {
        results.push({
          messageId: item.messageId,
          filename: item.filename,
          status: 'failed',
          error: err?.message ?? 'Import failed',
        })
      }
    } finally {
      if (tempDir) {
        await rm(tempDir, { recursive: true, force: true }).catch(() => {})
      }
    }
  }

  return results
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
