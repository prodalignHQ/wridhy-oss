# Wridhy Customization & Developer Architecture

This section covers how to extend, customize, and contribute to Wridhy.

---

## Guides in This Section

- **[Writing Bank Statement Parsers](./parsers.md)**
  How to write, test, and register parsers for new banks, including banks that issue several statement formats (CSV, XLS, XLSX, PDF). Includes a ready prompt for AI agents.

- **[Writing Enrichers](./enrichers.md)**
  How to add a vendor (Swiggy, Zomato, a fuel station…) or a whole category to Settings → Connectors, so a bank transaction gains items and bill details read from the vendor's email or API. Covers sources (Gmail, HTTP API) and how credentials are stored. Includes worked examples and a ready prompt for AI agents.

- **[Writing Holdings Sources](./holdings.md)**
  How to add a source that keeps Net Worth up to date: a statement emailed as a PDF (like the CDSL CAS) or a broker's API (like Zerodha), including brokers that need a sign-in each day. A provider owns its whole flow and declares its own screen text, so a new source is one file and one registry line. Includes worked examples and a ready prompt for AI agents.

- **[AI Agent & Core Developer Guide](./ai-agent-guide.md)**
  **Essential reading for AI coding agents and human engineers.** Covers the strict architectural rules of this codebase, including Dual-Database synchronization, query dialect portability, polyfills, and asset embedding for single-binary compilation.

- **[Rules Engine & Categories](./rules-and-categories.md)**
  How the categorization engine works, how to change the default categories and rules, and how automated transaction classification rules are evaluated.
