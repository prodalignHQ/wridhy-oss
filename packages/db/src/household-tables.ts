/** SQL names of the tables whose rows belong to a household. */
export const HOUSEHOLD_TABLES = [
  'owners',
  'financial_accounts',
  'categories',
  'merchants',
  'categorization_rules',
  'statements',
  'transactions',
  'transaction_enrichments',
  'invoices',
  'assets',
  'liabilities',
  'net_worth_snapshots',
  'net_worth_drafts',
  'financial_year_incomes',
  'salary_sources',
  'salary_revisions',
] as const
