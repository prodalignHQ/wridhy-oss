'use client'

import { ownerColor } from '@/lib/owner-color'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  History,
  Loader2,
  Plus,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { InvoiceDetailView } from '@/components/invoices/InvoiceDetailView'
import { exportInvoicePdf } from '@/lib/invoice-export'
import { statementFileType } from '@/lib/statement-source'
import {
  formatINR,
  formatLongDate,
  formatMonth,
  monthFromDate,
  type InvoiceDetail,
  type InvoiceOwner,
  type InvoiceStatementOption,
  type InvoiceSummary,
} from '@/lib/invoice-types'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'

function formatImportDate(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function InvoicesContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const requestedMonth = searchParams.get('month')?.slice(0, 7) ?? ''
  const requestedNew = searchParams.get('new') === '1'
  const requestedId = searchParams.get('id')

  const [statements, setStatements] = useState<InvoiceStatementOption[]>([])
  const [owners, setOwners] = useState<InvoiceOwner[]>([])
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([])

  const [activeView, setActiveView] = useState<'list' | 'create'>(
    requestedMonth || requestedNew ? 'create' : 'list'
  )
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(requestedId)
  const [activeInvoice, setActiveInvoice] = useState<InvoiceDetail | null>(null)
  const [detailDefaultTab, setDetailDefaultTab] = useState<'transactions' | 'analysis'>('transactions')

  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [exportingId, setExportingId] = useState<string | null>(null)

  // Create Draft form state
  const [newInvoiceMonth, setNewInvoiceMonth] = useState('')
  const [newInvoiceName, setNewInvoiceName] = useState('')
  const [draftNameEdited, setDraftNameEdited] = useState(false)
  const [newStatementIds, setNewStatementIds] = useState<string[]>([])

  // Past Invoices filter state
  const [statusFilter, setStatusFilter] = useState<'all' | 'generated' | 'draft'>('all')
  const [pastSearch, setPastSearch] = useState('')

  const drafts = useMemo(
    () => invoices.filter((invoice) => invoice.status === 'draft'),
    [invoices]
  )

  const generatedInvoices = useMemo(
    () => invoices.filter((invoice) => invoice.status === 'generated'),
    [invoices]
  )

  const monthOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const stmt of statements) {
      const m = monthFromDate(stmt.statementMonth)
      counts.set(m, (counts.get(m) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, count]) => ({
        month,
        count,
        label: `${formatMonth(month)} (${count} ${count === 1 ? 'statement' : 'statements'})`,
      }))
  }, [statements])

  const newMonthStatements = useMemo(
    () => statements.filter((s) => monthFromDate(s.statementMonth) === newInvoiceMonth),
    [newInvoiceMonth, statements]
  )

  const totalSelectedTransactions = useMemo(
    () =>
      newMonthStatements
        .filter((s) => newStatementIds.includes(s.id))
        .reduce((sum, s) => sum + s.importedCount, 0),
    [newMonthStatements, newStatementIds]
  )

  const filteredPastInvoices = useMemo(() => {
    const q = pastSearch.trim().toLowerCase()
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false
      if (!q) return true
      const monthLabel = formatMonth(inv.invoiceMonth).toLowerCase()
      const stmtMatch = inv.statements.some((s) => s.accountName.toLowerCase().includes(q))
      return inv.name.toLowerCase().includes(q) || monthLabel.includes(q) || stmtMatch
    })
  }, [invoices, statusFilter, pastSearch])

  const loadInvoiceDetail = useCallback(async (invoiceId: string, backgroundRefresh = false) => {
    if (!backgroundRefresh) setDetailLoading(true)
    try {
      const detail = await apiClient.fetch<InvoiceDetail>(`/v1/invoices/${invoiceId}`)
      setActiveInvoice(detail)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load invoice')
    } finally {
      if (!backgroundRefresh) setDetailLoading(false)
    }
  }, [])

  const loadInitialData = useCallback(async () => {
    setLoading(true)
    try {
      const [invoiceList, statementList, ownerList] = await Promise.all([
        apiClient.fetch<InvoiceSummary[]>('/v1/invoices'),
        apiClient.fetch<InvoiceStatementOption[]>('/v1/statements'),
        apiClient.fetch<InvoiceOwner[]>('/v1/owners'),
      ])

      setInvoices(invoiceList)
      setStatements(statementList)
      setOwners(ownerList)

      const fallbackMonth =
        requestedMonth &&
        statementList.some((s) => monthFromDate(s.statementMonth) === requestedMonth)
          ? requestedMonth
          : statementList.length > 0
            ? monthFromDate(
                [...statementList].sort((a, b) =>
                  b.statementMonth.localeCompare(a.statementMonth)
                )[0]!.statementMonth
              )
            : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`

      setNewInvoiceMonth(fallbackMonth)
      setNewInvoiceName(fallbackMonth ? `${formatMonth(fallbackMonth)} Invoice` : 'New Invoice')
      setDraftNameEdited(false)

      if (requestedId && invoiceList.some((inv) => inv.id === requestedId)) {
        const target = invoiceList.find((inv) => inv.id === requestedId)!
        setDetailDefaultTab(target.status === 'draft' ? 'transactions' : 'analysis')
        setActiveInvoiceId(requestedId)
      } else {
        setActiveInvoiceId(null)
        setActiveInvoice(null)
        setActiveView(requestedMonth || requestedNew ? 'create' : 'list')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load invoices')
    } finally {
      setLoading(false)
    }
  }, [requestedId, requestedMonth, requestedNew])

  useEffect(() => {
    void loadInitialData()
  }, [loadInitialData])

  // Auto-select statements with imported transactions when month changes
  useEffect(() => {
    const withTxns = newMonthStatements.filter((s) => s.importedCount > 0).map((s) => s.id)
    setNewStatementIds(withTxns.length > 0 ? withTxns : newMonthStatements.map((s) => s.id))
  }, [newMonthStatements])

  useEffect(() => {
    if (!activeInvoiceId) {
      setActiveInvoice(null)
      return
    }
    void loadInvoiceDetail(activeInvoiceId)
  }, [activeInvoiceId, loadInvoiceDetail])

  const refreshInvoiceList = useCallback(async (preferredId?: string | null) => {
    const invoiceList = await apiClient.fetch<InvoiceSummary[]>('/v1/invoices')
    setInvoices(invoiceList)
    if (preferredId && invoiceList.some((inv) => inv.id === preferredId)) {
      setActiveInvoiceId(preferredId)
      return preferredId
    }
    return null
  }, [])

  const openInvoiceDetail = (invoiceId: string, tab: 'transactions' | 'analysis') => {
    setDetailDefaultTab(tab)
    setActiveInvoiceId(invoiceId)
    router.replace(`/invoices?id=${encodeURIComponent(invoiceId)}`, { scroll: false })
  }

  const closeInvoiceDetail = () => {
    setActiveInvoiceId(null)
    setActiveInvoice(null)
    void refreshInvoiceList()
    router.replace('/invoices', { scroll: false })
  }

  const handleViewSwitch = (view: 'list' | 'create') => {
    setActiveView(view)
    router.replace(view === 'create' ? '/invoices?new=1' : '/invoices', { scroll: false })
  }

  const handleMonthChange = (month: string | null) => {
    if (!month) return
    setNewInvoiceMonth(month)
    if (!draftNameEdited) {
      setNewInvoiceName(`${formatMonth(month)} Invoice`)
    }
  }

  const allStatementsSelected =
    newMonthStatements.length > 0 && newStatementIds.length === newMonthStatements.length

  const toggleSelectAllStatements = () => {
    if (allStatementsSelected) {
      setNewStatementIds([])
    } else {
      setNewStatementIds(newMonthStatements.map((s) => s.id))
    }
  }

  const handleCreateInvoice = async () => {
    if (!newInvoiceName.trim() || !newInvoiceMonth || newStatementIds.length === 0) return

    setCreating(true)
    try {
      const created = await apiClient.fetch<InvoiceSummary>('/v1/invoices', {
        method: 'POST',
        body: JSON.stringify({
          name: newInvoiceName.trim(),
          invoiceMonth: newInvoiceMonth,
          statementIds: newStatementIds,
        }),
      })

      toast.success('Invoice draft created')
      await refreshInvoiceList(created.id)
      openInvoiceDetail(created.id, 'transactions')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create invoice')
    } finally {
      setCreating(false)
    }
  }

  const handleDeleted = async () => {
    await refreshInvoiceList()
    closeInvoiceDetail()
  }

  const handleQuickPdfExport = async (invoiceId: string) => {
    setExportingId(invoiceId)
    try {
      const detail = await apiClient.fetch<InvoiceDetail>(`/v1/invoices/${invoiceId}`)
      await exportInvoicePdf({ invoice: detail, includeTransactions: true })
      toast.success('Exported All-Users Household PDF')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to export PDF')
    } finally {
      setExportingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Loading invoices...</div>
      </div>
    )
  }

  // Detail View (Draft or Generated)
  if (activeInvoiceId) {
    if (detailLoading && !activeInvoice) {
      return (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-border bg-card/40">
          <div className="text-muted-foreground">Loading invoice...</div>
        </div>
      )
    }

    if (!activeInvoice) {
      return (
        <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card/40">
          <p className="text-muted-foreground">Invoice not found.</p>
          <Button variant="outline" size="sm" onClick={closeInvoiceDetail}>
            Back to Invoices
          </Button>
        </div>
      )
    }

    return (
      <InvoiceDetailView
        invoice={activeInvoice}
        owners={owners}
        statements={statements}
        onBack={closeInvoiceDetail}
        onReloadDetail={loadInvoiceDetail}
        onRefreshList={refreshInvoiceList}
        onDeleted={handleDeleted}
        defaultTab={detailDefaultTab}
      />
    )
  }

  return (
    <div className="space-y-6">
      {/* Unified Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          {activeView === 'create' && (
            <button
              type="button"
              onClick={() => handleViewSwitch('list')}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <ArrowLeft size={13} />
              Back to Invoices
            </button>
          )}
          <h1 className="font-bold tracking-tight text-2xl sm:text-3xl text-foreground">
            {activeView === 'create' ? 'Create Draft' : 'Invoices'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {activeView === 'create'
              ? 'Group tagged monthly statements into a draft, assign members, and generate a shared summary.'
              : 'Browse generated monthly invoices, member splits, and active drafts.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {activeView === 'list' && (
            <Button onClick={() => handleViewSwitch('create')} className="gap-2">
              <Plus size={16} />
              Create Draft
            </Button>
          )}
        </div>
      </div>

      {activeView === 'create' ? (
        <div className="space-y-5">
          {/* 3-Step Draft Builder Card */}
          <div className="rounded-2xl border border-border bg-card/50 p-6 space-y-6">
            {/* Step 1: Statement Month */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-6">
              <div>
                <p className="text-2xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  1 · STATEMENT MONTH
                </p>
                <h2 className="font-bold text-lg mt-1 text-foreground">
                  Which month are you invoicing?
                </h2>
              </div>

              {monthOptions.length > 0 ? (
                <Select value={newInvoiceMonth} onValueChange={handleMonthChange}>
                  <SelectTrigger aria-label="Month" className="w-64 border-border bg-background text-sm font-medium text-foreground">
                    <SelectValue placeholder="Select month" />
                  </SelectTrigger>
                  <SelectContent className="border-border bg-card">
                    {monthOptions.map((opt) => (
                      <SelectItem key={opt.month} value={opt.month}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  type="month"
                  value={newInvoiceMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="w-52 border-border bg-background text-foreground"
                />
              )}
            </div>

            {/* Step 2: Statements To Include */}
            <div className="space-y-3 border-b border-border/60 pb-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-2xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    2 · STATEMENTS TO INCLUDE
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {newStatementIds.length} of {newMonthStatements.length} statements selected ·{' '}
                    {totalSelectedTransactions} transactions
                  </p>
                </div>

                {newMonthStatements.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={toggleSelectAllStatements}
                    className="h-8 border-border bg-background/70 text-xs text-foreground/90 hover:bg-muted"
                  >
                    {allStatementsSelected ? 'Deselect All' : 'Select All'}
                  </Button>
                )}
              </div>

              {newMonthStatements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  No statements found for {newInvoiceMonth ? formatMonth(newInvoiceMonth) : 'this month'}. Upload and tag statements first.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {newMonthStatements.map((statement) => {
                    const checked = newStatementIds.includes(statement.id)
                    const isGmail = statement.source === 'gmail'
                    const sourceLabel = isGmail ? 'Gmail' : statementFileType(statement.fileName)
                    const importLabel = formatImportDate(statement.importedAt)
                    const subtext =
                      statement.importedCount === 0
                        ? `No new transactions in ${formatMonth(newInvoiceMonth)}`
                        : [
                            statement.fileName || statement.account.bankName,
                            importLabel ? `Imported ${importLabel}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')

                    return (
                      <button
                        key={statement.id}
                        type="button"
                        onClick={() =>
                          setNewStatementIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== statement.id)
                              : [...prev, statement.id]
                          )
                        }
                        className={cn(
                          'flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3.5 text-left transition-colors cursor-pointer',
                          checked
                            ? 'border-primary/60 bg-primary/8'
                            : 'border-border bg-background/60 hover:bg-card/80'
                        )}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                              checked
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-muted-foreground/40 bg-transparent'
                            )}
                          >
                            {checked && <Check size={12} strokeWidth={3} />}
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-foreground">
                                {statement.account.accountName}
                              </span>
                              {statement.account.cardLast4 && (
                                <span className="font-mono text-xs text-muted-foreground">
                                  •••• {statement.account.cardLast4}
                                </span>
                              )}
                              {sourceLabel && (
                                <span
                                  className={cn(
                                    'rounded-md border px-1.5 py-0.5 text-2xs font-medium',
                                    isGmail
                                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                      : 'border-border bg-muted/60 text-muted-foreground'
                                  )}
                                >
                                  {sourceLabel}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {subtext}
                            </p>
                          </div>
                        </div>

                        <span className="shrink-0 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                          {statement.importedCount} {statement.importedCount === 1 ? 'txn' : 'txns'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Step 3: Draft Name */}
            <div className="space-y-2.5">
              <p className="text-2xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                3 · DRAFT NAME
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  aria-label="Draft name"
                  value={newInvoiceName}
                  onChange={(e) => {
                    setNewInvoiceName(e.target.value)
                    setDraftNameEdited(true)
                  }}
                  placeholder="September 2026 Invoice"
                  className="h-10 flex-1 min-w-[240px] border-border bg-background text-sm text-foreground"
                />
                <Button
                  onClick={() => void handleCreateInvoice()}
                  disabled={creating || !newInvoiceName.trim() || newStatementIds.length === 0}
                  className="h-10 gap-2 px-5"
                >
                  <Plus size={15} />
                  {creating ? 'Creating Draft...' : 'Create Draft'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Past Invoices Tab */
        <div className="space-y-5">
          {/* Filter Pills & Search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all' as const, label: `All (${invoices.length})` },
                { key: 'generated' as const, label: `Generated (${generatedInvoices.length})` },
                { key: 'draft' as const, label: `Drafts (${drafts.length})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={cn(
                    'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    statusFilter === tab.key
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={pastSearch}
                onChange={(e) => setPastSearch(e.target.value)}
                placeholder="Search by month or account..."
                className="h-9 border-border bg-card/60 pl-8 text-xs text-foreground"
              />
            </div>
          </div>

          {/* 2-Column Cards Grid */}
          {filteredPastInvoices.length === 0 && (pastSearch.trim() || statusFilter === 'generated') ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/30 py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                <History size={24} className="text-muted-foreground" />
              </div>
              <p className="text-base font-semibold text-foreground">No invoices found</p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Try clearing your search or switching the status filter.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {!pastSearch.trim() && statusFilter !== 'generated' && (
                <button
                  type="button"
                  onClick={() => handleViewSwitch('create')}
                  className="group flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-card/20 p-6 text-center transition-all hover:border-primary/60 hover:bg-card/50 cursor-pointer"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary transition-colors group-hover:bg-primary/20">
                    <Plus size={22} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                      Create New Invoice
                    </p>
                    <p className="max-w-xs text-xs text-muted-foreground">
                      Group tagged monthly statements into a draft, assign members, and generate a shared summary.
                    </p>
                  </div>
                </button>
              )}
              {filteredPastInvoices.map((invoice) => {
                const summary = invoice.summary
                const isDraft = invoice.status === 'draft'
                const visibleStatements = invoice.statements.slice(0, 2)
                const extraStatementsCount = invoice.statements.length - visibleStatements.length
                const statementSummaryText = [
                  visibleStatements.map((s) => s.accountName).join(', '),
                  extraStatementsCount > 0 ? `+${extraStatementsCount}` : null,
                ]
                  .filter(Boolean)
                  .join(', ')

                return (
                  <div
                    key={invoice.id}
                    className="flex flex-col justify-between rounded-2xl border border-border bg-card/50 p-5 transition-colors hover:border-border/80 hover:bg-card/70"
                  >
                    <div className="space-y-4">
                      {/* Card Title & Status */}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-foreground truncate">
                            {invoice.name}
                          </h3>
                          <span
                            className={cn(
                              'rounded-full border px-2 py-0.5 text-2xs font-semibold uppercase tracking-wide',
                              isDraft
                                ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            )}
                          >
                            {invoice.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {invoice.statements.length}{' '}
                          {invoice.statements.length === 1 ? 'statement' : 'statements'} ·{' '}
                          {summary?.transactionCount ?? 0} transactions ·{' '}
                          {isDraft
                            ? `${summary?.uncategorizedCount ?? 0} uncategorized`
                            : `Generated ${
                                invoice.generatedAt
                                  ? formatLongDate(invoice.generatedAt)
                                  : formatLongDate(invoice.updatedAt)
                              }`}
                        </p>
                      </div>

                      {/* Spend / Invest / Outflow Box */}
                      {summary && (
                        <div className="grid grid-cols-3 gap-3 rounded-xl border border-border/70 bg-background/60 p-3.5">
                          <div>
                            <p className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">
                              SPEND
                            </p>
                            <p className="mt-1 font-mono text-sm font-semibold text-foreground truncate tabular-nums">
                              {formatINR(summary.totalSpend)}
                            </p>
                          </div>
                          <div>
                            <p className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">
                              INVEST
                            </p>
                            <p className="mt-1 font-mono text-sm font-semibold text-foreground truncate tabular-nums">
                              {formatINR(summary.totalInvestments)}
                            </p>
                          </div>
                          <div>
                            <p className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">
                              OUTFLOW
                            </p>
                            <p className="mt-1 font-mono text-sm font-semibold text-primary truncate tabular-nums">
                              {formatINR(summary.totalOutflow)}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Member Split Pills */}
                      {summary && summary.ownerTotals.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {summary.ownerTotals.map((owner) => (
                            <span
                              key={`${invoice.id}-${owner.ownerId ?? owner.name}`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-2.5 py-1 text-2xs text-foreground/85"
                            >
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: ownerColor(owner.color) }}
                              />
                              <span className="font-medium">{owner.name}</span>
                              <span className="font-mono text-muted-foreground tabular-nums">
                                {formatINR(owner.total)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Card Footer */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3.5">
                      <p className="min-w-0 truncate text-xs text-muted-foreground">
                        {statementSummaryText || 'No statements'}
                      </p>

                      {isDraft ? (
                        <Button
                          size="sm"
                          onClick={() => openInvoiceDetail(invoice.id, 'transactions')}
                          className="h-8 gap-1.5 text-xs"
                        >
                          Resume Draft
                          <ArrowRight size={13} />
                        </Button>
                      ) : (
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openInvoiceDetail(invoice.id, 'analysis')}
                            className="h-8 border-border bg-background/80 text-xs text-foreground hover:bg-muted"
                          >
                            View Analysis
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={exportingId === invoice.id}
                            onClick={() => void handleQuickPdfExport(invoice.id)}
                            className="h-8 gap-1.5 border-border bg-background/80 text-xs text-foreground hover:bg-muted"
                          >
                            {exportingId === invoice.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Download size={13} />
                            )}
                            PDF
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function InvoicesPage() {
  return (
    <Suspense
      fallback={<div className="p-8 text-center text-muted-foreground">Loading invoices...</div>}
    >
      <InvoicesContent />
    </Suspense>
  )
}
