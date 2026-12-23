'use client'

import { PanConsentForm } from './PanConsentForm'
import { useHoldingsSources } from './useHoldingsSources'

/**
 * In the signed-in person's own Profile: their PAN and consent for each investment source the
 * household turned on. Each person does this for themselves, so nobody enters another's PAN.
 */
export function MyInvestmentSources() {
  const hook = useHoldingsSources()
  const mine = hook.sources
    .filter((s) => s.enabled)
    .map((s) => ({ source: s, owner: s.owners.find((o) => o.isMe) }))
    .filter((x) => x.owner)
  if (hook.loading || mine.length === 0) return null

  return (
    <div className="mt-8 space-y-3">
      <div>
        <h3 className="font-semibold text-sm text-foreground">Investment statements</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Your household uses these to keep Net Worth up to date. Nothing is read for you until you add your PAN and agree.
        </p>
      </div>
      {mine.map(({ source, owner }) => (
        <div key={source.id} className="rounded-lg border border-border p-3 space-y-2">
          <p className="text-sm font-medium text-foreground">{source.displayName}</p>
          <PanConsentForm source={source} owner={owner!} hook={hook} />
        </div>
      ))}
    </div>
  )
}
