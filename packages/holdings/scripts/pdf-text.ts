// Prints the text of a (password-protected) PDF, one numbered line at a time: what a statement
// parser actually receives. Use it to see the layout before writing the parser.
//   pnpm --filter @wridhy/holdings text <file.pdf> [password]
import { readFile } from 'node:fs/promises'
import { pdfToText } from '../src/pdf.js'

const [file, password] = process.argv.slice(2)
if (!file) {
  console.error('Usage: pnpm --filter @wridhy/holdings text <file.pdf> [password]')
  process.exit(1)
}
const text = await pdfToText(new Uint8Array(await readFile(file)), password)
text.split('\n').forEach((line, i) => console.log(`${String(i + 1).padStart(4)}  ${line}`))
