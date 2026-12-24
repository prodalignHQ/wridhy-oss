'use client'

import { useEffect, useState } from 'react'
import { Mail, RefreshCw, Unplug, Link2, AlertCircle, Users, Loader2, Plus, Pause, Play } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EnrichmentProviderList } from '@/components/enrichment/EnrichmentProviderList'
import { EnrichmentBackfillCard } from '@/components/enrichment/EnrichmentBackfillCard'
import { GMAIL_SECTION, INVESTMENTS_SECTION } from '@/components/enrichment/connector-sections'
import { HoldingsSourcesPanel } from '@/components/holdings/HoldingsSourcesPanel'
import { useHoldingsSources } from '@/components/holdings/useHoldingsSources'
import { useEnrichmentProviders } from '@/components/enrichment/useEnrichmentProviders'

interface SelfGmailConnection {
  id: string
  googleEmail: string
  ownerId: string | null
  ownerName: string | null
  isEnabled: boolean
  needsReconnect: boolean
  lastSyncedAt: string | null
}

interface HouseholdSourceConnection {
  id: string
  googleEmail: string
  isEnabled: boolean
  needsReconnect: boolean
  lastSyncedAt: string | null
  managedByCurrentUser?: boolean
}

interface HouseholdSource {
  ownerId: string
  name: string
  isCurrentUser: boolean
  isLinked: boolean
  gmailSyncShared: boolean
  connections: HouseholdSourceConnection[]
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
  connectedEmails?: string[]
}

interface GmailStatusData {
  oauthConfigured: boolean
  isLocalMode?: boolean
  selfConnections: SelfGmailConnection[]
  selfConnection: {
    id: string
    googleEmail: string
    isEnabled: boolean
    needsReconnect?: boolean
    lastSyncedAt: string | null
  } | null
  householdSources: HouseholdSource[]
  sharedHouseholds: SharedHousehold[]
}

const UNASSIGNED_OWNER = '__unassigned__'

export function ConnectorsTab({
  section,
  onSectionChange,
  orderProviders,
  onSwitchToHousehold,
}: {
  /** Which connector the Settings menu has open: 'gmail', or a vendor category */
  section: string
  onSectionChange: (section: string) => void
  orderProviders: ReturnType<typeof useEnrichmentProviders>
  onSwitchToHousehold: () => void
}) {
  const [status, setStatus] = useState<GmailStatusData | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const holdings = useHoldingsSources(section === INVESTMENTS_SECTION.id)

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

  const handleConnect = async (opts?: { connectionId?: string; ownerId?: string }) => {
    try {
      const params = new URLSearchParams()
      if (opts?.connectionId) params.set('connectionId', opts.connectionId)
      if (opts?.ownerId) params.set('ownerId', opts.ownerId)
      const qs = params.toString()
      const data = await apiClient.fetch<{ url: string }>(`/v1/gmail/connect${qs ? `?${qs}` : ''}`)
      window.location.href = data.url
    } catch (err: any) {
      toast.error(err?.message || 'Failed to initiate Gmail connection')
    }
  }

  const handleDisconnect = async (connectionId: string, email: string) => {
    setBusyId(connectionId)
    try {
      await apiClient.fetch(`/v1/gmail/connections/${connectionId}`, { method: 'DELETE' })
      toast.success(`Disconnected ${email}`)
      await loadStatus()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to disconnect Gmail')
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleEnabled = async (conn: SelfGmailConnection) => {
    setBusyId(conn.id)
    try {
      await apiClient.fetch(`/v1/gmail/connections/${conn.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !conn.isEnabled }),
      })
      toast.success(!conn.isEnabled ? `Resumed sync for ${conn.googleEmail}` : `Paused sync for ${conn.googleEmail}`)
      await loadStatus()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update Gmail connection')
    } finally {
      setBusyId(null)
    }
  }

  const handleAssignOwner = async (connectionId: string, value: string | null) => {
    const nextOwnerId = !value || value === UNASSIGNED_OWNER ? null : value
    setBusyId(connectionId)
    try {
      await apiClient.fetch(`/v1/gmail/connections/${connectionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ownerId: nextOwnerId }),
      })
      toast.success('Updated Gmail member assignment')
      await loadStatus()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to assign Gmail connection')
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleSharing = async (ownerId: string, nextValue: boolean) => {
    try {
      await apiClient.fetch(`/v1/owners/${ownerId}/gmail-sharing`, {
        method: 'PATCH',
        body: JSON.stringify({ gmailSyncShared: nextValue }),
      })
      toast.success(nextValue ? 'Household Gmail sync enabled' : 'Household Gmail sync paused')
      await loadStatus()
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

  const selfConnections = status?.selfConnections ?? []
  const activeCount = selfConnections.filter((c) => c.isEnabled && !c.needsReconnect).length
  const reconnectCount = selfConnections.filter((c) => c.needsReconnect).length
  const assignableOwners = (status?.householdSources ?? []).filter((s) => s.isCurrentUser || !s.isLinked)
  const showOwnerAssignment = assignableOwners.length > 1

  const activeSection = section
  const activeCategory =
    activeSection === GMAIL_SECTION.id || activeSection === INVESTMENTS_SECTION.id ? null : (orderProviders.categories.find((c) => c.id === activeSection) ?? null)

  // Everything beyond statements is read from email, so without a working inbox nothing else can run
  const isUsable = (c: { isEnabled: boolean; needsReconnect?: boolean }) => c.isEnabled && !c.needsReconnect
  const hasMailbox =
    selfConnections.some(isUsable) ||
    (status?.householdSources ?? []).some((s) => s.gmailSyncShared && s.connections.some(isUsable))
  // Only a category with a vendor read from email needs a mailbox (a browser-synced one does not)
  const categoryProviders = orderProviders.providers.filter((p) => p.category === activeSection)
  const needsEmail = categoryProviders.some((p) => p.source.type === 'gmail')
  const hasEmail = hasMailbox || !needsEmail
  // Backfill scans email or calls an API; a browser-synced vendor is synced with its bookmark instead
  const canBackfill = categoryProviders.some((p) => p.source.type !== 'browser')

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-bold text-xl text-foreground">
          {activeCategory ? activeCategory.label : activeSection === INVESTMENTS_SECTION.id ? INVESTMENTS_SECTION.label : 'Email'}
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {activeCategory
            ? activeCategory.description
            : activeSection === INVESTMENTS_SECTION.id
              ? 'Keep your mutual funds and stocks in Net Worth up to date, in one click: from a statement emailed to you, or from your broker. Only one source that reports all of your holdings of a kind can be on at a time.'
              : 'Connect one or more Gmail accounts to fetch bank & credit card statements. Order details for food delivery and other connectors are read from these accounts too.'}
        </p>
      </div>

      {activeSection === INVESTMENTS_SECTION.id && (
        <>
          {!hasMailbox && (
            <Card className="p-4 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-3">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-medium">No email connected</p>
                <p className="opacity-90 mt-0.5">Statements are read from your email, so those sources do not work until you connect one. Broker sources do not need it.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => onSectionChange(GMAIL_SECTION.id)} className="shrink-0">
                Connect email
              </Button>
            </Card>
          )}
          <Card className="p-4 bg-card border-border">
            <HoldingsSourcesPanel hook={holdings} disabled={!hasMailbox} />
          </Card>
        </>
      )}

      {activeCategory && !hasEmail && (
        <Card className="p-4 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-3">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">No email connected</p>
            <p className="opacity-90 mt-0.5">
              Order details are read from your email, so nothing here works until you connect one.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onSectionChange(GMAIL_SECTION.id)} className="shrink-0">
            Connect email
          </Button>
        </Card>
      )}

      {activeCategory && (
        <>
          <Card className="p-4 bg-card border-border">
            <EnrichmentProviderList
              providers={orderProviders.providers.filter((p) => p.category === activeSection)}
              loading={orderProviders.loading}
              savingId={orderProviders.savingId}
              onToggle={orderProviders.setEnabled}
              disabled={!hasEmail}
            />
          </Card>

          {canBackfill && (
            <EnrichmentBackfillCard
              key={activeCategory.id}
              categoryLabel={activeCategory.label}
              providers={categoryProviders.filter((p) => p.source.type !== 'browser')}
              disabled={!hasEmail}
            />
          )}
        </>
      )}

      {activeSection === GMAIL_SECTION.id && (
        <>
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
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-sm text-foreground">Gmail Statement Sync</h3>
                    <Badge variant="outline" className="text-2xs">Read-only</Badge>
                    {selfConnections.length > 0 && (
                      <Badge
                        variant="outline"
                        className={
                          reconnectCount > 0 && activeCount === 0
                            ? 'text-2xs text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10'
                            : 'text-2xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        }
                      >
                        {selfConnections.length} {selfConnections.length === 1 ? 'account' : 'accounts'} linked
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {selfConnections.length === 0
                      ? 'Optional. Connect personal or family Gmail accounts to auto-fetch PDF statements.'
                      : `${activeCount} active of ${selfConnections.length} connected ${selfConnections.length === 1 ? 'inbox' : 'inboxes'}. You can link additional Gmail accounts anytime.`}
                  </p>
                </div>
              </div>

              <Button
                size="sm"
                onClick={() => handleConnect()}
                disabled={!status?.oauthConfigured}
                className="gap-1.5 shrink-0"
              >
                {selfConnections.length > 0 ? <Plus className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}
                {selfConnections.length > 0 ? 'Add Gmail Account' : 'Connect Gmail'}
              </Button>
            </div>

            {selfConnections.length > 0 && (
              <div className="divide-y divide-border border-t border-border pt-1">
                {selfConnections.map((conn) => {
                  const isBusy = busyId === conn.id
                  return (
                    <div key={conn.id} className="py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm text-foreground truncate">{conn.googleEmail}</span>
                          {conn.needsReconnect ? (
                            <Badge variant="outline" className="text-2xs text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10">
                              Needs Reconnect
                            </Badge>
                          ) : conn.isEnabled ? (
                            <Badge variant="outline" className="text-2xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                              Active
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-2xs text-muted-foreground">
                              Paused
                            </Badge>
                          )}
                          {conn.ownerName && (
                            <Badge variant="outline" className="text-2xs bg-primary/10 text-primary border-primary/30">
                              {conn.ownerName}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {conn.needsReconnect
                            ? 'Authorization expired or was revoked. Reconnect to resume scanning.'
                            : !conn.isEnabled
                              ? 'Paused — excluded from statement scans.'
                              : conn.lastSyncedAt
                                ? `Last synced: ${new Date(conn.lastSyncedAt).toLocaleDateString()}`
                                : 'Ready to scan for statement PDFs'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        {showOwnerAssignment && (
                          <Select
                            value={conn.ownerId ?? UNASSIGNED_OWNER}
                            onValueChange={(val) => handleAssignOwner(conn.id, val)}
                            disabled={isBusy}
                          >
                            <SelectTrigger className="h-8 text-xs bg-background border-border w-[150px]" aria-label={`Assign ${conn.googleEmail} to household member`}>
                              <SelectValue placeholder="For member..." />
                            </SelectTrigger>
                            <SelectContent className="bg-card border-border">
                              <SelectItem value={UNASSIGNED_OWNER} className="text-xs">
                                Personal / Shared
                              </SelectItem>
                              {assignableOwners.map((owner) => (
                                <SelectItem key={owner.ownerId} value={owner.ownerId} className="text-xs">
                                  {owner.name}{owner.isCurrentUser ? ' (You)' : ''}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}

                        {conn.needsReconnect ? (
                          <Button
                            size="sm"
                            onClick={() => handleConnect({ connectionId: conn.id })}
                            disabled={!status?.oauthConfigured || isBusy}
                            className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Reconnect
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleEnabled(conn)}
                            disabled={isBusy}
                            className="gap-1.5"
                          >
                            {conn.isEnabled ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                            {conn.isEnabled ? 'Pause' : 'Enable'}
                          </Button>
                        )}

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDisconnect(conn.id, conn.googleEmail)}
                          disabled={isBusy}
                          className="gap-1.5 text-rose-700 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-400"
                        >
                          <Unplug className="h-3.5 w-3.5" />
                          Disconnect
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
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
                  {status?.isLocalMode
                    ? 'Assign connected Gmail accounts to family profiles or connect another inbox for them directly.'
                    : 'Linked household members can opt in to share their Gmail inboxes, or you can connect an inbox for unlinked members.'}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={onSwitchToHousehold} className="gap-1.5 text-xs shrink-0">
                <Link2 className="h-3.5 w-3.5" />
                Manage Household
              </Button>
            </div>

            <div className="divide-y divide-border">
              {status?.householdSources.map((src) => {
                const visibleConns = src.connections ?? []
                const canConnectForMember = !src.isCurrentUser && !src.isLinked
                return (
                  <div key={src.ownerId} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm text-foreground">{src.name}</span>
                        {src.isCurrentUser ? (
                          <Badge variant="outline" className="text-2xs">You</Badge>
                        ) : src.isLinked ? (
                          <Badge variant="outline" className="text-2xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                            Linked Profile
                          </Badge>
                        ) : visibleConns.length > 0 ? (
                          <Badge variant="outline" className="text-2xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                            Gmail Linked
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-2xs text-amber-600 dark:text-amber-400 border-amber-500/30">
                            {status?.isLocalMode ? 'Family Profile' : 'Unlinked'}
                          </Badge>
                        )}
                        {visibleConns.length > 1 && (
                          <Badge variant="outline" className="text-2xs">
                            {visibleConns.length} accounts
                          </Badge>
                        )}
                        {src.needsReconnect && (
                          <Badge variant="outline" className="text-2xs text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10">
                            Needs Reconnect
                          </Badge>
                        )}
                      </div>

                      {visibleConns.length > 0 ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {visibleConns.map((c) => (
                              <Badge
                                key={c.id}
                                variant="outline"
                                className={
                                  c.needsReconnect
                                    ? 'text-2xs border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                    : !c.isEnabled
                                      ? 'text-2xs text-muted-foreground'
                                      : 'text-2xs bg-muted/50 text-foreground'
                                }
                              >
                                {c.googleEmail}
                                {c.needsReconnect ? ' (Reconnect)' : !c.isEnabled ? ' (Paused)' : ''}
                              </Badge>
                            ))}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {src.isCurrentUser
                              ? `Syncing ${visibleConns.length} ${visibleConns.length === 1 ? 'account' : 'accounts'}`
                              : src.isLinked
                                ? `Sharing ${visibleConns.length} ${visibleConns.length === 1 ? 'inbox' : 'inboxes'}`
                                : 'Managed via your connected Gmail accounts'}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {src.isCurrentUser
                            ? 'Gmail not connected'
                            : !src.isLinked
                              ? status?.isLocalMode
                                ? 'No Gmail linked yet. Connect a Gmail account for this family member.'
                                : 'No Gmail linked yet. Connect one for them directly, or link their profile in Household.'
                              : !src.gmailSyncShared
                                ? 'Linked, but household Gmail sharing is not opted in.'
                                : 'Opted in, waiting for them to connect their Gmail.'}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {src.lastSyncedAt && (
                        <span className="text-2xs text-muted-foreground">
                          Last synced: {new Date(src.lastSyncedAt).toLocaleDateString()}
                        </span>
                      )}
                      {canConnectForMember && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleConnect({ ownerId: src.ownerId })}
                          disabled={!status?.oauthConfigured}
                          className="gap-1.5 text-xs"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {visibleConns.length > 0 ? 'Add Gmail' : 'Connect Gmail'}
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>

          {/* Households you are sharing with */}
          {(status?.sharedHouseholds.length ?? 0) > 0 && (
            <Card className="p-4 bg-card border-border space-y-3">
              <h3 className="font-semibold text-foreground text-sm">Your Gmail Statement Sharing</h3>
              <div className="divide-y divide-border">
                {status!.sharedHouseholds.map((sh) => (
                  <div key={sh.ownerId} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Household with {sh.householdOwnerName} <span className="text-muted-foreground">({sh.memberName})</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {sh.householdOwnerEmail}
                        {sh.connectedEmails && sh.connectedEmails.length > 0
                          ? ` · Sharing: ${sh.connectedEmails.join(', ')}`
                          : ''}
                      </p>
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
        </>
      )}
    </div>
  )
}
