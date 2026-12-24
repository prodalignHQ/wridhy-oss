'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SetupDialog } from '@/components/holdings/SetupDialog'
import { useHoldingsSources, type HoldingsSyncResult } from '@/components/holdings/useHoldingsSources'
import { takePendingLogin } from '@/lib/holdings-login'

interface Landed {
  sourceId: string
  ownerId: string
  returnTo: string
  result: HoldingsSyncResult | null
}

/**
 * Where a broker sends a person back after they sign in. It finishes the login with what came
 * back in the address, then shows the setup dialog on its last screen, so the person carries on
 * where they left off. It names no broker: what was being signed in was remembered before leaving.
 */
export default function HoldingsCallbackPage() {
  const router = useRouter()
  const hook = useHoldingsSources()
  const started = useRef(false)
  const [landed, setLanded] = useState<Landed | null>(null)
  const [lost, setLost] = useState(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const address = window.location.href
    // The address holds a one-time token: take it out of the address bar and the history at once
    window.history.replaceState(null, '', window.location.pathname)
    const pending = takePendingLogin()
    if (!pending) {
      setLost(true)
      return
    }
    hook.sync(pending.sourceId, false, { ownerId: pending.ownerId, loginResult: address }).then((result) => {
      setLanded({ sourceId: pending.sourceId, ownerId: pending.ownerId, returnTo: pending.returnTo, result })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const leave = (to: string) => router.replace(to)

  if (lost) {
    return (
      <div className="mx-auto max-w-md py-24 text-center space-y-4">
        <AlertCircle className="mx-auto h-8 w-8 text-amber-700 dark:text-amber-400" />
        <p className="text-sm font-medium">This sign-in can’t be continued</p>
        <p className="text-xs text-muted-foreground">It was already used, or it took too long. Start the sign-in again from Settings → Connectors → Investments.</p>
        <Button onClick={() => leave('/networth')}>Back to Net Worth</Button>
      </div>
    )
  }

  if (!landed || hook.loading) {
    return (
      <div className="mx-auto max-w-md py-24 text-center space-y-3">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Finishing your sign-in…</p>
      </div>
    )
  }

  return <SetupDialog sourceId={landed.sourceId} ownerId={landed.ownerId} hook={hook} open onClose={() => leave(landed.returnTo)} startAt={{ result: landed.result }} />
}
