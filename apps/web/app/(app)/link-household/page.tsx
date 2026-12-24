'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Link2, CheckCircle2, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  clearPendingHouseholdInvite,
  savePendingHouseholdInviteToken,
  type HouseholdInviteDetails,
} from '@/lib/household-invite'

function LinkHouseholdContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''

  const [invite, setInvite] = useState<HouseholdInviteDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [shareGmailSync, setShareGmailSync] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!token) {
      setError('Missing invite token.')
      setLoading(false)
      return
    }

    savePendingHouseholdInviteToken(token)

    ;(async () => {
      try {
        const data = await apiClient.fetch<HouseholdInviteDetails>(`/v1/owners/invite/${encodeURIComponent(token)}`)
        setInvite(data)
      } catch (err: any) {
        if (err?.status === 400 || err?.status === 404) {
          clearPendingHouseholdInvite()
        }
        setError(err?.message || 'Invite is invalid or expired.')
      } finally {
        setLoading(false)
      }
    })()
  }, [token])

  const handleAccept = async () => {
    setSubmitting(true)
    try {
      await apiClient.fetch('/v1/owners/accept-invite', {
        method: 'POST',
        body: JSON.stringify({ token, shareGmailSync }),
      })
      clearPendingHouseholdInvite()
      // Every page now shows the shared household, so start from a fresh load
      window.location.assign('/dashboard?profile=connectors')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to accept invite')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading invite...</div>
  }

  if (error || !invite) {
    return (
      <Card className="p-6 max-w-md mx-auto mt-10 bg-card border-border space-y-3">
        <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-semibold">
          <AlertCircle className="h-5 w-5" />
          Unable to Link Household Profile
        </div>
        <p className="text-sm text-muted-foreground">{error}</p>
      </Card>
    )
  }

  return (
    <Card className="p-6 max-w-lg mx-auto mt-10 bg-card border-border space-y-5">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
          <Link2 className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-bold tracking-tight text-xl text-foreground">Join {invite.inviterName}&apos;s Household</h1>
          <p className="text-xs text-muted-foreground">
            {invite.inviterName} ({invite.inviterEmail}) invited you to join as <strong>{invite.ownerName}</strong>.
          </p>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        Members share one household. You and {invite.inviterName} will both see and be able to edit all of its accounts,
        statements, transactions, invoices, net worth, salary and income, including anything you add later.
      </p>

      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-border bg-muted/30 cursor-pointer">
        <input
          type="checkbox"
          checked={shareGmailSync}
          onChange={(e) => setShareGmailSync(e.target.checked)}
          className="mt-1 h-4 w-4 rounded border-border"
        />
        <div className="text-xs space-y-1">
          <span className="font-medium text-foreground block">
            Allow {invite.inviterName} to sync statements from my connected Gmail (Opt-In)
          </span>
          <span className="text-muted-foreground block">
            If you connect your Gmail in Profile → Connectors, {invite.inviterName} can pull your bank &amp; credit card statement PDFs into the shared household without needing to log into your account. You can revoke this anytime.
          </span>
        </div>
      </label>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => router.push('/dashboard')}>Cancel</Button>
        <Button onClick={handleAccept} disabled={submitting} className="gap-2">
          <CheckCircle2 className="h-4 w-4" />
          {submitting ? 'Linking...' : 'Accept & Link Profile'}
        </Button>
      </div>
    </Card>
  )
}

export default function LinkHouseholdPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading invite...</div>}>
      <LinkHouseholdContent />
    </Suspense>
  )
}
