'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'

export interface EnrichmentCategoryInfo {
  id: string
  label: string
  description: string
  /** lucide icon name, kebab-case */
  icon: string
}

export type EnrichmentSourceInfo =
  | { type: 'gmail'; senders: string[] }
  | { type: 'api'; credentials: Array<{ key: string; label: string; secret?: boolean; help?: string; optional?: boolean }> }
  /** Read by the user's own browser on the vendor's site, through the Sync bookmark */
  | { type: 'browser'; origin: string; openUrl: string; script: string }

export interface EnrichmentProviderInfo {
  id: string
  displayName: string
  category: string
  /** Where the vendor's orders come from: the connected mailbox, or the vendor's API */
  source: EnrichmentSourceInfo
  enabled: boolean
  /** API vendors only: whether the household has stored credentials, and whether they still work */
  connection?: { connected: boolean; status: 'active' | 'invalid' | null; lastSyncedAt: string | null }
}

/** The vendors that can add order details, with the household's opt-in state. */
export function useEnrichmentProviders(enabled = true) {
  const [providers, setProviders] = useState<EnrichmentProviderInfo[]>([])
  const [categories, setCategories] = useState<EnrichmentCategoryInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await apiClient.fetch<{
        categories: EnrichmentCategoryInfo[]
        providers: EnrichmentProviderInfo[]
      }>('/v1/enrichment/providers')
      setCategories(data.categories)
      setProviders(data.providers)
    } catch {
      toast.error('Failed to load order providers')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (enabled) load()
  }, [enabled, load])

  const setEnabled = async (id: string, enabled: boolean) => {
    const next = providers.filter((p) => (p.id === id ? enabled : p.enabled)).map((p) => p.id)
    setSavingId(id)
    try {
      await apiClient.fetch('/v1/enrichment/providers', {
        method: 'PUT',
        body: JSON.stringify({ enabled: next }),
      })
      setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, enabled } : p)))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update order providers')
    } finally {
      setSavingId(null)
    }
  }

  return { providers, categories, loading, savingId, setEnabled, enabledIds: providers.filter((p) => p.enabled).map((p) => p.id) }
}
