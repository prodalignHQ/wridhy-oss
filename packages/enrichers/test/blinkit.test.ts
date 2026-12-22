import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blinkitProvider, combineOrders, isBrowserProvider, listEnrichmentProviders, matchOrders } from '../src/index.js'
import { BLINKIT_BROWSER_SCRIPT } from '../src/providers/blinkit.browser-script.js'

// Everything below is made up: the layout of Blinkit's responses, with invented items, ids and amounts.

const text = (t: string) => ({ text: t })

/** An order-history card, in the shape of the order-history response */
function card(o: { orderId: string; cartId: string; status?: string; total?: string; date: string; names?: string[]; more?: number }) {
  const thumbs: unknown[] = (o.names ?? []).map((n) => ({ widget_type: 'image_text_tag_snippet', data: { image: { url: 'x', accessibility_text: text(n) } } }))
  if (o.more) thumbs.push({ widget_type: 'image_text_tag_snippet', data: { center_text: text(`+${o.more}`) } })
  return {
    widget_type: 'order_history_container_vr',
    data: {
      identity: { id: `order_${o.orderId}_${o.cartId}` },
      items: [
        {
          widget_type: 'image_text_vr_type_header',
          data: {
            title: text('Arrived in 9 minutes'),
            ...(o.total ? { left_underlined_subtitle: text(o.total) } : {}),
            subtitle: text(o.date),
          },
        },
        { widget_type: 'horizontal_list', data: { horizontal_item_list: thumbs } },
      ],
    },
    tracking: {
      common_attributes: {
        order_id: o.orderId,
        order_status: o.status ?? 'DELIVERED',
        deeplink: `grofers://widgetized/order_details_v2?cart_id=${o.cartId}&order_id=${o.orderId}`,
      },
    },
  }
}

const line = (name: string, pack: string, mrp: string, billed: string) => ({
  widget_type: 'z_v3_image_text_snippet_type_30',
  data: { title: text(name), subtitle1: text(pack), subtitle2: text(' '), subtitle3: text(`~~<regular-200|{grey-600|${mrp}}>~~ ${billed}`) },
})
const bill = (left: string, right: string) => ({ widget_type: 'cart_bill_item', data: { left_header: text(left), right_header: text(right) } })
const info = (title: string, extra: Record<string, unknown> = {}) => ({ widget_type: 'v2_restaurant_card_vr_type_4', data: { title: text(title), ...extra } })

/** An order-details response */
function details() {
  return {
    response: {
      snippets: [
        info('Order summary', { subtitle1: text('Arrived at 9:07 pm') }),
        { widget_type: 'v2_image_text_snippet_type_30', data: { title: text('3 items in this order') } },
        line('Test Milk', '450 ml x 2', '₹60', '₹54'),
        line('Test Rice Combo', '2 x 500 g x 1', '₹200', '₹180'),
        { widget_type: 'z_v3_image_text_snippet_type_30', data: { title: text('Test  Eggs'), subtitle1: text('6 pcs x 1'), subtitle3: text('₹70') } },
        bill('MRP', '₹330'),
        bill('Product discount', '-₹26'),
        bill('Item total', '₹304'),
        bill('Handling charge', '+₹14'),
        bill('Delivery charges', 'FREE'),
        bill('Bill total', '₹318'),
        info('Order id'),
        { widget_type: 'v2_restaurant_card_vr_type_4', data: { button: text('ORD00000000001 ') } },
        info('Payment', { subtitle2: text('Paid via Card (XXXX XXXX 0000)') }),
        info('Deliver to', { subtitle2: text('1 Test Street, Test City') }),
        info('Order placed', { subtitle2: text("placed on Sun, 20 Dec'26, 8:55 PM") }),
      ],
    },
  }
}

const record = (body: unknown) => ({ id: '111', occurredAt: new Date('2026-12-20T15:25:00Z'), body })

test('blinkit is a registered browser provider in the groceries category', () => {
  assert.ok(isBrowserProvider(blinkitProvider))
  const info = listEnrichmentProviders().find((p) => p.id === 'blinkit')
  assert.equal(info?.category, 'groceries')
  assert.equal(info?.source.type, 'browser')
  assert.equal(info?.source.type === 'browser' && info.source.origin, 'https://blinkit.com')
})

test('an order with its details: every item, the bill, the payment and the exact time', async () => {
  const body = { orderId: '111', cartId: '999', status: 'DELIVERED', card: card({ orderId: '111', cartId: '999', total: '₹318', date: '20 Dec, 8:55 pm', names: ['Test Milk'] }), detail: details() }
  const order = await blinkitProvider.parse(record(body))
  assert.ok(order)
  assert.equal(order.externalOrderId, '111')
  assert.equal(order.totalPaid, 318)
  assert.deepEqual(order.items, [
    { name: 'Test Milk', quantity: 2, amount: 54 },
    { name: 'Test Rice Combo', quantity: 1, amount: 180 },
    { name: 'Test Eggs', quantity: 1, amount: 70 },
  ])
  assert.deepEqual(order.charges, [
    { label: 'Handling charge', amount: 14, kind: 'fee' },
    { label: 'Delivery charges', amount: 0, kind: 'fee' },
  ])
  // Items and charges add up to what was paid: the product discount is already in the item amounts
  const sum = order.items.reduce((s, i) => s + (i.amount ?? 0), 0) + order.charges.reduce((s, c) => s + c.amount, 0)
  assert.equal(sum, order.totalPaid)
  assert.deepEqual(order.payments, [{ method: 'Card (XXXX XXXX 0000)', amount: 318 }])
  assert.equal(order.orderedAt.toISOString(), '2026-12-20T15:25:00.000Z') // 8:55 PM India time
  assert.equal(order.vendorAddress, null) // "Deliver to" is the customer's, not the store's
  assert.deepEqual(order.details, [
    { label: 'Order ref', value: 'ORD00000000001' },
    { label: 'Delivery', value: 'Arrived at 9:07 pm' },
    { label: 'Savings', value: '₹26' },
    { label: 'Cart', value: '999' },
  ])
})

test('without the details, falls back to the thumbnails on the history card', async () => {
  const body = {
    orderId: '111', cartId: '999', status: 'DELIVERED', detail: null,
    card: card({ orderId: '111', cartId: '999', total: '₹1,447', date: '20 Dec, 8:55 pm', names: ['Test A', 'Test B'], more: 8 }),
  }
  const order = await blinkitProvider.parse(record(body))
  assert.ok(order)
  assert.equal(order.totalPaid, 1447)
  assert.deepEqual(order.items, [
    { name: 'Test A', quantity: 1, amount: null },
    { name: 'Test B', quantity: 1, amount: null },
  ])
  assert.deepEqual(order.details, [
    { label: 'More items', value: '8 more not listed' },
    { label: 'Cart', value: '999' },
  ])
  assert.equal(order.orderedAt.toISOString(), '2026-12-20T15:25:00.000Z') // the record's own time
})

test('skips what is not a delivered order', async () => {
  const c = card({ orderId: '111', cartId: '999', total: '₹100', date: '20 Dec, 8:55 pm', names: ['Test A'] })
  assert.equal(await blinkitProvider.parse(record({ orderId: '111', cartId: '999', status: 'CANCELLED', card: c, detail: null })), null)
  // A return has no total and no items
  assert.equal(
    await blinkitProvider.parse(record({ orderId: '112', cartId: '999', status: 'DELIVERED', detail: null, card: card({ orderId: '112', cartId: '999', date: '07 Dec, 8:41 am' }) })),
    null
  )
  assert.equal(await blinkitProvider.parse(record(null)), null)
  assert.equal(await blinkitProvider.parse(record('nope')), null)
  assert.equal(await blinkitProvider.parse(record({ status: 'DELIVERED' })), null)
})

test('two orders in one cart are two separate orders, each matching its own bank debit', async () => {
  const mk = (orderId: string, total: string) =>
    blinkitProvider.parse(record({ orderId, cartId: '999', status: 'DELIVERED', detail: null, card: card({ orderId, cartId: '999', total, date: '20 Dec, 8:55 pm', names: ['Test A'] }) }))
  const a = await mk('201', '₹544')
  const b = await mk('202', '₹1,447')
  assert.ok(a && b)
  const day = new Date('2026-12-20T15:25:00Z')
  const { matches } = matchOrders(
    [a, b],
    [
      { id: 't1', date: day, amount: 1447, type: 'debit', description: 'UPI-BLINKIT-blinkit@bank', merchant: null },
      { id: 't2', date: day, amount: 544, type: 'debit', description: 'UPI-BLINKIT-blinkit@bank', merchant: null },
    ],
    [blinkitProvider]
  )
  assert.equal(matches.length, 2)
  assert.equal(matches.find((m) => m.order === a)?.transactionId, 't2')
  assert.equal(matches.find((m) => m.order === b)?.transactionId, 't1')
})

/** A one-line order in a cart, with a bill of `total` */
function halfOrder(orderId: string, name: string, total: number, ref: string) {
  const detail = {
    response: {
      snippets: [
        info('Order summary', { subtitle1: text('Arrived at 3:41 pm') }),
        line(name, '1 kg x 1', `₹${total + 10}`, `₹${total}`),
        bill('Item total', `₹${total}`),
        bill('Delivery charges', 'FREE'),
        bill('Bill total', `₹${total}`),
        info('Order id'),
        { widget_type: 'v2_restaurant_card_vr_type_4', data: { button: text(ref) } },
        info('Payment', { subtitle2: text('Paid via Card (XXXX XXXX 0000)') }),
        info('Order placed', { subtitle2: text("placed on Thu, 19 Nov'26, 3:27 PM") }),
      ],
    },
  }
  return blinkitProvider.parse(record({ orderId, cartId: '555', status: 'DELIVERED', card: {}, detail }))
}

test('orders of one cart share a payment group, so they can be matched as one payment', async () => {
  const a = await halfOrder('301', 'Test Chicken', 513, 'ORD0000000A')
  const b = await halfOrder('302', 'Test Veg', 706, 'ORD0000000B')
  assert.ok(a && b)
  assert.equal(a.paymentGroup, '555')
  assert.equal(b.paymentGroup, '555')

  // One debit of 1219 matches neither half alone ...
  const day = new Date('2026-11-19T10:00:00Z')
  const debit = { id: 't1', date: day, amount: 1219, type: 'debit' as const, description: 'UPI-BLINKIT-blinkit@bank', merchant: null }
  assert.equal(matchOrders([a, b], [debit], [blinkitProvider]).matches.length, 0)

  // ... but the two together, as one order, match it
  const both = combineOrders([b, a]) // the order given does not matter
  assert.equal(both.externalOrderId, '301+302')
  assert.equal(both.totalPaid, 1219)
  assert.deepEqual(both.items.map((i) => i.name), ['Test Chicken', 'Test Veg'])
  assert.deepEqual(both.payments, [{ method: 'Card (XXXX XXXX 0000)', amount: 1219 }])
  assert.equal(both.orderedAt.toISOString(), a.orderedAt.toISOString())
  const { matches } = matchOrders([both], [debit], [blinkitProvider])
  assert.equal(matches.length, 1)
  assert.equal(matches[0]!.confidence, 'high')
  // Each part keeps its own reference
  assert.deepEqual(
    both.details?.filter((d) => d.label.startsWith('Order ref')),
    [{ label: 'Order ref (order 1)', value: 'ORD0000000A' }, { label: 'Order ref (order 2)', value: 'ORD0000000B' }]
  )
  assert.deepEqual(both.details?.find((d) => d.label === 'Orders in this payment'), { label: 'Orders in this payment', value: '2' })
  assert.throws(() => combineOrders([a]), /at least two/)
})

test('recognises Blinkit narrations, and only those', () => {
  assert.ok(blinkitProvider.matchesTransaction('UPI-BLINKIT-blinkit@hdfcbank-123'))
  assert.ok(blinkitProvider.matchesTransaction('BLINK COMMERCE PRIVATE LIMITED GURGAON'))
  assert.ok(!blinkitProvider.matchesTransaction('UPI-SWIGGY-swiggy@icici'))
})

// ─── The script that runs on blinkit.com ─────────────────────────────────────

type Call = { url: string; headers: Record<string, string> }

/** Runs the browser script against a fake page and fake Blinkit endpoints. */
async function runScript(opts: {
  pages: unknown[][] // cards per history page
  status?: (url: string) => number
  loggedIn?: boolean
  from: string
  to: string
  now?: string
  skip?: string[]
}) {
  const calls: Call[] = []
  const realFetch = globalThis.fetch
  const realNow = Date.now
  const realSetTimeout = globalThis.setTimeout
  // The script pauses between requests to be gentle on Blinkit; a test need not wait
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as unknown as typeof setTimeout
  if (opts.now) Date.now = () => new Date(opts.now!).getTime()
  const win = {
    __reduxStore__: { getState: () => ({ data: { auth: { accessToken: opts.loggedIn === false ? '' : 'v2::test-token' }, location: { coords: { lat: 1.5, lon: 2.5 } } } }) },
    crypto: { randomUUID: () => 'uuid-test' },
  }
  const store: Record<string, string> = { authKey: 'test-auth-key', deviceId: 'test-device' }
  const g = globalThis as unknown as Record<string, unknown>
  const saved = { window: g['window'], localStorage: g['localStorage'] }
  g['window'] = win
  g['localStorage'] = { getItem: (k: string) => store[k] ?? null }
  globalThis.fetch = (async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, headers: init.headers })
    const status = opts.status?.(url) ?? 200
    let body: unknown = {}
    if (url.startsWith('/v1/layout/order_history')) {
      const idx = url.includes('page_index=') ? Number(/page_index=(\d+)/.exec(url)![1]) + 1 : 0
      body = {
        is_success: true,
        response: {
          snippets: opts.pages[idx] ?? [],
          pagination: idx + 1 < opts.pages.length ? { next_url: `/v1/layout/order_history?cursor=c&page_index=${idx}` } : {},
        },
      }
    } else if (url.startsWith('/v1/layout/order_details/')) body = details()
    return { status, ok: status >= 200 && status < 300, json: async () => body } as unknown as Response
  }) as typeof fetch
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (...a: string[]) => (args: unknown) => Promise<{ records: { id: string; occurredAt: string; body: Record<string, unknown> }[]; notice: string | null; skipped: number }>
    const run = new AsyncFunction('args', BLINKIT_BROWSER_SCRIPT)
    const progress: string[] = []
    const { records, notice, skipped } = await run({ from: opts.from, to: opts.to, skip: opts.skip, progress: (t: string) => progress.push(t) })
    return { records, notice, skipped, calls, progress }
  } finally {
    globalThis.fetch = realFetch
    globalThis.setTimeout = realSetTimeout
    Date.now = realNow
    g['window'] = saved.window
    g['localStorage'] = saved.localStorage
  }
}

const c = (orderId: string, cartId: string, date: string, extra: { status?: string } = {}) =>
  card({ orderId, cartId, total: '₹100', date, names: ['Test A'], ...extra })

test('script: reads the history, fetches each delivered order, and stops at the start date', async () => {
  const { records, calls } = await runScript({
    from: '2026-12-15',
    to: '2026-12-31',
    now: '2026-12-22T06:00:00Z',
    pages: [
      [c('1', '10', '21 Dec, 10:22 pm'), c('2', '10', '20 Dec, 8:56 pm')],
      [c('3', '11', '16 Dec, 1:25 pm'), c('4', '12', '10 Dec, 6:13 pm')], // older than `from`: stops here
      [c('5', '13', '09 Dec, 9:52 am')], // never requested
    ],
  })
  assert.deepEqual(records.map((r) => r.id), ['1', '2', '3'])
  assert.equal(records[0]!.occurredAt, '2026-12-21T16:52:00.000Z') // 10:22 pm India time
  assert.equal((records[0]!.body['detail'] as unknown) !== null, true)
  assert.equal(records[0]!.body['cartId'], '10')
  const urls = calls.map((x) => x.url)
  assert.ok(urls.includes('/v1/layout/order_details/1?cart_id=10'))
  assert.ok(!urls.some((u) => u.includes('page_index=1'))) // the third page was not requested
  // Sends the page's own session, as the site does
  const h = calls[0]!.headers
  assert.equal(h['access_token'], 'v2::test-token')
  assert.equal(h['auth_key'], 'test-auth-key')
  assert.equal(h['device_id'], 'test-device')
  assert.equal(h['lat'], '1.5')
})

test('script: the year comes from the order of the list, across New Year', async () => {
  const { records } = await runScript({
    from: '2025-12-01',
    to: '2026-01-31',
    now: '2026-01-03T06:00:00Z',
    pages: [[c('1', '10', '02 Jan, 9:00 am'), c('2', '10', '31 Dec, 9:00 am'), c('3', '10', '30 Dec, 9:00 am')]],
  })
  assert.deepEqual(records.map((r) => r.occurredAt.slice(0, 10)), ['2026-01-02', '2025-12-31', '2025-12-30'])
})

test('script: skips orders after `to`, and does not fetch details of returns', async () => {
  const { records, calls } = await runScript({
    from: '2026-12-01',
    to: '2026-12-20',
    now: '2026-12-22T06:00:00Z',
    pages: [[c('1', '10', '21 Dec, 10:22 pm'), c('2', '10', '20 Dec, 8:56 pm', { status: 'RETURNED' }), c('3', '10', '19 Dec, 8:56 pm')]],
  })
  assert.deepEqual(records.map((r) => r.id), ['2', '3'])
  assert.equal(records[0]!.body['detail'], null)
  assert.ok(!calls.some((x) => x.url.includes('order_details/2')))
})

test('script: tells the user when they are logged out, and never sends a request', async () => {
  await assert.rejects(runScript({ from: '2026-12-01', to: '2026-12-20', loggedIn: false, pages: [] }), /not logged in/)
  await assert.rejects(
    runScript({ from: '2026-12-01', to: '2026-12-20', pages: [[]], status: () => 401 }),
    /logged out/
  )
})

test('script: a failing details call keeps the order, from its history card', async () => {
  const { records } = await runScript({
    from: '2026-12-01',
    to: '2026-12-31',
    now: '2026-12-22T06:00:00Z',
    pages: [[c('1', '10', '21 Dec, 10:22 pm')]],
    status: (url) => (url.includes('order_details') ? 500 : 200),
  })
  assert.equal(records.length, 1)
  assert.equal(records[0]!.body['detail'], null)
})

test('script: reads up to 60 pages, and says so when that is not enough to reach the start date', async () => {
  // 80 pages of one order each, all recent: the start date is never reached
  const pages = Array.from({ length: 80 }, (_, i) => [c(String(1000 + i), String(i), '21 Dec, 10:22 pm')])
  const { records, notice, calls } = await runScript({ from: '2026-01-01', to: '2026-12-31', now: '2026-12-22T06:00:00Z', pages })
  assert.equal(calls.filter((x) => x.url.startsWith('/v1/layout/order_history')).length, 60)
  assert.equal(records.length, 60) // what was read is still returned
  assert.ok(notice && /60-page limit/.test(notice) && /2026-01-01/.test(notice), notice ?? 'no notice')
})

test('script: no notice when the start date is reached, or the history simply ends', async () => {
  const reached = await runScript({
    from: '2026-12-15', to: '2026-12-31', now: '2026-12-22T06:00:00Z',
    pages: [[c('1', '10', '21 Dec, 10:22 pm'), c('2', '10', '10 Dec, 6:13 pm')], [c('3', '10', '09 Dec, 9:52 am')]],
  })
  assert.equal(reached.notice, null)
  const ends = await runScript({ from: '2020-01-01', to: '2026-12-31', now: '2026-12-22T06:00:00Z', pages: [[c('1', '10', '21 Dec, 10:22 pm')]] })
  assert.equal(ends.notice, null)
  assert.equal(ends.records.length, 1)
})

test('script: leaves out orders Wridhy already has, with no detail call for them', async () => {
  const pages = [[c('1', '10', '21 Dec, 10:22 pm'), c('2', '11', '20 Dec, 8:56 pm'), c('3', '12', '19 Dec, 8:56 pm')]]
  const { records, skipped, calls } = await runScript({ from: '2026-12-01', to: '2026-12-31', now: '2026-12-22T06:00:00Z', pages, skip: ['1', '3'] })
  assert.deepEqual(records.map((r) => r.id), ['2'])
  assert.equal(skipped, 2)
  const details = calls.filter((x) => x.url.includes('order_details')).map((x) => x.url)
  assert.deepEqual(details, ['/v1/layout/order_details/2?cart_id=11'])
  // Nothing skipped when nothing is known
  assert.equal((await runScript({ from: '2026-12-01', to: '2026-12-31', now: '2026-12-22T06:00:00Z', pages })).records.length, 3)
})
