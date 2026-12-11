'use client'

import { useEffect, useState } from 'react'
import { Mail, RefreshCw, Unplug, Link2, AlertCircle, Users, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

interface HouseholdSource {
  ownerId: string
  name: string
  isDefault: boolean
  isLinked: boolean
  gmailSyncShared: boolean
  googleEmail: string | null
  hasGmailConnected: boolean
  needsReconnect?: boolean
  lastSyncedAt: string | null
}

interface SharedHousehold {
  ownerId: string
  memberName: string
  householdOwnerName: string
  householdOwnerEmail: string
  gmailSyncShared: boolean
}

interface GmailStatusData {
  oauthConfigured: boolean
  selfConnection: {
    googleEmail: string
    isEnabled: boolean
    needsReconnect?: boolean
    lastSyncedAt: string | null
  } | null
  householdSources: HouseholdSource[]
  sharedHouseholds: SharedHousehold[]
}

export function ConnectorsTab({ onSwitchToHousehold }: { onSwitchToHousehold: () => void }) {
  const [status, setStatus] = useState<GmailStatusData | null>(null)
  const [loading, setLoading] = useState(true)

  const loadStatus = async () => {
    try {
      const data = await apiClient.fetch<GmailStatusData>('/v1/gmail/status')
      setStatus(data)
    } catch {
      toast.error('Failed to load Gmail sync status')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadStatus()
  }, [])

  const handleConnect = async () => {
    try {
      const data = await apiClient.fetch<{ url: string }>('/v1/gmail/connect')
      window.location.href = data.url
    } catch (err: any) {
      toast.error(err?.message || 'Failed to initiate Gmail connection')
    }
  }

  const handleDisconnect = async () => {
    try {
      await apiClient.fetch('/v1/gmail/disconnect', { method: 'DELETE' })
      toast.success('Gmail disconnected')
      loadStatus()
    } catch {
      toast.error('Failed to disconnect Gmail')
    }
  }

  const handleToggleSharing = async (ownerId: string, nextValue: boolean) => {
    try {
      await apiClient.fetch(`/v1/owners/${ownerId}/gmail-sharing`, {
        method: 'PATCH',
        body: JSON.stringify({ gmailSyncShared: nextValue }),
      })
      toast.success(nextValue ? 'Household Gmail sync enabled' : 'Household Gmail sync paused')
      loadStatus()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update sharing preference')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-8">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading connectors...
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Connectors</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Connect external accounts to automatically fetch bank &amp; credit card statements.
        </p>
      </div>

      {!status?.oauthConfigured && (
        <Card className="p-4 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-3">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Google OAuth credentials not configured</p>
            <p className="opacity-90 mt-0.5">
              Set <code className="font-mono">GOOGLE_CLIENT_ID</code> and <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in <code className="font-mono">apps/api/.env</code> to enable connecting Gmail accounts.
            </p>
          </div>
        </Card>
      )}

      {/* Gmail Connector */}
      <Card className="p-4 bg-card border-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-sm text-foreground">Gmail Statement Sync</h3>
                <Badge variant="outline" className="text-[10px]">Read-only</Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {status?.selfConnection
                  ? status.selfConnection.needsReconnect
                    ? `Authorization expired for ${status.selfConnection.googleEmail}. Please reconnect.`
                    : `Connected as ${status.selfConnection.googleEmail}`
                  : 'Optional. Connect Gmail to auto-fetch PDF statements.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {status?.selfConnection?.needsReconnect && (
              <Button size="sm" onClick={handleConnect} disabled={!status?.oauthConfigured} className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white">
                <RefreshCw className="h-3.5 w-3.5" />
                Reconnect
              </Button>
            )}
            {status?.selfConnection ? (
              <Button variant="outline" size="sm" onClick={handleDisconnect} className="gap-1.5 text-rose-500 hover:text-rose-600">
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </Button>
            ) : (
              <Button size="sm" onClick={handleConnect} disabled={!status?.oauthConfigured} className="gap-1.5">
                <Mail className="h-3.5 w-3.5" />
                Connect Gmail
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Household Gmail Sources */}
      <Card className="p-4 bg-card border-border space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              Household Gmail Sources
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Linked household members can opt in to share statement PDFs.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={onSwitchToHousehold} className="gap-1.5 text-xs shrink-0">
            <Link2 className="h-3.5 w-3.5" />
            Manage Household
          </Button>
        </div>

        <div className="divide-y divide-border">
          {status?.householdSources.map((src) => (
            <div key={src.ownerId} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm text-foreground">{src.name}</span>
                  {src.isDefault ? (
                    <Badge variant="outline" className="text-[10px]">You</Badge>
                  ) : src.isLinked ? (
                    <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                      Linked Profile
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] text-amber-600 dark:text-amber-400 border-amber-500/30">
                      Unlinked
                    </Badge>
                  )}
                  {src.needsReconnect && (
                    <Badge variant="outline" className="text-[10px] text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10">
                      Needs Reconnect
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {src.isDefault
                    ? (src.hasGmailConnected ? `Syncing ${src.googleEmail}` : 'Gmail not connected')
                    : !src.isLinked
                      ? 'Link this member in Household to enable Gmail sync.'
                      : !src.gmailSyncShared
                        ? 'Linked, but household Gmail sharing is not opted in.'
                        : src.hasGmailConnected
                          ? `Sharing statements from ${src.googleEmail}`
                          : 'Opted in, waiting for them to connect their Gmail.'}
                </p>
              </div>
              {src.lastSyncedAt && (
                <span className="text-[11px] text-muted-foreground shrink-0">
                  Last synced: {new Date(src.lastSyncedAt).toLocaleDateString()}
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Households you are sharing with */}
      {(status?.sharedHouseholds.length ?? 0) > 0 && (
        <Card className="p-4 bg-card border-border space-y-3">
          <h3 className="font-semibold text-foreground text-sm">Households You Share Statements With</h3>
          <div className="divide-y divide-border">
            {status!.sharedHouseholds.map((sh) => (
              <div key={sh.ownerId} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {sh.householdOwnerName}&apos;s Household <span className="text-muted-foreground">({sh.memberName})</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{sh.householdOwnerEmail}</p>
                </div>
                <Button
                  size="sm"
                  variant={sh.gmailSyncShared ? 'outline' : 'default'}
                  onClick={() => handleToggleSharing(sh.ownerId, !sh.gmailSyncShared)}
                >
                  {sh.gmailSyncShared ? 'Revoke Sharing' : 'Allow Gmail Sync'}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
