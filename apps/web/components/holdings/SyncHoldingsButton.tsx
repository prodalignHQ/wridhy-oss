'use client'

import { useState } from 'react'
import { Loader2, RefreshCw, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useUIStore } from '@/lib/store/ui.store'
import { INVESTMENTS_SECTION } from '@/components/enrichment/connector-sections'
import { SetupDialog } from './SetupDialog'
import { isReady, useHoldingsSources } from './useHoldingsSources'

/**
 * "Sync now" beside the holdings it updates, so nobody has to go to Settings each time.
 * When nothing is set up yet it says so and opens Settings → Connectors → Investments instead.
 */
export function SyncHoldingsButton({ assetClass, onSynced }: { assetClass: 'mutual_fund' | 'stock'; onSynced: () => void }) {
  const hook = useHoldingsSources()
  const { sources, loading, sync } = hook
  const [busy, setBusy] = useState(false)
  const [setupFor, setSetupFor] = useState<string | null>(null)
  const openProfileModal = useUIStore((s) => s.openProfileModal)
  const setConnectorsSection = useUIStore((s) => s.setConnectorsSection)

  const ofClass = sources.filter((s) => s.assetClass === assetClass)
  if (loading || ofClass.length === 0) return null
  const ready = ofClass.filter(isReady)

  if (ready.length === 0) {
    // Turned on, but this person has not set it up: take them straight into that source's setup
    const mine = ofClass.find((s) => s.enabled && s.owners.some((o) => o.isMe && o.canEdit))
    const me = mine?.owners.find((o) => o.isMe)
    return (
      <>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 text-xs"
          onClick={() => {
            if (mine) {
              setSetupFor(mine.id)
              return
            }
            // Nothing is turned on yet: an admin picks a source in Settings
            openProfileModal('connectors')
            setConnectorsSection(INVESTMENTS_SECTION.id)
          }}
        >
          <Settings2 className="h-3.5 w-3.5" />
          Set up sync
        </Button>
        {mine && me && <SetupDialog sourceId={mine.id} ownerId={me.ownerId} hook={hook} open={setupFor === mine.id} onClose={() => { setSetupFor(null); onSynced() }} />}
      </>
    )
  }

  const run = async () => {
    setBusy(true)
    let any = false
    for (const s of ready) {
      const r = await sync(s.id, false)
      if (!r) continue
      any = true
      if (r.loginRequired.length > 0) {
        // A broker login lasts a day: the login itself happens in Settings
        toast.warning(r.problems[0] ?? `Log in to ${s.displayName} to sync.`, {
          action: {
            label: 'Log in',
            onClick: () => {
              openProfileModal('connectors')
              setConnectorsSection(INVESTMENTS_SECTION.id)
            },
          },
        })
      } else if (r.statementsRead === 0) toast.warning(r.problems[0] ?? `No statement found for ${s.displayName}`)
      else {
        toast.success(`${s.displayName}: ${r.created} added, ${r.updated} updated, ${r.unchanged} unchanged (as of ${r.asOf})`)
        r.problems.forEach((p) => toast.warning(p))
      }
    }
    setBusy(false)
    if (any) onSynced()
  }

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={run}
      disabled={busy}
      className="h-7 gap-1.5 text-xs"
      title={`Update from ${ready.map((s) => s.displayName).join(', ')}`}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
      Sync now
    </Button>
  )
}
