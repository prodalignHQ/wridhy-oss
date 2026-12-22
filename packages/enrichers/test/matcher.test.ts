import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchOrders, swiggyProvider, zomatoProvider } from '../src/index.js'
import type { MatchableTransaction, ParsedOrder } from '../src/index.js'

function order(over: Partial<ParsedOrder>): ParsedOrder {
  return {
    provider: 'swiggy',
    category: 'food',
    externalOrderId: '1',
    vendorName: 'Taco Bell',
    vendorAddress: null,
    // 13:26 IST on 23 Nov
    orderedAt: new Date('2026-11-23T07:56:56Z'),
    items: [],
    charges: [],
    totalPaid: 464,
    payments: [],
    currency: 'INR',
    sourceMessageId: 'm',
    ...over,
  }
}

function txn(over: Partial<MatchableTransaction>): MatchableTransaction {
  return {
    id: 't1',
    date: new Date(2026, 10, 23),
    amount: 464,
    type: 'debit',
    description: 'UPI-SWIGGY-swiggy@icici-123',
    ...over,
  }
}

const providers = [swiggyProvider, zomatoProvider]

test('matches on vendor, amount and date', () => {
  const { matches, unmatched } = matchOrders([order({})], [txn({})], providers)
  assert.equal(matches.length, 1)
  assert.equal(matches[0]?.transactionId, 't1')
  assert.equal(matches[0]?.confidence, 'high')
  assert.equal(unmatched.length, 0)
})

test('ignores other vendors, credits, wrong amounts and far dates', () => {
  const { matches, unmatched } = matchOrders(
    [order({})],
    [
      txn({ id: 'a', description: 'UPI-ZOMATO-xyz' }),
      txn({ id: 'b', type: 'credit' }),
      txn({ id: 'c', amount: 500 }),
      txn({ id: 'd', date: new Date(2026, 10, 30) }),
    ],
    providers
  )
  assert.equal(matches.length, 0)
  assert.equal(unmatched.length, 1)
})

test('accepts a posting a few days later but marks it low confidence', () => {
  const { matches } = matchOrders([order({})], [txn({ date: new Date(2026, 10, 26) })], providers)
  assert.equal(matches[0]?.confidence, 'low')
})

test('rounding within tolerance still matches, flagged low', () => {
  const { matches } = matchOrders([order({ totalPaid: 576.63, vendorName: 'x' })], [txn({ amount: 577 })], providers)
  assert.equal(matches[0]?.confidence, 'low')
})

test('a split payment matches the part that hit the bank', () => {
  const o = order({
    totalPaid: 464,
    payments: [{ method: 'Swiggy Money', amount: 100 }, { method: 'UPI', amount: 364 }],
  })
  const { matches } = matchOrders([o], [txn({ amount: 364 })], providers)
  assert.equal(matches.length, 1)
})

test('two identical orders each claim a different transaction', () => {
  const a = order({ externalOrderId: 'a' })
  const b = order({ externalOrderId: 'b' })
  const { matches } = matchOrders([a, b], [txn({ id: 't1' }), txn({ id: 't2' })], providers)
  assert.equal(matches.length, 2)
  assert.notEqual(matches[0]?.transactionId, matches[1]?.transactionId)
  assert.ok(matches.every((m) => m.confidence === 'low')) // indistinguishable pairs
})

test('the closest date wins when two orders compete for one transaction', () => {
  const near = order({ externalOrderId: 'near' })
  const far = order({ externalOrderId: 'far', orderedAt: new Date('2026-11-21T07:00:00Z') })
  const { matches, unmatched } = matchOrders([far, near], [txn({})], providers)
  assert.equal(matches[0]?.order.externalOrderId, 'near')
  assert.equal(unmatched[0]?.externalOrderId, 'far')
})
