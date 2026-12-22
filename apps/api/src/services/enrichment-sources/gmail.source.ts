import type { EmailAttachment, EmailEnrichmentProvider, ParsedOrder, RawEmail } from '@wridhy/enrichers'
import { buildEnrichmentSearchQuery } from '@wridhy/enrichers'
import {
  GmailReconnectError,
  MESSAGE_FETCH_CONCURRENCY,
  getEligibleConnections,
  getValidAccessToken,
  mapWithConcurrency,
  type GmailMessagePart,
} from '../gmail.service.js'
import { emptyOutcome, type SourceOutcome, type SourceRunParams } from './types.js'

/** Emails kept per mailbox per run; vendors send a handful a month, so this is generous */
const MAX_MESSAGES_PER_MAILBOX = 500

interface GmailFullMessage {
  id: string
  internalDate?: string
  payload?: GmailMessagePart & { headers?: Array<{ name: string; value: string }> }
}

function decodeBody(data: string | undefined): string | null {
  return data ? Buffer.from(data, 'base64url').toString('utf8') : null
}

function findBody(part: GmailMessagePart | undefined, mimeType: string): string | null {
  if (!part) return null
  if (part.mimeType === mimeType && part.body?.data) return decodeBody(part.body.data)
  for (const child of part.parts ?? []) {
    const found = findBody(child, mimeType)
    if (found) return found
  }
  return null
}

function collectAttachments(
  part: GmailMessagePart | undefined,
  load: (attachmentId: string) => Promise<Uint8Array>,
  acc: EmailAttachment[] = []
): EmailAttachment[] {
  if (!part) return acc
  if (part.filename && part.body?.attachmentId) {
    const attachmentId = part.body.attachmentId
    acc.push({
      filename: part.filename,
      mimeType: part.mimeType ?? 'application/octet-stream',
      getData: () => load(attachmentId),
    })
  }
  for (const child of part.parts ?? []) collectAttachments(child, load, acc)
  return acc
}

function toRawEmail(msg: GmailFullMessage, accessToken: string): RawEmail {
  const headers = msg.payload?.headers ?? []
  const header = (name: string) => headers.find((h) => h.name.toLowerCase() === name)?.value ?? ''
  const load = async (attachmentId: string) => {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}/attachments/${attachmentId}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
    if (!res.ok) throw new Error(`Failed to download attachment (${res.status})`)
    const json = (await res.json()) as { data?: string }
    return new Uint8Array(Buffer.from(json.data ?? '', 'base64url'))
  }
  return {
    id: msg.id,
    from: header('from'),
    subject: header('subject'),
    receivedAt: msg.internalDate ? new Date(Number(msg.internalDate)) : new Date(),
    html: findBody(msg.payload, 'text/html'),
    text: findBody(msg.payload, 'text/plain'),
    attachments: collectAttachments(msg.payload, load),
  }
}

async function listMessageIds(accessToken: string, query: string): Promise<string[]> {
  const ids: string[] = []
  let pageToken: string | undefined
  do {
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
    url.searchParams.set('q', query)
    url.searchParams.set('maxResults', '100')
    if (pageToken) url.searchParams.set('pageToken', pageToken)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) break
    const json = (await res.json()) as { messages?: Array<{ id: string }>; nextPageToken?: string }
    ids.push(...(json.messages ?? []).map((m) => m.id))
    pageToken = json.nextPageToken
  } while (pageToken && ids.length < MAX_MESSAGES_PER_MAILBOX)
  return ids.slice(0, MAX_MESSAGES_PER_MAILBOX)
}

const gmailDate = (d: Date) =>
  `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`

/**
 * Reads the order emails of all the given providers from every mailbox the requester
 * can use, with one combined search, and hands each email to the provider whose
 * `senders` match its `From` header.
 */
export async function runGmailSource(
  providers: readonly EmailEnrichmentProvider[],
  params: SourceRunParams
): Promise<SourceOutcome> {
  const out = emptyOutcome()
  if (providers.length === 0) return out

  const notConnected = () =>
    providers.map((p) => ({
      providerId: p.id,
      kind: 'NOT_CONNECTED' as const,
      message: 'Connect a Gmail account first.',
    }))

  const connections = (await getEligibleConnections(params)).filter((c) => !c.needsReconnect)
  if (connections.length === 0) {
    out.problems.push(...notConnected())
    return out
  }

  const query = buildEnrichmentSearchQuery(providers, gmailDate(params.from), gmailDate(params.to))

  for (const conn of connections) {
    let accessToken: string
    try {
      accessToken = await getValidAccessToken(conn)
    } catch (err) {
      if (err instanceof GmailReconnectError) out.needsReconnect.push(err.googleEmail)
      continue
    }
    out.scanned.push(conn.googleEmail)

    const messageIds = await listMessageIds(accessToken, query)
    await mapWithConcurrency(messageIds, MESSAGE_FETCH_CONCURRENCY, async (messageId) => {
      const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) return
      out.recordsRead++
      const email = toRawEmail((await res.json()) as GmailFullMessage, accessToken)
      const provider = providers.find((p) => p.source.senders.some((s) => email.from.toLowerCase().includes(s)))
      let order: ParsedOrder | null = null
      try {
        order = provider ? await provider.parse(email) : null
      } catch (err) {
        console.warn(`Enrichment: ${provider?.id} could not read message ${messageId}:`, err)
      }
      if (order) out.orders.push(order)
      else out.recordsSkipped++
    })
  }

  // Every mailbox failed to authorise: nothing could be read at all
  if (out.scanned.length === 0) out.problems.push(...notConnected())
  return out
}
