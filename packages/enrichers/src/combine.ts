import type { OrderDetail, OrderPayment, ParsedOrder } from './types.js'

/**
 * One order made of several that the vendor charged as a single payment: the items and charges
 * of each, the totals added up, the earliest time. Its id lists the parts, so the same set always
 * gives the same id and a repeated sync finds it again. Needs at least two orders.
 */
export function combineOrders(parts: readonly ParsedOrder[]): ParsedOrder {
  if (parts.length < 2) throw new Error('combineOrders needs at least two orders')
  const sorted = [...parts].sort((a, b) => a.externalOrderId.localeCompare(b.externalOrderId))
  const first = sorted[0]!

  const payments = new Map<string, number>()
  for (const p of sorted) for (const pay of p.payments) payments.set(pay.method, (payments.get(pay.method) ?? 0) + pay.amount)
  const combinedPayments: OrderPayment[] = [...payments].map(([method, amount]) => ({ method, amount: Math.round(amount * 100) / 100 }))

  // Each part's own details, with the order they came from when that matters (two "Order ref" rows)
  const details: OrderDetail[] = [{ label: 'Orders in this payment', value: String(sorted.length) }]
  const labelCount = new Map<string, number>()
  for (const p of sorted) for (const d of p.details ?? []) labelCount.set(d.label, (labelCount.get(d.label) ?? 0) + 1)
  sorted.forEach((p, i) => {
    for (const d of p.details ?? []) {
      const same = sorted.every((o) => (o.details ?? []).some((x) => x.label === d.label && x.value === d.value))
      if (same) {
        if (!details.some((x) => x.label === d.label && x.value === d.value)) details.push(d)
      } else details.push({ label: (labelCount.get(d.label) ?? 0) > 1 ? `${d.label} (order ${i + 1})` : d.label, value: d.value })
    }
  })

  return {
    ...first,
    externalOrderId: sorted.map((p) => p.externalOrderId).join('+'),
    vendorName: Array.from(new Set(sorted.map((p) => p.vendorName))).join(', '),
    orderedAt: new Date(Math.min(...sorted.map((p) => p.orderedAt.getTime()))),
    items: sorted.flatMap((p) => p.items),
    charges: sorted.flatMap((p) => p.charges),
    totalPaid: Math.round(sorted.reduce((s, p) => s + p.totalPaid, 0) * 100) / 100,
    payments: combinedPayments,
    details,
    sourceMessageId: sorted.map((p) => p.sourceMessageId).join('+'),
  }
}
