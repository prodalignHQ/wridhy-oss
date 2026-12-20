import { PDFParse } from 'pdf-parse'

// pdf-parse touches canvas globals that headless runtimes lack
const g = globalThis as Record<string, unknown>
g['DOMMatrix'] ??= class DOMMatrix {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0
}
g['Path2D'] ??= class Path2D {}
g['ImageData'] ??= class ImageData {}

/** Text of a PDF, or null when it cannot be read. */
export async function pdfToText(data: Uint8Array): Promise<string | null> {
  try {
    const parser = new PDFParse({ data })
    const result = await parser.getText()
    return result.text
  } catch {
    return null
  }
}
