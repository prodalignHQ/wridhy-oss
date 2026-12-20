# @wridhy/enrichers

Vendor order enrichment: reads a vendor's order email (Swiggy, Zomato, …) and adds the restaurant, items and bill to the matching bank transaction.

- **Write or change an enricher, add a category:** [devdocs/guides/02-enrichers/README.md](../../devdocs/guides/02-enrichers/README.md)
- **Providers:** `src/providers/`, listed in `src/registry.ts`
- **Categories (Connectors menus):** `src/categories.ts`
- **Worked example:** `examples/fuel-station.provider.ts`
- **Try a provider on a saved email:** `pnpm --filter @wridhy/enrichers try <provider> <file.eml> --lines`
- **Tests:** `pnpm --filter @wridhy/enrichers test`
