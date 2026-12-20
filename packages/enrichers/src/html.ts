const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ndash: '–',
  mdash: '—',
  copy: '©',
  rupee: '₹',
}

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      return String.fromCodePoint(parseInt(body.slice(2), 16))
    }
    if (body.startsWith('#')) return String.fromCodePoint(parseInt(body.slice(1), 10))
    return NAMED_ENTITIES[body.toLowerCase()] ?? match
  })
}

/**
 * Flattens an HTML email into trimmed, non-empty text lines. Every table cell and
 * block element ends a line, so a "label | amount" row becomes two consecutive lines.
 */
export function htmlToLines(html: string): string[] {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th|tr|p|div|li|h[1-6]|table|tbody|section)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

/** "₹1,234.50" / "- ₹149.99" / "Rs. 20" -> number. Returns null when there is no amount. */
export function parseMoney(raw: string): number | null {
  const match = raw.match(/^(-|−)?\s*(?:₹|Rs\.?|INR)?\s*(-|−)?\s*([\d,]+(?:\.\d+)?)$/i)
  if (!match) return null
  const value = parseFloat(match[3]!.replace(/,/g, ''))
  if (Number.isNaN(value)) return null
  return match[1] || match[2] ? -value : value
}
