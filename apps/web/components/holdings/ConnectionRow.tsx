'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { SetupDialog } from './SetupDialog'
import type { HoldingsSourceInfo, OwnerConnection, useHoldingsSources } from './useHoldingsSources'

/**
 * One person's standing with one source, in a line: where they are, and the single next action.
 * The action opens the source's own setup flow (or, once connected, where they sync and manage it).
 */
export function ConnectionRow({
  source,
  owner,
  hook,
  disabled = false,
}: {
  source: HoldingsSourceInfo
  owner: OwnerConnection
  hook: ReturnType<typeof useHoldingsSources>
  /** E.g. a mailbox source with no mailbox connected */
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const refused = owner.status === 'invalid'
  const name = owner.isMe ? `${owner.ownerName} (you)` : owner.ownerName

  const status = refused ? (
    <span className="text-rose-600 dark:text-rose-400">Needs attention: {source.credentialsNoun} refused</span>
  ) : owner.connected ? (
    <span className="text-emerald-600 dark:text-emerald-400">
      Connected{owner.lastSyncedAt ? <span className="text-muted-foreground"> · synced {new Date(owner.lastSyncedAt).toLocaleDateString()}</span> : null}
    </span>
  ) : (
    <span className="text-muted-foreground">{owner.canEdit ? 'Not set up' : 'Not set up yet. They connect it from their own Profile'}</span>
  )

  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-sm text-foreground">{name}</p>
        <p className="text-xs">{status}</p>
      </div>
      {owner.canEdit && (
        <>
          <Button size="sm" variant={owner.connected && !refused ? 'outline' : 'default'} disabled={disabled} onClick={() => setOpen(true)}>
            {refused ? 'Fix' : owner.connected ? 'Manage' : 'Set up'}
          </Button>
          <SetupDialog sourceId={source.id} ownerId={owner.ownerId} hook={hook} open={open} onClose={() => setOpen(false)} />
        </>
      )}
    </div>
  )
}
