/**
 * The code the "Sync Blinkit" bookmark runs on blinkit.com, as the body of an async function.
 *
 * It is a string, not a function, because it is shipped to the user's browser and run there:
 * a compiled function's `toString()` is not reliable. It is plain ES2019 JavaScript. Keep it free of
 * backticks and `${` (comments included), so it stays a valid template literal here.
 *
 * It runs with the visitor's own Blinkit session (the page's own token and cookies), reads the
 * order history the way the site's Order History screen does, and returns raw records. All reading
 * of those records happens on the server in `blinkit.provider.ts`, where it is tested.
 *
 * Arguments: `{ from, to, progress, skip }` (see BrowserSource.script). Result: `{ records: [{ id, occurredAt, body }], notice, skipped }`,
 * where `notice` says so when the page limit stopped the reading before the start date (otherwise null),
 * and `skipped` counts the orders left out because Wridhy already has them.
 *
 * In short, it does five things:
 *   1. Takes the login the Blinkit page already holds (nothing is asked of the user).
 *   2. Reads the order LIST, newest first, page after page, until it passes the start date.
 *   3. Keeps the orders dated between the start and end date.
 *   4. For each delivered one, asks Blinkit for its DETAIL (every item, the bill, the payment).
 *   5. Returns one record per order, plus a notice if it ran out of pages before the start date.
 */
export const BLINKIT_BROWSER_SCRIPT = String.raw`
// ── Settings ────────────────────────────────────────────────────────────────────────────────
// At most this many list pages (10 orders each) are read: 60 pages is about 600 orders.
var MAX_PAGES = 60
// Wait between requests, so Blinkit is not hit in a burst.
var PAUSE_MS = 250
// Blinkit shows times in India time, which has no daylight saving.
var IST = '+05:30'
var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

// ── 1. Use the login the Blinkit page already has ───────────────────────────────────────────
// The site keeps its state in a Redux store that it exposes as window.__reduxStore__. The access
// token of the logged-in user is in it. If there is none, the user is not logged in: stop with a
// message they can act on (it is shown in the Wridhy window).
var store = window.__reduxStore__
var state = store && typeof store.getState === 'function' ? store.getState() : null
var data = (state && state.data) || {}
var accessToken = data.auth && data.auth.accessToken
if (!accessToken) throw new Error('You are not logged in to Blinkit in this tab. Log in, then click the bookmark again.')

// The headers Blinkit's own pages send with every call. The token comes from the store above,
// authKey and deviceId from the page's localStorage, the delivery location from the store.
// The rest are fixed values the site sends itself.
var coords = (data.location && data.location.coords) || {}
var headers = {
  'Content-Type': 'application/json',
  access_token: accessToken,
  auth_key: localStorage.getItem('authKey') || '',
  device_id: localStorage.getItem('deviceId') || '',
  session_uuid: (window.crypto && window.crypto.randomUUID && window.crypto.randomUUID()) || String(Date.now()),
  app_client: 'consumer_web',
  app_version: '1010101011',
  web_app_version: '1008011000',
  rn_bundle_version: '1009003012',
  platform: 'mobile_web',
  lat: String(coords.lat == null ? '' : coords.lat),
  lon: String(coords.lon == null ? '' : coords.lon)
}

// ── Small helpers ───────────────────────────────────────────────────────────────────────────
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms) }) }
function pad(n) { return (n < 10 ? '0' : '') + n }

// Calls a Blinkit endpoint exactly like the site does (a POST with no body, same-origin, so the
// browser also attaches its own cookies). 401 or 403 means Blinkit logged the user out; any other
// failure is reported with its status only, never with the URL or a header.
async function post(url) {
  var res = await fetch(url, { method: 'POST', headers: headers, credentials: 'include' })
  if (res.status === 401 || res.status === 403) throw new Error('Blinkit says you are logged out. Log in again, then click the bookmark.')
  if (!res.ok) throw new Error('Blinkit answered ' + res.status)
  return res.json()
}

// Blinkit's screens come as nested JSON (server-driven UI). This returns the first text found
// under the given key anywhere inside a node, e.g. firstText(card, 'subtitle') gives the date line.
function firstText(node, key) {
  var found = null
  ;(function walk(n) {
    if (found !== null || !n || typeof n !== 'object') return
    if (Array.isArray(n)) { n.forEach(walk); return }
    if (n[key] && typeof n[key].text === 'string') { found = n[key].text; return }
    Object.keys(n).forEach(function (k) { walk(n[k]) })
  })(node)
  return found
}

// An order card shows "21 Dec, 10:22 pm": no year. The list is newest first, so each date can only
// be at or before the one above it. "ceiling" is the previous (newer) date: if the date, read in
// the same year, would come out later than that, it must belong to the year before.
// (That is how a list running from 02 Jan back to 31 Dec crosses New Year correctly.)
function parseCardDate(text, ceiling) {
  var m = /(\d{1,2})\s+([A-Za-z]{3})[a-z]*,?\s+(\d{1,2}):(\d{2})\s*([ap]m)/i.exec(text || '')
  if (!m) return null
  var hour = Number(m[3]) % 12 + (m[5].toLowerCase() === 'pm' ? 12 : 0)
  var month = MONTHS[m[2].toLowerCase()]
  if (!month) return null
  var year = new Date(ceiling).getUTCFullYear()
  function build(y) { return new Date(y + '-' + pad(month) + '-' + pad(Number(m[1])) + 'T' + pad(hour) + ':' + m[4] + ':00' + IST) }
  var d = build(year)
  if (d.getTime() > ceiling + 86400000) d = build(year - 1)
  return d
}

// Orders Wridhy already has attached to a transaction (their ids, sent by the Wridhy window). They are
// not read again: no detail call and nothing sent back. The list pages are still walked to find
// the orders that are new.
var skipIds = {}
;(args.skip || []).forEach(function (id) { skipIds[String(id)] = true })
var skipped = 0

// The range the user asked for, from the first moment of the start day to the last of the end day.
var fromMs = new Date(args.from + 'T00:00:00' + IST).getTime()
var toMs = new Date(args.to + 'T23:59:59' + IST).getTime()

// ── 2 and 3. Read the order list, newest first, and keep what falls in the range ────────────
// There is no way to ask Blinkit for "orders from X to Y": the list only goes newest to oldest, 10
// a page, each page giving the address of the next. So orders newer than the end date are read
// and skipped, the ones in range are kept, and reading stops at the first page that reaches an
// order older than the start date.
var cards = []
var ceiling = Date.now()
var url = '/v1/layout/order_history'
var reachedStart = false
for (var page = 0; page < MAX_PAGES && url; page++) {
  args.progress('Reading your order list (page ' + (page + 1) + ')')
  var json = await post(url)
  var snippets = (json.response && json.response.snippets) || []
  var older = 0
  var seen = 0
  snippets.filter(function (s) { return s.widget_type === 'order_history_container_vr' }).forEach(function (s) {
    seen++
    // Each card carries the order id, its status and a link that holds the cart id.
    var attrs = (s.data && s.data.tracking && s.data.tracking.common_attributes) || (s.tracking && s.tracking.common_attributes) || {}
    var when = parseCardDate(firstText(s, 'subtitle'), ceiling)
    if (!when) return
    ceiling = when.getTime()
    if (when.getTime() < fromMs) { older++; return }  // before the start date: not wanted
    if (when.getTime() > toMs) return                 // after the end date: skip, keep reading
    if (skipIds[String(attrs.order_id)]) { skipped++; return }  // already synced: leave it out
    var deeplink = String(attrs.deeplink || '')
    var cart = /[?&]cart_id=(\d+)/.exec(deeplink)
    cards.push({ orderId: attrs.order_id, cartId: cart ? cart[1] : null, status: attrs.order_status, when: when, card: s })
  })
  // The address of the next page. Stop when there is none, when a page held no orders, or when this
  // page reached orders older than the start date (everything after it is older still).
  url = json.response && json.response.pagination && json.response.pagination.next_url
  if (seen === 0 || older > 0) { url = null; reachedStart = true }
  if (url) await sleep(PAUSE_MS)
}

// If the loop ended only because the page limit was hit, with more history left and the start date
// not reached, part of the range was never read. Say so (the Wridhy window shows it), with the date
// reading got back to, rather than return a result that looks complete.
var notice = null
if (url && !reachedStart) {
  var oldest = new Date(ceiling + 330 * 60000).toISOString().slice(0, 10)
  notice = 'Blinkit lists orders newest first, and reading stopped at the ' + MAX_PAGES + '-page limit (about ' + MAX_PAGES * 10 + ' orders), at ' + oldest +
    ', which is after your start date ' + args.from + '. Orders before ' + oldest + ' were not read: pick a start date on or after ' + oldest + ' and sync again.'
}

// ── 4 and 5. Fetch each order's details, and return the records ─────────────────────────────
// The list card only shows the total and the first few item names. The order DETAIL has every item,
// its quantity and price, the bill (fees, discount) and how it was paid, so it is fetched for each
// delivered order, one at a time. If a detail call fails the order is still returned, from its card
// alone (the server then shows what the card has). Returns and cancellations get no detail call.
// A "logged out" error is the exception: it stops everything, as every later call would fail too.
var records = []
for (var i = 0; i < cards.length; i++) {
  var c = cards[i]
  args.progress('Reading order ' + (i + 1) + ' of ' + cards.length)
  var detail = null
  if (c.status === 'DELIVERED' && c.orderId && c.cartId) {
    try {
      detail = await post('/v1/layout/order_details/' + c.orderId + '?cart_id=' + c.cartId)
    } catch (e) {
      if (/logged out/.test(String(e && e.message))) throw e
      detail = null
    }
    await sleep(PAUSE_MS)
  }
  // The raw card and detail are sent as they are. All interpretation happens on the server, in the
  // provider's parse(), where it can be tested and fixed without changing this bookmark.
  records.push({
    id: String(c.orderId),
    occurredAt: c.when.toISOString(),
    body: { orderId: String(c.orderId), cartId: c.cartId, status: c.status, card: c.card, detail: detail }
  })
}
return { records: records, notice: notice, skipped: skipped }
`
