# @wridhy/enrichers

Vendor order enrichment: reads a vendor's order (from its email, or its API) and adds the restaurant, items and bill to the matching bank transaction. A provider is a **source** (where records come from), a **parser** (record → order) and a **matcher** (which bank rows it pays for).

- **Write or change an enricher, add a category:** [docs/customization/enrichers.md](../../docs/customization/enrichers.md)
- **Providers:** `src/providers/`, listed in `src/registry.ts`
- **Categories (Connectors menus):** `src/categories.ts`
- **Worked examples:** `examples/fuel-station.provider.ts` (email source), `examples/fuel-api.provider.ts` (API source)
- **Try a provider on a saved record:** `pnpm --filter @wridhy/enrichers try <provider> <file.eml|file.json> --lines`
- **Tests:** `pnpm --filter @wridhy/enrichers test`
