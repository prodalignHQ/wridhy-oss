'use client'

import { Loader2 } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { BrowserSyncGuide } from './BrowserSyncGuide'
import type { EnrichmentProviderInfo } from './useEnrichmentProviders'

/** One opt-in switch per vendor. Says plainly which mail is read. */
export function EnrichmentProviderList({
  providers,
  loading,
  savingId,
  onToggle,
  disabled = false,
}: {
  providers: EnrichmentProviderInfo[]
  loading: boolean
  savingId: string | null
  onToggle: (id: string, enabled: boolean) => void
  /** Greys the switches out, e.g. while there is no email to read */
  disabled?: boolean
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
      </div>
    )
  }
  return (
    <div className="divide-y divide-border">
      {providers.map((p) => (
        <div key={p.id} className="py-2.5">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{p.displayName}</p>
            <p className="text-xs text-muted-foreground">
              {p.source.type === 'gmail'
                ? `Reads order emails from ${p.source.senders.join(', ')} to add items and bill details to matching transactions.`
                : p.source.type === 'browser'
                  ? `Reads your orders from ${new URL(p.source.origin).host} in your own browser, to add items and bill details to matching transactions.`
                  : `Fetches orders from ${p.displayName} to add items and bill details to matching transactions.${
                    p.connection?.status === 'invalid'
                      ? ' The saved credentials were rejected: connect again.'
                      : p.connection?.connected
                        ? ''
                        : ' Not connected yet.'
                  }`}
            </p>
          </div>
          <Switch
            checked={p.enabled}
            disabled={disabled || savingId === p.id}
            onCheckedChange={(checked) => onToggle(p.id, checked)}
            aria-label={`Fetch ${p.displayName} order details`}
          />
        </div>
        {p.source.type === 'browser' && p.enabled && <BrowserSyncGuide provider={p} />}
        </div>
      ))}
    </div>
  )
}
