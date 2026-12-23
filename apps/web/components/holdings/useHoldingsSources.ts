'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'

export interface HoldingsSourceInfo {
  id: string
  displayName: string
  description: string
  assetClass: 'mutual_fund' | 'stock'
  /** `all`: everything under the PAN (a CAS). `account`: one broker's account. */
  coverage: 'all' | 'account'
  source: { type: 'gmail'; sender: string; subjectPrefix: string }
  credentials: Array<{ key: string; label: string; secret?: boolean; help?: string; optional?: boolean }>
  enabled: boolean
  /** One entry per household member: whose PAN is on file, and whether it still opens statements */
  owners: OwnerConnection[]
}

export interface OwnerConnection {
  ownerId: string
  ownerName: string
  /** This is the signed-in person */
  isMe: boolean
  /** The signed-in person may add or remove this PAN, and sync for them: themselves, or (as admin) a profile nobody logs in as */
  canEdit: boolean
  connected: boolean
  status: 'active' | 'invalid' | null
  lastSyncedAt: string | null
}

/** A source can be synced by the signed-in person once a PAN they may act for is on file and not refused. */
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

  const sync = async (id: string, backfill: boolean): Promise<HoldingsSyncResult | null> => {
    setSavingId(id)
    try {
      const result = await apiClient.fetch<HoldingsSyncResult>(`/v1/holdings/sources/${id}/sync`, {
        method: 'POST',
        body: JSON.stringify({ backfill }),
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

  return { sources, loading, savingId, setEnabled, saveCredentials, removeCredentials, sync, reload: load }
}
