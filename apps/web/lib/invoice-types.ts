import type { TransactionEnrichment } from '@/lib/store/transactions.store'
export interface InvoiceStatementOption {
  id: string
  statementMonth: string
  importedCount: number
  source?: string | null
  fileName?: string | null
  importedAt?: string | null
  account: {
    accountName: string
    accountType: string
    bankName: string
    cardLast4?: string | null
  }
}

export interface InvoiceOwner {
  id: string
  name: string
  color: string
  isDefault?: boolean
}

export interface InvoiceStatement {
  id: string
  statementId: string | null
  accountId: string | null
  statementMonth: string
  accountName: string
  accountType: string
}

export interface InvoiceCardSummary {
  totalSpend: number
  regularSpend: number
  oneTimeSpend: number
  totalInvestments: number
  totalIncome?: number
  totalOutflow: number
  transactionCount: number
  uncategorizedCount?: number
  unassignedCount?: number
  ownerTotals: Array<{
    ownerId: string | null
    name: string
    color: string | null
    total: number
    spendingTotal: number
    investmentTotal: number
    incomeTotal?: number
  }>
}

export interface InvoiceSummary {
  id: string
  name: string
  status: 'draft' | 'generated'
  invoiceMonth: string
  generatedAt: string | null
  createdAt: string
  updatedAt: string
  statements: InvoiceStatement[]
  summary?: InvoiceCardSummary
}

export interface InvoiceOwnerShare {
  ownerId: string | null
  name: string
  color: string | null
  amount: string
  percentage: string
}

export interface InvoiceTransaction {
  id: string
  statementId: string | null
  date: string
  description: string
  amount: string
  type: 'debit' | 'credit'
  isOneTime?: boolean
  categoryId: string | null
  category: {
    id: string | null
    name: string
    color: string | null
    type?: string | null
  } | null
  owners: InvoiceOwnerShare[]
  enrichment?: TransactionEnrichment | null
}

export interface InvoiceAnalysisOwnerTotal {
  ownerId: string | null
  name: string
  color: string | null
  total: number
  spendingTotal?: number
  regularSpendingTotal?: number
  oneTimeSpendingTotal?: number
  investmentTotal?: number
  regularInvestmentTotal?: number
  oneTimeInvestmentTotal?: number
  incomeTotal?: number
  regularIncomeTotal?: number
  oneTimeIncomeTotal?: number
}

export interface InvoiceAnalysisOwnerCategoryTotal {
  ownerId: string | null
  name: string
  color: string | null
  total: number
  spendingTotal?: number
  regularSpendingTotal?: number
  oneTimeSpendingTotal?: number
  investmentTotal?: number
  regularInvestmentTotal?: number
  oneTimeInvestmentTotal?: number
  incomeTotal?: number
  regularIncomeTotal?: number
  oneTimeIncomeTotal?: number
  categories: Array<{
    categoryId: string | null
    category: string
    color?: string | null
    type?: string
    total: number
    regularTotal?: number
    oneTimeTotal?: number
  }>
}

export interface InvoiceAnalysisCategoryTotal {
  categoryId: string | null
  category: string
  color: string | null
  type?: string
  total: number
  regularTotal?: number
  oneTimeTotal?: number
}

export interface SettlementPerson {
  ownerId: string
  name: string
  color: string | null
}

export interface InvoiceSettlement {
  balances: Array<SettlementPerson & { paid: number; share: number; balance: number }>
  debts: Array<{
    from: SettlementPerson
    to: SettlementPerson
    amount: number
    items: Array<{ transactionId: string; date: string; description: string; amount: number }>
  }>
  payments: Array<{ from: SettlementPerson; to: SettlementPerson; amount: number }>
  unassignedCount: number
  jointCount: number
  unknownPayerCount: number
}

export interface InvoiceAnalysis {
  totalSpend?: number
  regularSpend?: number
  oneTimeSpend?: number
  totalInvestments?: number
  regularInvestments?: number
  oneTimeInvestments?: number
  totalIncome?: number
  regularIncome?: number
  oneTimeIncome?: number
  totalOutflow?: number
  ownerTotals: InvoiceAnalysisOwnerTotal[]
  ownerCategoryTotals: InvoiceAnalysisOwnerCategoryTotal[]
  categoryTotals: InvoiceAnalysisCategoryTotal[]
  settlement: InvoiceSettlement
}

export interface InvoiceDetail extends InvoiceSummary {
  transactions: InvoiceTransaction[]
  analysis: InvoiceAnalysis | null
}

export const formatINR = (value: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    Math.abs(parseFloat(String(value)))
  )

export const formatSignedINR = (value: number) => {
  const formatted = formatINR(value)
  return value < 0 ? `−${formatted}` : formatted
}

export const monthFromDate = (value: string) => value.slice(0, 7)

export const formatMonth = (value: string) => {
  const month = monthFromDate(value)
  const [year, monthIndex] = month.split('-')
  const date = new Date(parseInt(year, 10), parseInt(monthIndex, 10) - 1)
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

export const formatShortDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  })

export const formatLongDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
