'use client'

import { useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { PanConsentForm } from './PanConsentForm'
import { SyncResult } from './SyncResult'
import {
  conflictFor,
  isReady,
  type OwnerConnection,
  type HoldingsSourceInfo,
  type HoldingsSyncResult,
  type useHoldingsSources,
} from './useHoldingsSources'

/** One person's line: their form when the admin manages a profile nobody logs in as, else just where they stand. */
function OwnerLine({ source, owner, hook }: { source: HoldingsSourceInfo; owner: OwnerConnection; hook: ReturnType<typeof useHoldingsSources> }) {
  const managedHere = owner.canEdit && !owner.isMe
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-foreground">
        {owner.ownerName}
        {owner.isMe ? ' (you)' : ''}
      </p>
      {managedHere ? (
        <PanConsentForm source={source} owner={owner} hook={hook} />
      ) : owner.connected ? (
        <p className="text-xs text-emerald-600 dark:text-emerald-400">
          PAN saved and consent given{owner.status === 'invalid' ? ', but it was refused: ' + (owner.isMe ? 'enter it again in your Profile' : 'they need to enter it again') : ''}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {owner.isMe ? 'Add your PAN and consent in your Profile.' : 'Not set up. They add their own PAN and consent from their Profile.'}
        </p>
      )}
    </div>
  )
}

function SourceRow({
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
  const [backfill, setBackfill] = useState(false)
  const [result, setResult] = useState<HoldingsSyncResult | null>(null)
  const busy = hook.savingId === source.id
  const conflict = source.enabled ? null : conflictFor(source, all)
  const ready = isReady(source)

  return (
    <div className="py-3 space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{source.displayName}</p>
          <p className="text-xs text-muted-foreground">{source.description}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Looks in your connected email for mail from <span className="font-mono">{source.source.sender}</span> whose subject
            starts with “{source.source.subjectPrefix}”.
          </p>
          {conflict && (
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
              Can’t be combined with {conflict.displayName}: both report the same{' '}
              {source.assetClass === 'mutual_fund' ? 'mutual funds' : 'stocks'}. Turn that one off first.
            </p>
          )}
        </div>
        <Switch
          checked={source.enabled}
          disabled={disabled || busy || Boolean(conflict)}
          onCheckedChange={(on) => hook.setEnabled(source.id, on)}
          aria-label={`Use ${source.displayName}`}
        />
      </div>

      {source.enabled && (
        <div className="space-y-3 pl-0">
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              A statement is locked with the PAN of the person it is for. Each person adds their own PAN and consent
              from their Profile, and only those who have are synced.
            </p>
            {source.owners.map((o) => (
              <OwnerLine key={o.ownerId} source={source} owner={o} hook={hook} />
            ))}
          </div>

          {ready && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  disabled={disabled || busy}
                  onClick={async () => setResult(await hook.sync(source.id, backfill))}
                  className="gap-1.5"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Sync now
                </Button>
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backfill}
                    onChange={(e) => setBackfill(e.target.checked)}
                    className="accent-primary"
                  />
                  Also correct past net worth snapshots from the last 12 months of statements
                </label>
              </div>
            </div>
          )}

          {result && <SyncResult result={result} />}
        </div>
      )}
    </div>
  )
}

/** The investment sources, each with an opt-in switch, the one thing it needs, and a sync button. */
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
        <SourceRow key={s.id} source={s} all={hook.sources} hook={hook} disabled={disabled} />
      ))}
    </div>
  )
}
