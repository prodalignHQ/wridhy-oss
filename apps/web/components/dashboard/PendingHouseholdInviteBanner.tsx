'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Link2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  dismissDashboardInviteBanner,
  fetchHouseholdInviteDetails,
  getPendingHouseholdInviteToken,
  HOUSEHOLD_INVITE_EVENT,
  isDashboardInviteBannerDismissed,
  type HouseholdInviteDetails,
} from '@/lib/household-invite'
import { useUIStore } from '@/lib/store/ui.store'

export function PendingHouseholdInviteBanner() {
  const router = useRouter()
  const openProfileModal = useUIStore((state) => state.openProfileModal)
  const [token, setToken] = useState<string | null>(null)
  const [invite, setInvite] = useState<HouseholdInviteDetails | null>(null)

  const syncInvite = useCallback(async () => {
    const pendingToken = getPendingHouseholdInviteToken()
    if (!pendingToken || isDashboardInviteBannerDismissed(pendingToken)) {
      setToken(null)
      setInvite(null)
      return
    }

    try {
      const details = await fetchHouseholdInviteDetails(pendingToken)
      if (!details) {
        setToken(null)
        setInvite(null)
        return
      }
      setToken(pendingToken)
      setInvite(details)
    } catch {
      // Network/transient error: don't clear the token, just skip rendering for now
    }
  }, [])

  useEffect(() => {
    syncInvite()
    window.addEventListener(HOUSEHOLD_INVITE_EVENT, syncInvite)
    return () => {
      window.removeEventListener(HOUSEHOLD_INVITE_EVENT, syncInvite)
    }
  }, [syncInvite])

  if (!token || !invite) {
    return null
  }

  const handleDismiss = () => {
    dismissDashboardInviteBanner(token)
    setToken(null)
    setInvite(null)
    toast.info('Invitation hidden from dashboard. You can still accept it in Profile → Household.')
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0 mt-0.5 sm:mt-0">
          <Link2 className="h-4 w-4" />
        </div>
        <div className="text-sm min-w-0">
          <p className="font-medium text-foreground">
            Pending household invitation from {invite.inviterName}
          </p>
          <p className="text-xs text-muted-foreground truncate">
            {invite.inviterEmail} invited you to link your Wridhy profile as{' '}
            <span className="font-medium text-foreground">{invite.ownerName}</span>.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => openProfileModal('household')}
          className="text-xs"
        >
          View in Settings
        </Button>
        <Button
          size="sm"
          onClick={() => router.push(`/link-household?token=${encodeURIComponent(token)}`)}
          className="text-xs"
        >
          Review &amp; Link
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleDismiss}
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          title="Dismiss banner"
          aria-label="Dismiss household invitation banner"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
