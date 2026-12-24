'use client'

import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { formatINR } from '@/lib/format'
import type { HoldingsSyncResult } from './useHoldingsSources'

/** What a sync did, in a few lines: counts, the funds that changed, and anything that went wrong. */
export function SyncResult({ result, assetNoun = 'mutual fund', from = 'statement' }: { result: HoldingsSyncResult; assetNoun?: string; from?: string }) {
  const nothing = result.statementsRead === 0
  const moved = result.changes.filter((c) => c.action !== 'unchanged')
  return (
    <div className="min-w-0 rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-2">
      <div className="flex items-start gap-2">
        {nothing ? (
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400 mt-0.5" />
        )}
        <p className="text-foreground font-medium">
          {nothing
            ? `No ${from} was read.`
            : `Net Worth now matches your ${from} as of ${result.asOf}: ${result.created} added, ${result.updated} updated, ${result.unchanged} already up to date.`}
        </p>
      </div>
      {moved.length > 0 && (
        <ul className="max-h-64 space-y-0.5 overflow-y-auto text-muted-foreground">
          {moved.map((c, i) => (
            <li key={i} className="flex min-w-0 justify-between gap-3">
              <span className="min-w-0 flex-1 truncate">
                {c.action === 'created' ? 'Added' : 'Updated'} · {c.name}
              </span>
              <span className="shrink-0 tabular-nums">
                {c.previousValue !== null ? `${formatINR(c.previousValue)} → ` : ''}
                {formatINR(c.value)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {result.snapshotsBackfilled > 0 && (
        <p className="text-muted-foreground">
          Corrected the {assetNoun} rows of {result.snapshotsBackfilled} past snapshot{result.snapshotsBackfilled === 1 ? '' : 's'}.
        </p>
      )}
      {result.notInStatement.length > 0 && (
        <p className="text-muted-foreground">
          Not in the {from}, left as they are: {result.notInStatement.join(', ')}.
        </p>
      )}
      {result.problems.map((p, i) => (
        <p key={i} className="text-amber-700 dark:text-amber-400">{p}</p>
      ))}
      {result.needsReconnectEmails.length > 0 && (
        <p className="text-amber-700 dark:text-amber-400">
          Reconnect Gmail for {result.needsReconnectEmails.join(', ')} to read it.
        </p>
      )}
    </div>
  )
}
