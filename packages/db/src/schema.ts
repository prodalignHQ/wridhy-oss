import { pgTable, text, timestamp, uuid, integer, numeric, boolean, jsonb, pgEnum, date, uniqueIndex, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'

// ─── Enums ───────────────────────────────────────────────────────────────────

export const accountTypeEnum = pgEnum('account_type', ['bank', 'credit_card', 'wallet', 'investment'])
export const transactionTypeEnum = pgEnum('transaction_type', ['debit', 'credit'])
export const ruleSourceEnum = pgEnum('rule_source', ['system', 'user'])
export const matchFieldEnum = pgEnum('match_field', ['merchant', 'description', 'amount'])
export const matchTypeEnum = pgEnum('match_type', ['contains', 'equals', 'regex', 'gt', 'lt'])
export const assetTypeEnum = pgEnum('asset_type', [
  'mutual_fund',
  'stock',
  'fixed_deposit',
  'recurring_deposit',
  'ppf',
  'savings_account',
  'real_estate',
  'crypto',
  'cash',
  'other'
])
export const liabilityTypeEnum = pgEnum('liability_type', ['home_loan', 'car_loan', 'credit_card', 'student_loan', 'personal_loan', 'other'])
export const equityDebtTagEnum = pgEnum('equity_debt_tag', ['equity', 'debt', 'mixed', 'cash'])
export const categoryTypeEnum = pgEnum('category_type', ['expense', 'investment', 'income', 'transfer'])
export const invoiceStatusEnum = pgEnum('invoice_status', ['draft', 'generated'])

// ─── Users ───────────────────────────────────────────────────────────────────

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const accounts = pgTable('accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at'),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const verifications = pgTable('verifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// ─── Households ──────────────────────────────────────────────────────────────
// The tenant boundary for shared financial data. `household_id` on each data table
// says whose it is; `user_id` there only records which member entered the row.
// It is nullable so existing databases can be upgraded in place (see household.ts).

export const households = pgTable('households', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  // Ids of the order-enrichment providers (e.g. "swiggy") this household opted in to read emails from
  enrichmentProviders: jsonb('enrichment_providers').$type<string[]>().notNull().default([]),
  // Ids of the holdings sources (e.g. "cas-mutual-funds") that keep this household's Net Worth up to date
  holdingsSources: jsonb('holdings_sources').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// A login bound to the person (owner) it is inside a household
export const householdMembers = pgTable('household_members', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().unique().references((): AnyPgColumn => owners.id, { onDelete: 'cascade' }),
  role: text('role', { enum: ['admin', 'member'] }).notNull().default('member'),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
})

// ─── Owners ──────────────────────────────────────────────────────────────────

export const owners = pgTable('owners', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  linkedUserId: uuid('linked_user_id').references(() => users.id, { onDelete: 'set null' }),
  gmailSyncShared: boolean('gmail_sync_shared').notNull().default(false),
  name: text('name').notNull(),
  notes: text('notes'),
  color: text('color').notNull().default('indigo'), // from fixed palette
  isDefault: boolean('is_default').notNull().default(false), // true for "Self"
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const ownerLinkInvites = pgTable('owner_link_invites', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => owners.id, { onDelete: 'cascade' }),
  createdByUserId: uuid('created_by_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// ─── Gmail Connections ────────────────────────────────────────────────────────

export const gmailConnections = pgTable('gmail_connections', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'set null' }),
  googleEmail: text('google_email').notNull(),
  accessToken: text('access_token').notNull(), // encrypted
  refreshToken: text('refresh_token').notNull(), // encrypted
  tokenExpiresAt: timestamp('token_expires_at').notNull(),
  scope: text('scope').notNull(),
  isEnabled: boolean('is_enabled').notNull().default(true),
  needsReconnect: boolean('needs_reconnect').notNull().default(false),
  lastSyncedAt: timestamp('last_synced_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('idx_gmail_connections_user_email').on(table.userId, table.googleEmail),
])

export const gmailProcessedMessages = pgTable('gmail_processed_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  gmailConnectionId: uuid('gmail_connection_id').notNull().references(() => gmailConnections.id, { onDelete: 'cascade' }),
  messageId: text('message_id').notNull(),
  subject: text('subject'),
  fromEmail: text('from_email'),
  receivedAt: timestamp('received_at'),
  status: text('status').notNull(), // 'imported' | 'locked' | 'skipped' | 'failed'
  statementId: uuid('statement_id').references(() => statements.id, { onDelete: 'set null' }),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// ─── Financial Accounts ───────────────────────────────────────────────────────

export const financialAccounts = pgTable('financial_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // Who holds it. NULL means whoever added it, unless it is joint
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'set null' }),
  isJoint: boolean('is_joint').notNull().default(false),
  accountName: text('account_name').notNull(),
  accountType: accountTypeEnum('account_type').notNull(),
  bankId: text('bank_id').notNull(), // e.g. "icici_savings", "icici_credit"
  bankName: text('bank_name').notNull(),
  cardKind: text('card_kind'), // e.g. "Amazon Pay", "Rubyx"
  cardFirst4: text('card_first4'),
  cardLast4: text('card_last4'),
  accountNumber: text('account_number'), // encrypted full account/card number if provided
  pdfPassword: text('pdf_password'), // encrypted
  currency: text('currency').notNull().default('INR'),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// ─── Categories ───────────────────────────────────────────────────────────────
// userId NULL = system-level category

export const categories = pgTable('categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: categoryTypeEnum('type').notNull().default('expense'),
  icon: text('icon'), // emoji or icon name
  color: text('color').notNull().default('#6366f1'),
  parentId: uuid('parent_id'), // self-referencing for subcategories
  isSystem: boolean('is_system').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// ─── Merchants ────────────────────────────────────────────────────────────────

export const merchants = pgTable('merchants', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  rawPatterns: jsonb('raw_patterns').notNull().$type<string[]>(), // e.g. ["AMZN", "Amazon Pay"]
  normalizedName: text('normalized_name').notNull(),
  defaultCategoryId: uuid('default_category_id').references(() => categories.id),
  isSystem: boolean('is_system').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// ─── Categorization Rules ─────────────────────────────────────────────────────

export const categorizationRules = pgTable('categorization_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  matchField: matchFieldEnum('match_field').notNull(),
  matchType: matchTypeEnum('match_type').notNull(),
  matchValue: text('match_value').notNull(),
  categoryId: uuid('category_id').notNull().references(() => categories.id),
  priority: integer('priority').notNull().default(500), // lower runs first; default rules start at 1100
  source: ruleSourceEnum('source').notNull().default('user'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// ─── Statements ───────────────────────────────────────────────────────────────

export interface SkippedTransactionDetail {
  date: string
  description: string
  amount: number
  type: 'debit' | 'credit'
  reason: string
}

export const statements = pgTable('statements', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => financialAccounts.id, { onDelete: 'cascade' }),
  bankId: text('bank_id').notNull(), // e.g. "hdfc", "icici"
  statementMonth: date('statement_month').notNull(), // YYYY-MM-01
  parsedCount: integer('parsed_count').notNull().default(0),
  importedCount: integer('imported_count').notNull().default(0),
  duplicatesSkipped: integer('duplicates_skipped').notNull().default(0),
  skippedTransactions: jsonb('skipped_transactions').$type<SkippedTransactionDetail[]>(),
  source: text('source'), // 'gmail' | 'manual'
  fileName: text('file_name'),
  importedAt: timestamp('imported_at').defaultNow().notNull(),
})

// ─── Transactions ─────────────────────────────────────────────────────────────

export const transactions = pgTable('transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => financialAccounts.id, { onDelete: 'cascade' }),
  statementId: uuid('statement_id').references(() => statements.id, { onDelete: 'set null' }),
  date: timestamp('date', { mode: 'date' }).notNull(),
  description: text('description').notNull(),
  merchant: text('merchant'), // normalized merchant name
  amount: numeric('amount', { precision: 15, scale: 2 }).notNull(),
  type: transactionTypeEnum('type').notNull(),
  isOneTime: boolean('is_one_time').notNull().default(false),
  categoryId: uuid('category_id').references(() => categories.id),
  comment: text('comment'), // user comment field
  dedupHash: text('dedup_hash').notNull().unique(), // hash(accountId+date+amount+descriptionHash)
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// ─── Transaction Owners ───────────────────────────────────────────────────────

export const transactionOwners = pgTable('transaction_owners', {
  id: uuid('id').defaultRandom().primaryKey(),
  transactionId: uuid('transaction_id').notNull().references(() => transactions.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => owners.id, { onDelete: 'cascade' }),
  amount: numeric('amount', { precision: 15, scale: 2 }).notNull(), // owner's share amount
  percentage: numeric('percentage', { precision: 5, scale: 2 }).notNull(), // always equal split = 100/n
})

// ─── Transaction Enrichments ─────────────────────────────────────────────────
// Order details (restaurant, items, bill) fetched from a vendor's email for a transaction.
// `transactionId` is NULL while an order is known but not yet matched to a bank row.

export interface EnrichmentItem {
  name: string
  quantity: number
  /** Line total as billed, when the source states it */
  amount: number | null
}

export interface EnrichmentCharge {
  label: string
  /** Negative for discounts */
  amount: number
  kind: 'fee' | 'tax' | 'discount' | 'other'
}

export interface EnrichmentDetail {
  label: string
  value: string
}

export const transactionEnrichments = pgTable('transaction_enrichments', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  transactionId: uuid('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  provider: text('provider').notNull(), // 'swiggy' | 'zomato' | ...
  category: text('category').notNull(), // 'food' | ...
  externalOrderId: text('external_order_id').notNull(),
  vendorName: text('vendor_name'), // restaurant / store
  vendorAddress: text('vendor_address'),
  orderedAt: timestamp('ordered_at').notNull(),
  totalAmount: numeric('total_amount', { precision: 15, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('INR'),
  paymentMethod: text('payment_method'),
  items: jsonb('items').$type<EnrichmentItem[]>().notNull().default([]),
  charges: jsonb('charges').$type<EnrichmentCharge[]>().notNull().default([]),
  details: jsonb('details').$type<EnrichmentDetail[]>().notNull().default([]), // extra label/value facts
  matchConfidence: text('match_confidence'), // 'high' | 'low' | NULL when unmatched
  sourceType: text('source_type').notNull().default('gmail'), // which kind of source it was read from: 'gmail' | 'api' | 'browser'
  sourceRecordId: text('source_record_id'), // id of the record at the source (Gmail message id, vendor's receipt id)
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('idx_txn_enrichments_order').on(table.householdId, table.provider, table.externalOrderId),
  uniqueIndex('idx_txn_enrichments_txn').on(table.transactionId),
])

// ─── Integration Credentials ─────────────────────────────────────────────────
// What a household typed in to connect a non-Gmail source (an API key, a token).
// Gmail has its own table above because it is an OAuth grant tied to a person.

export const integrationCredentials = pgTable('integration_credentials', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), // who entered it
  provider: text('provider').notNull(), // 'examplefuel-api' | ...
  secrets: text('secrets').notNull(), // encrypted JSON object of the values, by credential field key
  status: text('status', { enum: ['active', 'invalid'] }).notNull().default('active'), // 'invalid': the vendor refused it
  lastSyncedAt: timestamp('last_synced_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('idx_integration_credentials_provider').on(table.householdId, table.provider),
])

// ─── Invoices ────────────────────────────────────────────────────────────────

export const invoices = pgTable('invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  invoiceMonth: date('invoice_month').notNull(), // YYYY-MM-01
  status: invoiceStatusEnum('status').notNull().default('draft'),
  generatedAt: timestamp('generated_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const invoiceStatements = pgTable('invoice_statements', {
  id: uuid('id').defaultRandom().primaryKey(),
  invoiceId: uuid('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
  statementId: uuid('statement_id').references(() => statements.id, { onDelete: 'set null' }),
  accountId: uuid('account_id').references(() => financialAccounts.id, { onDelete: 'set null' }),
  statementMonth: date('statement_month').notNull(),
  accountName: text('account_name').notNull(),
  accountType: text('account_type').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const invoiceItems = pgTable('invoice_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  invoiceId: uuid('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
  transactionId: uuid('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  statementId: uuid('statement_id').references(() => statements.id, { onDelete: 'set null' }),
  date: timestamp('date', { mode: 'date' }).notNull(),
  description: text('description').notNull(),
  amount: numeric('amount', { precision: 15, scale: 2 }).notNull(),
  type: transactionTypeEnum('type').notNull(),
  isOneTime: boolean('is_one_time').notNull().default(false),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
  categoryName: text('category_name').notNull().default('Uncategorized'),
  categoryColor: text('category_color'),
  categoryType: text('category_type').notNull().default('expense'),
  owners: jsonb('owners')
    .notNull()
    .$type<Array<{ ownerId: string | null; name: string; color: string | null; amount: string; percentage: string }>>(),
  // Who paid: the account holder when the invoice was generated. ownerId is null for a joint
  // account; the whole value is null on invoices generated before this was recorded
  paidBy: jsonb('paid_by')
    .$type<{ ownerId: string | null; name: string; color: string | null }>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// ─── Assets ───────────────────────────────────────────────────────────────────

export const assets = pgTable('assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: assetTypeEnum('type').notNull(),
  value: numeric('value', { precision: 15, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('INR'),
  equityDebtTag: equityDebtTagEnum('equity_debt_tag'),
  // 'liquid' | 'illiquid'; null falls back to a default by asset type (see resolveAssetLiquidity)
  liquidity: text('liquidity'),
  metadata: jsonb('metadata').notNull().default({}),
  valuationDate: timestamp('valuation_date', { mode: 'date' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// ─── Liabilities ──────────────────────────────────────────────────────────────

export const liabilities = pgTable('liabilities', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: liabilityTypeEnum('type').notNull(),
  outstandingAmount: numeric('outstanding_amount', { precision: 15, scale: 2 }).notNull(),
  interestRate: numeric('interest_rate', { precision: 5, scale: 2 }), // optional %
  monthlyPayment: numeric('monthly_payment', { precision: 15, scale: 2 }), // optional
  lastUpdated: timestamp('last_updated', { mode: 'date' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// ─── Net Worth Snapshots ──────────────────────────────────────────────────────

export const netWorthSnapshots = pgTable('net_worth_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'cascade' }),
  snapshotDate: timestamp('snapshot_date', { mode: 'date' }).notNull(), // first day of month
  totalAssets: numeric('total_assets', { precision: 15, scale: 2 }).notNull(),
  totalLiabilities: numeric('total_liabilities', { precision: 15, scale: 2 }).notNull(),
  netWorth: numeric('net_worth', { precision: 15, scale: 2 }).notNull(),
  assetBreakdown: jsonb('asset_breakdown').$type<Array<{ name: string; type: string; value: number; equityDebtTag?: string; liquidity?: string }>>(),
  liabilityBreakdown: jsonb('liability_breakdown').$type<Array<{ name: string; type: string; amount: number }>>(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

// ─── Net Worth Drafts ─────────────────────────────────────────────────────────
// One row per user — stores in-progress (unsaved snapshot) working state

export const netWorthDrafts = pgTable('net_worth_drafts', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'cascade' }).unique(),
  assetBreakdown: jsonb('asset_breakdown').$type<Array<Record<string, any>>>(),
  liabilityBreakdown: jsonb('liability_breakdown').$type<Array<Record<string, any>>>(),
  savedAt: timestamp('saved_at').defaultNow().notNull(),
})

// ─── Income Growth (Financial Year Income) ───────────────────────────────────

export const financialYearIncomes = pgTable('financial_year_incomes', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'cascade' }),
  financialYear: text('financial_year').notNull(), // e.g. "FY 2024-25" or "2024-25"
  grossIncome: numeric('gross_income', { precision: 15, scale: 2 }).notNull(),
  taxPaid: numeric('tax_paid', { precision: 15, scale: 2 }).notNull().default('0'),
  netIncome: numeric('net_income', { precision: 15, scale: 2 }).notNull(),
  breakdown: jsonb('breakdown').$type<{
    salary?: number
    bonus?: number
    business?: number
    investments?: number
    rental?: number
    freelance?: number
    other?: number
  }>().default({}),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// ─── Salary Sources ──────────────────────────────────────────────────────────

export const salarySources = pgTable('salary_sources', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').references(() => owners.id, { onDelete: 'cascade' }),
  companyName: text('company_name').notNull(),
  role: text('role').notNull(),
  employmentType: text('employment_type').notNull().default('full_time'), // 'full_time' | 'part_time' | 'contract' | 'freelance'
  currency: text('currency').notNull().default('INR'),
  startDate: timestamp('start_date', { mode: 'date' }).notNull(),
  endDate: timestamp('end_date', { mode: 'date' }),
  status: text('status').notNull().default('active'), // 'active' | 'past'
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// ─── Salary Revisions (Hikes & Compensation Changes) ─────────────────────────

export const salaryRevisions = pgTable('salary_revisions', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
  salarySourceId: uuid('salary_source_id').notNull().references(() => salarySources.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  effectiveDate: timestamp('effective_date', { mode: 'date' }).notNull(), // start date for hike to be in place (supports mid-year hikes)
  annualCtc: numeric('annual_ctc', { precision: 15, scale: 2 }).notNull(),
  baseSalary: numeric('base_salary', { precision: 15, scale: 2 }),
  monthlyInHand: numeric('monthly_in_hand', { precision: 15, scale: 2 }),
  variablePay: numeric('variable_pay', { precision: 15, scale: 2 }).default('0'),
  stockGrant: numeric('stock_grant', { precision: 15, scale: 2 }).default('0'),
  hikePercentage: numeric('hike_percentage', { precision: 6, scale: 2 }),
  hikeType: text('hike_type').notNull().default('annual_review'), // 'joining' | 'annual_review' | 'mid_year_hike' | 'promotion' | 'market_correction' | 'other'
  designation: text('designation'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})


// ─── Relations ────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many, one }) => ({
  owners: many(owners),
  accounts: many(accounts),
  sessions: many(sessions),
  financialAccounts: many(financialAccounts),
  statements: many(statements),
  transactions: many(transactions),
  invoices: many(invoices),
  categories: many(categories),
  categorizationRules: many(categorizationRules),
  merchants: many(merchants),
  assets: many(assets),
  liabilities: many(liabilities),
  netWorthSnapshots: many(netWorthSnapshots),
  netWorthDraft: one(netWorthDrafts, { fields: [users.id], references: [netWorthDrafts.userId] }),
  financialYearIncomes: many(financialYearIncomes),
  salarySources: many(salarySources),
  salaryRevisions: many(salaryRevisions),
}))

export const ownersRelations = relations(owners, ({ one, many }) => ({
  user: one(users, { fields: [owners.userId], references: [users.id] }),
  linkedUser: one(users, { fields: [owners.linkedUserId], references: [users.id] }),
  transactionOwners: many(transactionOwners),
  assets: many(assets),
  liabilities: many(liabilities),
  netWorthSnapshots: many(netWorthSnapshots),
  netWorthDrafts: many(netWorthDrafts),
  financialYearIncomes: many(financialYearIncomes),
  salarySources: many(salarySources),
}))

export const gmailConnectionsRelations = relations(gmailConnections, ({ one, many }) => ({
  user: one(users, { fields: [gmailConnections.userId], references: [users.id] }),
  owner: one(owners, { fields: [gmailConnections.ownerId], references: [owners.id] }),
  processedMessages: many(gmailProcessedMessages),
}))

export const gmailProcessedMessagesRelations = relations(gmailProcessedMessages, ({ one }) => ({
  connection: one(gmailConnections, {
    fields: [gmailProcessedMessages.gmailConnectionId],
    references: [gmailConnections.id],
  }),
  statement: one(statements, {
    fields: [gmailProcessedMessages.statementId],
    references: [statements.id],
  }),
}))

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}))

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}))

export const financialAccountsRelations = relations(financialAccounts, ({ one, many }) => ({
  user: one(users, { fields: [financialAccounts.userId], references: [users.id] }),
  statements: many(statements),
  transactions: many(transactions),
  invoiceStatements: many(invoiceStatements),
}))

export const statementsRelations = relations(statements, ({ one, many }) => ({
  user: one(users, { fields: [statements.userId], references: [users.id] }),
  account: one(financialAccounts, { fields: [statements.accountId], references: [financialAccounts.id] }),
  transactions: many(transactions),
  invoiceStatements: many(invoiceStatements),
  invoiceItems: many(invoiceItems),
}))

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  user: one(users, { fields: [transactions.userId], references: [users.id] }),
  account: one(financialAccounts, { fields: [transactions.accountId], references: [financialAccounts.id] }),
  statement: one(statements, { fields: [transactions.statementId], references: [statements.id] }),
  category: one(categories, { fields: [transactions.categoryId], references: [categories.id] }),
  transactionOwners: many(transactionOwners),
  invoiceItems: many(invoiceItems),
  enrichment: one(transactionEnrichments, { fields: [transactions.id], references: [transactionEnrichments.transactionId] }),
}))

export const transactionEnrichmentsRelations = relations(transactionEnrichments, ({ one }) => ({
  transaction: one(transactions, { fields: [transactionEnrichments.transactionId], references: [transactions.id] }),
}))

export const transactionOwnersRelations = relations(transactionOwners, ({ one }) => ({
  transaction: one(transactions, { fields: [transactionOwners.transactionId], references: [transactions.id] }),
  owner: one(owners, { fields: [transactionOwners.ownerId], references: [owners.id] }),
}))

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  user: one(users, { fields: [categories.userId], references: [users.id] }),
  transactions: many(transactions),
  rules: many(categorizationRules),
  invoiceItems: many(invoiceItems),
}))

export const categorizationRulesRelations = relations(categorizationRules, ({ one }) => ({
  user: one(users, { fields: [categorizationRules.userId], references: [users.id] }),
  category: one(categories, { fields: [categorizationRules.categoryId], references: [categories.id] }),
}))

export const merchantsRelations = relations(merchants, ({ one }) => ({
  user: one(users, { fields: [merchants.userId], references: [users.id] }),
  defaultCategory: one(categories, { fields: [merchants.defaultCategoryId], references: [categories.id] }),
}))

export const assetsRelations = relations(assets, ({ one }) => ({
  user: one(users, { fields: [assets.userId], references: [users.id] }),
  owner: one(owners, { fields: [assets.ownerId], references: [owners.id] }),
}))

export const liabilitiesRelations = relations(liabilities, ({ one }) => ({
  user: one(users, { fields: [liabilities.userId], references: [users.id] }),
  owner: one(owners, { fields: [liabilities.ownerId], references: [owners.id] }),
}))

export const netWorthSnapshotsRelations = relations(netWorthSnapshots, ({ one }) => ({
  user: one(users, { fields: [netWorthSnapshots.userId], references: [users.id] }),
  owner: one(owners, { fields: [netWorthSnapshots.ownerId], references: [owners.id] }),
}))

export const netWorthDraftsRelations = relations(netWorthDrafts, ({ one }) => ({
  user: one(users, { fields: [netWorthDrafts.userId], references: [users.id] }),
  owner: one(owners, { fields: [netWorthDrafts.ownerId], references: [owners.id] }),
}))

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  user: one(users, { fields: [invoices.userId], references: [users.id] }),
  statements: many(invoiceStatements),
  items: many(invoiceItems),
}))

export const invoiceStatementsRelations = relations(invoiceStatements, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceStatements.invoiceId], references: [invoices.id] }),
  statement: one(statements, { fields: [invoiceStatements.statementId], references: [statements.id] }),
  account: one(financialAccounts, { fields: [invoiceStatements.accountId], references: [financialAccounts.id] }),
}))

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceItems.invoiceId], references: [invoices.id] }),
  transaction: one(transactions, { fields: [invoiceItems.transactionId], references: [transactions.id] }),
  statement: one(statements, { fields: [invoiceItems.statementId], references: [statements.id] }),
  category: one(categories, { fields: [invoiceItems.categoryId], references: [categories.id] }),
}))

export const financialYearIncomesRelations = relations(financialYearIncomes, ({ one }) => ({
  user: one(users, { fields: [financialYearIncomes.userId], references: [users.id] }),
  owner: one(owners, { fields: [financialYearIncomes.ownerId], references: [owners.id] }),
}))

export const salarySourcesRelations = relations(salarySources, ({ one, many }) => ({
  user: one(users, { fields: [salarySources.userId], references: [users.id] }),
  owner: one(owners, { fields: [salarySources.ownerId], references: [owners.id] }),
  revisions: many(salaryRevisions),
}))

export const salaryRevisionsRelations = relations(salaryRevisions, ({ one }) => ({
  salarySource: one(salarySources, { fields: [salaryRevisions.salarySourceId], references: [salarySources.id] }),
  user: one(users, { fields: [salaryRevisions.userId], references: [users.id] }),
}))

