"use client";

import { ConnectionRow } from "./ConnectionRow";
import { useHoldingsSources } from "./useHoldingsSources";

/**
 * In the signed-in person's own Profile: their credentials and consent for each investment source
 * the household turned on. What a source asks for, and the consent wording, come from the source
 * itself (a PAN, broker keys…). Each person does this for themselves, so nobody enters another's.
 */
export function MyInvestmentSources() {
  const hook = useHoldingsSources();
  const mine = hook.sources
    .filter((s) => s.enabled)
    .map((s) => ({ source: s, owner: s.owners.find((o) => o.isMe) }))
    .filter((x) => x.owner);
  if (hook.loading || mine.length === 0) return null;

  return (
    <div className="mt-8 space-y-3">
      <div>
        <h3 className="font-semibold text-sm text-foreground">
          Investment sources
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Your household uses these to keep Net Worth up to date. Nothing is
          read for you until you set each one up and agree.
        </p>
      </div>
      <div className="rounded-lg border border-border px-3 divide-y divide-border">
        {mine.map(({ source, owner }) => (
          <div key={source.id} className="py-2">
            <p className="text-xs font-medium text-muted-foreground">{source.displayName}</p>
            <ConnectionRow source={source} owner={owner!} hook={hook} />
          </div>
        ))}
      </div>
    </div>
  );
}
