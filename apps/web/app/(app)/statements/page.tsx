'use client'

import Link from 'next/link'
import { useState, useEffect, useCallback, useRef } from 'react'
import {
  UploadCloud,
  Trash2,
  History,
  AlertTriangle,
  Mail,
  Landmark,
  FileSpreadsheet,
  Search,
  FileUp,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { UploadDropzone } from '@/components/statements/upload-dropzone'
import { GmailSyncModal } from '@/components/statements/GmailSyncModal'
import { type SkippedTransactionDetail } from '@/components/statements/SkippedTransactionsDialog'
import { type ImportedTransactionDetail } from '@/components/statements/ImportedTransactionsDialog'
import { apiClient } from '@/lib/api'
import { useUIStore } from '@/lib/store/ui.store'
import { statementFileType } from '@/lib/statement-source'
import { AddAccountDialog } from '@/components/accounts/AddAccountDialog'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/ui/custom/ConfirmDialog'

// ─── Types ────────────────────────────────────────────────────────────────────

interface FinancialAccount {
  id: string
  accountName: string
  accountType: string
  bankId: string
  bankName: string
  hasPdfPassword?: boolean
  isFamilyAccount?: boolean
  ownerName?: string | null
}

interface Statement {
  id: string
  bankId: string
  accountId: string
  statementMonth: string
  parsedCount: number
  importedCount: number
  duplicatesSkipped: number
  skippedTransactions?: SkippedTransactionDetail[] | null
  source?: string | null
  fileName?: string | null
  importedAt: string
  account: { accountName: string; accountType: string; bankName: string }
}

interface PreviewRow {
  date: string
  description: string
  amount: number
  type: 'debit' | 'credit'
}

interface GmailStatusResponse {
  oauthConfigured: boolean
  selfConnections?: Array<{
    id: string
    googleEmail: string
    isEnabled: boolean
    needsReconnect: boolean
    lastSyncedAt: string | null
  }>
  selfConnection: {
    id?: string
    googleEmail: string
    isEnabled: boolean
    needsReconnect: boolean
    lastSyncedAt: string | null
  } | null
  householdSources?: Array<{
    ownerId: string
    name: string
    isCurrentUser: boolean
    isLinked?: boolean
    gmailSyncShared?: boolean
    connections?: Array<{
      id: string
      googleEmail: string
      isEnabled: boolean
      needsReconnect: boolean
      lastSyncedAt: string | null
    }>
    googleEmail: string | null
    hasGmailConnected: boolean
    needsReconnect: boolean
  }>
}

type ExpandedPanelType = 'skipped' | 'imported'

function currentMonthValue(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function formatINR(value: number | string) {
  const num = typeof value === 'string' ? parseFloat(value) : value
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.abs(num || 0))
}

function formatINRWithDecimals(value: number | string) {
  const num = typeof value === 'string' ? parseFloat(value) : value
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(Math.abs(num || 0))
}

function formatMonth(monthStr: string) {
  const [year, month] = monthStr.split('-')
  const date = new Date(parseInt(year, 10), parseInt(month, 10) - 1)
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

function formatShortDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  })
}

// ─── Preview Table ─────────────────────────────────────────────────────────────

function PreviewTable({ rows, totalCount }: { rows: PreviewRow[]; totalCount: number }) {
  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <div className="px-4 py-3 bg-card/80 border-b border-border flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground/90">Preview</span>
        <span className="text-xs text-muted-foreground">
          Showing {rows.length} of {totalCount} transactions
        </span>
      </div>
      <div className="overflow-x-auto max-h-60">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left px-4 py-2.5 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                Date
              </th>
              <th className="text-left px-4 py-2.5 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                Description
              </th>
              <th className="text-right px-4 py-2.5 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                Amount
              </th>
              <th className="text-center px-4 py-2.5 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                Type
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((row, i) => (
              <tr key={i} className="hover:bg-muted/40 transition-colors">
                <td className="px-4 py-2.5 text-muted-foreground font-mono tabular-nums whitespace-nowrap">
                  {new Date(row.date).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: '2-digit',
                  })}
                </td>
                <td className="px-4 py-2.5 text-foreground/80 max-w-xs truncate">{row.description}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  <span className={row.type === 'debit' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                    {formatINRWithDecimals(row.amount)}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-center">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${row.type === 'debit'
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      }`}
                  >
                    {row.type === 'debit' ? '↑ Debit' : '↓ Credit'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── Inline Skipped Transactions Panel ─────────────────────────────────────────

function InlineSkippedTransactions({
  skippedCount,
  transactions,
}: {
  skippedCount: number
  transactions: SkippedTransactionDetail[]
}) {
  return (
    <div className="mx-4 mb-4 rounded-xl border border-border bg-muted/30 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground/90">
          Skipped Transactions ({skippedCount})
        </span>
        <span className="text-xs text-muted-foreground">
          Duplicates and zero-amount holds are excluded automatically
        </span>
      </div>

      {transactions.length === 0 ? (
        <div className="px-4 py-4 text-xs text-muted-foreground leading-relaxed">
          Detailed skip reasons were not recorded for this statement. Transactions are skipped when a duplicate
          (same account, date, amount, and description) already exists or an exclusion rule applies.
        </div>
      ) : (
        <div className="divide-y divide-border/60">
          {transactions.map((txn, idx) => (
            <div
              key={idx}
              className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-medium text-foreground/90 truncate">{txn.description}</span>
                <span className="text-muted-foreground shrink-0">{txn.reason}</span>
              </div>
              <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                {formatINR(txn.amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Inline Imported Transactions Panel ────────────────────────────────────────

function InlineImportedTransactions({
  statementId,
  importedCount,
  cache,
  onLoaded,
}: {
  statementId: string
  importedCount: number
  cache: Record<string, ImportedTransactionDetail[]>
  onLoaded: (statementId: string, txns: ImportedTransactionDetail[]) => void
}) {
  const cached = cache[statementId]
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (cached) return

    let cancelled = false
    const load = async () => {
      setIsLoading(true)
      setError(null)
      try {
        const data = await apiClient.fetch<ImportedTransactionDetail[]>(`/v1/statements/${statementId}/transactions`)
        if (!cancelled) {
          onLoaded(statementId, data)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load imported transactions')
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [statementId, cached, onLoaded])

  const txns = cached ?? []
  const showLoading = !cached && isLoading

  return (
    <div className="mx-4 mb-4 rounded-xl border border-border bg-muted/30 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground/90">
          Imported Transactions ({importedCount})
        </span>
        <span className="text-xs text-muted-foreground">
          Transactions imported from this statement
        </span>
      </div>

      {showLoading ? (
        <div className="px-4 py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading transactions…
        </div>
      ) : error ? (
        <div className="px-4 py-4 text-xs text-rose-700 dark:text-rose-400">{error}</div>
      ) : txns.length === 0 ? (
        <div className="px-4 py-4 text-xs text-muted-foreground">
          No transactions found for this statement. They may have been deleted after import.
        </div>
      ) : (
        <div className="divide-y divide-border/60 max-h-72 overflow-y-auto">
          {txns.map((txn) => (
            <div
              key={txn.id}
              className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="text-muted-foreground font-mono tabular-nums shrink-0 w-14">
                  {new Date(txn.date).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: '2-digit',
                  })}
                </span>
                <span className="font-medium text-foreground/90 truncate" title={txn.description}>
                  {txn.description}
                </span>
                {txn.category ? (
                  <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-background/60 text-foreground/80 border border-border shrink-0 text-2xs">
                    {txn.category.color && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: txn.category.color }}
                      />
                    )}
                    {txn.category.name}
                  </span>
                ) : (
                  <span className="hidden sm:inline text-muted-foreground shrink-0 text-2xs">
                    Uncategorized
                  </span>
                )}
              </div>
              <span
                className={`font-mono tabular-nums shrink-0 ${txn.type === 'debit' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                  }`}
              >
                {txn.type === 'debit' ? '-' : '+'}
                {formatINRWithDecimals(txn.amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Statement History ─────────────────────────────────────────────────────────

function StatementHistory({
  statements,
  onDelete,
  onUpdateMonth,
}: {
  statements: Statement[]
  onDelete: (id: string) => void
  onUpdateMonth: (id: string, month: string) => Promise<void>
}) {
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [updatingMonthId, setUpdatingMonthId] = useState<string | null>(null)
  const [expandedPanels, setExpandedPanels] = useState<Record<string, ExpandedPanelType | null>>({})
  const [importedCache, setImportedCache] = useState<Record<string, ImportedTransactionDetail[]>>({})

  const handleImportedLoaded = useCallback((statementId: string, txns: ImportedTransactionDetail[]) => {
    setImportedCache((prev) => ({ ...prev, [statementId]: txns }))
  }, [])

  // Group statements by month
  const groupedByMonth = statements.reduce((acc, s) => {
    const monthKey = s.statementMonth.slice(0, 7) // YYYY-MM
    if (!acc[monthKey]) {
      acc[monthKey] = []
    }
    acc[monthKey].push(s)
    return acc
  }, {} as Record<string, Statement[]>)

  // Sort months descending
  const sortedMonths = Object.keys(groupedByMonth).sort((a, b) => b.localeCompare(a))

  if (statements.length === 0) return null

  const togglePanel = (statementId: string, panel: ExpandedPanelType) => {
    setExpandedPanels((prev) => ({
      ...prev,
      [statementId]: prev[statementId] === panel ? null : panel,
    }))
  }

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-xl text-foreground">Import History</h2>
        <span className="text-xs text-muted-foreground">
          {statements.length} statement{statements.length !== 1 ? 's' : ''} across {sortedMonths.length}{' '}
          month{sortedMonths.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Month Groups */}
      <div className="space-y-6">
        {sortedMonths.map((month) => {
          const monthStatements = groupedByMonth[month]!
          const totalImported = monthStatements.reduce((sum, s) => sum + s.importedCount, 0)

          return (
            <div key={month} className="space-y-2.5">
              {/* Month Group Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-semibold text-foreground">{formatMonth(month)}</h3>
                  <span className="inline-flex items-center rounded-full bg-muted/80 border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
                    {monthStatements.length} statement{monthStatements.length !== 1 ? 's' : ''} · {totalImported}{' '}
                    imported
                  </span>
                </div>
                <Link
                  href={`/invoices?month=${month}`}
                  className="inline-flex items-center rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
                >
                  Create invoice
                </Link>
              </div>

              {/* Month Statements Card */}
              <div className="rounded-xl border border-border bg-card/60 overflow-hidden">
                {/* Column Headers */}
                <div className="hidden sm:grid sm:grid-cols-[1fr_150px_220px_56px] gap-4 px-5 py-2.5 border-b border-border bg-card/80 text-xs font-medium text-muted-foreground">
                  <div>Statement &amp; Account</div>
                  <div>Tagged Month</div>
                  <div>Transactions</div>
                  <div className="text-right">Actions</div>
                </div>

                {/* Statement Rows */}
                <div className="divide-y divide-border/60">
                  {monthStatements.map((s) => {
                    const activePanel = expandedPanels[s.id] ?? null
                    const fileType = statementFileType(s.fileName)
                    const sourceLabel =
                      s.source === 'gmail'
                        ? 'Gmail'
                        : s.source === 'manual'
                          ? ['Manual', fileType].filter(Boolean).join(' ')
                          : null

                    return (
                      <div key={s.id} className="transition-colors">
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px_220px_56px] items-center gap-3 sm:gap-4 px-5 py-4 hover:bg-muted/20 transition-colors">
                          {/* Statement & Account */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-foreground truncate">
                                {s.account.accountName}
                              </span>
                              {sourceLabel && (
                                <span className="inline-flex items-center rounded-full bg-muted border border-border px-2 py-0.5 text-2xs font-medium text-muted-foreground">
                                  {sourceLabel}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5 truncate">
                              {s.fileName ? `${s.fileName} · ` : ''}
                              Imported {formatShortDate(s.importedAt)}
                            </div>
                          </div>

                          {/* Tagged Month */}
                          <div>
                            <input
                              type="month"
                              value={s.statementMonth.slice(0, 7)}
                              disabled={updatingMonthId === s.id}
                              onChange={async (e) => {
                                const nextMonth = e.target.value
                                if (
                                  !nextMonth ||
                                  !/^\d{4}-\d{2}$/.test(nextMonth) ||
                                  nextMonth === s.statementMonth.slice(0, 7)
                                ) {
                                  return
                                }
                                setUpdatingMonthId(s.id)
                                try {
                                  await onUpdateMonth(s.id, nextMonth)
                                } finally {
                                  setUpdatingMonthId(null)
                                }
                              }}
                              aria-label={`Change tagged month for ${s.account.accountName}`}
                              className="bg-muted/60 hover:bg-muted border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground/90 focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50 cursor-pointer w-full sm:w-auto"
                            />
                          </div>

                          {/* Transactions (Imported + Skipped) */}
                          <div className="flex items-center gap-2.5 flex-wrap">
                            {s.importedCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => togglePanel(s.id, 'imported')}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors cursor-pointer ${activePanel === 'imported'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                                  : 'text-foreground/90 hover:bg-muted border border-transparent hover:border-border'
                                  }`}
                                title="Show imported transactions"
                              >
                                {s.importedCount} imported
                                {activePanel === 'imported' && <ChevronUp className="h-3 w-3" />}
                              </button>
                            ) : (
                              <span className="text-xs text-muted-foreground px-1">0 imported</span>
                            )}

                            {s.duplicatesSkipped > 0 ? (
                              <button
                                type="button"
                                onClick={() => togglePanel(s.id, 'skipped')}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium border transition-colors cursor-pointer ${activePanel === 'skipped'
                                  ? 'bg-rose-600/25 text-rose-700 dark:text-rose-400 border-rose-500/50'
                                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/25'
                                  }`}
                                title="Show skipped transactions and reasons"
                              >
                                {s.duplicatesSkipped} skipped
                                {activePanel === 'skipped' ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            ) : (
                              <span className="text-xs text-muted-foreground">0 skipped</span>
                            )}
                          </div>

                          {/* Actions */}
                          <div className="flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s.id)}
                              className="w-8 h-8 rounded-lg hover:bg-rose-500/15 flex items-center justify-center text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400 transition-colors cursor-pointer"
                              aria-label={`Delete statement for ${s.account.accountName}`}
                              title="Delete statement"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Inline Expanded Panel */}
                        {activePanel === 'skipped' && (
                          <InlineSkippedTransactions
                            skippedCount={s.duplicatesSkipped}
                            transactions={s.skippedTransactions ?? []}
                          />
                        )}

                        {activePanel === 'imported' && (
                          <InlineImportedTransactions
                            statementId={s.id}
                            importedCount={s.importedCount}
                            cache={importedCache}
                            onLoaded={handleImportedLoaded}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeleteTarget(null)
        }}
        title="Delete Statement"
        description="This will permanently delete this statement and all its imported transactions. This action cannot be undone."
        confirmLabel="Delete"
        destructive={true}
        onConfirm={() => {
          if (deleteTarget) onDelete(deleteTarget)
          setDeleteTarget(null)
        }}
      />
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

interface ParseErrorState {
  fileName: string
  accountName: string
  bankName: string
  message?: string
  code?: string
}

export default function StatementsPage() {
  const [accounts, setAccounts] = useState<FinancialAccount[]>([])
  const [statements, setStatements] = useState<Statement[]>([])
  const [gmailStatus, setGmailStatus] = useState<GmailStatusResponse | null>(null)
  const [syncMonth, setSyncMonth] = useState(currentMonthValue)

  // Modal states
  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [isGmailSyncOpen, setIsGmailSyncOpen] = useState(false)
  const [gmailAutoScan, setGmailAutoScan] = useState(false)

  // Upload form states
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([])
  const [totalParsed, setTotalParsed] = useState(0)
  const [isParsing, setIsParsing] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [selectedMonth, setSelectedMonth] = useState('')
  const [parseError, setParseError] = useState<ParseErrorState | null>(null)

  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false)

  // Statement password: what is being typed, and what was last submitted
  const [passwordInput, setPasswordInput] = useState('')
  const [savePassword, setSavePassword] = useState(true)
  const [unlock, setUnlock] = useState<{ password: string; save: boolean } | null>(null)

  const { openProfileModal, isProfileModalOpen, accountsVersion, notifyAccountsChanged } = useUIStore()
  const returnToUpload = useRef(false)

  const resetPassword = () => {
    setPasswordInput('')
    setSavePassword(true)
    setUnlock(null)
  }

  const handleManageAccounts = () => {
    returnToUpload.current = true
    // A rejected password must not override one saved in settings
    if (parseError?.code === 'INVALID_PASSWORD') resetPassword()
    setIsUploadOpen(false)
    openProfileModal('accounts')
  }

  const refreshGmailStatus = useCallback(() => {
    apiClient
      .fetch<GmailStatusResponse>('/v1/gmail/status')
      .then(setGmailStatus)
      .catch(console.error)
  }, [])

  // Come back to the upload once the settings dialog is closed, and refresh Gmail status
  const wasProfileModalOpen = useRef(false)
  useEffect(() => {
    if (isProfileModalOpen) {
      wasProfileModalOpen.current = true
      return
    }
    if (wasProfileModalOpen.current) {
      wasProfileModalOpen.current = false
      refreshGmailStatus()
    }
    if (returnToUpload.current) {
      returnToUpload.current = false
      setIsUploadOpen(true)
    }
  }, [isProfileModalOpen, refreshGmailStatus])

  useEffect(() => {
    if (accountsVersion === 0) return
    apiClient.fetch<FinancialAccount[]>('/v1/accounts').then(setAccounts).catch(console.error)
  }, [accountsVersion])

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId)
  const selectedBankId = selectedAccount?.bankId || ''

  const refreshStatements = useCallback(() => {
    apiClient.fetch<Statement[]>('/v1/statements').then(setStatements).catch(console.error)
  }, [])

  // Load accounts, statements, and Gmail status on mount
  useEffect(() => {
    apiClient
      .fetch<FinancialAccount[]>('/v1/accounts')
      .then((accs) => {
        setAccounts(accs)
        const params = new URLSearchParams(window.location.search)
        const qAccountId = params.get('accountId')
        if (qAccountId && accs.some((a) => a.id === qAccountId)) {
          setSelectedAccountId(qAccountId)
          setIsUploadOpen(true)
        }
      })
      .catch(console.error)

    refreshStatements()
    refreshGmailStatus()
  }, [refreshStatements, refreshGmailStatus])

  // Backend preview parsing when file + bankId are selected
  useEffect(() => {
    if (!selectedFile || !selectedBankId) {
      setPreviewRows([])
      setTotalParsed(0)
      return
    }

    // Ignore a slow response for a file or account the user has moved away from
    let stale = false

    const fetchPreview = async () => {
      setIsParsing(true)
      setParseError(null)
      try {
        const formData = new FormData()
        formData.append('file', selectedFile)
        formData.append('bankId', selectedBankId)
        formData.append('accountId', selectedAccountId)
        if (unlock) {
          formData.append('password', unlock.password)
          formData.append('savePassword', String(unlock.save))
        }

        const baseURL = process.env.NEXT_PUBLIC_API_URL || ''
        const res = await fetch(`${baseURL}/v1/statements/preview`, {
          method: 'POST',
          body: formData,
          credentials: 'include',
        })
        const result = await res.json()
        if (stale) return
        if (!res.ok || !result.success) {
          throw Object.assign(new Error(result?.error?.message || 'Preview failed'), {
            code: result?.error?.code as string | undefined,
          })
        }

        const rows: PreviewRow[] = result.data || []
        if (rows.length === 0) {
          throw new Error('No transactions found in this statement file.')
        }

        const sorted = [...rows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        const latest = new Date(sorted[sorted.length - 1]!.date)
        const month = `${latest.getFullYear()}-${String(latest.getMonth() + 1).padStart(2, '0')}`
        setSelectedMonth(month)

        setTotalParsed(rows.length)
        setPreviewRows(rows.slice(0, 20))
      } catch (err) {
        if (stale) return
        console.error('Preview error:', err)
        setPreviewRows([])
        setTotalParsed(0)
        setParseError({
          fileName: selectedFile.name,
          accountName: selectedAccount?.accountName || 'Selected account',
          bankName: selectedAccount?.bankName || selectedBankId,
          message: err instanceof Error ? err.message : 'Failed to parse statement',
          code: (err as { code?: string }).code,
        })
      } finally {
        if (!stale) setIsParsing(false)
      }
    }

    fetchPreview()
    return () => {
      stale = true
      setIsParsing(false)
    }
    // accountsVersion: retry after the account is edited in settings.
    // The account's names are only read for error text, so they are left out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile, selectedBankId, selectedAccountId, unlock, accountsVersion])

  const isPasswordError =
    parseError?.code === 'PASSWORD_REQUIRED' || parseError?.code === 'INVALID_PASSWORD'

  const handleAccountChange = (accId: string | null) => {
    setSelectedAccountId(accId ?? '')
    setParseError(null)
    resetPassword()
  }

  const handleClearFile = () => {
    setSelectedFile(null)
    setPreviewRows([])
    setTotalParsed(0)
    setSelectedMonth('')
    setParseError(null)
    resetPassword()
  }

  const handleImport = async () => {
    if (!selectedFile || !selectedBankId || !selectedAccountId) {
      setParseError({
        fileName: selectedFile?.name || 'Statement file',
        accountName: selectedAccount?.accountName || 'Selected account',
        bankName: selectedAccount?.bankName || selectedBankId,
        message: 'Please select an account and upload a statement file first.',
      })
      return
    }

    if (!selectedMonth) {
      toast.error('Please select a month to tag this statement')
      return
    }

    setIsImporting(true)
    setParseError(null)
    try {
      const formData = new FormData()
      formData.append('file', selectedFile)
      formData.append('bankId', selectedBankId)
      formData.append('accountId', selectedAccountId)
      formData.append('statementMonth', selectedMonth + '-01')
      if (unlock) formData.append('password', unlock.password)

      const baseURL = process.env.NEXT_PUBLIC_API_URL || ''
      const res = await fetch(`${baseURL}/v1/statements/upload`, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      })
      const result = await res.json()
      if (!res.ok || !result.success) throw new Error(result?.error?.message || 'Upload failed')

      const { importedCount, duplicatesSkipped } = result.data
      toast.success(
        `Imported ${importedCount} transaction${importedCount !== 1 ? 's' : ''}` +
        (duplicatesSkipped > 0
          ? ` · ${duplicatesSkipped} duplicate${duplicatesSkipped !== 1 ? 's' : ''} skipped`
          : '')
      )
      if (result.data.enrichment?.enriched > 0) {
        const n = result.data.enrichment.enriched
        toast.success(`Added order details to ${n} transaction${n !== 1 ? 's' : ''}`)
      }

      handleClearFile()
      setIsUploadOpen(false)
      refreshStatements()
    } catch (err) {
      console.error('Import error:', err)
      setParseError({
        fileName: selectedFile?.name || 'Statement file',
        accountName: selectedAccount?.accountName || 'Selected account',
        bankName: selectedAccount?.bankName || selectedBankId,
        message: err instanceof Error ? err.message : 'Import failed',
      })
    } finally {
      setIsImporting(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await apiClient.fetch(`/v1/statements/${id}`, { method: 'DELETE' })
      setStatements((prev) => prev.filter((s) => s.id !== id))
      toast.success('Statement deleted')
    } catch {
      toast.error('Failed to delete statement')
    }
  }

  const handleUpdateMonth = async (id: string, month: string) => {
    try {
      const updated = await apiClient.fetch<Statement>(`/v1/statements/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ statementMonth: `${month}-01` }),
      })
      setStatements((prev) => prev.map((s) => (s.id === id ? updated : s)))
      toast.success('Statement month updated')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update statement month')
    }
  }

  const handleConnectGmail = async () => {
    try {
      const res = await apiClient.fetch<{ url: string }>('/v1/gmail/connect')
      if (res?.url) {
        window.location.href = res.url
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to start Gmail connection')
    }
  }

  const selfConns = gmailStatus?.selfConnections
    ?? (gmailStatus?.selfConnection ? [gmailStatus.selfConnection] : [])
  const sharedHouseholdEmails = (gmailStatus?.householdSources ?? [])
    .filter((s) => !s.isCurrentUser && (s.isLinked ? s.gmailSyncShared : true))
    .flatMap((s) =>
      s.connections
        ? s.connections.filter((c) => c.isEnabled && !c.needsReconnect).map((c) => c.googleEmail)
        : s.hasGmailConnected && !s.needsReconnect && s.googleEmail
          ? [s.googleEmail]
          : []
    )
  const activeEmails = Array.from(
    new Set([
      ...selfConns.filter((c) => c.isEnabled && !c.needsReconnect).map((c) => c.googleEmail),
      ...sharedHouseholdEmails,
    ])
  )
  const expiredSelfCount = selfConns.filter((c) => c.needsReconnect).length
  const isGmailLinked = activeEmails.length > 0
  const canImport = !!selectedFile && !!selectedAccountId && totalParsed > 0 && !parseError

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-bold tracking-tight text-2xl sm:text-3xl text-foreground">Statements</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Sync monthly statements from Gmail, or upload a file manually.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            variant="outline"
            onClick={() => setIsUploadOpen(true)}
            className="gap-2"
          >
            <FileUp className="h-4 w-4" />
            Upload Statement
          </Button>
        </div>
      </div>

      {/* Gmail Sync Banner */}
      <div className="rounded-2xl border border-border bg-card/60 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/20 flex items-center justify-center shrink-0 text-primary">
            <Mail className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-sm font-semibold text-foreground">Import from your Gmail</span>
              {isGmailLinked ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  {activeEmails.length === 1
                    ? activeEmails[0]
                    : `${activeEmails.length} Gmail accounts linked`}
                </span>
              ) : expiredSelfCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                  Reconnect needed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  Not connected
                </span>
              )}
              {(isGmailLinked || selfConns.length > 0) && (
                <button
                  type="button"
                  onClick={() => openProfileModal('connectors')}
                  className="text-xs text-primary hover:underline cursor-pointer"
                >
                  Manage
                </button>
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {isGmailLinked
                ? activeEmails.length > 1
                  ? `Scanning ${activeEmails.join(', ')} for monthly bank and credit card PDFs.`
                  : 'Want to pull this month’s statements straight from your email? Scan your inbox for bank and credit card PDFs.'
                : expiredSelfCount > 0
                  ? 'Your Gmail authorization expired. Manage your connections in Connectors to resume scanning.'
                  : 'Connect your Gmail account(s) to automatically find and import monthly bank and credit card statements.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isGmailLinked ? (
            <>
              <input
                type="month"
                value={syncMonth}
                onChange={(e) => {
                  if (e.target.value) setSyncMonth(e.target.value)
                }}
                aria-label="Select month to scan Gmail"
                className="bg-muted/70 hover:bg-muted border border-border rounded-lg px-3 py-2 text-xs font-medium text-foreground/90 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
              />
              <Button
                onClick={() => {
                  setGmailAutoScan(true)
                  setIsGmailSyncOpen(true)
                }}
                className="gap-2"
              >
                <Search className="h-4 w-4" />
                Scan Gmail
              </Button>
            </>
          ) : expiredSelfCount > 0 ? (
            <Button onClick={() => openProfileModal('connectors')} variant="outline" className="gap-2">
              <Mail className="h-4 w-4" />
              Reconnect Gmail
            </Button>
          ) : (
            <Button onClick={handleConnectGmail} className="gap-2">
              <Mail className="h-4 w-4" />
              Connect Gmail
            </Button>
          )}
        </div>
      </div>

      {/* History */}
      <StatementHistory statements={statements} onDelete={handleDelete} onUpdateMonth={handleUpdateMonth} />

      {/* Empty history */}
      {statements.length === 0 && !isImporting && (
        <div className="flex flex-col items-center justify-center py-16 text-center rounded-2xl border border-dashed border-border bg-card/30">
          <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mb-4">
            <History size={26} className="text-muted-foreground" />
          </div>
          <p className="text-sm font-semibold text-muted-foreground mb-1">No imports yet</p>
          <p className="text-xs text-muted-foreground mb-4">
            Scan your Gmail inbox or upload a statement file to get started
          </p>
          <Button variant="outline" size="sm" onClick={() => setIsUploadOpen(true)} className="gap-2">
            <FileUp className="h-4 w-4" />
            Upload Statement
          </Button>
        </div>
      )}

      {/* Upload Statement Dialog */}
      <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
        <DialogContent className="sm:max-w-[700px] max-h-[88vh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle>Upload Statement</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Choose an account and upload a bank or credit card statement (PDF, CSV, or Excel).
            </DialogDescription>
          </DialogHeader>

          {accounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 flex flex-col items-center justify-center text-center bg-muted/20">
              <div className="w-12 h-12 rounded-xl bg-muted flex items-center justify-center mb-3">
                <Landmark size={24} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-semibold text-foreground/90 mb-1">No accounts found</p>
              <p className="text-xs text-muted-foreground mb-4">
                Add a bank or credit card account first to start importing statements.
              </p>
              <Button size="sm" variant="outline" className="gap-2 text-xs" onClick={() => setIsAddAccountOpen(true)}>
                <Landmark size={14} />
                Add Account
              </Button>
            </div>
          ) : (
            <div className="space-y-5 pt-1">
              {/* Step 1: Account selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Step 1: Choose Account
                  </label>
                  {selectedAccountId && (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-medium">
                      ✓ Account selected
                    </span>
                  )}
                </div>
                <Select value={selectedAccountId || null} onValueChange={handleAccountChange}>
                  <SelectTrigger
                    id="account-select-trigger"
                    aria-label="Account to import into"
                    className="bg-muted border-border text-foreground/90 w-full"
                  >
                    <SelectValue placeholder="Choose an account to import into..." />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id} className="text-foreground/90 focus:bg-muted">
                        {a.accountName} — {a.bankName} ({a.accountType === 'credit_card' ? 'Credit Card' : 'Bank'})
                        {a.isFamilyAccount && a.ownerName ? ` · ${a.ownerName}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex items-center justify-end gap-4 text-xs">
                  <button
                    type="button"
                    onClick={() => setIsAddAccountOpen(true)}
                    className="text-primary hover:underline cursor-pointer"
                  >
                    Add account
                  </button>
                  <button
                    type="button"
                    onClick={handleManageAccounts}
                    className="text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                  >
                    Manage accounts
                  </button>
                </div>
              </div>

              {/* Step 2: Statement Dropzone */}
              {!selectedAccountId ? (
                <div className="rounded-xl border border-dashed border-border/80 p-8 flex flex-col items-center justify-center text-center bg-muted/10">
                  <div className="w-12 h-12 rounded-xl bg-muted flex items-center justify-center mb-3">
                    <FileSpreadsheet size={24} className="text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium text-foreground/80 mb-1">Choose an account above</p>
                  <p className="text-xs text-muted-foreground max-w-sm">
                    Once you select an account, you&apos;ll be able to drop your bank statement here for parsing.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Step 2: Upload Statement File
                    </label>
                    <span className="text-xs text-muted-foreground">
                      Target: <strong className="text-foreground/90">{selectedAccount?.accountName}</strong>
                    </span>
                  </div>

                  <UploadDropzone
                    onFileSelect={(file) => {
                      setParseError(null)
                      resetPassword()
                      setSelectedFile(file)
                    }}
                    selectedFile={selectedFile}
                    description={`Upload statements for ${selectedAccount?.accountName} (${selectedAccount?.bankName})`}
                    onClear={handleClearFile}
                  />

                  {parseError && isPasswordError && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!passwordInput) return
                        setUnlock({
                          password: passwordInput,
                          save: savePassword,
                        })
                      }}
                      className="rounded-xl border border-border bg-muted/20 p-4 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0 text-muted-foreground">
                          <Lock size={18} />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-sm font-semibold text-foreground">
                            {parseError.code === 'INVALID_PASSWORD'
                              ? 'That password did not work'
                              : 'This statement is password protected'}
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            Enter the statement password to read {parseError.fileName}.
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Input
                          type="password"
                          autoFocus
                          autoComplete="new-password"
                          aria-label="Statement password"
                          placeholder="Statement password"
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          className="bg-background border-border"
                        />
                        <Button type="submit" disabled={!passwordInput}>
                          Unlock
                        </Button>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={savePassword}
                          onChange={(e) => setSavePassword(e.target.checked)}
                        />
                        Save for this account
                      </label>
                    </form>
                  )}

                  {parseError && !isPasswordError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/90 dark:border-rose-800/60 dark:bg-rose-950/40 p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-rose-100 border border-rose-200 dark:bg-rose-900/60 dark:border-rose-800 flex items-center justify-center shrink-0 text-rose-700 dark:text-rose-300">
                          <AlertTriangle size={18} />
                        </div>
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <h3 className="text-sm font-semibold text-rose-950 dark:text-rose-100">
                            Unable to parse statement
                          </h3>
                          <p className="text-xs text-rose-900 dark:text-rose-200/95 leading-relaxed">
                            {parseError.message ||
                              `We couldn't parse ${parseError.fileName} with ${parseError.accountName} (${parseError.bankName}).`}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleClearFile}
                          className="text-xs h-8"
                        >
                          Try another file
                        </Button>
                      </div>
                    </div>
                  )}

                  {isParsing && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                      <div className="w-4 h-4 border-2 border-border border-t-primary rounded-full animate-spin" />
                      Parsing statement…
                    </div>
                  )}

                  {totalParsed > 0 && !isParsing && !parseError && (
                    <div className="flex items-center gap-3">
                      <label className="text-sm text-muted-foreground">Tag to month:</label>
                      <input
                        type="month"
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground/90 focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  )}

                  {previewRows.length > 0 && !isParsing && !parseError && (
                    <PreviewTable rows={previewRows} totalCount={totalParsed} />
                  )}

                  {totalParsed > 0 && !isParsing && !parseError && (
                    <div className="flex items-center justify-between pt-2">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/15 text-primary border border-primary/20">
                          {totalParsed} transactions ready
                        </span>
                        <span className="text-muted-foreground truncate max-w-[200px]">
                          from {selectedFile?.name}
                        </span>
                      </div>
                      <Button
                        onClick={handleImport}
                        disabled={!canImport || isImporting}
                        className="gap-2"
                      >
                        <UploadCloud size={16} />
                        {isImporting ? 'Importing…' : 'Confirm Import'}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <AddAccountDialog
            open={isAddAccountOpen}
            onOpenChange={setIsAddAccountOpen}
            onSuccess={(account: FinancialAccount) => {
              notifyAccountsChanged()
              handleAccountChange(account.id)
            }}
          />
        </DialogContent>
      </Dialog>

      <GmailSyncModal
        open={isGmailSyncOpen}
        onOpenChange={(open) => {
          setIsGmailSyncOpen(open)
          if (!open) setGmailAutoScan(false)
        }}
        accounts={accounts}
        initialMonth={syncMonth}
        autoScan={gmailAutoScan}
        onImported={refreshStatements}
      />
    </div>
  )
}
