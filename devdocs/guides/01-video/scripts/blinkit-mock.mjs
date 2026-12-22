// Stands in for blinkit.com inside the recording browser. Nothing leaves the machine, and nothing
// here is Blinkit's real site or branding: the page says plainly that it is a demo stand-in.
//
// What is real: the "Sync Blinkit" bookmark script from packages/enrichers, which runs on this page
// exactly as it would on the real site, and everything on Wridhy's side. What is made up: the page,
// the logged-in state it exposes, and the two order responses it answers with.
const text = t => ({ text: t })
const card = o => ({
  widget_type: 'order_history_container_vr',
  data: {
    items: [
      { widget_type: 'image_text_vr_type_header', data: { title: text('Arrived in 9 minutes'), left_underlined_subtitle: text(o.total), subtitle: text(o.date) } },
      { widget_type: 'horizontal_list', data: { horizontal_item_list: o.names.map(n => ({ widget_type: 'image_text_tag_snippet', data: { image: { url: 'x', accessibility_text: text(n) } } })) } },
    ],
  },
  tracking: { common_attributes: { order_id: o.id, order_status: 'DELIVERED', deeplink: `grofers://widgetized/order_details_v2?cart_id=${o.cart}&order_id=${o.id}` } },
})
const line = (name, pack, mrp, billed) => ({ widget_type: 'z_v3_image_text_snippet_type_30', data: { title: text(name), subtitle1: text(pack), subtitle2: text(' '), subtitle3: text(mrp === billed ? billed : `~~<regular-200|{grey-600|${mrp}}>~~ ${billed}`) } })
const bill = (l, r) => ({ widget_type: 'cart_bill_item', data: { left_header: text(l), right_header: text(r) } })
const info = (title, extra = {}) => ({ widget_type: 'v2_restaurant_card_vr_type_4', data: { title: text(title), ...extra } })
const detail = o => ({
  response: {
    snippets: [
      info('Order summary', { subtitle1: text(o.arrived) }),
      ...o.lines.map(l => line(...l)),
      bill('MRP', o.mrp), bill('Product discount', o.discount), bill('Item total', o.itemTotal),
      bill('Handling charge', '+₹14'), bill('Delivery charges', 'FREE'), bill('Bill total', o.total),
      info('Order id'), { widget_type: 'v2_restaurant_card_vr_type_4', data: { button: text(o.ref) } },
      info('Payment', { subtitle2: text('Paid via UPI') }),
      info('Order placed', { subtitle2: text(o.placed) }),
    ],
  },
})

// Totals match the two "UPI/BLINKIT/GROCERIES" debits in the demo seed (610 and 850: the seed rounds amounts to 10)
const ORDERS = [
  {
    id: '4410001', cart: '9100001', total: '₹850', date: '15 Dec, 9:10 pm', arrived: 'Arrived at 9:19 pm',
    placed: "placed on Tue, 15 Dec'26, 9:10 PM", ref: 'ORD4410001', mrp: '₹888', discount: '-₹52', itemTotal: '₹836',
    names: ['Tata Tea Gold', 'Real Mixed Fruit Juice', 'Cadbury Dairy Milk Silk'],
    lines: [
      ['Tata Tea Gold', '500 g x 1', '₹285', '₹265'],
      ['Real Mixed Fruit Juice', '1 L x 2', '₹220', '₹198'],
      ['Cadbury Dairy Milk Silk', '150 g x 2', '₹170', '₹160'],
      ['Fresh Paneer', '200 g x 1', '₹90', '₹90'],
      ['Tomato (Local)', '1 kg x 1', '₹43', '₹43'],
      ["Lay's Magic Masala", '90 g x 2', '₹80', '₹80'],
    ],
  },
  {
    id: '4410002', cart: '9100002', total: '₹610', date: '11 Dec, 7:42 pm', arrived: 'Arrived at 7:51 pm',
    placed: "placed on Fri, 11 Dec'26, 7:42 PM", ref: 'ORD4410002', mrp: '₹623', discount: '-₹27', itemTotal: '₹596',
    names: ['Amul Taaza Toned Milk', 'Farm Fresh Brown Eggs', 'Aashirvaad Atta'],
    lines: [
      ['Amul Taaza Toned Milk', '500 ml x 2', '₹58', '₹58'],
      ['Farm Fresh Brown Eggs', '6 pcs x 1', '₹84', '₹84'],
      ['Aashirvaad Whole Wheat Atta', '5 kg x 1', '₹289', '₹262'],
      ['Nandini Curd', '1 kg x 1', '₹98', '₹98'],
      ['Robusta Bananas', '12 pcs x 1', '₹94', '₹94'],
    ],
  },
]

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Orders (demo stand-in)</title></head>
<body style="margin:0;font-family:system-ui;background:#f4f6f1;color:#1f2a1f">
<div style="background:#e8eaed;border-bottom:1px solid #c9ccd1;padding:9px 16px;display:flex;align-items:center;gap:12px;font-size:14px">
  <span style="color:#5f6368;font-size:12px;letter-spacing:.04em">BOOKMARKS BAR</span>
  <a id="sync-bookmark" href="#" style="display:inline-flex;gap:6px;align-items:center;background:#fff;border:1px solid #c9ccd1;border-radius:6px;padding:5px 12px;color:#202124;text-decoration:none;font-weight:600">★ Sync Blinkit</a>
</div>
<div style="max-width:760px;margin:36px auto;padding:0 20px">
  <span style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8a6100;background:#fff3cd;padding:5px 10px;border-radius:6px">Demo stand-in for blinkit.com</span>
  <h1 style="margin:16px 0 4px">Your orders</h1>
  <p style="color:#555;margin:0 0 22px">Logged in as a demo shopper. This page only stands in for the real site while the demo is recorded.</p>
  ${ORDERS.map(o => `<div style="background:#fff;border:1px solid #dde3d6;border-radius:14px;padding:16px 20px;margin-bottom:12px;display:flex;justify-content:space-between">
    <div><div style="font-weight:600">${o.names.join(', ')}</div><div style="color:#666;font-size:14px;margin-top:4px">${o.date} · Delivered</div></div>
    <div style="font-weight:700">${o.total}</div></div>`).join('')}
</div></body></html>`

export async function mockBlinkit(ctx) {
  await ctx.route('https://blinkit.com/**', route => {
    const url = new URL(route.request().url())
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname === '/v1/layout/order_history') return json({ response: { snippets: ORDERS.map(card), pagination: { next_url: null } } })
    const m = /^\/v1\/layout\/order_details\/(\d+)$/.exec(url.pathname)
    if (m) { const o = ORDERS.find(x => x.id === m[1]); return o ? json(detail(o)) : route.fulfill({ status: 404, body: '{}' }) }
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE })
  })
}

// The state the real site keeps in the page: a Redux store with the shopper's token (a fake one)
export const BLINKIT_PAGE_STATE = () => {
  window.__reduxStore__ = { getState: () => ({ data: { auth: { accessToken: 'demo-token' }, location: { coords: { lat: 12.97, lon: 77.59 } } } }) }
}
