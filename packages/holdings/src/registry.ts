import type { HoldingAssetClass, HoldingCoverage, HoldingsProvider } from './types.js'
import { casMutualFundsProvider } from './providers/cas-mutual-funds.provider.js'

// Add a source by writing a provider and listing it here
const providers: HoldingsProvider[] = [casMutualFundsProvider]

const registry = new Map<string, HoldingsProvider>()
for (const p of providers) {
  if (registry.has(p.id)) throw new Error(`Holdings provider id "${p.id}" is used twice. Ids must be unique.`)
  registry.set(p.id, p)
}

export function getHoldingsProvider(id: string): HoldingsProvider | undefined {
  return registry.get(id)
}

export interface HoldingsProviderInfo {
  id: string
  displayName: string
  description: string
  assetClass: HoldingAssetClass
  coverage: HoldingCoverage
  source: { type: 'gmail'; sender: string; subjectPrefix: string }
  credentials: HoldingsProvider['credentials']
}

export function listHoldingsProviders(): HoldingsProviderInfo[] {
  return providers.map(({ id, displayName, description, assetClass, coverage, source, credentials }) => ({
    id,
    displayName,
    description,
    assetClass,
    coverage,
    source: { ...source },
    credentials,
  }))
}
