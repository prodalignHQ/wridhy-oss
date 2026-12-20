import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swiggyProvider, zomatoProvider, parseZomatoInvoiceItems, buildEnrichmentSearchQuery } from '../src/index.js'
import type { RawEmail } from '../src/index.js'

// Trimmed, anonymised copies of the real email layouts

const row = (label: string, amount: string) =>
  `<tr><td style="x">${label}</td><td></td><td align="right"><span>${amount}</span></td></tr>`

const SWIGGY_HTML = `<html><head><style>.a{}</style></head><body>
<p>ORDER JOURNEY</p>
<table><tr><td>Taco Bell</td></tr><tr><td>SCO/F-90, Sector 22, Gurgaon</td></tr><tr><td>Nov 23, 12:52 PM</td></tr>
<tr><td>Someone</td></tr><tr><td>Home address</td></tr><tr><td>Nov 23, 1:26 PM</td></tr></table>
<p>Order ID:</p><p>254388177166685</p>
<div>BILL DETAILS</div>
<table><tbody>
<!-- Non-MRO: flat items list -->
${row('Soft Shell Taco - Mexican Chicken x2', '&#8377;290')}
${row('Cheesy Dip x2', '&#8377;98')}
${row('Cheesy Chicken Quesadilla x1', '&#8377;149')}
<!-- MRO: items grouped by restaurant -->
${row('Restaurant Packaging', '&#8377;35')}
${row('Platform fee with GST', '&#8377;17.98')}
${row('Discount Applied (FLAT150)', '- &#8377;149.99')}
${row('Delivery Fee (FREE with Swiggy One) | 5.9 kms', 'FREE')}
${row('Taxes', '&#8377;24.10')}
${row('Paid Via Credit/Debit card', '&#8377;464')}
</tbody></table>
<p>Disclaimer</p><p>Attached is the invoice</p>
</body></html>`

function email(partial: Partial<RawEmail>): RawEmail {
  return {
    id: 'msg-1',
    from: 'noreply@example.com',
    subject: 'Your order',
    receivedAt: new Date('2026-11-23T07:56:56Z'),
    html: null,
    text: null,
    attachments: [],
    ...partial,
  }
}

test('swiggy: reads restaurant, items, charges and payment', async () => {
  const order = await swiggyProvider.parse(email({ html: SWIGGY_HTML }))
  assert.ok(order)
  assert.equal(order.externalOrderId, '254388177166685')
  assert.equal(order.vendorName, 'Taco Bell')
  assert.equal(order.vendorAddress, 'SCO/F-90, Sector 22, Gurgaon')
  assert.deepEqual(order.items, [
    { name: 'Soft Shell Taco - Mexican Chicken', quantity: 2, amount: 290 },
    { name: 'Cheesy Dip', quantity: 2, amount: 98 },
    { name: 'Cheesy Chicken Quesadilla', quantity: 1, amount: 149 },
  ])
  assert.equal(order.totalPaid, 464)
  assert.deepEqual(order.payments, [{ method: 'Credit/Debit card', amount: 464 }])
  const byLabel = Object.fromEntries(order.charges.map((c) => [c.label, c]))
  assert.equal(byLabel['Discount Applied (FLAT150)']?.amount, -149.99)
  assert.equal(byLabel['Discount Applied (FLAT150)']?.kind, 'discount')
  assert.equal(byLabel['Taxes']?.kind, 'tax')
  assert.equal(byLabel['Platform fee with GST']?.kind, 'fee')
  assert.equal(byLabel['Delivery Fee (FREE with Swiggy One) | 5.9 kms']?.amount, 0)
})

test('swiggy: skips emails that are not restaurant orders', async () => {
  assert.equal(await swiggyProvider.parse(email({ html: '<p>Get 50% off this weekend!</p>' })), null)
  assert.equal(await swiggyProvider.parse(email({ html: null })), null)
})

const ZOMATO_HTML = `<html><body>
<p>Hi Someone,</p><p>Thank you for ordering from Saravana Bhavan</p>
<p>ORDER ID:</p><p>8875604093</p>
<p>Delivered</p>
<p>Saravana Bhavan</p><p>651, Sector 19, Phase 5 Road, Udyog Vihar, Gurgaon</p>
<p>1 X Masala Dosai</p><p>1 X Sambar (250 gms)</p><p>1 X Hot Idli (3 Nos)</p>
<p>Total paid - &#8377;576.63</p>
</body></html>`

const ZOMATO_PDF_TEXT = [
  'Particulars \tGross value Discount \tNet value CGST (Rate) CGST (INR) SGST (Rate) SGST (INR) \tTotal',
  '1 x Masala Dosai \t185.71 \t0.00 \t185.71 \t2.50% \t4.64 \t2.50% \t4.64 \t195.00',
  '1 x Sambar (250 gms) \t90.48 \t0.00 \t90.48 \t2.50% \t2.26 \t2.50% \t2.26 \t95.00',
  '1 x Hot Idli (3 Nos) \t157.14 \t0.00 \t157.14 \t2.50% \t3.93 \t2.50% \t3.93 \t165.00',
  'Item(s) Total \t433.33 \t0.00 \t433.33 \t10.83 \t10.83 \t455.00',
].join('\n')

test('zomato: reads order from the email body when no invoice is attached', async () => {
  // Real emails put the id on the label's line; both shapes must work
  for (const html of [ZOMATO_HTML, ZOMATO_HTML.replace('<p>ORDER ID:</p><p>8875604093</p>', '<p>ORDER ID: 8875604093</p>')]) {
    assert.equal((await zomatoProvider.parse(email({ html })))?.externalOrderId, '8875604093')
  }
  const order = await zomatoProvider.parse(email({ html: ZOMATO_HTML }))
  assert.ok(order)
  assert.equal(order.externalOrderId, '8875604093')
  assert.equal(order.vendorName, 'Saravana Bhavan')
  assert.equal(order.vendorAddress, '651, Sector 19, Phase 5 Road, Udyog Vihar, Gurgaon')
  assert.equal(order.totalPaid, 576.63)
  assert.deepEqual(
    order.items.map((i) => [i.name, i.quantity, i.amount]),
    [['Masala Dosai', 1, null], ['Sambar (250 gms)', 1, null], ['Hot Idli (3 Nos)', 1, null]]
  )
  assert.deepEqual(order.charges, [])
})

test('zomato: invoice rows give item prices and the rest becomes one charge', () => {
  const items = parseZomatoInvoiceItems(ZOMATO_PDF_TEXT)
  assert.deepEqual(items, [
    { name: 'Masala Dosai', quantity: 1, amount: 195 },
    { name: 'Sambar (250 gms)', quantity: 1, amount: 95 },
    { name: 'Hot Idli (3 Nos)', quantity: 1, amount: 165 },
  ])
})

test('zomato: skips emails without an order id', async () => {
  assert.equal(await zomatoProvider.parse(email({ html: '<p>Hungry? Order now</p>' })), null)
})

test('search query covers all selected senders and shares a common hint', () => {
  const q = buildEnrichmentSearchQuery([swiggyProvider, zomatoProvider], '2026/11/01', '2026/12/01')
  assert.equal(q, 'from:(swiggy.in OR zomato.com) subject:(order) after:2026/11/01 before:2026/12/01')
})
