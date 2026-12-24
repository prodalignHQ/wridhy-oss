import type {
  CredentialField,
  EmailEnrichmentProvider,
  EnrichmentCategoryDef,
  EnrichmentProvider,
} from './types.js'
import { ENRICHMENT_CATEGORIES } from './categories.js'
import { swiggyProvider } from './providers/swiggy.provider.js'
import { zomatoProvider } from './providers/zomato.provider.js'
import { blinkitProvider } from './providers/blinkit.provider.js'
import { BROWSER_PROVIDER_IDS } from './browser.js'

// Add a new vendor by writing a provider and listing it here
const providers: EnrichmentProvider[] = [swiggyProvider, zomatoProvider, blinkitProvider]

const registry = new Map<string, EnrichmentProvider>()
const categoryIds = new Set(ENRICHMENT_CATEGORIES.map((c) => c.id))

// Fail at start-up, with a message that says what to fix, rather than later in a menu
for (const provider of providers) {
  if (registry.has(provider.id)) {
    throw new Error(`Enrichment provider id "${provider.id}" is used twice. Ids must be unique.`)
  }
  if (!categoryIds.has(provider.category)) {
    throw new Error(
      `Enrichment provider "${provider.id}" uses category "${provider.category}", which is not in ` +
        `packages/enrichers/src/categories.ts. Add it there, or use one of: ${[...categoryIds].join(', ')}.`
    )
  }
  if (provider.source.type === 'api') {
    const keys = new Set<string>()
    for (const field of provider.source.credentials) {
      if (!field.key || !field.label) {
        throw new Error(`Enrichment provider "${provider.id}" has a credential field without a key or label.`)
      }
      if (keys.has(field.key)) {
        throw new Error(`Enrichment provider "${provider.id}" lists the credential field "${field.key}" twice.`)
      }
      keys.add(field.key)
    }
  }
  if (provider.source.type === 'browser') {
    if (!BROWSER_PROVIDER_IDS.includes(provider.id as (typeof BROWSER_PROVIDER_IDS)[number])) {
      throw new Error(
        `Browser enrichment provider "${provider.id}" must also be listed in packages/enrichers/src/browser.ts (BROWSER_PROVIDER_IDS).`
      )
    }
    let origin: URL | null = null
    try {
      origin = new URL(provider.source.origin)
    } catch {
      // reported below
    }
    if (!origin || origin.origin !== provider.source.origin || origin.protocol !== 'https:') {
      throw new Error(`Enrichment provider "${provider.id}" needs a source.origin like "https://example.com" (https, no path).`)
    }
  }
  registry.set(provider.id, provider)
}

export function getEnrichmentProvider(id: string): EnrichmentProvider | undefined {
  return registry.get(id)
}

/** What the app tells the browser about a provider's source. Never includes stored values. A browser source includes its script, which the bookmark runs. */
export type EnrichmentSourceInfo =
  | { type: 'gmail'; senders: readonly string[] }
  | { type: 'api'; credentials: readonly CredentialField[] }
  | { type: 'browser'; origin: string; openUrl: string; script: string }

export interface EnrichmentProviderInfo {
  id: string
  displayName: string
  category: string
  source: EnrichmentSourceInfo
}

export function listEnrichmentProviders(): EnrichmentProviderInfo[] {
  return providers.map(({ id, displayName, category, source }) => ({
    id,
    displayName,
    category,
    source:
      source.type === 'gmail'
        ? { type: 'gmail', senders: source.senders }
        : source.type === 'api'
          ? { type: 'api', credentials: source.credentials }
          : { type: 'browser', origin: source.origin, openUrl: source.openUrl, script: source.script },
  }))
}

/** The categories that have at least one provider, in the order they are declared. */
export function listEnrichmentCategories(): EnrichmentCategoryDef[] {
  const used = new Set(providers.map((p) => p.category))
  return ENRICHMENT_CATEGORIES.filter((c) => used.has(c.id)).map((c) => ({ ...c }))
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
  selected: readonly EmailEnrichmentProvider[],
  afterStr: string,
  beforeStr: string
): string {
  const senders = Array.from(new Set(selected.flatMap((p) => p.source.senders)))
  const hints = Array.from(new Set(selected.flatMap((p) => (p.source.searchHint ? [p.source.searchHint] : []))))
  const parts = [`from:(${senders.join(' OR ')})`]
  // Hints are alternatives across vendors, so only apply one when every provider shares it
  if (hints.length === 1 && selected.every((p) => p.source.searchHint === hints[0])) parts.push(hints[0]!)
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
