'use client'

import { useState } from 'react'
import { Loader2, RefreshCw, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useUIStore } from '@/lib/store/ui.store'
import { INVESTMENTS_SECTION } from '@/components/enrichment/connector-sections'
import { isReady, useHoldingsSources } from './useHoldingsSources'

/**
 * "Sync now" beside the holdings it updates, so nobody has to go to Settings each time.
 * When nothing is set up yet it says so and opens Settings → Connectors → Investments instead.
 */
export function SyncHoldingsButton({ assetClass, onSynced }: { assetClass: 'mutual_fund' | 'stock'; onSynced: () => void }) {
  const { sources, loading, sync } = useHoldingsSources()
  const [busy, setBusy] = useState(false)
  const openProfileModal = useUIStore((s) => s.openProfileModal)
  const setConnectorsSection = useUIStore((s) => s.setConnectorsSection)

  const ofClass = sources.filter((s) => s.assetClass === assetClass)
  if (loading || ofClass.length === 0) return null
  const ready = ofClass.filter(isReady)

  if (ready.length === 0) {
    return (
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1.5 text-xs"
        onClick={() => {
          // Turned on already: it is this person's own PAN and consent that is missing, which they give in their Profile
          if (ofClass.some((s) => s.enabled)) {
            openProfileModal('profile')
            return
          }
          openProfileModal('connectors')
          setConnectorsSection(INVESTMENTS_SECTION.id)
        }}
      >
        <Settings2 className="h-3.5 w-3.5" />
        Set up sync
      </Button>
    )
  }

  const run = async () => {
    setBusy(true)
    let any = false
    for (const s of ready) {
      const r = await sync(s.id, false)
      if (!r) continue
      any = true
      if (r.statementsRead === 0) toast.warning(r.problems[0] ?? `No statement found for ${s.displayName}`)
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
