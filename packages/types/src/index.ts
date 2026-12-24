import { z } from 'zod'

// ─── Owner ────────────────────────────────────────────────────────────────────


export const OwnerSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string().min(1).max(100),
  notes: z.string().max(40).nullable(),
  color: z.string(),
  isDefault: z.boolean(),
  createdAt: z.date(),
})
export type Owner = z.infer<typeof OwnerSchema>

export const CreateOwnerSchema = z.object({
  name: z.string().min(1).max(100),
  notes: z.string().max(40).optional(),
  color: z.string().optional(),
})
export type CreateOwner = z.infer<typeof CreateOwnerSchema>

// ─── Account ──────────────────────────────────────────────────────────────────

export const AccountTypeSchema = z.enum(['bank', 'credit_card', 'wallet', 'investment'])
export type AccountType = z.infer<typeof AccountTypeSchema>

export const AccountSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  accountName: z.string().min(1).max(100),
  accountType: AccountTypeSchema,
  bankName: z.string().min(1).max(100),
  currency: z.string().default('INR'),
  isDeleted: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
})
export type Account = z.infer<typeof AccountSchema>

export const CreateAccountSchema = z.object({
  accountName: z.string().min(1).max(100),
  accountType: AccountTypeSchema,
  bankName: z.string().min(1).max(100),
  currency: z.string().default('INR'),
})
export type CreateAccount = z.infer<typeof CreateAccountSchema>

export const CategoryTypeSchema = z.enum(['expense', 'investment', 'income', 'transfer'])
export type CategoryType = z.infer<typeof CategoryTypeSchema>

export const CategorySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  name: z.string().min(1).max(100),
  type: CategoryTypeSchema.default('expense'),
  icon: z.string().nullable(),
  color: z.string(),
  parentId: z.string().uuid().nullable(),
  isSystem: z.boolean(),
  createdAt: z.date(),
})
export type Category = z.infer<typeof CategorySchema>

// ─── Categorization Rule ──────────────────────────────────────────────────────

export const MatchFieldSchema = z.enum(['merchant', 'description', 'amount'])
export type MatchField = z.infer<typeof MatchFieldSchema>

export const MatchTypeSchema = z.enum(['contains', 'equals', 'regex', 'gt', 'lt'])
export type MatchType = z.infer<typeof MatchTypeSchema>

export const RuleSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  matchField: MatchFieldSchema,
  matchType: MatchTypeSchema,
  matchValue: z.string(),
  categoryId: z.string().uuid(),
  priority: z.number().int().min(1).max(9999),
  source: z.enum(['system', 'user']),
  isActive: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
})
export type Rule = z.infer<typeof RuleSchema>

// ─── Transaction ──────────────────────────────────────────────────────────────

export const TransactionTypeSchema = z.enum(['debit', 'credit'])
export type TransactionType = z.infer<typeof TransactionTypeSchema>

export const TransactionOwnerSchema = z.object({
  id: z.string().uuid(),
  transactionId: z.string().uuid(),
  ownerId: z.string().uuid(),
  amount: z.string(), // numeric string from DB
  percentage: z.string(), // numeric string from DB
})
export type TransactionOwner = z.infer<typeof TransactionOwnerSchema>

export const TransactionSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  accountId: z.string().uuid(),
  statementId: z.string().uuid().nullable(),
  date: z.date(),
  description: z.string(),
  merchant: z.string().nullable(),
  amount: z.string(), // numeric string from DB
  type: TransactionTypeSchema,
  isOneTime: z.boolean().default(false),
  categoryId: z.string().uuid().nullable(),
  comment: z.string().nullable(),
  dedupHash: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  // Joined fields
  owners: z.array(TransactionOwnerSchema).optional(),
  category: CategorySchema.nullable().optional(),
})
export type Transaction = z.infer<typeof TransactionSchema>

// ─── Net Worth ────────────────────────────────────────────────────────────────

export const AssetTypeSchema = z.enum(['bank_account', 'investment', 'real_estate', 'crypto', 'cash', 'other'])
export type AssetType = z.infer<typeof AssetTypeSchema>

export const AssetSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  ownerId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(100),
  type: AssetTypeSchema,
  value: z.string(),
  currency: z.string().default('INR'),
  equityDebtTag: z.enum(['equity', 'debt', 'mixed', 'cash']).nullable().optional(),
  liquidity: z.enum(['liquid', 'illiquid']).nullable().optional(),
  valuationDate: z.date(),
  createdAt: z.date(),
  updatedAt: z.date(),
})
export type Asset = z.infer<typeof AssetSchema>

export const LiabilityTypeSchema = z.enum(['home_loan', 'car_loan', 'credit_card', 'student_loan', 'personal_loan', 'other'])
export type LiabilityType = z.infer<typeof LiabilityTypeSchema>

export const LiabilitySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  ownerId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(100),
  type: LiabilityTypeSchema,
  outstandingAmount: z.string(),
  interestRate: z.string().nullable(),
  monthlyPayment: z.string().nullable(),
  lastUpdated: z.date(),
  createdAt: z.date(),
})
export type Liability = z.infer<typeof LiabilitySchema>

export const NetWorthSnapshotSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  ownerId: z.string().uuid().nullable().optional(),
  snapshotDate: z.date(),
  totalAssets: z.string(),
  totalLiabilities: z.string(),
  netWorth: z.string(),
  assetBreakdown: z.array(z.object({ name: z.string(), type: z.string(), value: z.number(), equityDebtTag: z.string().optional(), liquidity: z.string().optional() })).nullable(),
  liabilityBreakdown: z.array(z.object({ name: z.string(), type: z.string(), amount: z.number() })).nullable(),
  notes: z.string().nullable(),
  createdAt: z.date(),
})
export type NetWorthSnapshot = z.infer<typeof NetWorthSnapshotSchema>

// ─── Insights ─────────────────────────────────────────────────────────────────

export type AccountingMode = 'invoice' | 'transaction'

export const MonthlyInsightSchema = z.object({
  totalSpend: z.string(),
  totalInvestments: z.string().optional(),
  totalIncome: z.string(),
  netFlow: z.string(),
  topCategories: z.array(z.object({
    id: z.string().uuid(),
    name: z.string(),
    color: z.string(),
    amount: z.string(),
    percentage: z.number(),
  })),
  uncategorizedCount: z.number(),
  mode: z.enum(['invoice', 'transaction']).optional(),
  reconciliation: z.object({
    invoiceId: z.string().optional(),
    invoiceName: z.string().optional(),
    invoiceStatus: z.string().optional(),
    statementCount: z.number().optional(),
    statementNames: z.array(z.string()).optional(),
  }).optional(),
})
export type MonthlyInsight = z.infer<typeof MonthlyInsightSchema>

export const YearlyInsightSchema = z.array(z.object({
  month: z.string(), // YYYY-MM
  spend: z.string(),
  income: z.string(),
}))
export type YearlyInsight = z.infer<typeof YearlyInsightSchema>


export const CategoryComparisonSchema = z.array(z.object({
  id: z.string(),
  name: z.string(),
  color: z.string().nullable(),
  currentAmount: z.string(),
  prevAmount: z.string(),
  diff: z.string(),
  diffPercentage: z.number(),
}))
export type CategoryComparison = z.infer<typeof CategoryComparisonSchema>

export const CategoryAverageSchema = z.array(z.object({
  id: z.string(),
  name: z.string(),
  color: z.string().nullable(),
  avgAmount: z.string(),
  currentAmount: z.string(),
}))
export type CategoryAverage = z.infer<typeof CategoryAverageSchema>

// ─── Financial Year Income (Income Growth) ───────────────────────────────────

export const FinancialYearIncomeSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  ownerId: z.string().uuid().nullable().optional(),
  financialYear: z.string().min(1).max(20),
  grossIncome: z.string(),
  taxPaid: z.string().default('0'),
  netIncome: z.string(),
  breakdown: z.record(z.any()).nullable().optional(),
  notes: z.string().nullable().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
  owner: z.object({
    id: z.string(),
    name: z.string(),
    color: z.string(),
  }).nullable().optional(),
})
export type FinancialYearIncome = z.infer<typeof FinancialYearIncomeSchema>

export const CreateFinancialYearIncomeSchema = z.object({
  ownerId: z.string().uuid().nullable().optional(),
  financialYear: z.string().min(1, 'Financial Year is required'),
  grossIncome: z.number().nonnegative('Gross income must be non-negative'),
  taxPaid: z.number().nonnegative('Tax paid must be non-negative').default(0),
  netIncome: z.number().nonnegative('Net income must be non-negative').optional(),
  breakdown: z.object({
    salary: z.number().nonnegative().optional(),
    bonus: z.number().nonnegative().optional(),
    business: z.number().nonnegative().optional(),
    investments: z.number().nonnegative().optional(),
    rental: z.number().nonnegative().optional(),
    freelance: z.number().nonnegative().optional(),
    other: z.number().nonnegative().optional(),
  }).optional(),
  notes: z.string().optional().nullable(),
  mode: z.enum(['create', 'add', 'overwrite']).optional().default('create'),
})
export type CreateFinancialYearIncome = z.infer<typeof CreateFinancialYearIncomeSchema>

export const UpdateFinancialYearIncomeSchema = CreateFinancialYearIncomeSchema.partial()
export type UpdateFinancialYearIncome = z.infer<typeof UpdateFinancialYearIncomeSchema>

// ─── Salary Progress (Sources & Hikes) ───────────────────────────────────────

export const EmploymentTypeSchema = z.enum(['full_time', 'part_time', 'contract', 'freelance', 'internship'])
export type EmploymentType = z.infer<typeof EmploymentTypeSchema>

export const HikeTypeSchema = z.enum(['joining', 'annual_review', 'mid_year_hike', 'promotion', 'market_correction', 'retention', 'other'])
export type HikeType = z.infer<typeof HikeTypeSchema>

export const SalaryRevisionSchema = z.object({
  id: z.string().uuid(),
  salarySourceId: z.string().uuid(),
  userId: z.string().uuid(),
  effectiveDate: z.date(),
  annualCtc: z.string(),
  baseSalary: z.string().nullable().optional(),
  monthlyInHand: z.string().nullable().optional(),
  variablePay: z.string().nullable().optional(),
  stockGrant: z.string().nullable().optional(),
  hikePercentage: z.string().nullable().optional(),
  hikeType: HikeTypeSchema.default('annual_review'),
  designation: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
})
export type SalaryRevision = z.infer<typeof SalaryRevisionSchema>

export const SalarySourceSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  ownerId: z.string().uuid().nullable().optional(),
  companyName: z.string().min(1),
  role: z.string().min(1),
  employmentType: EmploymentTypeSchema.default('full_time'),
  currency: z.string().default('INR'),
  startDate: z.date(),
  endDate: z.date().nullable().optional(),
  status: z.enum(['active', 'past']).default('active'),
  notes: z.string().nullable().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
  revisions: z.array(SalaryRevisionSchema).optional(),
  owner: z.object({
    id: z.string(),
    name: z.string(),
    color: z.string(),
  }).nullable().optional(),
})
export type SalarySource = z.infer<typeof SalarySourceSchema>

export const CreateSalarySourceSchema = z.object({
  ownerId: z.string().uuid().nullable().optional(),
  companyName: z.string().min(1, 'Company name is required'),
  role: z.string().min(1, 'Role is required'),
  employmentType: EmploymentTypeSchema.default('full_time'),
  currency: z.string().default('INR'),
  startDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Valid start date is required'),
  endDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Invalid end date').nullable().optional(),
  status: z.enum(['active', 'past']).default('active'),
  notes: z.string().nullable().optional(),
  initialAnnualCtc: z.number().positive('Initial CTC must be greater than 0').optional(),
  initialBaseSalary: z.number().nonnegative().optional(),
  initialMonthlyInHand: z.number().nonnegative().optional(),
  initialVariablePay: z.number().nonnegative().optional(),
  initialStockGrant: z.number().nonnegative().optional(),
})
export type CreateSalarySource = z.infer<typeof CreateSalarySourceSchema>

export const UpdateSalarySourceSchema = z.object({
  ownerId: z.string().uuid().nullable().optional(),
  companyName: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  employmentType: EmploymentTypeSchema.optional(),
  currency: z.string().optional(),
  startDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Valid start date').optional(),
  endDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Valid end date').nullable().optional(),
  status: z.enum(['active', 'past']).optional(),
  notes: z.string().nullable().optional(),
})
export type UpdateSalarySource = z.infer<typeof UpdateSalarySourceSchema>

export const CreateSalaryRevisionSchema = z.object({
  salarySourceId: z.string().uuid(),
  effectiveDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Valid effective date is required'),
  annualCtc: z.number().positive('Annual CTC must be greater than 0'),
  baseSalary: z.number().nonnegative().optional(),
  monthlyInHand: z.number().nonnegative().optional(),
  variablePay: z.number().nonnegative().optional(),
  stockGrant: z.number().nonnegative().optional(),
  hikePercentage: z.number().optional(),
  hikeType: HikeTypeSchema.default('annual_review'),
  designation: z.string().optional(),
  notes: z.string().optional(),
})
export type CreateSalaryRevision = z.infer<typeof CreateSalaryRevisionSchema>

export const UpdateSalaryRevisionSchema = z.object({
  effectiveDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Valid effective date').optional(),
  annualCtc: z.number().positive('Annual CTC must be greater than 0').optional(),
  baseSalary: z.number().nonnegative().optional(),
  monthlyInHand: z.number().nonnegative().optional(),
  variablePay: z.number().nonnegative().optional(),
  stockGrant: z.number().nonnegative().optional(),
  hikePercentage: z.number().optional(),
  hikeType: HikeTypeSchema.optional(),
  designation: z.string().optional(),
  notes: z.string().optional(),
})
export type UpdateSalaryRevision = z.infer<typeof UpdateSalaryRevisionSchema>


// ─── API Response Envelope ────────────────────────────────────────────────────

export const ApiSuccessSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    data: dataSchema,
    meta: z.object({ page: z.number(), total: z.number() }).optional(),
  })

export const ApiErrorSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
})

export type ApiError = z.infer<typeof ApiErrorSchema>

// ─── Dashboard summary ────────────────────────────────────────────────────────

export interface DashboardSummary {
  totalSpend: number
  totalIncome: number
  totalInvestments: number
  netFlow: number
  uncategorizedCount: number
  /** Six months ending with the selected one, oldest first. */
  trend: { month: string; spend: number; income: number }[]
  /** null when there is nothing comparable in the previous month. */
  comparison: {
    previousMonth: string // YYYY-MM
    diff: number
    /** true when an account is only compared up to the day it has data for */
    sameDays: boolean
    /** accounts with no data yet for the selected month, left out of both sides */
    excludedAccounts: string[]
  } | null
  /** diff is null when there is no comparison */
  categories: { id: string; name: string; color: string; amount: number; percentage: number; diff: number | null }[]
  /** largest changes against the previous month, including categories with no spend now */
  movers: { id: string; name: string; diff: number }[]
  accounts: { id: string; name: string; lastDate: string | null }[] // YYYY-MM-DD
}
