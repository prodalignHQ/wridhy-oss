import type { EmailAttachment, RawEmail } from '../types.js'

/**
 * A small `.eml` reader for developing providers offline. It is not used by the app,
 * which gets mail from Gmail already decoded. It handles what order emails use:
 * multipart bodies, base64 and quoted-printable, and encoded-word headers.
 */

interface Part {
  headers: Map<string, string>
  body: Buffer
}

function splitMessage(raw: Buffer): Part {
  const text = raw.toString('latin1')
  const match = text.match(/\r?\n\r?\n/)
  const headEnd = match?.index ?? text.length
  const bodyStart = headEnd + (match?.[0].length ?? 0)
  const headers = new Map<string, string>()
  // Unfold continuation lines, then read "Name: value"
  const unfolded = text.slice(0, headEnd).replace(/\r?\n[ \t]+/g, ' ')
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i > 0) headers.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim())
  }
  return { headers, body: raw.subarray(bodyStart) }
}

function param(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined
  const m = header.match(new RegExp(`${name}\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i'))
  return m?.[1] ?? m?.[2]
}

function decodeQuotedPrintable(input: string): Buffer {
  const soft = input.replace(/=\r?\n/g, '')
  const bytes: number[] = []
  for (let i = 0; i < soft.length; i++) {
    const hex = soft.slice(i + 1, i + 3)
    if (soft[i] === '=' && /^[0-9a-f]{2}$/i.test(hex)) {
      bytes.push(parseInt(hex, 16))
      i += 2
    } else {
      bytes.push(soft.charCodeAt(i) & 0xff)
    }
  }
  return Buffer.from(bytes)
}

function decodeBody(part: Part): Buffer {
  const encoding = part.headers.get('content-transfer-encoding')?.toLowerCase()
  const text = part.body.toString('latin1')
  if (encoding === 'base64') return Buffer.from(text.replace(/\s+/g, ''), 'base64')
  if (encoding === 'quoted-printable') return decodeQuotedPrintable(text)
  return part.body
}

function toText(part: Part): string {
  const charset = param(part.headers.get('content-type'), 'charset')?.toLowerCase() ?? 'utf-8'
  try {
    return new TextDecoder(charset).decode(decodeBody(part))
  } catch {
    return decodeBody(part).toString('utf8')
  }
}

/** `=?utf-8?B?...?=` and `=?utf-8?Q?...?=` in headers. */
export function decodeEncodedWords(value: string): string {
  return value.replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_m, charset: string, enc: string, data: string) => {
    const bytes =
      enc.toLowerCase() === 'b'
        ? Buffer.from(data, 'base64')
        : decodeQuotedPrintable(data.replace(/_/g, ' '))
    try {
      return new TextDecoder(charset).decode(bytes)
    } catch {
      return bytes.toString('utf8')
    }
  })
}

function walk(part: Part, out: { html: string | null; text: string | null; attachments: EmailAttachment[] }) {
  const type = (part.headers.get('content-type') ?? 'text/plain').split(';')[0]!.trim().toLowerCase()
  const boundary = param(part.headers.get('content-type'), 'boundary')

  if (type.startsWith('multipart/') && boundary) {
    const body = part.body.toString('latin1')
    const marker = `--${boundary}`
    for (const chunk of body.split(marker).slice(1)) {
      if (chunk.startsWith('--')) break // closing marker
      walk(splitMessage(Buffer.from(chunk.replace(/^\r?\n/, ''), 'latin1')), out)
    }
    return
  }

  const filename = param(part.headers.get('content-disposition'), 'filename') ?? param(part.headers.get('content-type'), 'name')
  if (filename) {
    const data = new Uint8Array(decodeBody(part))
    out.attachments.push({ filename: decodeEncodedWords(filename), mimeType: type, getData: async () => data })
  } else if (type === 'text/html') {
    out.html ??= toText(part)
  } else if (type === 'text/plain') {
    out.text ??= toText(part)
  }
}

/** Reads an `.eml` file into the same shape the app builds from a Gmail message. */
export function parseEml(raw: Buffer, id = 'eml'): RawEmail {
  const root = splitMessage(raw)
  const out = { html: null as string | null, text: null as string | null, attachments: [] as EmailAttachment[] }
  walk(root, out)
  const date = root.headers.get('date')
  return {
    id,
    from: decodeEncodedWords(root.headers.get('from') ?? ''),
    subject: decodeEncodedWords(root.headers.get('subject') ?? ''),
    receivedAt: date && !Number.isNaN(Date.parse(date)) ? new Date(date) : new Date(),
    ...out,
  }
}
