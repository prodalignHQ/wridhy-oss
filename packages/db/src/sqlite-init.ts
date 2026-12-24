import { HOUSEHOLD_TABLES } from './household-tables.js'

export type SqliteDatabaseLike = {
  run?: (sql: string) => any
  exec?: (sql: string) => any
  prepare?: (sql: string) => { get: (...args: any[]) => any }
  query?: (sql: string) => { get: (...args: any[]) => any }
}

export function initSqliteDatabase(sqlite: SqliteDatabaseLike) {
  const execute = (sql: string) => {
    if (typeof sqlite.exec === 'function') {
      sqlite.exec(sql)
    } else if (typeof sqlite.run === 'function') {
      sqlite.run(sql)
    }
  }
  const getOne = (sql: string): Record<string, any> | null | undefined => {
    if (typeof sqlite.prepare === 'function') {
      return sqlite.prepare(sql).get()
    }
    if (typeof sqlite.query === 'function') {
      return sqlite.query(sql).get()
    }
    return null
  }

  execute(`PRAGMA journal_mode = WAL;`)
  execute(`PRAGMA foreign_keys = ON;`)

  execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      name TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      image TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      access_token TEXT,
      refresh_token TEXT,
      id_token TEXT,
      access_token_expires_at INTEGER,
      refresh_token_expires_at INTEGER,
      scope TEXT,
      password TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      value TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS households (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      enrichment_providers TEXT NOT NULL DEFAULT '[]',
      holdings_sources TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS household_members (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL UNIQUE REFERENCES owners(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owners (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      linked_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      gmail_sync_shared INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      notes TEXT,
      color TEXT NOT NULL DEFAULT 'indigo',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owner_link_invites (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      accepted_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gmail_connections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES owners(id) ON DELETE SET NULL,
      google_email TEXT NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      token_expires_at INTEGER NOT NULL,
      scope TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      needs_reconnect INTEGER NOT NULL DEFAULT 0,
      last_synced_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gmail_processed_messages (
      id TEXT PRIMARY KEY,
      gmail_connection_id TEXT NOT NULL REFERENCES gmail_connections(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL,
      subject TEXT,
      from_email TEXT,
      received_at INTEGER,
      status TEXT NOT NULL,
      statement_id TEXT REFERENCES statements(id) ON DELETE SET NULL,
      error_message TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_name TEXT NOT NULL,
      account_type TEXT NOT NULL,
      bank_id TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      card_kind TEXT,
      card_first4 TEXT,
      card_last4 TEXT,
      account_number TEXT,
      pdf_password TEXT,
      currency TEXT NOT NULL DEFAULT 'INR',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'expense',
      icon TEXT,
      color TEXT NOT NULL DEFAULT '#6366f1',
      parent_id TEXT,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS merchants (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      raw_patterns TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      default_category_id TEXT REFERENCES categories(id),
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categorization_rules (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      match_field TEXT NOT NULL,
      match_type TEXT NOT NULL,
      match_value TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES categories(id),
      priority INTEGER NOT NULL DEFAULT 500,
      source TEXT NOT NULL DEFAULT 'user',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS statements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
      bank_id TEXT NOT NULL,
      statement_month TEXT NOT NULL,
      parsed_count INTEGER NOT NULL DEFAULT 0,
      imported_count INTEGER NOT NULL DEFAULT 0,
      duplicates_skipped INTEGER NOT NULL DEFAULT 0,
      skipped_transactions TEXT,
      source TEXT,
      file_name TEXT,
      imported_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
      statement_id TEXT REFERENCES statements(id) ON DELETE SET NULL,
      date INTEGER NOT NULL,
      description TEXT NOT NULL,
      merchant TEXT,
      amount TEXT NOT NULL,
      type TEXT NOT NULL,
      is_one_time INTEGER NOT NULL DEFAULT 0,
      category_id TEXT REFERENCES categories(id),
      comment TEXT,
      dedup_hash TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transaction_enrichments (
      id TEXT PRIMARY KEY,
      household_id TEXT REFERENCES households(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      provider TEXT NOT NULL,
      category TEXT NOT NULL,
      external_order_id TEXT NOT NULL,
      vendor_name TEXT,
      vendor_address TEXT,
      ordered_at INTEGER NOT NULL,
      total_amount TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      payment_method TEXT,
      items TEXT NOT NULL DEFAULT '[]',
      charges TEXT NOT NULL DEFAULT '[]',
      details TEXT NOT NULL DEFAULT '[]',
      match_confidence TEXT,
      source_type TEXT NOT NULL DEFAULT 'gmail',
      source_record_id TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS integration_credentials (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      secrets TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      last_synced_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transaction_owners (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      amount TEXT NOT NULL,
      percentage TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      invoice_month TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      generated_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_statements (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      statement_id TEXT REFERENCES statements(id) ON DELETE SET NULL,
      account_id TEXT REFERENCES financial_accounts(id) ON DELETE SET NULL,
      statement_month TEXT NOT NULL,
      account_name TEXT NOT NULL,
      account_type TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      statement_id TEXT REFERENCES statements(id) ON DELETE SET NULL,
      date INTEGER NOT NULL,
      description TEXT NOT NULL,
      amount TEXT NOT NULL,
      type TEXT NOT NULL,
      is_one_time INTEGER NOT NULL DEFAULT 0,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      category_name TEXT NOT NULL DEFAULT 'Uncategorized',
      category_color TEXT,
      category_type TEXT NOT NULL DEFAULT 'expense',
      owners TEXT NOT NULL,
      paid_by TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES owners(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      value TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      equity_debt_tag TEXT,
      liquidity TEXT,
      metadata TEXT NOT NULL DEFAULT '{}',
      valuation_date INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS liabilities (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES owners(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      outstanding_amount TEXT NOT NULL,
      interest_rate TEXT,
      monthly_payment TEXT,
      last_updated INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS net_worth_snapshots (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES owners(id) ON DELETE CASCADE,
      snapshot_date INTEGER NOT NULL,
      total_assets TEXT NOT NULL,
      total_liabilities TEXT NOT NULL,
      net_worth TEXT NOT NULL,
      asset_breakdown TEXT,
      liability_breakdown TEXT,
      notes TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS net_worth_drafts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES owners(id) ON DELETE CASCADE UNIQUE,
      asset_breakdown TEXT,
      liability_breakdown TEXT,
      saved_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_year_incomes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES owners(id) ON DELETE CASCADE,
      financial_year TEXT NOT NULL,
      gross_income TEXT NOT NULL,
      tax_paid TEXT NOT NULL DEFAULT '0',
      net_income TEXT NOT NULL,
      breakdown TEXT DEFAULT '{}',
      notes TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_sources (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES owners(id) ON DELETE CASCADE,
      company_name TEXT NOT NULL,
      role TEXT NOT NULL,
      employment_type TEXT NOT NULL DEFAULT 'full_time',
      currency TEXT NOT NULL DEFAULT 'INR',
      start_date INTEGER NOT NULL,
      end_date INTEGER,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_revisions (
      id TEXT PRIMARY KEY,
      salary_source_id TEXT NOT NULL REFERENCES salary_sources(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      effective_date INTEGER NOT NULL,
      annual_ctc TEXT NOT NULL,
      base_salary TEXT,
      monthly_in_hand TEXT,
      variable_pay TEXT DEFAULT '0',
      stock_grant TEXT DEFAULT '0',
      hike_percentage TEXT,
      hike_type TEXT NOT NULL DEFAULT 'annual_review',
      designation TEXT,
      notes TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_userId_date ON transactions(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_transactions_accountId ON transactions(account_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_dedupHash ON transactions(dedup_hash);
    CREATE INDEX IF NOT EXISTS idx_statements_userId ON statements(user_id);
    CREATE INDEX IF NOT EXISTS idx_categories_userId ON categories(user_id);
    CREATE INDEX IF NOT EXISTS idx_rules_userId ON categorization_rules(user_id);
    CREATE INDEX IF NOT EXISTS idx_fy_incomes_userId ON financial_year_incomes(user_id);
    CREATE INDEX IF NOT EXISTS idx_salary_sources_userId ON salary_sources(user_id);
    CREATE INDEX IF NOT EXISTS idx_salary_revisions_sourceId ON salary_revisions(salary_source_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_gmail_processed_conn_msg ON gmail_processed_messages(gmail_connection_id, message_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_txn_enrichments_order ON transaction_enrichments(household_id, provider, external_order_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_txn_enrichments_txn ON transaction_enrichments(transaction_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_integration_credentials_provider ON integration_credentials(household_id, provider);
  `)

  // Safe additive column migrations for existing SQLite databases
  const ensureColumn = (table: string, column: string, definition: string) => {
    try {
      execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    } catch {
      // Column already exists
    }
  }

  ensureColumn('assets', 'liquidity', 'TEXT')
  ensureColumn('owners', 'linked_user_id', 'TEXT REFERENCES users(id) ON DELETE SET NULL')
  ensureColumn('owners', 'gmail_sync_shared', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('financial_accounts', 'owner_id', 'TEXT REFERENCES owners(id) ON DELETE SET NULL')
  ensureColumn('financial_accounts', 'is_joint', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('financial_accounts', 'card_kind', 'TEXT')
  ensureColumn('financial_accounts', 'card_first4', 'TEXT')
  ensureColumn('financial_accounts', 'card_last4', 'TEXT')
  ensureColumn('financial_accounts', 'account_number', 'TEXT')
  ensureColumn('financial_accounts', 'pdf_password', 'TEXT')
  ensureColumn('gmail_connections', 'needs_reconnect', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('gmail_connections', 'owner_id', 'TEXT REFERENCES owners(id) ON DELETE SET NULL')

  // Migrate legacy single-connection gmail_connections (user_id UNIQUE) to allow multiple Gmail accounts per user
  const gmailTableMeta = getOne(
    `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'gmail_connections'`
  )
  const gmailTableSql = typeof gmailTableMeta?.['sql'] === 'string' ? gmailTableMeta['sql'] : ''
  if (/user_id\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(gmailTableSql)) {
    execute(`PRAGMA foreign_keys = OFF;`)
    try {
      execute(`
        BEGIN IMMEDIATE;
        CREATE TABLE gmail_connections_new (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          owner_id TEXT REFERENCES owners(id) ON DELETE SET NULL,
          google_email TEXT NOT NULL,
          access_token TEXT NOT NULL,
          refresh_token TEXT NOT NULL,
          token_expires_at INTEGER NOT NULL,
          scope TEXT NOT NULL,
          is_enabled INTEGER NOT NULL DEFAULT 1,
          needs_reconnect INTEGER NOT NULL DEFAULT 0,
          last_synced_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        INSERT INTO gmail_connections_new (
          id, user_id, owner_id, google_email, access_token, refresh_token,
          token_expires_at, scope, is_enabled, needs_reconnect, last_synced_at, created_at, updated_at
        )
        SELECT
          id, user_id, owner_id, google_email, access_token, refresh_token,
          token_expires_at, scope, is_enabled, COALESCE(needs_reconnect, 0), last_synced_at, created_at, updated_at
        FROM gmail_connections;
        DROP TABLE gmail_connections;
        ALTER TABLE gmail_connections_new RENAME TO gmail_connections;
        COMMIT;
      `)
    } catch (err) {
      try {
        execute(`ROLLBACK;`)
      } catch {
        // Ignore rollback failure
      }
      throw err
    } finally {
      execute(`PRAGMA foreign_keys = ON;`)
    }
  }
  execute(`CREATE UNIQUE INDEX IF NOT EXISTS idx_gmail_connections_user_email ON gmail_connections(user_id, google_email);`)
  ensureColumn('statements', 'skipped_transactions', 'TEXT')
  ensureColumn('statements', 'source', 'TEXT')
  ensureColumn('statements', 'file_name', 'TEXT')
  ensureColumn('invoice_items', 'paid_by', 'TEXT')
  ensureColumn('transaction_enrichments', 'details', "TEXT NOT NULL DEFAULT '[]'")
  // Replace gmail_message_id, which stays in older databases unused
  ensureColumn('transaction_enrichments', 'source_type', "TEXT NOT NULL DEFAULT 'gmail'")
  ensureColumn('transaction_enrichments', 'source_record_id', 'TEXT')
  ensureColumn('households', 'enrichment_providers', "TEXT NOT NULL DEFAULT '[]'")
  ensureColumn('households', 'holdings_sources', "TEXT NOT NULL DEFAULT '[]'")

  for (const table of HOUSEHOLD_TABLES) {
    ensureColumn(table, 'household_id', 'TEXT REFERENCES households(id) ON DELETE CASCADE')
    execute(`CREATE INDEX IF NOT EXISTS idx_${table}_householdId ON ${table}(household_id)`)
  }

  // Normalize legacy 'Uncategorized' category rows to NULL category_id
  execute(`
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
}
