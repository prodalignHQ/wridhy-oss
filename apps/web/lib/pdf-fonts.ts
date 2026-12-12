import type { jsPDF } from 'jspdf'
import autoTable, { type CellHookData, type UserOptions } from 'jspdf-autotable'

// PDF exports use the same three families as the app (see DESIGN.md)
export const PDF_SANS = 'Mulish'
export const PDF_SERIF = 'Caladea'
export const PDF_MONO = 'GeistMono'

const FILES = [
  ['Mulish-Regular', PDF_SANS, 'normal'],
  ['Mulish-Bold', PDF_SANS, 'bold'],
  ['Caladea-Bold', PDF_SERIF, 'bold'],
  ['GeistMono-Regular', PDF_MONO, 'normal'],
  ['GeistMono-Bold', PDF_MONO, 'bold'],
] as const

/** Text holding a rupee amount, or a cell that is only a percentage or a date */
const FIGURE = /₹\s?\d|^[+-]?[\d.]+%$|^\d{1,2} [A-Z][a-z]{2}( \d{2,4})?$/

let cache: Promise<string[]> | undefined

async function loadFont(file: string): Promise<string> {
  const response = await fetch(`/fonts/${file}.ttf`)
  if (!response.ok) throw new Error(`Could not load the ${file} font for the PDF`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/** Embed the brand fonts in a document. Call once, before drawing anything. */
export async function registerPdfFonts(doc: jsPDF): Promise<void> {
  cache ??= Promise.all(FILES.map(([file]) => loadFont(file))).catch((error) => {
    cache = undefined
    throw error
  })
  const data = await cache
  FILES.forEach(([file, family, style], i) => {
    doc.addFileToVFS(`${file}.ttf`, data[i]!)
    doc.addFont(`${file}.ttf`, family, style)
  })

  // Amounts are always drawn in the mono face, whichever font is current
  const drawText = doc.text.bind(doc)
  doc.text = ((...args: Parameters<jsPDF['text']>) => {
    const { fontName, fontStyle } = doc.getFont()
    const content = Array.isArray(args[0]) ? args[0].join(' ') : args[0]
    if (fontName === PDF_MONO || !/₹\s?\d/.test(content)) return drawText(...args)
    doc.setFont(PDF_MONO, fontStyle)
    drawText(...args)
    doc.setFont(fontName, fontStyle)
    return doc
  }) as jsPDF['text']
}

/** autoTable with the brand fonts: Mulish for words, Geist Mono for figures */
export function brandTable(doc: jsPDF, options: UserOptions): void {
  autoTable(doc, {
    ...options,
    rowPageBreak: 'avoid',
    styles: { ...options.styles, font: PDF_SANS },
    didParseCell: (data: CellHookData) => {
      options.didParseCell?.(data)
      if (FIGURE.test(data.cell.text.join(' '))) data.cell.styles.font = PDF_MONO
    },
  })
}
