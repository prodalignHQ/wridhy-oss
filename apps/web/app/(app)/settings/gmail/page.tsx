'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Mail, RefreshCw, Unplug, Link2, CheckCircle2, Lock, AlertCircle, Users } from 'lucide-react'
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

interface ProcessedMessage {
  id: string
  messageId: string
  subject: string | null
  fromEmail: string | null
  receivedAt: string | null
  status: 'imported' | 'locked' | 'skipped' | 'failed'
  errorMessage: string | null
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
  recentMessages: ProcessedMessage[]
}

export default function GmailSettingsPage() {
  const [status, setStatus] = useState<GmailStatusData | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)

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
    const params = new URLSearchParams(window.location.search)
    if (params.get('connected') === '1') {
      toast.success('Gmail connected (read-only) successfully')
    } else if (params.get('error')) {
      toast.error(`Gmail connection failed: ${params.get('error')}`)
    }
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

  const handleSync = async () => {
    setSyncing(true)
    try {
      const s = await apiClient.fetch<{
        sourcesSynced: number
        imported: number
        locked: number
        skipped: number
      }>('/v1/gmail/sync', { method: 'POST' })
      toast.success(`Synced ${s.sourcesSynced} inbox(es): ${s.imported} imported, ${s.locked} locked, ${s.skipped} skipped`)
      loadStatus()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to sync Gmail statements')
    } finally {
      setSyncing(false)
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
    return <div className="text-sm text-muted-foreground p-6">Loading Gmail integration...</div>
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Gmail Statement Sync</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Optional, read-only Gmail access to automatically fetch and tag bank &amp; credit card statements.
          </p>
        </div>
        <Button onClick={handleSync} disabled={syncing} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Sync Statements Now'}
        </Button>
      </div>

      {!status?.oauthConfigured && (
        <Card className="p-4 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-sm flex items-start gap-3">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Google OAuth credentials not configured</p>
            <p className="text-xs opacity-90 mt-0.5">
              Set <code className="font-mono">GOOGLE_CLIENT_ID</code> and <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in <code className="font-mono">apps/api/.env</code> to enable connecting Gmail accounts.
            </p>
          </div>
        </Card>
      )}

      {/* Your Opt-in Gmail Connection */}
      <Card className="p-6 bg-card border-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Your Gmail Account (Opt-In)</h2>
              <p className="text-xs text-muted-foreground">
                {status?.selfConnection
                  ? status.selfConnection.needsReconnect
                    ? `Authorization expired for ${status.selfConnection.googleEmail}. Please reconnect.`
                    : `Connected as ${status.selfConnection.googleEmail} (read-only)`
                  : 'Not connected. Connecting is completely optional.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {status?.selfConnection?.needsReconnect && (
              <Button size="sm" onClick={handleConnect} disabled={!status?.oauthConfigured} className="gap-2 bg-amber-600 hover:bg-amber-700 text-white">
                <RefreshCw className="h-4 w-4" />
                Reconnect Gmail
              </Button>
            )}
            {status?.selfConnection ? (
              <Button variant="outline" size="sm" onClick={handleDisconnect} className="gap-2 text-rose-500 hover:text-rose-600">
                <Unplug className="h-4 w-4" />
                Disconnect
              </Button>
            ) : (
              <Button size="sm" onClick={handleConnect} disabled={!status?.oauthConfigured} className="gap-2">
                <Mail className="h-4 w-4" />
                Connect Gmail
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Household Gmail Sources */}
      <Card className="p-6 bg-card border-border space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              Household Gmail Sources
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Family members link their own Wridhy profile and opt in once—you can then pull statements without logging into their account.
            </p>
          </div>
          <Link href="/settings/owners">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link2 className="h-3.5 w-3.5" />
              Manage Household
            </Button>
          </Link>
        </div>

        <div className="divide-y divide-border">
          {status?.householdSources.map((src) => (
            <div key={src.ownerId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm text-foreground">{src.name}</span>
                  {src.isDefault ? (
                    <Badge variant="outline" className="text-[10px]">You</Badge>
                  ) : src.isLinked ? (
                    <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                      Linked Wridhy User
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] text-amber-600 dark:text-amber-400 border-amber-500/30">
                      Unlinked (Legacy)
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
                      ? 'Link this member to a Wridhy profile in Household settings to enable Gmail sync.'
                      : !src.gmailSyncShared
                        ? 'Linked, but household Gmail sharing is not opted in.'
                        : src.hasGmailConnected
                          ? `Sharing statements from ${src.googleEmail}`
                          : 'Opted in, waiting for them to connect their Gmail.'}
                </p>
              </div>
              {src.lastSyncedAt && (
                <span className="text-[11px] text-muted-foreground">
                  Last synced: {new Date(src.lastSyncedAt).toLocaleString()}
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Households you are sharing with (if invited by someone else) */}
      {(status?.sharedHouseholds.length ?? 0) > 0 && (
        <Card className="p-6 bg-card border-border space-y-3">
          <h2 className="font-semibold text-foreground text-sm">Households You Share Statements With</h2>
          <div className="divide-y divide-border">
            {status!.sharedHouseholds.map((sh) => (
              <div key={sh.ownerId} className="py-3 flex items-center justify-between gap-4">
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

      {/* Recent Sync Activity */}
      <Card className="p-6 bg-card border-border space-y-3">
        <h2 className="font-semibold text-foreground text-sm">Recent Statement Emails</h2>
        {!status?.recentMessages.length ? (
          <p className="text-xs text-muted-foreground">No statement emails processed yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {status.recentMessages.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{m.subject || '(No subject)'}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {m.fromEmail} {m.errorMessage ? `· ${m.errorMessage}` : ''}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    m.status === 'imported'
                      ? 'text-emerald-600 border-emerald-500/30 bg-emerald-500/10 gap-1'
                      : m.status === 'locked'
                        ? 'text-amber-600 border-amber-500/30 bg-amber-500/10 gap-1'
                        : 'text-muted-foreground'
                  }
                >
                  {m.status === 'imported' && <CheckCircle2 className="h-3 w-3" />}
                  {m.status === 'locked' && <Lock className="h-3 w-3" />}
                  {m.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
