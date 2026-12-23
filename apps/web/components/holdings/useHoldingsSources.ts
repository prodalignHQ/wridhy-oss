'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'

export interface SetupFieldInfo {
  key: string
  label: string
  type?: 'text' | 'select' | 'toggle'
  options?: Array<{ value: string; label: string }>
  default?: string
  secret?: boolean
  help?: string
  placeholder?: string
  optional?: boolean
  advanced?: boolean
  uppercase?: boolean
}

/** One screen of a source's own "Set me up", declared by the source. */
export type SetupStepInfo =
  | {
      kind: 'guide'
      title: string
      lead?: string
      steps?: string[]
      copy?: Array<{ label: string; value: string }>
      note?: string
      links?: Array<{ label: string; url: string }>
    }
  | { kind: 'fields'; title: string; intro?: string; fields: SetupFieldInfo[] }

export interface HoldingsSourceInfo {
  id: string
  displayName: string
  description: string
  assetClass: 'mutual_fund' | 'stock'
  /** `all`: everything held under the investor's PAN (a CAS). `account`: one broker's account. */
  coverage: 'all' | 'account'
  // The source says all of this about itself, so no screen needs to know it by name
  /** One line on how it gets the data */
  howItWorks: string
  /** "No <readsFrom> was read." */
  readsFrom: string
  /** What each person gives: `PAN`, `API keys` */
  credentialsNoun: string
  /** What to have ready before setup */
  needs: string[]
  /** The sentence agreed to when saving */
  consentText: string
  /** What the "also correct past snapshots" box promises */
  backfillLabel: string
  /** Reads from email: needs a connected mailbox */
  needsMailbox: boolean
  /** A step the person completes on the source's own site before a sync */
  login: { label: string; help: string } | null
  /** The source's own setup screens, in order */
  setup: SetupStepInfo[]
  enabled: boolean
  /** One entry per household member: whose credentials are on file, and whether they still work */
  owners: OwnerConnection[]
}

export interface OwnerConnection {
  ownerId: string
  ownerName: string
  /** This is the signed-in person */
  isMe: boolean
  /** The signed-in person may add or remove these credentials, and sync for them: themselves, or (as admin) a profile nobody logs in as */
  canEdit: boolean
  connected: boolean
  /** The non-secret values this person saved, to pre-fill the form. Saved secrets are never here */
  settings: Record<string, string>
  status: 'active' | 'invalid' | null
  lastSyncedAt: string | null
}

/** A source can be synced by the signed-in person once credentials they may act for are on file and not refused. */
export const isReady = (s: HoldingsSourceInfo) => s.enabled && s.owners.some((o) => o.canEdit && o.connected && o.status !== 'invalid')

export interface HoldingsSyncResult {
  providerId: string
  asOf: string | null
  statementsRead: number
  created: number
  updated: number
  unchanged: number
  notInStatement: string[]
  owners: Array<{ ownerId: string; name: string; asOf: string }>
  snapshotsBackfilled: number
  /** A broker source: people who have to log in again before they can be synced */
  loginRequired: Array<{ ownerId: string; name: string }>
  needsReconnectEmails: string[]
  problems: string[]
  changes: Array<{ name: string; action: 'created' | 'updated' | 'unchanged'; value: number; previousValue: number | null }>
}

/** The other enabled source a source cannot be turned on with, mirroring the server's rule. */
export function conflictFor(source: HoldingsSourceInfo, all: HoldingsSourceInfo[]): HoldingsSourceInfo | null {
  return (
    all.find(
      (o) => o.id !== source.id && o.enabled && o.assetClass === source.assetClass && (o.coverage === 'all' || source.coverage === 'all')
    ) ?? null
  )
}

export function useHoldingsSources(enabled = true) {
  const [sources, setSources] = useState<HoldingsSourceInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await apiClient.fetch<{ sources: HoldingsSourceInfo[] }>('/v1/holdings/sources')
      setSources(data.sources)
    } catch {
      toast.error('Failed to load investment sources')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (enabled) load()
  }, [enabled, load])

  const setEnabled = async (id: string, on: boolean) => {
    const next = sources.filter((s) => (s.id === id ? on : s.enabled)).map((s) => s.id)
    setSavingId(id)
    try {
      await apiClient.fetch('/v1/holdings/sources', { method: 'PUT', body: JSON.stringify({ enabled: next }) })
      setSources((prev) => prev.map((s) => (s.id === id ? { ...s, enabled: on } : s)))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update investment sources')
    } finally {
      setSavingId(null)
    }
  }

  const saveCredentials = async (id: string, ownerId: string, values: Record<string, string>) => {
    setSavingId(id)
    try {
      await apiClient.fetch(`/v1/holdings/sources/${id}/credentials`, {
        method: 'PUT',
        body: JSON.stringify({ ownerId, values, consent: true }),
      })
      await load()
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save')
      return false
    } finally {
      setSavingId(null)
    }
  }

  /** `login.ownerId` syncs just that person; `loginResult` is what a broker's login step returned. */
  const sync = async (
    id: string,
    backfill: boolean,
    login?: { ownerId: string; loginResult?: string }
  ): Promise<HoldingsSyncResult | null> => {
    setSavingId(id)
    try {
      const result = await apiClient.fetch<HoldingsSyncResult>(`/v1/holdings/sources/${id}/sync`, {
        method: 'POST',
        body: JSON.stringify({ backfill, ...login }),
      })
      await load()
      return result
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sync failed')
      return null
    } finally {
      setSavingId(null)
    }
  }

  /** Where a person logs in at the broker. Built on the server from their saved keys. */
  const loginUrl = async (id: string, ownerId: string): Promise<string | null> => {
    try {
      const data = await apiClient.fetch<{ url: string }>(`/v1/holdings/sources/${id}/login-url?ownerId=${ownerId}`)
      return data.url
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start the login')
      return null
    }
  }

  const removeCredentials = async (id: string, ownerId: string) => {
    setSavingId(id)
    try {
      await apiClient.fetch(`/v1/holdings/sources/${id}/credentials?ownerId=${ownerId}`, { method: 'DELETE' })
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove')
    } finally {
      setSavingId(null)
    }
  }

  return { sources, loading, savingId, setEnabled, saveCredentials, removeCredentials, sync, loginUrl, reload: load }
}
