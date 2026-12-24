import { PDFParse } from 'pdf-parse'
import { HoldingsParseError, HoldingsPasswordError } from './types.js'

// pdf-parse touches canvas globals that headless runtimes lack
const g = globalThis as Record<string, unknown>
g['DOMMatrix'] ??= class DOMMatrix {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0
}
g['Path2D'] ??= class Path2D {}
g['ImageData'] ??= class ImageData {}

/** Text of a (possibly password-protected) PDF. */
export async function pdfToText(data: Uint8Array, password?: string): Promise<string> {
  try {
    const parser = new PDFParse({ data, ...(password ? { password } : {}) })
    const result = await parser.getText()
    return result.text
  } catch (err) {
    const e = err as { name?: string; message?: string } | null
    if (e?.name === 'PasswordException' || /password/i.test(String(e?.message ?? ''))) {
      throw new HoldingsPasswordError()
    }
    // The message below is all the user sees, so keep the cause in the log
    console.error('[holdings] could not read PDF:', err)
    throw new HoldingsParseError('The attachment is not a readable PDF.')
  }
}
