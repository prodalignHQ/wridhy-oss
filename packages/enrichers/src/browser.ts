/**
 * IDs of browser-sourced enrichment providers.
 * Listed here with no runtime imports so both `@wridhy/enrichers` and the Next.js static export
 * (`apps/web/app/(app)/sync/[providerId]/page.tsx`) can read them without pulling Node-only deps.
 */
export const BROWSER_PROVIDER_IDS = ['blinkit'] as const

export function listBrowserProviderIds(): readonly string[] {
  return BROWSER_PROVIDER_IDS
}
