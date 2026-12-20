import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEml } from '../src/dev/index.js'
import { exampleFuelProvider } from '../examples/fuel-station.provider.js'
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

test('category icons are lucide names in kebab-case', () => {
  for (const c of ENRICHMENT_CATEGORIES) assert.match(c.icon, /^[a-z0-9]+(-[a-z0-9]+)*$/)
})
