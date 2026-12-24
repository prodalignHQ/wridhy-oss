'use client'

import { useState } from 'react'
import { ChevronDown, History, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useTransactionsStore } from '@/lib/store/transactions.store'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { UnmatchedOrdersList, type UnmatchedOrderSummary } from './UnmatchedOrdersList'
import type { EnrichmentProviderInfo } from './useEnrichmentProviders'

interface EnrichResult {
  providers: string[]
  mailboxesScanned: string[]
  needsReconnectEmails: string[]
  /** Vendors that could not be read this time, and why (not connected, key rejected, unreachable) */
  problems?: Array<{ providerId: string; kind: string; message: string }>
  emailsRead: number
  emailsSkipped: number
  ordersFound: number
  enriched: number
  lowConfidence: number
  alreadyEnriched: number
  unmatched: number
  unmatchedOrders?: UnmatchedOrderSummary[]
}

const toInputDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function defaultRange() {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 30)
  return { from: toInputDate(from), to: toInputDate(to) }
}

/**
 * Collapsible one-time backfill panel for any connector category.
 * Scopes the enrichment run to the enabled providers in that category.
 */
export function EnrichmentBackfillCard({
  categoryLabel,
  providers,
  disabled = false,
}: {
  categoryLabel: string
  providers: EnrichmentProviderInfo[]
  disabled?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const [range, setRange] = useState(defaultRange)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<EnrichResult | null>(null)

  const enabledIds = providers.filter((p) => p.enabled).map((p) => p.id)
  const rangeValid = Boolean(range.from && range.to && range.from <= range.to)

  const run = async () => {
    if (enabledIds.length === 0 || !rangeValid) return
    setRunning(true)
    setResult(null)
    try {
      const data = await apiClient.fetch<EnrichResult>('/v1/enrichment/run', {
        method: 'POST',
        body: JSON.stringify({ ...range, providers: enabledIds }),
      })
      setResult(data)
      if (data.enriched > 0) {
        void useTransactionsStore.getState().fetchTransactions()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to run backfill')
    } finally {
      setRunning(false)
    }
  }

  return (
    <Card className="bg-card border-border overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-muted/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-lg bg-muted text-muted-foreground shrink-0">
            <History className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Backfill past transactions</p>
            <p className="text-xs text-muted-foreground truncate">
              One-time scan of connected emails for already imported {categoryLabel.toLowerCase()} transactions.
            </p>
          </div>
        </div>
        <ChevronDown
          className={cn(
            'h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200',
            expanded && 'rotate-180'
          )}
        />
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-border space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-2xs font-medium text-muted-foreground">
              From
              <Input
                type="date"
                value={range.from}
                max={range.to || undefined}
                onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                className="h-8 text-xs"
                disabled={disabled || running}
              />
            </label>
            <label className="space-y-1 text-2xs font-medium text-muted-foreground">
              To
              <Input
                type="date"
                value={range.to}
                min={range.from || undefined}
                onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                className="h-8 text-xs"
                disabled={disabled || running}
              />
            </label>
          </div>

          {enabledIds.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Turn on at least one provider above to run a backfill.
            </p>
          )}

          {result && (
            <div className="rounded-lg border border-border bg-background/60 p-3 text-xs space-y-1">
              <p className="font-medium text-foreground">
                {result.enriched > 0
                  ? `Added details to ${result.enriched} transaction${result.enriched === 1 ? '' : 's'}`
                  : result.ordersFound === 0
                    ? 'No matching orders found for this range'
                    : 'No new transactions to update'}
              </p>
              <p className="text-muted-foreground">
                {result.ordersFound} record{result.ordersFound === 1 ? '' : 's'} found
                {result.alreadyEnriched > 0 ? ` · ${result.alreadyEnriched} already added` : ''}
                {result.unmatched > 0 ? ` · ${result.unmatched} with no matching transaction` : ''}
                {result.lowConfidence > 0 ? ` · ${result.lowConfidence} less certain matches` : ''}
              </p>
              {result.unmatchedOrders && result.unmatchedOrders.length > 0 && (
                <UnmatchedOrdersList orders={result.unmatchedOrders} />
              )}
              {result.needsReconnectEmails.length > 0 && (
                <p className="text-amber-600 dark:text-amber-400">
                  Reconnect Gmail for {result.needsReconnectEmails.join(', ')} to include it.
                </p>
              )}
              {/* Gmail's "not connected" is covered by the line above and the page's own banner */}
              {(result.problems ?? [])
                .filter((p) => p.kind !== 'NOT_CONNECTED' || !p.message.startsWith('Connect a Gmail'))
                .map((p) => (
                  <p key={`${p.providerId}:${p.kind}`} className="text-amber-600 dark:text-amber-400">
                    {p.message}
                  </p>
                ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-2xs text-muted-foreground">Up to 120 days per run.</p>
            <Button
              size="sm"
              variant="outline"
              onClick={run}
              disabled={disabled || running || !rangeValid || enabledIds.length === 0}
              className="gap-1.5"
            >
              {running && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {running ? 'Running…' : 'Run backfill'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
