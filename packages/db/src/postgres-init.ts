import type { Sql } from 'postgres'
import { HOUSEHOLD_TABLES } from './household-tables.js'

/** Needed early on a new database, where other tables point at it, and again when upgrading one. */
const CREATE_HOUSEHOLDS = `
    CREATE TABLE IF NOT EXISTS households (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      enrichment_providers JSONB NOT NULL DEFAULT '[]'::jsonb,
      holdings_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );
`

export async function initPostgresDatabase(sql: Sql) {
  // Check if users table already exists
  const tableCheck = await sql`
    SELECT EXISTS (
      SELECT FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name = 'users'
    );
  `

  if (tableCheck[0]?.exists) {
    await ensureHouseholdSchema(sql)
    return
  }

  console.log('📦 First-time PostgreSQL initialization: creating schemas, tables, and indexes...')

  await sql.unsafe(`
    -- Create ENUM types safely if not exist
    DO $$ BEGIN
      CREATE TYPE "account_type" AS ENUM('bank', 'credit_card', 'wallet', 'investment');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "transaction_type" AS ENUM('debit', 'credit');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "rule_source" AS ENUM('system', 'user');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "match_field" AS ENUM('merchant', 'description', 'amount');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "match_type" AS ENUM('contains', 'equals', 'regex', 'gt', 'lt');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "asset_type" AS ENUM(
        'mutual_fund', 'stock', 'fixed_deposit', 'recurring_deposit', 'ppf',
        'savings_account', 'real_estate', 'crypto', 'cash', 'other'
      );
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "liability_type" AS ENUM('home_loan', 'car_loan', 'credit_card', 'student_loan', 'personal_loan', 'other');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "owner_type" AS ENUM('person', 'shared', 'household');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "category_type" AS ENUM('expense', 'investment', 'income', 'transfer');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    DO $$ BEGIN
      CREATE TYPE "invoice_status" AS ENUM('draft', 'generated');
    EXCEPTION WHEN duplicate_object THEN null; END $$;

    -- Tables
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      name TEXT NOT NULL,
      email_verified BOOLEAN NOT NULL DEFAULT false,
      image TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    ${CREATE_HOUSEHOLDS}

    CREATE TABLE IF NOT EXISTS accounts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      access_token TEXT,
      refresh_token TEXT,
      id_token TEXT,
      access_token_expires_at TIMESTAMP,
      refresh_token_expires_at TIMESTAMP,
      scope TEXT,
      password TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMP NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      identifier TEXT NOT NULL,
      value TEXT NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owners (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type "owner_type" DEFAULT 'person' NOT NULL,
      color TEXT DEFAULT 'indigo' NOT NULL,
      is_default BOOLEAN DEFAULT false NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_accounts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_name TEXT NOT NULL,
      account_type "account_type" NOT NULL,
      bank_name TEXT NOT NULL,
      account_number TEXT,
      currency TEXT DEFAULT 'INR' NOT NULL,
      is_deleted BOOLEAN DEFAULT false NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      icon TEXT,
      color TEXT DEFAULT '#6366f1' NOT NULL,
      type "category_type" DEFAULT 'expense' NOT NULL,
      parent_id UUID,
      is_system BOOLEAN DEFAULT false NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS merchants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      raw_patterns JSONB NOT NULL,
      normalized_name TEXT NOT NULL,
      default_category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
      is_system BOOLEAN DEFAULT false NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categorization_rules (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      match_field "match_field" NOT NULL,
      match_type "match_type" NOT NULL,
      match_value TEXT NOT NULL,
      category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      priority INTEGER DEFAULT 500 NOT NULL,
      source "rule_source" DEFAULT 'user' NOT NULL,
      is_active BOOLEAN DEFAULT true NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS statements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
      bank_id TEXT NOT NULL,
      statement_month DATE NOT NULL,
      parsed_count INTEGER DEFAULT 0 NOT NULL,
      imported_count INTEGER DEFAULT 0 NOT NULL,
      duplicates_skipped INTEGER DEFAULT 0 NOT NULL,
      skipped_transactions JSONB,
      source TEXT,
      file_name TEXT,
      imported_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
      statement_id UUID REFERENCES statements(id) ON DELETE SET NULL,
      date TIMESTAMP NOT NULL,
      description TEXT NOT NULL,
      merchant TEXT,
      amount NUMERIC(15, 2) NOT NULL,
      type "transaction_type" NOT NULL,
      category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
      comment TEXT,
      dedup_hash TEXT NOT NULL UNIQUE,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transaction_owners (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      owner_id UUID NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      amount NUMERIC(15, 2) NOT NULL,
      percentage NUMERIC(5, 2) NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transaction_enrichments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      household_id UUID REFERENCES households(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
      provider TEXT NOT NULL,
      category TEXT NOT NULL,
      external_order_id TEXT NOT NULL,
      vendor_name TEXT,
      vendor_address TEXT,
      ordered_at TIMESTAMP NOT NULL,
      total_amount NUMERIC(15, 2) NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      payment_method TEXT,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      charges JSONB NOT NULL DEFAULT '[]'::jsonb,
      details JSONB NOT NULL DEFAULT '[]'::jsonb,
      match_confidence TEXT,
      source_type TEXT NOT NULL DEFAULT 'gmail',
      source_record_id TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      invoice_month DATE NOT NULL,
      status "invoice_status" DEFAULT 'draft' NOT NULL,
      generated_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_statements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      statement_id UUID REFERENCES statements(id) ON DELETE SET NULL,
      account_id UUID REFERENCES financial_accounts(id) ON DELETE SET NULL,
      statement_month DATE NOT NULL,
      account_name TEXT NOT NULL,
      account_type TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
      statement_id UUID REFERENCES statements(id) ON DELETE SET NULL,
      date TIMESTAMP NOT NULL,
      description TEXT NOT NULL,
      amount NUMERIC(15, 2) NOT NULL,
      type "transaction_type" NOT NULL,
      category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
      category_name TEXT DEFAULT 'Uncategorized' NOT NULL,
      category_color TEXT,
      owners JSONB NOT NULL,
      paid_by JSONB,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES owners(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type "asset_type" NOT NULL,
      value NUMERIC(15, 2) NOT NULL,
      currency TEXT DEFAULT 'INR' NOT NULL,
      valuation_date TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS liabilities (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES owners(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type "liability_type" NOT NULL,
      outstanding_amount NUMERIC(15, 2) NOT NULL,
      interest_rate NUMERIC(5, 2),
      monthly_payment NUMERIC(15, 2),
      last_updated TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS net_worth_snapshots (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES owners(id) ON DELETE CASCADE,
      snapshot_date TIMESTAMP NOT NULL,
      total_assets NUMERIC(15, 2) NOT NULL,
      total_liabilities NUMERIC(15, 2) NOT NULL,
      net_worth NUMERIC(15, 2) NOT NULL,
      asset_breakdown JSONB,
      liability_breakdown JSONB,
      notes TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS net_worth_drafts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES owners(id) ON DELETE CASCADE UNIQUE,
      asset_breakdown JSONB,
      liability_breakdown JSONB,
      saved_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_year_incomes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES owners(id) ON DELETE CASCADE,
      financial_year TEXT NOT NULL,
      gross_income NUMERIC(15, 2) NOT NULL,
      tax_paid NUMERIC(15, 2) DEFAULT '0' NOT NULL,
      net_income NUMERIC(15, 2) NOT NULL,
      breakdown JSONB DEFAULT '{}'::jsonb,
      notes TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_sources (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES owners(id) ON DELETE CASCADE,
      company_name TEXT NOT NULL,
      role TEXT NOT NULL,
      employment_type TEXT DEFAULT 'full_time' NOT NULL,
      currency TEXT DEFAULT 'INR' NOT NULL,
      start_date TIMESTAMP NOT NULL,
      end_date TIMESTAMP,
      status TEXT DEFAULT 'active' NOT NULL,
      notes TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_revisions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      salary_source_id UUID NOT NULL REFERENCES salary_sources(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      effective_date TIMESTAMP NOT NULL,
      annual_ctc NUMERIC(15, 2) NOT NULL,
      base_salary NUMERIC(15, 2),
      monthly_in_hand NUMERIC(15, 2),
      variable_pay NUMERIC(15, 2) DEFAULT '0',
      stock_grant NUMERIC(15, 2) DEFAULT '0',
      hike_percentage NUMERIC(6, 2),
      hike_type TEXT DEFAULT 'annual_review' NOT NULL,
      designation TEXT,
      notes TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );

    -- Indexes
    CREATE INDEX IF NOT EXISTS idx_transactions_userId_date ON transactions(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_transactions_accountId ON transactions(account_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_dedupHash ON transactions(dedup_hash);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_txn_enrichments_order ON transaction_enrichments(household_id, provider, external_order_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_txn_enrichments_txn ON transaction_enrichments(transaction_id);
    CREATE INDEX IF NOT EXISTS idx_statements_userId ON statements(user_id);
    CREATE INDEX IF NOT EXISTS idx_categories_userId ON categories(user_id);
    CREATE INDEX IF NOT EXISTS idx_rules_userId ON categorization_rules(user_id);
    CREATE INDEX IF NOT EXISTS idx_fy_incomes_userId ON financial_year_incomes(user_id);
    CREATE INDEX IF NOT EXISTS idx_salary_sources_userId ON salary_sources(user_id);
    CREATE INDEX IF NOT EXISTS idx_salary_revisions_sourceId ON salary_revisions(salary_source_id);

    ALTER TABLE assets ADD COLUMN IF NOT EXISTS liquidity TEXT;
    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS account_number TEXT;
    ALTER TABLE statements ADD COLUMN IF NOT EXISTS skipped_transactions JSONB;
    ALTER TABLE statements ADD COLUMN IF NOT EXISTS source TEXT;
    ALTER TABLE statements ADD COLUMN IF NOT EXISTS file_name TEXT;

    -- Normalize legacy 'Uncategorized' category rows to NULL category_id
    UPDATE transactions
      SET category_id = NULL
      WHERE category_id IN (SELECT id FROM categories WHERE lower(name) = 'uncategorized');
    UPDATE invoice_items
      SET category_id = NULL
      WHERE category_id IN (SELECT id FROM categories WHERE lower(name) = 'uncategorized');
    UPDATE merchants
      SET default_category_id = NULL
      WHERE default_category_id IN (SELECT id FROM categories WHERE lower(name) = 'uncategorized');
    UPDATE categories
      SET parent_id = NULL
      WHERE parent_id IN (SELECT id FROM categories WHERE lower(name) = 'uncategorized');
    DELETE FROM categorization_rules
      WHERE category_id IN (SELECT id FROM categories WHERE lower(name) = 'uncategorized');
    DELETE FROM categories
      WHERE lower(name) = 'uncategorized';
  `)

  await ensureHouseholdSchema(sql)

  console.log('✅ PostgreSQL database tables and indexes initialized.')
}

/** Additive and safe to repeat: brings a new or existing database up to the household schema. */
async function ensureHouseholdSchema(sql: Sql) {
  const columns = HOUSEHOLD_TABLES.map(
    (table) => `
      ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS household_id UUID REFERENCES households(id) ON DELETE CASCADE;
      CREATE INDEX IF NOT EXISTS idx_${table}_householdId ON ${table}(household_id);`
  ).join('')

  // One multi-statement query is one transaction, so SET LOCAL silences the
  // "already exists, skipping" notices without leaking into other queries
  await sql.unsafe(`
    SET LOCAL client_min_messages = warning;

    ${CREATE_HOUSEHOLDS}
    ALTER TABLE households ADD COLUMN IF NOT EXISTS enrichment_providers JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE households ADD COLUMN IF NOT EXISTS holdings_sources JSONB NOT NULL DEFAULT '[]'::jsonb;

    -- Created here, not with the other tables, because it points at households
    CREATE TABLE IF NOT EXISTS integration_credentials (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      secrets TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      last_synced_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_integration_credentials_provider ON integration_credentials(household_id, provider);
    ALTER TABLE transaction_enrichments ADD COLUMN IF NOT EXISTS details JSONB NOT NULL DEFAULT '[]'::jsonb;
    -- Replace gmail_message_id, which stays in older databases unused
    ALTER TABLE transaction_enrichments ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'gmail';
    ALTER TABLE transaction_enrichments ADD COLUMN IF NOT EXISTS source_record_id TEXT;

    CREATE TABLE IF NOT EXISTS household_members (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID NOT NULL UNIQUE REFERENCES owners(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TIMESTAMP DEFAULT now() NOT NULL
    );
    -- Columns and a table that schema.ts has and the statements above do not
    DO $$ BEGIN
      CREATE TYPE "equity_debt_tag" AS ENUM('equity', 'debt', 'mixed', 'cash');
    EXCEPTION WHEN duplicate_object THEN null; END $$;
    ALTER TABLE assets ADD COLUMN IF NOT EXISTS equity_debt_tag equity_debt_tag;
    ALTER TABLE assets ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE owners ADD COLUMN IF NOT EXISTS linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE owners ADD COLUMN IF NOT EXISTS gmail_sync_shared BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE owners ADD COLUMN IF NOT EXISTS notes TEXT;
    ALTER TABLE transactions ADD COLUMN IF NOT EXISTS is_one_time BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS is_one_time BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS category_type TEXT NOT NULL DEFAULT 'expense';
    -- The default only fills rows that predate the column
    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS bank_id TEXT NOT NULL DEFAULT '';
    ALTER TABLE financial_accounts ALTER COLUMN bank_id DROP DEFAULT;
    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS card_kind TEXT;
    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS card_first4 TEXT;
    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS card_last4 TEXT;
    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS pdf_password TEXT;
    CREATE TABLE IF NOT EXISTS owner_link_invites (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id UUID NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMP NOT NULL,
      accepted_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );

    ${columns}

    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES owners(id) ON DELETE SET NULL;
    ALTER TABLE financial_accounts ADD COLUMN IF NOT EXISTS is_joint BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS paid_by JSONB;

    CREATE TABLE IF NOT EXISTS gmail_connections (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES owners(id) ON DELETE SET NULL,
      google_email TEXT NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      token_expires_at TIMESTAMP NOT NULL,
      scope TEXT NOT NULL,
      is_enabled BOOLEAN NOT NULL DEFAULT true,
      needs_reconnect BOOLEAN NOT NULL DEFAULT false,
      last_synced_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT now() NOT NULL,
      updated_at TIMESTAMP DEFAULT now() NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gmail_processed_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      gmail_connection_id UUID NOT NULL REFERENCES gmail_connections(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL,
      subject TEXT,
      from_email TEXT,
      received_at TIMESTAMP,
      status TEXT NOT NULL,
      statement_id UUID REFERENCES statements(id) ON DELETE SET NULL,
      error_message TEXT,
      created_at TIMESTAMP DEFAULT now() NOT NULL
    );
    ALTER TABLE gmail_connections DROP CONSTRAINT IF EXISTS gmail_connections_user_id_unique;
    ALTER TABLE gmail_connections DROP CONSTRAINT IF EXISTS gmail_connections_user_id_key;
    ALTER TABLE gmail_connections ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES owners(id) ON DELETE SET NULL;
    ALTER TABLE gmail_connections ADD COLUMN IF NOT EXISTS needs_reconnect BOOLEAN NOT NULL DEFAULT false;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_gmail_connections_user_email ON gmail_connections(user_id, google_email);
  `)
}

export async function ensurePostgresInitAndSeed(sql: Sql) {
  try {
    await initPostgresDatabase(sql)
  } catch (err) {
    console.error('Error during PostgreSQL initialization/seeding:', err)
  }
}
