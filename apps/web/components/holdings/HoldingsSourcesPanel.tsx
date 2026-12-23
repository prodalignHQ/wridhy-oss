'use client'

import { Loader2 } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { ConnectionRow } from './ConnectionRow'
import { conflictFor, type HoldingsSourceInfo, type useHoldingsSources } from './useHoldingsSources'

function SourceCard({
  source,
  all,
  hook,
  disabled,
}: {
  source: HoldingsSourceInfo
  all: HoldingsSourceInfo[]
  hook: ReturnType<typeof useHoldingsSources>
  disabled: boolean
}) {
  const busy = hook.savingId === source.id
  const conflict = source.enabled ? null : conflictFor(source, all)
  // Only a source that reads email needs a mailbox
  const off = disabled && source.needsMailbox

  return (
    <div className="py-4 space-y-2">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{source.displayName}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{source.description}</p>
          {conflict && (
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
              Can’t be combined with {conflict.displayName}: both report the same {source.assetClass === 'mutual_fund' ? 'mutual funds' : 'stocks'}. Turn that one off first.
            </p>
          )}
        </div>
        <Switch
          checked={source.enabled}
          disabled={off || busy || Boolean(conflict)}
          onCheckedChange={(on) => hook.setEnabled(source.id, on)}
          aria-label={`Use ${source.displayName}`}
        />
      </div>

      {source.enabled && (
        <div className="rounded-lg border border-border px-3 divide-y divide-border">
          {source.owners.map((o) => (
            <ConnectionRow key={o.ownerId} source={source} owner={o} hook={hook} disabled={off} />
          ))}
        </div>
      )}
    </div>
  )
}

/** The investment sources: an opt-in switch each, and per person a status with one next step. */
export function HoldingsSourcesPanel({
  hook,
  disabled,
}: {
  hook: ReturnType<typeof useHoldingsSources>
  /** Greys the controls out, e.g. while there is no email to read */
  disabled: boolean
}) {
  if (hook.loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
      </div>
    )
  }
  return (
    <div className="divide-y divide-border">
      {hook.sources.map((s) => (
        <SourceCard key={s.id} source={s} all={hook.sources} hook={hook} disabled={disabled} />
      ))}
    </div>
  )
}
