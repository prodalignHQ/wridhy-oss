'use client'

import { useEffect, useState } from 'react'
import { Loader2, UtensilsCrossed } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EnrichmentProviderList } from './EnrichmentProviderList'
import { useEnrichmentProviders } from './useEnrichmentProviders'

interface EnrichResult {
  providers: string[]
  mailboxesScanned: string[]
  needsReconnectEmails: string[]
  emailsRead: number
  emailsSkipped: number
  ordersFound: number
  enriched: number
  lowConfidence: number
  alreadyEnriched: number
  unmatched: number
}

const toInputDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function defaultRange(startDate?: string, endDate?: string) {
  if (startDate && endDate) return { from: startDate.slice(0, 10), to: endDate.slice(0, 10) }
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 30)
  return { from: toInputDate(from), to: toInputDate(to) }
}

/** Fetches order emails for a date range and attaches them to already imported transactions. */
export function EnrichOrdersDialog({
  open,
  onOpenChange,
  initialStart,
  initialEnd,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialStart?: string | undefined
  initialEnd?: string | undefined
  onDone: () => void
}) {
  const { providers, loading, savingId, setEnabled, enabledIds } = useEnrichmentProviders()
  const [range, setRange] = useState(() => defaultRange(initialStart, initialEnd))
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<EnrichResult | null>(null)

  useEffect(() => {
    if (open) {
      setRange(defaultRange(initialStart, initialEnd))
      setResult(null)
    }
  }, [open, initialStart, initialEnd])

  const rangeValid = Boolean(range.from && range.to && range.from <= range.to)

  const run = async () => {
    setRunning(true)
    setResult(null)
    try {
      const data = await apiClient.fetch<EnrichResult>('/v1/enrichment/run', {
        method: 'POST',
        body: JSON.stringify(range),
      })
      setResult(data)
      if (data.enriched > 0) onDone()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to fetch order details')
    } finally {
      setRunning(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-card text-foreground sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground">
            <UtensilsCrossed className="h-4 w-4" /> Fetch order details
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Finds your food-order emails in connected Gmail accounts and adds the items and bill to the matching
            transactions.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <EnrichmentProviderList
            providers={providers}
            loading={loading}
            savingId={savingId}
            onToggle={setEnabled}
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-2xs font-medium text-muted-foreground">
              From
              <Input
                type="date"
                value={range.from}
                max={range.to || undefined}
                onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                className="h-8 text-xs"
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
              />
            </label>
          </div>

          {result && (
            <div className="rounded-lg border border-border bg-background/60 p-3 text-xs space-y-1">
              <p className="font-medium text-foreground">
                {result.enriched > 0
                  ? `Added details to ${result.enriched} transaction${result.enriched === 1 ? '' : 's'}`
                  : result.ordersFound === 0
                    ? 'No order emails found for this range'
                    : 'No new transactions to update'}
              </p>
              <p className="text-muted-foreground">
                {result.ordersFound} order{result.ordersFound === 1 ? '' : 's'} found
                {result.alreadyEnriched > 0 ? ` · ${result.alreadyEnriched} already added` : ''}
                {result.unmatched > 0 ? ` · ${result.unmatched} with no matching transaction` : ''}
                {result.lowConfidence > 0 ? ` · ${result.lowConfidence} less certain matches` : ''}
              </p>
              {result.needsReconnectEmails.length > 0 && (
                <p className="text-amber-600 dark:text-amber-400">
                  Reconnect Gmail for {result.needsReconnectEmails.join(', ')} to include it.
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="border-border bg-background/60">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={run} disabled={running || !rangeValid || enabledIds.length === 0} className="gap-1.5">
            {running && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {running ? 'Fetching…' : 'Fetch details'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
