import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import {
  db,
  rawPgSql,
  users,
  accounts,
  owners,
  financialAccounts,
  categories,
  statements,
  transactions,
  transactionOwners,
  assets,
  liabilities,
  netWorthSnapshots,
  financialYearIncomes,
  salarySources,
  salaryRevisions,
  categorizationRules,
  households,
  householdMembers,
} from "./index.js";
import { ensureHousehold, adoptUnassignedRows, backfillHouseholds } from "./household.js";

function computeDedupHash(
  accountId: string,
  date: Date,
  amount: number,
  description: string,
  type: "debit" | "credit",
): string {
  const signedAmount = type === "credit" ? -Math.abs(amount) : Math.abs(amount);
  const key = `${accountId}|${date.toISOString()}|${signedAmount.toFixed(2)}|${description.slice(0, 50)}`;
  return createHash("sha256").update(key).digest("hex");
}

export async function seedDemo() {
  console.log("🚀 Starting Wridhy Demo Database Seed...");

  // 1. Upgrade anything already in the database
  await backfillHouseholds();

  // 2. Verified Demo User
  const demoEmail = process.env["DEMO_USER_EMAIL"] || "demo@wridhy.io";
  const demoPassword = process.env["DEMO_USER_PASSWORD"] || "password123";
  const demoName = process.env["DEMO_USER_NAME"] || "Pran";

  console.log(`👤 Setting up verified demo user: ${demoEmail}...`);

  // Clean up for idempotent re-runs. Deleting the household first takes all of its
  // data with it, whichever member entered it.
  const partnerEmail = "rori@wridhy.io";
  for (const email of [demoEmail, partnerEmail]) {
    const existingUser = await db.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (!existingUser) continue;

    console.log(`🧹 Removing existing user (${existingUser.id}) for a fresh seed...`);
    const membership = await db.query.householdMembers.findFirst({
      where: eq(householdMembers.userId, existingUser.id),
    });
    if (membership) {
      await db.delete(households).where(eq(households.id, membership.householdId));
    }
    await db.delete(users).where(eq(users.id, existingUser.id));
  }

  // Insert user
  const [demoUser] = await db
    .insert(users)
    .values({
      email: demoEmail,
      name: demoName,
      emailVerified: true,
      image:
        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80",
    })
    .returning();

  if (!demoUser) {
    throw new Error("Failed to create demo user");
  }

  // Insert Better-Auth credential account
  const hashedPassword = await hashPassword(demoPassword);
  await db.insert(accounts).values({
    userId: demoUser.id,
    accountId: demoUser.id,
    providerId: "credential",
    password: hashedPassword,
  });

  console.log(`✅ Demo user created and verified (ID: ${demoUser.id})`);

  // Rori's own login, left empty so it can accept a household invite from Pran
  const [partnerUser] = await db
    .insert(users)
    .values({ email: partnerEmail, name: "Rori", emailVerified: true })
    .returning();
  if (!partnerUser) {
    throw new Error("Failed to create demo partner user");
  }
  await db.insert(accounts).values({
    userId: partnerUser.id,
    accountId: partnerUser.id,
    providerId: "credential",
    password: hashedPassword,
  });

  // 3. 2 Owners (Pran and Rori)
  console.log("👥 Creating 2 Owners: Pran and Rori...");

  const [pranOwner] = await db
    .insert(owners)
    .values({
      userId: demoUser.id,
      name: "Pran",
      color: "indigo",
      notes: "Software engineer",
      isDefault: true,
    })
    .returning();

  const [roriOwner] = await db
    .insert(owners)
    .values({
      userId: demoUser.id,
      name: "Rori",
      color: "rose",
      notes: "Product designer",
      isDefault: false,
    })
    .returning();

  if (!pranOwner || !roriOwner) {
    throw new Error("Failed to create owners");
  }
  console.log(
    `✅ Owners created: Pran (${pranOwner.id}), Rori (${roriOwner.id})`,
  );

  // Pran's household, which comes with the default categories and rules
  const { householdId } = await ensureHousehold(demoUser.id);
  const householdCategories = await db.query.categories.findMany({
    where: eq(categories.householdId, householdId),
  });
  const catMap = new Map(householdCategories.map((c) => [c.name, c.id]));

  const getCatId = (name: string): string | null => {
    if (name.trim().toLowerCase() === "uncategorized") {
      return null;
    }
    const id = catMap.get(name);
    if (!id) {
      throw new Error(`Category "${name}" not found.`);
    }
    return id;
  };

  // 4. Financial Accounts
  console.log("🏦 Creating Financial Accounts...");

  const [hdfcAccount] = await db
    .insert(financialAccounts)
    .values({
      userId: demoUser.id,
      ownerId: pranOwner.id,
      accountName: "HDFC Salary & Savings",
      accountType: "bank",
      bankId: "hdfc_savings",
      bankName: "HDFC Bank",
      cardFirst4: "5010",
      cardLast4: "4826",
      currency: "INR",
    })
    .returning();

  const [iciciCard] = await db
    .insert(financialAccounts)
    .values({
      userId: demoUser.id,
      ownerId: roriOwner.id,
      accountName: "ICICI Sapphiro Credit Card",
      accountType: "credit_card",
      bankId: "icici_credit",
      bankName: "ICICI Bank",
      cardFirst4: "4315",
      cardLast4: "8012",
      cardKind: "Sapphiro",
      currency: "INR",
    })
    .returning();

  const [sbiJoint] = await db
    .insert(financialAccounts)
    .values({
      userId: demoUser.id,
      isJoint: true,
      accountName: "SBI Joint Household Savings",
      accountType: "bank",
      bankId: "hdfc_savings",
      bankName: "State Bank of India",
      cardFirst4: "3021",
      cardLast4: "1175",
      currency: "INR",
    })
    .returning();

  if (!hdfcAccount || !iciciCard || !sbiJoint) {
    throw new Error("Failed to create financial accounts");
  }
  console.log("✅ Financial accounts created");

  // 5. Statements & Transactions (Past 3 Months)
  console.log("📄 Creating Statements and Transactions...");

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth(); // 0-based

  // Helper to format date YYYY-MM-01
  const formatMonth = (year: number, monthIdx: number) => {
    const d = new Date(year, monthIdx, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${yyyy}-${mm}-01`;
  };

  const newStatement = async (
    account: { id: string; bankId: string },
    statementMonth: string,
  ) => {
    const [stmt] = await db
      .insert(statements)
      .values({
        userId: demoUser.id,
        accountId: account.id,
        bankId: account.bankId,
        statementMonth,
      })
      .returning();
    return stmt!;
  };

  // Oldest month first; offset 0 is the current month
  const monthsConfig = [];
  for (let offset = 11; offset >= 0; offset--) {
    const monthIdx = currentMonthIndex - offset;
    const monthStr = formatMonth(currentYear, monthIdx);
    monthsConfig.push({
      offset,
      year: currentYear,
      monthIdx,
      hdfcStmt: await newStatement(hdfcAccount, monthStr),
      iciciStmt: await newStatement(iciciCard, monthStr),
      sbiStmt: await newStatement(sbiJoint, monthStr),
    });
  }

  // Deterministic month-to-month variation so charts are not flat
  const swing = [1.0, 0.86, 1.14, 0.93, 1.22, 0.81, 1.07, 0.9, 1.31, 0.96, 1.1, 0.84];
  const fixedCosts = new Set([
    "Apartment Rent",
    "Netflix",
    "Spotify",
    "GitHub",
    "PPF Deposit",
    "Parag Parikh MF",
    "Mirae Asset MF",
    "Salary",
    "Home Help",
  ]);

  let totalTxnCount = 0;

  for (const m of monthsConfig) {
    // The current month is squeezed into the days so far, so nothing is future-dated
    const d = (day: number) =>
      new Date(
        m.year,
        m.monthIdx,
        m.offset === 0 ? Math.ceil((day * now.getDate()) / 31) : day,
        12,
        0,
        0,
      );

    // Template of monthly transactions
    const monthlyTransactions: Array<{
      accountId: string;
      statementId: string;
      date: Date;
      description: string;
      merchant: string;
      amount: number;
      type: "debit" | "credit";
      categoryName: string;
      isOneTime?: boolean;
      comment?: string;
      split: { pran: number; rori: number };
    }> = [
      // Incomes
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(1),
        description: "SALARY/CLOUDSCALE SYSTEMS/NEFT CR",
        merchant: "Salary",
        amount: m.offset < 8 ? 68000 : 63000,
        type: "credit",
        categoryName: "Income",
        split: { pran: 100, rori: 0 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(1),
        description: "SALARY/FINTECH INNOVATIONS/NEFT CR",
        merchant: "Salary",
        amount: m.offset < 8 ? 59000 : 56000,
        type: "credit",
        categoryName: "Income",
        split: { pran: 0, rori: 100 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(15),
        description: "DIVIDEND/TCS/IMPS CR",
        merchant: "Interest Income",
        amount: 1200,
        type: "credit",
        categoryName: "Income",
        split: { pran: 50, rori: 50 },
      },

      // Shared Living Expenses (50/50 Split)
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(2),
        description: "NEFT TO LANDLORD RENT APARTMENT",
        merchant: "Apartment Rent",
        amount: 24000,
        type: "debit",
        categoryName: "Utilities",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(3),
        description: "UPI/NATURES BASKET/GROCERIES",
        merchant: "Nature Basket",
        amount: 5240,
        type: "debit",
        categoryName: "Food & Dining",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(5),
        description: "BESCOM ELECTRICITY BILL PAYMENT",
        merchant: "BESCOM",
        amount: 2850,
        type: "debit",
        categoryName: "Utilities",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(6),
        description: "AIRTEL FIBER BROADBAND BILL",
        merchant: "Airtel",
        amount: 1180,
        type: "debit",
        categoryName: "Utilities",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(7),
        description: "SWIGGY INSTAMART ESSENTIALS",
        merchant: "Swiggy",
        amount: 1420,
        type: "debit",
        categoryName: "Food & Dining",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(12),
        description: "ZOMATO DINNER ORDERING",
        merchant: "Zomato",
        amount: 1650,
        type: "debit",
        categoryName: "Food & Dining",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(15),
        description: "UPI/BLINKIT/GROCERIES",
        merchant: "Blinkit",
        amount: 610,
        type: "debit",
        categoryName: "Food & Dining",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(20),
        description: "UPI/BLINKIT/GROCERIES",
        merchant: "Blinkit",
        amount: 850,
        type: "debit",
        categoryName: "Food & Dining",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(18),
        description: "DOMINOS PIZZA WEEKEND",
        merchant: "Dominos",
        amount: 890,
        type: "debit",
        categoryName: "Food & Dining",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(22),
        description: "NETFLIX PREMIUM SUBSCRIPTION",
        merchant: "Netflix",
        amount: 649,
        type: "debit",
        categoryName: "Subscriptions",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(24),
        description: "SPOTIFY FAMILY PLAN",
        merchant: "Spotify",
        amount: 179,
        type: "debit",
        categoryName: "Subscriptions",
        split: { pran: 50, rori: 50 },
      },

      // Investments
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(5),
        description: "ACH DEBIT PARAG PARIKH FLEXI CAP SIP",
        merchant: "Parag Parikh MF",
        amount: 12000,
        type: "debit",
        categoryName: "Investments",
        split: { pran: 100, rori: 0 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(5),
        description: "ACH DEBIT MIRAE ASSET LARGE CAP SIP",
        merchant: "Mirae Asset MF",
        amount: 9000,
        type: "debit",
        categoryName: "Investments",
        split: { pran: 0, rori: 100 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(10),
        description: "TRANSFER TO PUBLIC PROVIDENT FUND (PPF)",
        merchant: "PPF Deposit",
        amount: 5000,
        type: "debit",
        categoryName: "Investments",
        split: { pran: 100, rori: 0 },
      },

      // Pran Personal Expenses (100% Pran)
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(8),
        description: "SHELL PETROL STATION FUEL",
        merchant: "Shell",
        amount: 3200,
        type: "debit",
        categoryName: "Transport",
        split: { pran: 100, rori: 0 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(14),
        description: "UBER TRIP BANGALORE OFFICE",
        merchant: "Uber",
        amount: 460,
        type: "debit",
        categoryName: "Transport",
        split: { pran: 100, rori: 0 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(20),
        description: "GITHUB COPILOT SUBSCRIPTION",
        merchant: "GitHub",
        amount: 820,
        type: "debit",
        categoryName: "Subscriptions",
        split: { pran: 100, rori: 0 },
      },

      // Rori Personal Expenses (100% Rori)
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(9),
        description: "OLA CABS RIDE TO DESIGN STUDIO",
        merchant: "Ola",
        amount: 380,
        type: "debit",
        categoryName: "Transport",
        split: { pran: 0, rori: 100 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(16),
        description: "MYNTRA APPAREL & FOOTWEAR",
        merchant: "Myntra",
        amount: 3450,
        type: "debit",
        categoryName: "Shopping",
        split: { pran: 0, rori: 100 },
      },
      {
        accountId: hdfcAccount.id,
        statementId: m.hdfcStmt.id,
        date: d(23),
        description: "URBAN COMPANY SALON & SPA SERVICES",
        merchant: "Urban Company",
        amount: 1800,
        type: "debit",
        categoryName: "Health",
        split: { pran: 0, rori: 100 },
      },
    ];

    // Credit card
    monthlyTransactions.push(
      {
        accountId: iciciCard.id,
        statementId: m.iciciStmt.id,
        date: d(4),
        description: "AMAZON INDIA ELECTRONICS & HOME",
        merchant: "Amazon",
        amount: 4890,
        type: "debit",
        categoryName: "Shopping",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: iciciCard.id,
        statementId: m.iciciStmt.id,
        date: d(11),
        description: "APOLLO PHARMACY HEALTHCARE",
        merchant: "Apollo Pharmacy",
        amount: 1250,
        type: "debit",
        categoryName: "Health",
        split: { pran: 50, rori: 50 },
      },
      {
        accountId: iciciCard.id,
        statementId: m.iciciStmt.id,
        date: d(17),
        description: "STARBUCKS COFFEE MEETUP",
        merchant: "Starbucks",
        amount: 780,
        type: "debit",
        categoryName: "Food & Dining",
        split: { pran: 100, rori: 0 },
      },
      {
        accountId: iciciCard.id,
        statementId: m.iciciStmt.id,
        date: d(21),
        description: "ZARA FASHION WEEKEND",
        merchant: "Zara",
        amount: 6200,
        type: "debit",
        categoryName: "Shopping",
        isOneTime: true,
        split: { pran: 0, rori: 100 },
      },
    );

    // Joint household account
    const joint = (
      day: number,
      description: string,
      merchant: string,
      amount: number,
      categoryName: string,
    ) => ({
      accountId: sbiJoint.id,
      statementId: m.sbiStmt.id,
      date: d(day),
      description,
      merchant,
      amount,
      type: "debit" as const,
      categoryName,
      split: { pran: 50, rori: 50 },
    });
    monthlyTransactions.push(
      joint(4, "UPI/HOME HELP MONTHLY", "Home Help", 3500, "Utilities"),
      joint(13, "BIGBASKET MONTHLY GROCERIES", "BigBasket", 7400, "Food & Dining"),
      joint(26, "BOOKMYSHOW TICKETS", "BookMyShow", 1100, "Entertainment"),
    );
    if (m.offset % 4 === 1) {
      monthlyTransactions.push(
        joint(19, "INDIGO FLIGHTS WEEKEND TRIP", "IndiGo", 9800, "Travel"),
      );
    }

    // Seasonal variation on everything that is not a fixed cost
    for (const t of monthlyTransactions) {
      if (!fixedCosts.has(t.merchant)) {
        t.amount = Math.round((t.amount * swing[m.offset]!) / 10) * 10;
      }
    }

    for (const t of monthlyTransactions) {
      const dedupHash = computeDedupHash(
        t.accountId,
        t.date,
        t.amount,
        t.description,
        t.type,
      );
      const catId = getCatId(t.categoryName);

      const [insertedTxn] = await db
        .insert(transactions)
        .values({
          userId: demoUser.id,
          accountId: t.accountId,
          statementId: t.statementId,
          date: t.date,
          description: t.description,
          merchant: t.merchant,
          amount: t.amount.toFixed(2),
          type: t.type,
          isOneTime: t.isOneTime ?? false,
          categoryId: catId,
          comment: t.comment ?? null,
          dedupHash,
        })
        .onConflictDoNothing()
        .returning();

      if (insertedTxn) {
        totalTxnCount++;

        // Add transaction owners split
        if (t.split.pran > 0) {
          const share = (t.amount * (t.split.pran / 100)).toFixed(2);
          await db.insert(transactionOwners).values({
            transactionId: insertedTxn.id,
            ownerId: pranOwner.id,
            amount: share,
            percentage: t.split.pran.toFixed(2),
          });
        }

        if (t.split.rori > 0) {
          const share = (t.amount * (t.split.rori / 100)).toFixed(2);
          await db.insert(transactionOwners).values({
            transactionId: insertedTxn.id,
            ownerId: roriOwner.id,
            amount: share,
            percentage: t.split.rori.toFixed(2),
          });
        }
      }
    }

    // Update statement counts
    for (const stmt of [m.hdfcStmt, m.iciciStmt, m.sbiStmt]) {
      const count = monthlyTransactions.filter(
        (t) => t.statementId === stmt.id,
      ).length;
      await db
        .update(statements)
        .set({ parsedCount: count, importedCount: count, duplicatesSkipped: 0 })
        .where(eq(statements.id, stmt.id));
    }
  }

  console.log(
    `✅ Inserted ${totalTxnCount} transactions across ${monthsConfig.length * 3} statements with owner splits`,
  );

  // Custom categorization rules
  await db.insert(categorizationRules).values(
    (
      [
        ["NATURES BASKET", "Food & Dining", 100],
        ["BESCOM", "Utilities", 110],
        ["PARAG PARIKH", "Investments", 120],
        ["URBAN COMPANY", "Health", 130],
      ] as const
    ).map(([matchValue, category, priority]) => ({
      userId: demoUser.id,
      matchField: "description" as const,
      matchType: "contains" as const,
      matchValue,
      categoryId: getCatId(category)!,
      priority,
    })),
  );

  // 6. Net Worth: Assets, Liabilities, and 12-Month Snapshots
  console.log("📈 Seeding Net Worth Assets, Liabilities, and Snapshots...");

  // Live Assets - Pran
  await db.insert(assets).values([
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      name: "Parag Parikh Flexi Cap Fund",
      type: "mutual_fund",
      value: "720000.00",
      currency: "INR",
      equityDebtTag: "equity",
      metadata: { investedAmount: 560000 },
      valuationDate: now,
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      name: "Nifty 50 Bluechip Equities",
      type: "stock",
      value: "380000.00",
      currency: "INR",
      equityDebtTag: "equity",
      metadata: { quantity: 62, averageBuyPrice: 4800, ltp: 6129.03 },
      valuationDate: now,
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      name: "Employees Provident Fund (EPF & VPF)",
      type: "ppf",
      value: "520000.00",
      currency: "INR",
      equityDebtTag: "debt",
      metadata: { investedAmount: 455000 },
      valuationDate: now,
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      name: "HDFC Emergency Savings",
      type: "savings_account",
      value: "220000.00",
      currency: "INR",
      equityDebtTag: "cash",
      metadata: {},
      valuationDate: now,
    },
  ]);

  // Live Assets - Rori
  await db.insert(assets).values([
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      name: "Mirae Asset Large Cap Fund",
      type: "mutual_fund",
      value: "560000.00",
      currency: "INR",
      equityDebtTag: "equity",
      metadata: { investedAmount: 440000 },
      valuationDate: now,
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      name: "SBI Tax Saver Fixed Deposit",
      type: "fixed_deposit",
      value: "300000.00",
      currency: "INR",
      equityDebtTag: "debt",
      metadata: { investedAmount: 270000, interestRate: 7.1 },
      valuationDate: now,
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      name: "Sovereign Gold Bonds (SGB 2021)",
      type: "other",
      value: "260000.00",
      currency: "INR",
      equityDebtTag: "debt",
      metadata: { investedAmount: 190000 },
      valuationDate: now,
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      name: "ICICI Savings Reserve",
      type: "savings_account",
      value: "180000.00",
      currency: "INR",
      equityDebtTag: "cash",
      metadata: {},
      valuationDate: now,
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      name: "Public Provident Fund (PPF)",
      type: "ppf",
      value: "240000.00",
      currency: "INR",
      equityDebtTag: "debt",
      metadata: { investedAmount: 205000 },
      valuationDate: now,
    },
  ]);

  // Live Liabilities
  await db.insert(liabilities).values([
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      name: "ICICI Sapphiro Current Due",
      type: "credit_card",
      outstandingAmount: "18000.00",
      interestRate: "0.00",
      monthlyPayment: "18000.00",
      lastUpdated: now,
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      name: "ICICI Car Loan",
      type: "car_loan",
      outstandingAmount: "180000.00",
      interestRate: "8.75",
      monthlyPayment: "9500.00",
      lastUpdated: now,
    },
  ]);

  // Generate 12 Monthly Net Worth Snapshots for both Pran and Rori
  console.log("📊 Generating 12 months of Net Worth snapshots...");

  for (let i = 11; i >= 0; i--) {
    const snapDate = new Date(currentYear, currentMonthIndex - i, 1);
    const factor = 1 - i * 0.02; // Gradual growth over 12 months

    // Pran Snapshot
    const hAssets = [
      {
        name: "Mutual Funds",
        type: "mutual_fund",
        value: Math.round(720000 * factor),
        equityDebtTag: "equity",
      },
      {
        name: "Stocks",
        type: "stock",
        value: Math.round(380000 * factor),
        equityDebtTag: "equity",
      },
      {
        name: "EPF & VPF",
        type: "ppf",
        value: Math.round(520000 * (1 - i * 0.015)),
        equityDebtTag: "debt",
      },
      {
        name: "Savings Cash",
        type: "savings_account",
        value: Math.round(220000 * (1 + (i % 3) * 0.05)),
        equityDebtTag: "cash",
      },
    ];
    const hLiabs = [
      {
        name: "Credit Card",
        type: "credit_card",
        amount: Math.round(18000 + (i % 2) * 5000),
      },
    ];
    const hTotalAssets = hAssets.reduce((s, a) => s + a.value, 0);
    const hTotalLiabs = hLiabs.reduce((s, l) => s + l.amount, 0);
    const hNetWorth = hTotalAssets - hTotalLiabs;

    await db.insert(netWorthSnapshots).values({
      userId: demoUser.id,
      ownerId: pranOwner.id,
      snapshotDate: snapDate,
      totalAssets: hTotalAssets.toFixed(2),
      totalLiabilities: hTotalLiabs.toFixed(2),
      netWorth: hNetWorth.toFixed(2),
      assetBreakdown: hAssets,
      liabilityBreakdown: hLiabs,
      notes: i === 0 ? "Latest monthly snapshot" : undefined,
    });

    // Rori Snapshot
    const wAssets = [
      {
        name: "Mutual Funds",
        type: "mutual_fund",
        value: Math.round(560000 * factor),
        equityDebtTag: "equity",
      },
      {
        name: "Fixed Deposit",
        type: "fixed_deposit",
        value: 300000,
        equityDebtTag: "debt",
      },
      {
        name: "Gold Bonds (SGB)",
        type: "other",
        value: Math.round(260000 * factor),
        equityDebtTag: "debt",
      },
      {
        name: "Savings Account",
        type: "savings_account",
        value: Math.round(180000 * (1 + (i % 4) * 0.04)),
        equityDebtTag: "cash",
      },
      {
        name: "PPF",
        type: "ppf",
        value: Math.round(240000 * (1 - i * 0.02)),
        equityDebtTag: "debt",
      },
    ];
    const wLiabs = [
      {
        name: "ICICI Car Loan",
        type: "car_loan",
        amount: Math.round(180000 + i * 8000),
      },
    ];
    const wTotalAssets = wAssets.reduce((s, a) => s + a.value, 0);
    const wTotalLiabs = wLiabs.reduce((s, l) => s + l.amount, 0);
    const wNetWorth = wTotalAssets - wTotalLiabs;

    await db.insert(netWorthSnapshots).values({
      userId: demoUser.id,
      ownerId: roriOwner.id,
      snapshotDate: snapDate,
      totalAssets: wTotalAssets.toFixed(2),
      totalLiabilities: wTotalLiabs.toFixed(2),
      netWorth: wNetWorth.toFixed(2),
      assetBreakdown: wAssets,
      liabilityBreakdown: wLiabs,
      notes: i === 0 ? "Latest monthly snapshot" : undefined,
    });
  }

  console.log(
    "✅ Net worth assets, liabilities, and 12-month historical snapshots seeded",
  );

  // 7. Salary Growth for Both (Pran and Rori)
  console.log(
    "💼 Seeding Salary Sources and Revisions (Career & Hike Growth)...",
  );

  // Pran - Source 1 (Past)
  const [pSource1] = await db
    .insert(salarySources)
    .values({
      userId: demoUser.id,
      ownerId: pranOwner.id,
      companyName: "Acme Tech Solutions",
      role: "Software Engineer",
      employmentType: "full_time",
      currency: "INR",
      startDate: new Date("2019-06-01"),
      endDate: new Date("2022-03-31"),
      status: "past",
      notes: "Initial high-growth engineering role",
    })
    .returning();

  await db.insert(salaryRevisions).values([
    {
      salarySourceId: pSource1!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2019-06-01"),
      annualCtc: "420000.00",
      baseSalary: "340000.00",
      monthlyInHand: "32000.00",
      variablePay: "30000.00",
      stockGrant: "0.00",
      hikeType: "joining",
      designation: "Associate Software Engineer",
      notes: "Campus / Lateral joining compensation",
    },
    {
      salarySourceId: pSource1!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2020-04-01"),
      annualCtc: "480000.00",
      baseSalary: "390000.00",
      monthlyInHand: "36500.00",
      variablePay: "35000.00",
      stockGrant: "0.00",
      hikePercentage: "14.29",
      hikeType: "annual_review",
      designation: "Software Engineer",
      notes: "Strong performance rating (Exceeds Expectations)",
    },
    {
      salarySourceId: pSource1!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2021-04-01"),
      annualCtc: "560000.00",
      baseSalary: "450000.00",
      monthlyInHand: "42000.00",
      variablePay: "45000.00",
      stockGrant: "0.00",
      hikePercentage: "16.67",
      hikeType: "promotion",
      designation: "Software Engineer II",
      notes: "Promoted after leading the billing rewrite",
    },
  ]);

  // Pran - Source 2 (Active)
  const [pSource2] = await db
    .insert(salarySources)
    .values({
      userId: demoUser.id,
      ownerId: pranOwner.id,
      companyName: "CloudScale Systems",
      role: "Senior Software Engineer",
      employmentType: "full_time",
      currency: "INR",
      startDate: new Date("2022-04-01"),
      status: "active",
      notes: "Series-B product scale engineering lead",
    })
    .returning();

  await db.insert(salaryRevisions).values([
    {
      salarySourceId: pSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2022-04-01"),
      annualCtc: "700000.00",
      baseSalary: "560000.00",
      monthlyInHand: "52000.00",
      variablePay: "60000.00",
      stockGrant: "0.00",
      hikePercentage: "25.00",
      hikeType: "joining",
      designation: "Software Engineer II",
      notes: "Job switch offer with equity component",
    },
    {
      salarySourceId: pSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2023-04-01"),
      annualCtc: "760000.00",
      baseSalary: "610000.00",
      monthlyInHand: "56500.00",
      variablePay: "65000.00",
      stockGrant: "0.00",
      hikePercentage: "8.57",
      hikeType: "annual_review",
      designation: "Software Engineer II",
      notes: "Annual merit appraisal",
    },
    {
      salarySourceId: pSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2024-04-01"),
      annualCtc: "810000.00",
      baseSalary: "650000.00",
      monthlyInHand: "60000.00",
      variablePay: "70000.00",
      stockGrant: "0.00",
      hikePercentage: "6.58",
      hikeType: "promotion",
      designation: "Senior Software Engineer",
      notes: "Promoted to Senior Software Engineer",
    },
    {
      salarySourceId: pSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2025-04-01"),
      annualCtc: "860000.00",
      baseSalary: "690000.00",
      monthlyInHand: "63000.00",
      variablePay: "75000.00",
      stockGrant: "0.00",
      hikePercentage: "6.17",
      hikeType: "annual_review",
      designation: "Senior Software Engineer",
      notes: "Annual merit appraisal",
    },
    {
      salarySourceId: pSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2026-04-01"),
      annualCtc: "920000.00",
      baseSalary: "740000.00",
      monthlyInHand: "68000.00",
      variablePay: "80000.00",
      stockGrant: "0.00",
      hikePercentage: "6.98",
      hikeType: "annual_review",
      designation: "Senior Software Engineer",
      notes: "Platform-wide impact award",
    },
  ]);

  // Rori - Source 1 (Past)
  const [rSource1] = await db
    .insert(salarySources)
    .values({
      userId: demoUser.id,
      ownerId: roriOwner.id,
      companyName: "DesignCraft Studios",
      role: "Product Designer",
      employmentType: "full_time",
      currency: "INR",
      startDate: new Date("2020-01-15"),
      endDate: new Date("2022-08-31"),
      status: "past",
      notes: "UI/UX design agency experience",
    })
    .returning();

  await db.insert(salaryRevisions).values([
    {
      salarySourceId: rSource1!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2020-01-15"),
      annualCtc: "360000.00",
      baseSalary: "310000.00",
      monthlyInHand: "28000.00",
      variablePay: "15000.00",
      stockGrant: "0.00",
      hikeType: "joining",
      designation: "Associate Product Designer",
      notes: "Design studio onboarding",
    },
    {
      salarySourceId: rSource1!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2021-04-01"),
      annualCtc: "420000.00",
      baseSalary: "360000.00",
      monthlyInHand: "33000.00",
      variablePay: "20000.00",
      stockGrant: "0.00",
      hikePercentage: "16.67",
      hikeType: "annual_review",
      designation: "Product Designer",
      notes: "Annual increment",
    },
  ]);

  // Rori - Source 2 (Active)
  const [rSource2] = await db
    .insert(salarySources)
    .values({
      userId: demoUser.id,
      ownerId: roriOwner.id,
      companyName: "Fintech Innovations",
      role: "Senior Product Designer",
      employmentType: "full_time",
      currency: "INR",
      startDate: new Date("2022-09-01"),
      status: "active",
      notes: "Leading customer experience & mobile app design",
    })
    .returning();

  await db.insert(salaryRevisions).values([
    {
      salarySourceId: rSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2022-09-01"),
      annualCtc: "640000.00",
      baseSalary: "540000.00",
      monthlyInHand: "48000.00",
      variablePay: "40000.00",
      stockGrant: "0.00",
      hikePercentage: "52.38",
      hikeType: "joining",
      designation: "Product Designer II",
      notes: "Switch to an in-house fintech team",
    },
    {
      salarySourceId: rSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2023-04-01"),
      annualCtc: "700000.00",
      baseSalary: "590000.00",
      monthlyInHand: "51500.00",
      variablePay: "45000.00",
      stockGrant: "0.00",
      hikePercentage: "9.38",
      hikeType: "annual_review",
      designation: "Product Designer II",
      notes: "Top tier evaluation & app revamp leadership",
    },
    {
      salarySourceId: rSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2024-04-01"),
      annualCtc: "740000.00",
      baseSalary: "625000.00",
      monthlyInHand: "54000.00",
      variablePay: "50000.00",
      stockGrant: "0.00",
      hikePercentage: "5.71",
      hikeType: "promotion",
      designation: "Senior Product Designer",
      notes: "Promoted to Senior Product Designer",
    },
    {
      salarySourceId: rSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2025-04-01"),
      annualCtc: "780000.00",
      baseSalary: "660000.00",
      monthlyInHand: "56000.00",
      variablePay: "55000.00",
      stockGrant: "0.00",
      hikePercentage: "5.41",
      hikeType: "annual_review",
      designation: "Senior Product Designer",
      notes: "Design system rollout",
    },
    {
      salarySourceId: rSource2!.id,
      userId: demoUser.id,
      effectiveDate: new Date("2026-04-01"),
      annualCtc: "820000.00",
      baseSalary: "695000.00",
      monthlyInHand: "59000.00",
      variablePay: "60000.00",
      stockGrant: "0.00",
      hikePercentage: "5.13",
      hikeType: "annual_review",
      designation: "Senior Product Designer",
      notes: "Annual increment",
    },
  ]);

  console.log(
    "✅ Salary sources and revisions created for both Pran and Rori",
  );

  // 8. Income Tax Filing History for Both (Financial Year Incomes)
  console.log(
    "📑 Seeding Income Tax Filing History (FY 2020-21 through FY 2025-26)...",
  );

  // Pran Tax Filing History
  await db.insert(financialYearIncomes).values([
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      financialYear: "FY 2020-21",
      grossIncome: "450000.00",
      taxPaid: "2400.00",
      netIncome: "447600.00",
      breakdown: { salary: 440000, investments: 10000 },
      notes: "ITR-1 filed. Old tax regime with 80C deductions.",
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      financialYear: "FY 2021-22",
      grossIncome: "540000.00",
      taxPaid: "12500.00",
      netIncome: "527500.00",
      breakdown: { salary: 525000, investments: 15000 },
      notes: "ITR-1 filed. HRA and 80C claimed.",
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      financialYear: "FY 2022-23",
      grossIncome: "720000.00",
      taxPaid: "34000.00",
      netIncome: "686000.00",
      breakdown: { salary: 690000, bonus: 20000, investments: 10000 },
      notes: "ITR-2 filed. Switched to CloudScale Systems.",
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      financialYear: "FY 2023-24",
      grossIncome: "780000.00",
      taxPaid: "31000.00",
      netIncome: "749000.00",
      breakdown: { salary: 745000, investments: 25000, freelance: 10000 },
      notes: "ITR-2 verified. Transitioned to New Tax Regime.",
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      financialYear: "FY 2024-25",
      grossIncome: "840000.00",
      taxPaid: "28000.00",
      netIncome: "812000.00",
      breakdown: { salary: 800000, bonus: 25000, investments: 15000 },
      notes: "FY 2024-25 with advance tax and TDS reconciled.",
    },
    {
      userId: demoUser.id,
      ownerId: pranOwner.id,
      financialYear: "FY 2025-26",
      grossIncome: "890000.00",
      taxPaid: "2400.00",
      netIncome: "887600.00",
      breakdown: { salary: 870000, investments: 20000 },
      notes: "ITR-2 filed. Nil income tax after rebate; professional tax only.",
    },
  ]);

  // Rori Tax Filing History
  await db.insert(financialYearIncomes).values([
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      financialYear: "FY 2020-21",
      grossIncome: "355000.00",
      taxPaid: "2400.00",
      netIncome: "352600.00",
      breakdown: { salary: 350000, investments: 5000 },
      notes: "ITR-1 filed. DesignCraft Studios.",
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      financialYear: "FY 2021-22",
      grossIncome: "420000.00",
      taxPaid: "2400.00",
      netIncome: "417600.00",
      breakdown: { salary: 410000, investments: 10000 },
      notes: "ITR-1 filed. 80C PPF deductions utilized.",
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      financialYear: "FY 2022-23",
      grossIncome: "580000.00",
      taxPaid: "18000.00",
      netIncome: "562000.00",
      breakdown: { salary: 550000, freelance: 30000 },
      notes:
        "ITR-2 filed. Joined Fintech Innovations with freelance UI projects.",
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      financialYear: "FY 2023-24",
      grossIncome: "710000.00",
      taxPaid: "28000.00",
      netIncome: "682000.00",
      breakdown: { salary: 690000, investments: 20000 },
      notes: "ITR-1 filed under New Tax Regime.",
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      financialYear: "FY 2024-25",
      grossIncome: "750000.00",
      taxPaid: "24000.00",
      netIncome: "726000.00",
      breakdown: { salary: 715000, investments: 20000, freelance: 15000 },
      notes: "FY with promotion compensation.",
    },
    {
      userId: demoUser.id,
      ownerId: roriOwner.id,
      financialYear: "FY 2025-26",
      grossIncome: "790000.00",
      taxPaid: "2400.00",
      netIncome: "787600.00",
      breakdown: { salary: 765000, investments: 25000 },
      notes: "ITR-2 filed. Nil income tax after rebate; professional tax only.",
    },
  ]);

  console.log("✅ Income tax filing history seeded for both Pran and Rori");

  // Put everything seeded above into Pran's household, and give Rori an empty one
  await adoptUnassignedRows(demoUser.id, householdId);
  await ensureHousehold(partnerUser.id);

  // Print Summary
  console.log(
    "\n=============================================================",
  );
  console.log("🎉 Wridhy Demo Database Seeded Successfully!");
  console.log("=============================================================");
  console.log(`👤 Verified User:     ${demoEmail}`);
  console.log(`🔑 Password:          ${demoPassword}`);
  console.log(`👥 Household Owners:  Pran (indigo, default), Rori (rose)`);
  console.log(
    `🏦 Financial Accounts: 3 accounts (HDFC, ICICI Card, SBI Joint)`,
  );
  console.log(`📄 Statements:        36 statements across last 12 months`);
  console.log(
    `💳 Transactions:      ${totalTxnCount} transactions with category & owner splits`,
  );
  console.log(
    `📈 Net Worth Assets:  9 assets + 2 liabilities + 12 monthly snapshots for both`,
  );
  console.log(
    `💼 Salary Growth:     4 salary sources + 15 revisions with hikes & promotions`,
  );
  console.log(
    `📑 Tax Filing (FY):   6 financial years (FY 2020-21 to 2025-26) for both`,
  );
  console.log(
    "=============================================================\n",
  );
}

import path from "node:path";

const isMain =
  process.argv[1] &&
  (path.basename(process.argv[1]) === "demo-seed.ts" ||
    path.basename(process.argv[1]) === "demo-seed.js");
if (isMain) {
  seedDemo()
    .then(async () => {
      if (rawPgSql) {
        await rawPgSql.end();
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error("❌ Demo seeding failed:", err);
      process.exit(1);
    });
}
