import type { EnrichmentProvider } from './types.js'
import { swiggyProvider } from './providers/swiggy.provider.js'
import { zomatoProvider } from './providers/zomato.provider.js'

// Add a new vendor by writing a provider and listing it here
const providers: EnrichmentProvider[] = [swiggyProvider, zomatoProvider]

const registry = new Map(providers.map((p) => [p.id, p]))

export function getEnrichmentProvider(id: string): EnrichmentProvider | undefined {
  return registry.get(id)
}

export function listEnrichmentProviders(): Array<{ id: string; displayName: string; category: string; senders: readonly string[] }> {
  return providers.map(({ id, displayName, category, senders }) => ({ id, displayName, category, senders }))
}

/** Resolves ids to providers, dropping unknown ones. */
export function resolveEnrichmentProviders(ids: readonly string[]): EnrichmentProvider[] {
  return ids.flatMap((id) => {
    const provider = registry.get(id)
    return provider ? [provider] : []
  })
}

/** The Gmail search query that finds order emails of the given providers in [after, before). */
export function buildEnrichmentSearchQuery(
  selected: readonly EnrichmentProvider[],
  afterStr: string,
  beforeStr: string
): string {
  const senders = Array.from(new Set(selected.flatMap((p) => p.senders)))
  const hints = Array.from(new Set(selected.flatMap((p) => (p.searchHint ? [p.searchHint] : []))))
  const parts = [`from:(${senders.join(' OR ')})`]
  // Hints are alternatives across vendors, so only apply one when every provider shares it
  if (hints.length === 1 && selected.every((p) => p.searchHint === hints[0])) parts.push(hints[0]!)
  parts.push(`after:${afterStr}`, `before:${beforeStr}`)
  return parts.join(' ')
}

/** The provider whose emails explain this bank narration, if any. */
export function providerForTransaction(
  selected: readonly EnrichmentProvider[],
  text: string
): EnrichmentProvider | undefined {
  return selected.find((p) => p.matchesTransaction(text))
}
