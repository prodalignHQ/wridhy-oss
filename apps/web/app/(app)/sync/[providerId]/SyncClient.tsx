'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { apiClient } from '@/lib/api'
import type { SyncMessage } from '@/lib/bookmarklet'
import { useTransactionsStore } from '@/lib/store/transactions.store'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { UnmatchedOrdersList, type UnmatchedOrderSummary } from '@/components/enrichment/UnmatchedOrdersList'
import type { EnrichmentProviderInfo } from '@/components/enrichment/useEnrichmentProviders'

interface PushResult {
  recordsRead: number
  recordsSkipped: number
  ordersFound: number
  enriched: number
  lowConfidence: number
  alreadyEnriched: number
  unmatched: number
  unmatchedOrders?: UnmatchedOrderSummary[]
}

const toInputDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

type Phase = 'loading' | 'no-opener' | 'bad-provider' | 'ready' | 'reading' | 'saving' | 'done' | 'error'

/**
 * The window the "Sync <vendor>" bookmark opens. It never talks to the vendor itself: the bookmark,
 * running on the vendor's site, reads the orders and hands them over with postMessage, and this page
 * sends them to the Wridhy API with the user's normal session.
 */
export function SyncClient({ providerId }: { providerId: string }) {
  const [provider, setProvider] = useState<EnrichmentProviderInfo | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<PushResult | null>(null)
  // Something the reading side wants the user to know, e.g. it could not go back as far as asked
  const [notice, setNotice] = useState<string | null>(null)
  // Orders left out because they were already synced, and whether to read them again anyway
  const [skipped, setSkipped] = useState(0)
  const [rereadAll, setRereadAll] = useState(false)
  const [range, setRange] = useState(() => {
    const from = new Date()
    from.setDate(from.getDate() - 30)
    return { from: toInputDate(from), to: toInputDate(new Date()) }
  })
  // The range that was actually sent, which the records are saved against
  const sentRange = useRef(range)

  const vendorOrigin = provider?.source.type === 'browser' ? provider.source.origin : null

  useEffect(() => {
    let cancelled = false
    apiClient
      .fetch<{ providers: EnrichmentProviderInfo[] }>('/v1/enrichment/providers')
      .then((data) => {
        if (cancelled) return
        const found = data.providers.find((p) => p.id === providerId)
        if (!found || found.source.type !== 'browser') return setPhase('bad-provider')
        setProvider(found)
        setPhase(window.opener ? 'ready' : 'no-opener')
      })
      .catch(() => {
        if (cancelled) return
        setError('Could not load the connector. Are you signed in?')
        setPhase('error')
      })
    return () => {
      cancelled = true
    }
  }, [providerId])

  const save = useCallback(
    async (records: unknown[]) => {
      setPhase('saving')
      try {
        const data = await apiClient.fetch<PushResult>(`/v1/enrichment/providers/${encodeURIComponent(providerId)}/push`, {
          method: 'POST',
          body: JSON.stringify({ ...sentRange.current, records }),
        })
        setResult(data)
        setPhase('done')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save the orders.')
        setPhase('error')
      }
    },
    [providerId]
  )

  // Messages from the vendor page. Only that page, and only its origin, is listened to.
  useEffect(() => {
    if (!vendorOrigin) return
    const onMessage = (ev: MessageEvent<SyncMessage>) => {
      const d = ev.data
      if (ev.origin !== vendorOrigin || ev.source !== window.opener || !d || d.wridhy !== 1) return
      if (d.type === 'progress') setProgress(d.text)
      else if (d.type === 'error') {
        setError(d.message)
        setPhase('error')
      } else if (d.type === 'records') {
        setNotice(typeof d.notice === 'string' && d.notice ? d.notice : null)
        setSkipped(typeof d.skipped === 'number' ? d.skipped : 0)
        void save(Array.isArray(d.records) ? d.records : [])
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [vendorOrigin, save])

  // New orders may now be attached to transactions the user is looking at
  useEffect(() => {
    if (phase === 'done' && result && result.enriched > 0) void useTransactionsStore.getState().fetchTransactions()
  }, [phase, result])

  const start = async () => {
    if (!vendorOrigin || !window.opener) return
    sentRange.current = range
    setNotice(null)
    setSkipped(0)
    setProgress('Starting…')
    setPhase('reading')
    // Orders already attached to a transaction need not be read again. If this fails, read everything.
    let skip: string[] = []
    if (!rereadAll) {
      try {
        const qs = new URLSearchParams(range).toString()
        skip = (await apiClient.fetch<{ orderIds: string[] }>(`/v1/enrichment/providers/${encodeURIComponent(providerId)}/synced?${qs}`)).orderIds
      } catch {
        skip = []
      }
    }
    const message: SyncMessage = { wridhy: 1, type: 'start', from: range.from, to: range.to, skip }
    window.opener.postMessage(message, vendorOrigin)
  }

  const name = provider?.displayName ?? 'the vendor'
  const rangeValid = Boolean(range.from && range.to && range.from <= range.to)

  return (
    <div className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-lg font-semibold text-foreground">Sync {name}</h1>

      {phase === 'loading' && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      )}

      {phase === 'bad-provider' && <p className="text-sm text-muted-foreground">This connector does not sync from the browser.</p>}

      {phase === 'no-opener' && (
        <Card className="p-4 text-sm space-y-2">
          <p className="font-medium text-foreground">Open this from the bookmark</p>
          <p className="text-muted-foreground">
            This window works with the “Sync {name}” bookmark. Log in on {vendorOrigin ?? 'the site'}, then click the
            bookmark there. Set it up in Settings → Connectors.
          </p>
        </Card>
      )}

      {phase === 'ready' && (
        <Card className="p-4 space-y-3">
          <p className="text-sm text-muted-foreground">
            Pick the dates to read. Your {name} tab does the reading, using your own login. Keep it open until this finishes.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-2xs font-medium text-muted-foreground">
              From
              <Input type="date" value={range.from} max={range.to || undefined} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} className="h-8 text-xs" />
            </label>
            <label className="space-y-1 text-2xs font-medium text-muted-foreground">
              To
              <Input type="date" value={range.to} min={range.from || undefined} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} className="h-8 text-xs" />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={rereadAll} onChange={(e) => setRereadAll(e.target.checked)} />
            Read orders that are already synced again too
          </label>
          <Button size="sm" onClick={() => void start()} disabled={!rangeValid}>
            Read my {name} orders
          </Button>
        </Card>
      )}

      {(phase === 'reading' || phase === 'saving') && (
        <Card className="p-4 flex items-center gap-3 text-sm">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span className="text-foreground">{phase === 'saving' ? 'Matching orders to your transactions…' : progress}</span>
        </Card>
      )}

      {phase === 'done' && result && (
        <Card className="p-4 space-y-2 text-sm">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> Done
          </div>
          <p className="text-muted-foreground">
            Read {result.ordersFound} {name} order{result.ordersFound === 1 ? '' : 's'}: {result.enriched} attached to a transaction
            {result.lowConfidence > 0 ? ` (${result.lowConfidence} worth a check)` : ''}
            {result.alreadyEnriched > 0 ? `, ${result.alreadyEnriched} already attached` : ''}
            {result.unmatched > 0 ? `, ${result.unmatched} with no matching transaction yet` : ''}.
            {skipped > 0 ? ` ${skipped} already synced ${skipped === 1 ? 'order was' : 'orders were'} skipped.` : ''}
          </p>
          {notice && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{notice}</p>
            </div>
          )}
          {result.unmatched > 0 && (
            <p className="text-xs text-muted-foreground">
              Orders with no transaction yet are matched the next time you sync, after you import that statement.
            </p>
          )}
          {result.unmatchedOrders && result.unmatchedOrders.length > 0 && (
            <UnmatchedOrdersList orders={result.unmatchedOrders} showProvider={false} />
          )}
          <Button size="sm" variant="outline" onClick={() => window.close()}>
            Close
          </Button>
        </Card>
      )}

      {phase === 'error' && (
        <Card className="p-4 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-sm flex items-start gap-3">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <p>{error || 'Something went wrong.'}</p>
            <p className="text-xs opacity-90">Fix it in your {name} tab if needed, then click the bookmark again.</p>
          </div>
        </Card>
      )}
    </div>
  )
}
