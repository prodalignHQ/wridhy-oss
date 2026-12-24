# @wridhy/holdings

Holdings sources keep Net Worth up to date: they read what a household owns now (units, value, amount invested) from a statement emailed as a PDF, or from a broker's API. A provider owns its whole flow (credentials, where it reads from, any sign-in, and the words the screens show) and implements `sync(ctx)` for one person. The app runs it and writes the result.

- **Write or change a source:** [docs/customization/holdings.md](../../docs/customization/holdings.md)
- **Providers:** `src/providers/`, listed in `src/registry.ts` (the only other file a new source touches)
- **The contract:** `src/types.ts` (`HoldingsProvider`, `HoldingsSyncContext`, `HoldingsSyncOutput`)
- **Matching holdings to Net Worth rows:** `src/match.ts`. **Which sources may be on together:** `src/conflicts.ts`
- **Worked examples (not registered):** `examples/example-statement.provider.ts` (PDF in the mailbox), `examples/example-broker.provider.ts` (broker API with a key)
- **See what a statement PDF's text looks like:** `pnpm --filter @wridhy/holdings text <file.pdf> [password]`
- **Tests:** `pnpm --filter @wridhy/holdings test`
