'use client'

import { MaskAmounts } from '@/components/privacy/MaskAmounts'
import { Info } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { TransactionEnrichment } from '@/lib/store/transactions.store'
import { useProviderName } from '@/components/enrichment/useProviderName'

const inr = (value: number | string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value))

/** The (i) beside a transaction: where the order was placed, what was in it, and the bill. */
export function OrderDetailsPopover({ enrichment }: { enrichment: TransactionEnrichment }) {
  const provider = useProviderName(enrichment.provider)
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Order details from ${provider}`}
            className="inline-flex shrink-0 items-center justify-center h-5 w-5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
          />
        }
      >
        <Info size={13} />
      </PopoverTrigger>
      <PopoverContent className="w-80 p-4 bg-card border-border space-y-3" align="start">
        <div>
          <p className="text-2xs uppercase tracking-wide text-muted-foreground">
            {provider} · Order {enrichment.externalOrderId}
          </p>
          <p className="text-sm font-semibold text-foreground">{enrichment.vendorName ?? provider}</p>
          {enrichment.vendorAddress && (
            <p className="text-2xs text-muted-foreground line-clamp-2">{enrichment.vendorAddress}</p>
          )}
        </div>

        <ul className="space-y-1">
          {enrichment.items.map((item, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 text-xs">
              <span className="text-foreground">
                {item.quantity > 1 && <span className="text-muted-foreground">{item.quantity} × </span>}
                {item.name}
              </span>
              {item.amount !== null && <span className="font-mono tabular-nums text-foreground/90">{inr(item.amount)}</span>}
            </li>
          ))}
        </ul>

        {enrichment.details && enrichment.details.length > 0 && (
          <dl className="space-y-1 border-t border-border pt-2">
            {enrichment.details.map((d, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3 text-2xs">
                <dt className="text-muted-foreground">{d.label}</dt>
                <dd className="text-right text-foreground/90"><MaskAmounts text={d.value} /></dd>
              </div>
            ))}
          </dl>
        )}

        {enrichment.charges.length > 0 && (
          <ul className="space-y-1 border-t border-border pt-2">
            {enrichment.charges.map((c, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 text-2xs text-muted-foreground">
                <span>{c.label}</span>
                <span className="font-mono tabular-nums">{c.amount === 0 ? 'Free' : inr(c.amount)}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-baseline justify-between border-t border-border pt-2 text-xs font-semibold text-foreground">
          <span>Paid{enrichment.paymentMethod ? ` · ${enrichment.paymentMethod}` : ''}</span>
          <span className="font-mono tabular-nums">{inr(enrichment.totalAmount)}</span>
        </div>

        {enrichment.matchConfidence === 'low' && (
          <p className="text-2xs text-amber-600 dark:text-amber-400">
            Matched by amount and date only. Check this is the right order.
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}
