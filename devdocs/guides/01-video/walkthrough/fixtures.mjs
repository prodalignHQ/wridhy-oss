// Made-up statements for the walkthrough. Run after ../scripts/gmail/mkpdf.mjs:
// it replaces the two card statements with ones that include a merchant no
// default rule knows (Cult.fit), so there is something to write a rule for.
import { chromium } from 'playwright'
import XLSX from 'xlsx'

const card = {
  dec: ['06 Nov 2026 to 04 Dec 2026', [
    ['08/11/2026', 'BIGBASKET BANGALORE IN', '84', '4210.00'],
    ['12/11/2026', 'CULTFIT BANGALORE IN', '30', '1499.00'],
    ['17/11/2026', 'AMAZON PAY INDIA IN', '52', '2649.00'],
    ['22/11/2026', 'UBER INDIA SYSTEMS IN', '9', '486.00'],
    ['26/11/2026', 'NETFLIX COM MUMBAI IN', '12', '649.00'],
    ['01/12/2026', 'MYNTRA DESIGNS IN', '64', '3199.00'],
    ['03/12/2026', 'CULTFIT BANGALORE IN', '18', '899.00'],
  ]],
  nov: ['06 Oct 2026 to 04 Nov 2026', [
    ['09/10/2026', 'FLIPKART INTERNET IN', '38', '1899.00'],
    ['12/10/2026', 'CULTFIT BANGALORE IN', '30', '1499.00'],
    ['15/10/2026', 'SPOTIFY INDIA IN', '3', '179.00'],
    ['21/10/2026', 'DOMINOS PIZZA IN', '16', '845.00'],
    ['28/10/2026', 'AMAZON PAY INDIA IN', '71', '3560.00'],
    ['02/11/2026', 'OLA CABS IN', '7', '398.00'],
  ]],
}
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [key, [period, rows]] of Object.entries(card)) {
  const lines = rows.map(
    ([date, what, points, amount], i) =>
      `${date}  ${74000000 + i * 137 + (key === 'nov' ? 5000 : 0)}  ${what}  ${points}  ${amount}`
  )
  await page.setContent(`<body style="font-family:Menlo,monospace;padding:40px;color:#111">
    <h2 style="margin:0">ICICI Sapphiro Credit Card Statement (demo data)</h2>
    <p>Card 4315 XXXX XXXX 8012 &nbsp; Period ${period}</p>
    <pre style="font:12px/2 Menlo,monospace">Date  SerNo.  Transaction Details  Reward Points  Amount (in Rs.)
${lines.join('\n')}
STATEMENT SUMMARY</pre></body>`)
  await page.pdf({ path: `gmail/${key}-plain.pdf`, format: 'A4' })
}
await browser.close()

// The savings statement that is uploaded by hand. The Swiggy and Zomato rows match
// the order emails in the Gmail stand-in.
const rows = [['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance']]
let balance = 82300
for (const [day, narration, out, into] of [
  [1, 'NEFT CR-SALARY CLOUDSCALE SYSTEMS', 0, 68000],
  [2, 'NEFT-LANDLORD RENT APARTMENT', 24000, 0],
  [3, 'BESCOM ELECTRICITY BILL', 2850, 0],
  [5, 'UPI-SWIGGY-BANGALORE', 1420, 0],
  [6, 'UPI-UBER INDIA TRIP', 310, 0],
  [7, 'UPI-CULTFIT-MEMBERSHIP', 2500, 0],
  [8, 'ACH-HOTSTAR ANNUAL PLAN', 1499, 0],
  [9, 'UPI-ZOMATO-BANGALORE', 1650, 0],
  [10, 'UPI-MYNTRA SPORTSWEAR', 3290, 0],
]) {
  balance += into - out
  const date = `${String(day).padStart(2, '0')}/12/26`
  rows.push([date, narration, String(100000 + day), date, out || '', into || '', balance])
}
const book = XLSX.utils.book_new()
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Statement')
XLSX.writeFile(book, 'HDFC_Statement_Dec2026.xlsx')
