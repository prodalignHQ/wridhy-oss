import { chromium } from 'playwright'
const statements = {
  dec: ['06 Nov 2026 to 04 Dec 2026', [['08/11/2026','BIGBASKET BANGALORE IN','84','4210.00'],['12/11/2026','SWIGGY BANGALORE IN','18','915.00'],['17/11/2026','AMAZON PAY INDIA IN','52','2649.00'],['22/11/2026','UBER INDIA SYSTEMS IN','9','486.00'],['26/11/2026','NETFLIX COM MUMBAI IN','12','649.00'],['01/12/2026','MYNTRA DESIGNS IN','64','3199.00'],['03/12/2026','ZOMATO ONLINE ORDER IN','11','572.00']]],
  nov: ['06 Oct 2026 to 04 Nov 2026', [['09/10/2026','FLIPKART INTERNET IN','38','1899.00'],['15/10/2026','SPOTIFY INDIA IN','3','179.00'],['21/10/2026','DOMINOS PIZZA IN','16','845.00'],['28/10/2026','AMAZON PAY INDIA IN','71','3560.00'],['02/11/2026','OLA CABS IN','7','398.00']]],
}
const b = await chromium.launch(); const p = await b.newPage()
for (const [k, [period, rows]] of Object.entries(statements)) {
  const lines = rows.map(([d, desc, pts, amt], i) => `${d}  ${74000000 + i * 137 + (k === 'nov' ? 5000 : 0)}  ${desc}  ${pts}  ${amt}`)
  await p.setContent(`<body style="font-family:Menlo,monospace;padding:40px;color:#111">
    <h2 style="margin:0">ICICI Sapphiro Credit Card Statement (demo data)</h2>
    <p>Card 4315 XXXX XXXX 8012 &nbsp; Period ${period}</p>
    <pre style="font:12px/2 Menlo,monospace">Date  SerNo.  Transaction Details  Reward Points  Amount (in Rs.)
${lines.join('\n')}
STATEMENT SUMMARY</pre></body>`)
  await p.pdf({ path: `gmail/${k}-plain.pdf`, format: 'A4' })
}
await b.close()
