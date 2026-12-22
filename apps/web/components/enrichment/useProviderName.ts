'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api'

// One request shared by every row, made the first time a name is needed
let names: Promise<Map<string, string>> | null = null

function loadNames() {
  names ??= apiClient
    .fetch<{ providers: Array<{ id: string; displayName: string }> }>('/v1/enrichment/providers')
    .then((data) => new Map(data.providers.map((p) => [p.id, p.displayName])))
    .catch(() => {
      names = null // try again next time
      return new Map<string, string>()
    })
  return names
}

/** The display name of a provider ("Swiggy"), falling back to its id until it is known. */
export function useProviderName(providerId: string): string {
  const [name, setName] = useState(providerId)
  useEffect(() => {
    let live = true
    void loadNames().then((map) => {
      if (live) setName(map.get(providerId) ?? providerId)
    })
    return () => {
      live = false
    }
  }, [providerId])
  return name
}
