'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'

export interface EnrichmentProviderInfo {
  id: string
  displayName: string
  category: string
  senders: string[]
  enabled: boolean
}

/** The vendors that can add order details, with the household's opt-in state. */
export function useEnrichmentProviders(enabled = true) {
  const [providers, setProviders] = useState<EnrichmentProviderInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setProviders(await apiClient.fetch<EnrichmentProviderInfo[]>('/v1/enrichment/providers'))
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

  return { providers, loading, savingId, setEnabled, enabledIds: providers.filter((p) => p.enabled).map((p) => p.id) }
}
