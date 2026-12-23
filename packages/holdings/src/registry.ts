import type { HoldingAssetClass, HoldingCoverage, HoldingsProvider } from './types.js'
import { assertValidSetup } from './setup.js'
import { casMutualFundsProvider } from './providers/cas-mutual-funds.provider.js'
import { zerodhaStocksProvider } from './providers/zerodha-stocks.provider.js'

// Add a source by writing a provider and listing it here
const providers: HoldingsProvider[] = [casMutualFundsProvider, zerodhaStocksProvider]

const registry = new Map<string, HoldingsProvider>()
for (const p of providers) {
  if (registry.has(p.id)) throw new Error(`Holdings provider id "${p.id}" is used twice. Ids must be unique.`)
  assertValidSetup(p)
  registry.set(p.id, p)
}

export function getHoldingsProvider(id: string): HoldingsProvider | undefined {
  return registry.get(id)
}

/** What the browser is told about a provider: its words and fields, never its code. */
export interface HoldingsProviderInfo {
  id: string
  displayName: string
  description: string
  assetClass: HoldingAssetClass
  coverage: HoldingCoverage
  howItWorks: string
  readsFrom: string
  credentialsNoun: string
  needs: readonly string[]
  consentText: string
  backfillLabel: string
  needsMailbox: boolean
  /** Its own "Set me up": the screens to walk through, then what the app asks for consent */
  setup: HoldingsProvider['setup']
  /** Present when a sync needs the person to sign in first */
  login: { label: string; help: string } | null
}

export function listHoldingsProviders(): HoldingsProviderInfo[] {
  return providers.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    description: p.description,
    assetClass: p.assetClass,
    coverage: p.coverage,
    howItWorks: p.howItWorks,
    readsFrom: p.readsFrom,
    credentialsNoun: p.credentialsNoun,
    needs: p.needs,
    consentText: p.consentText,
    backfillLabel: p.backfillLabel,
    needsMailbox: p.needsMailbox,
    setup: p.setup,
    login: p.login ? { label: p.login.label, help: p.login.help } : null,
  }))
}
