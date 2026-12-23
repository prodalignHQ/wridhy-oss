'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { HoldingsSourceInfo, OwnerConnection, useHoldingsSources } from './useHoldingsSources'

/**
 * One person's PAN and consent for a source: a form until they have given it, then a line
 * saying so with a way to change it or withdraw. Saving needs the box ticked.
 */
export function PanConsentForm({
  source,
  owner,
  hook,
}: {
  source: HoldingsSourceInfo
  owner: OwnerConnection
  hook: ReturnType<typeof useHoldingsSources>
}) {
  const [value, setValue] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [editing, setEditing] = useState(false)
  const busy = hook.savingId === source.id
  const field = source.credentials[0]!
  const refused = owner.status === 'invalid'
  const showForm = !owner.connected || refused || editing

  if (!showForm) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-emerald-600 dark:text-emerald-400">PAN saved and consent given</span>
        {owner.lastSyncedAt && (
          <span className="text-2xs text-muted-foreground">· synced {new Date(owner.lastSyncedAt).toLocaleDateString()}</span>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}>Change</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => hook.removeCredentials(source.id, owner.ownerId)}>
          Withdraw consent
        </Button>
      </div>
    )
  }

  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await hook.saveCredentials(source.id, owner.ownerId, { [field.key]: value })) {
          setValue('')
          setAgreed(false)
          setEditing(false)
        }
      }}
    >
      {refused && <p className="text-xs text-rose-600 dark:text-rose-400">The saved PAN was refused by the statement. Enter it again.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          placeholder={field.label}
          aria-label={`${field.label} for ${owner.ownerName}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-8 text-xs w-40 uppercase"
        />
        <Button type="submit" size="sm" disabled={!value.trim() || !agreed || busy}>Save</Button>
        {editing && <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
      </div>
      <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer max-w-md">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="accent-primary mt-0.5" />
        <span>
          I agree that {source.displayName} may read the emails from <span className="font-mono">{source.source.sender}</span> in
          the Gmail accounts I connect, and use my PAN only to open the statement. I can withdraw this at any time.
        </span>
      </label>
    </form>
  )
}
