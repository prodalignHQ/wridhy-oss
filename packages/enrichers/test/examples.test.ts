import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEml } from '../src/dev/index.js'
import { exampleFuelProvider } from '../examples/fuel-station.provider.js'
import { exampleFuelApiProvider } from '../examples/fuel-api.provider.js'
import { CredentialsRejectedError, isApiProvider, isEmailProvider } from '../src/index.js'
import { matchOrders, getEnrichmentProvider, listEnrichmentCategories, ENRICHMENT_CATEGORIES } from '../src/index.js'
import { listEnrichmentProviders } from '../src/index.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => fs.readFileSync(path.join(here, '../examples/fixtures', name))

// The guide quotes this provider, so it has to keep working

test('example provider reads the sample receipt', async () => {
  const email = parseEml(fixture('example-fuel-receipt.eml'))
  assert.equal(email.from, 'Example Fuel Co <receipts@examplefuel.test>')
  const order = await exampleFuelProvider.parse(email)
  assert.ok(order)
  assert.equal(order.externalOrderId, 'EF-20261105-00421')
  assert.equal(order.totalPaid, 1925)
  assert.deepEqual(order.items, [{ name: 'Petrol (Premium)', quantity: 1, amount: 1924.89 }])
  assert.deepEqual(order.charges, [{ label: 'GST', amount: 0.11, kind: 'tax' }])
  assert.deepEqual(order.details, [
    { label: 'Vehicle', value: 'KA01AB1234' },
    { label: 'Quantity', value: '18.42 L' },
    { label: 'Rate', value: '₹104.50 / L' },
  ])
  assert.deepEqual(order.payments, [{ method: 'UPI', amount: 1925 }])
})

test('example provider skips an email that is not a receipt', async () => {
  const email = { ...parseEml(fixture('example-fuel-receipt.eml')), html: '<p>Win a free tank!</p>' }
  assert.equal(await exampleFuelProvider.parse(email), null)
})

test('a provider can narrow the matching window for its own orders', async () => {
  const order = await exampleFuelProvider.parse(parseEml(fixture('example-fuel-receipt.eml')))
  assert.ok(order)
  const txn = (id: string, day: number) => ({
    id,
    date: new Date(2026, 10, day),
    amount: 1925,
    type: 'debit' as const,
    description: 'UPI-EXAMPLE FUEL CO-123',
  })
  // Posted 3 days later: inside the default window, outside this provider's (daysAfter: 1)
  assert.equal(matchOrders([order], [txn('late', 8)], [exampleFuelProvider]).matches.length, 0)
  assert.equal(matchOrders([order], [txn('same-day', 5)], [exampleFuelProvider]).matches.length, 1)
})

// API source: the same vendor, read from its API instead of email

const apiFixture = () => JSON.parse(fixture('example-fuel-api-receipt.json').toString('utf8')) as { receiptId: string }

test('api example provider reads a receipt record', async () => {
  const body = apiFixture()
  const order = await exampleFuelApiProvider.parse({ id: body.receiptId, occurredAt: new Date(), body })
  assert.ok(order)
  assert.equal(order.externalOrderId, 'EF-20261105-00421')
  assert.equal(order.totalPaid, 1925)
  assert.equal(order.orderedAt.toISOString(), '2026-11-05T09:12:44.000Z')
  assert.deepEqual(order.items, [{ name: 'Petrol (Premium)', quantity: 1, amount: 1924.89 }])
  assert.deepEqual(order.payments, [{ method: 'UPI', amount: 1925 }])
  assert.equal(order.sourceMessageId, 'EF-20261105-00421')
})

test('api example provider skips records that are not receipts', async () => {
  for (const body of [null, 'oops', {}, { receiptId: 'x' }]) {
    assert.equal(await exampleFuelApiProvider.parse({ id: 'x', occurredAt: new Date(), body }), null)
  }
})

test('api source pages through the API with the stored key and reports a refused key', async () => {
  const calls: Array<{ url: string; auth: string | undefined }> = []
  const pages = [
    { receipts: [{ receiptId: 'A', issuedAt: '2026-11-01T00:00:00Z' }], nextPage: 2 },
    { receipts: [{ receiptId: 'B', issuedAt: '2026-11-02T00:00:00Z' }, { issuedAt: 'no id' }], nextPage: null },
  ]
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: (init?.headers as Record<string, string>)['Authorization'] })
    return new Response(JSON.stringify(pages[calls.length - 1]), { status: 200 })
  }) as unknown as typeof fetch
  const ctx = { credentials: { apiKey: 'k-123' }, from: new Date('2026-11-01'), to: new Date('2026-11-30'), fetch: fakeFetch }

  const records = await exampleFuelApiProvider.source.fetch(ctx)
  assert.deepEqual(records.map((r) => r.id), ['A', 'B'])
  assert.deepEqual(calls.map((c) => c.auth), ['Bearer k-123', 'Bearer k-123'])
  assert.match(calls[1]!.url, /from=2026-11-01&to=2026-11-30&page=2$/)

  const refused = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch
  await assert.rejects(exampleFuelApiProvider.source.fetch({ ...ctx, fetch: refused }), CredentialsRejectedError)
})

test('providers tell their source apart', () => {
  assert.ok(isEmailProvider(exampleFuelProvider) && !isApiProvider(exampleFuelProvider))
  assert.ok(isApiProvider(exampleFuelApiProvider) && !isEmailProvider(exampleFuelApiProvider))
})

// Registry rules the guide promises

test('every registered provider points at a registered category', () => {
  const ids = new Set(ENRICHMENT_CATEGORIES.map((c) => c.id))
  for (const p of listEnrichmentProviders()) assert.ok(ids.has(p.category), `${p.id} -> ${p.category}`)
})

test('only categories with a provider are listed for menus', () => {
  const listed = listEnrichmentCategories().map((c) => c.id)
  assert.ok(listed.includes('food'))
  assert.ok(!listed.includes('vehicles'))
  assert.equal(getEnrichmentProvider('examplefuel'), undefined) // the example is not registered
})

test('the registry describes a provider\'s source without code', () => {
  const swiggy = listEnrichmentProviders().find((p) => p.id === 'swiggy')
  assert.deepEqual(swiggy?.source, { type: 'gmail', senders: ['swiggy.in'] })
})

test('category icons are lucide names in kebab-case', () => {
  for (const c of ENRICHMENT_CATEGORIES) assert.match(c.icon, /^[a-z0-9]+(-[a-z0-9]+)*$/)
})
