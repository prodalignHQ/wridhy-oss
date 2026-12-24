'use client'

import { formatINR } from '@/lib/format'

export interface UnmatchedOrderSummary {
  provider: string
  externalOrderId: string
  vendorName: string
  orderedAt: string
  totalAmount: number
  currency: string
  paymentMethod: string | null
}

function formatOrderDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Compact scrollable list of orders from a backfill or sync that matched no bank transaction. */
export function UnmatchedOrdersList({
  orders,
  showProvider = true,
}: {
  orders: UnmatchedOrderSummary[]
  showProvider?: boolean
}) {
  if (orders.length === 0) return null

  return (
    <div className="pt-1.5 border-t border-border/60 space-y-1">
      <p className="text-2xs font-medium text-muted-foreground">No matching transaction found for:</p>
      <ul className="max-h-56 space-y-1 overflow-y-auto text-xs text-muted-foreground pr-1">
        {orders.map((o) => {
          const vendor =
            showProvider && o.vendorName.toLowerCase() !== o.provider.toLowerCase()
              ? `${o.vendorName} (${o.provider})`
              : o.vendorName
          const parts = [formatOrderDate(o.orderedAt), vendor]
          if (o.paymentMethod && o.paymentMethod !== 'Unknown') parts.push(o.paymentMethod)
          parts.push(`#${o.externalOrderId}`)
          const label = parts.join(' · ')

          return (
            <li key={`${o.provider}:${o.externalOrderId}`} className="flex min-w-0 justify-between gap-3" title={label}>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="shrink-0 tabular-nums text-foreground">{formatINR(o.totalAmount)}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
