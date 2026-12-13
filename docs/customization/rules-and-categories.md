# Rules Engine, Merchants & Categories

This guide explains how Wridhy organizes financial taxonomy, runs automated categorization, and normalizes merchant names.

---

## 1. Category Hierarchy & Default Categories

Categories in Wridhy classify transactions into income, expenses, investments, or transfers.

### Default Categories vs. Your Own
Every household has its own categories and rules; nothing is shared between households.
- **Default categories and rules** are copied into a household when it is created (e.g. *Food & Dining*, *Transport*, *Investments*, *Utilities*). The list is in `packages/db/src/defaults.ts`. They can be edited or deleted, except the core income, investment and transfer categories.
- **Your own categories** can have custom icons, hex colors and parent categories.

### Category Types
Every category belongs to one of four primary types:
- `expense`: Money spent on goods and services (groceries, dining, entertainment).
- `income`: Money earned (salary, dividends, freelance, interest).
- `investment`: Money moved into wealth accumulation assets (mutual funds, stocks, real estate).
- `transfer`: Neutral money movements between accounts owned by the same user (paying a credit card bill from savings).

---

## 2. Automated Categorization Rules Engine

The rules engine lives in `packages/rules-engine/src/rules-engine.ts`. When a bank statement is imported, transactions pass through the rules engine before saving to the database.

### Rule Evaluation Order
Rules are evaluated in order of `priority` (ascending: 1, 2, 3...):

```typescript
export interface Rule {
  id: string
  pattern: string
  matchType: 'contains' | 'exact' | 'starts_with' | 'regex'
  categoryId: string
  priority: number
}
```

- If a rule matches a transaction's description or merchant name, the transaction is automatically assigned that `categoryId`.
- Higher priority rules take precedence over lower priority rules.
- If no user rule matches, merchant normalization mapping is checked.
- If no merchant matches, the transaction is left uncategorized.

---

## 3. Merchant Normalization

Bank statement descriptions often contain cryptic terminal codes, dates, and locations (e.g., `POS 40128394 SWIGGY BANGALORE IN`).

Wridhy normalizes these via the `merchants` table:
- `rawPatterns`: Comma-separated list or regex pattern matching messy raw text.
- `normalizedName`: Clean human-readable brand name (e.g., `Swiggy`).
- `defaultCategoryId`: Automatically categorizes transactions matching this merchant if no higher-priority user rule overrides it.
