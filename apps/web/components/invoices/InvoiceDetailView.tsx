'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  FileText,
  Filter,
  Receipt,
  Save,
  Search,
  Sparkles,
  Trash2,
  User,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { CategoryBadge } from '@/components/ui/custom/CategoryBadge'
import { ConfirmDialog } from '@/components/ui/custom/ConfirmDialog'
import { OwnerPicker } from '@/components/transactions/owner-picker'
import { CategoryPicker } from '@/components/transactions/category-picker'
import { InvoicePaperAnalysis } from '@/components/invoices/InvoicePaperAnalysis'
import { InvoiceExportMenu } from '@/components/invoices/InvoiceExportMenu'
import {
  formatINR,
  formatLongDate,
  formatMonth,
  formatShortDate,
  monthFromDate,
  type InvoiceDetail,
  type InvoiceOwner,
  type InvoiceStatementOption,
  type InvoiceTransaction,
} from '@/lib/invoice-types'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'

interface InvoiceDetailViewProps {
  invoice: InvoiceDetail
  owners: InvoiceOwner[]
  statements: InvoiceStatementOption[]
  onReloadDetail: (invoiceId: string, backgroundRefresh?: boolean) => Promise<void>
  onRefreshList: (preferredId?: string | null) => Promise<string | null | void>
  onDeleted: () => Promise<void> | void
  defaultTab?: 'analysis' | 'transactions'
}

export function InvoiceDetailView({
  invoice,
  owners,
  statements,
  onReloadDetail,
  onRefreshList,
  onDeleted,
  defaultTab = 'analysis',
}: InvoiceDetailViewProps) {
  const [savingDraft, setSavingDraft] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [movingToDraft, setMovingToDraft] = useState(false)
  const [deletingInvoice, setDeletingInvoice] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [isStatementsSelectorCollapsed, setIsStatementsSelectorCollapsed] = useState(false)

  const [draftName, setDraftName] = useState(invoice.name)
  const [draftStatementIds, setDraftStatementIds] = useState<string[]>([])

  // Transactions filters & sorting
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [ownerFilter, setOwnerFilter] = useState<string[]>([])
  const [typeFilter, setTypeFilter] = useState<'all' | 'debit' | 'credit'>('all')
  const [natureFilter, setNatureFilter] = useState<'all' | 'regular' | 'one_time' | 'investment'>('all')
  const [sortField, setSortField] = useState<'date' | 'amount' | null>(null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  // Selection & bulk edit dialogs
  const [selectedTransactionIds, setSelectedTransactionIds] = useState<Set<string>>(new Set())
  const [pendingCategoryChange, setPendingCategoryChange] = useState<{
    transactionId: string
    categoryId: string | null
    selectedIds: string[]
  } | null>(null)
  const [applyingCategoryChange, setApplyingCategoryChange] = useState(false)
  const [pendingOwnerChange, setPendingOwnerChange] = useState<{
    transactionId: string
    ownerIds: string[]
    selectedIds: string[]
  } | null>(null)
  const [applyingOwnerChange, setApplyingOwnerChange] = useState(false)

  useEffect(() => {
    setDraftName(invoice.name)
    setDraftStatementIds(
      invoice.statements
        .map((s) => s.statementId)
        .filter((id): id is string => Boolean(id))
    )
    setSelectedTransactionIds(new Set())
    setPendingCategoryChange(null)
    setPendingOwnerChange(null)
  }, [invoice.id, invoice.name, invoice.statements])

  useEffect(() => {
    try {
      const stored = localStorage.getItem('momoney:invoices:statements-collapsed')
      if (stored !== null) setIsStatementsSelectorCollapsed(stored === 'true')
    } catch {
      // ignore
    }
  }, [])

  const toggleStatementsSelectorCollapse = () => {
    setIsStatementsSelectorCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('momoney:invoices:statements-collapsed', String(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const activeInvoiceMonth = monthFromDate(invoice.invoiceMonth)
  const activeInvoiceAvailableStatements = useMemo(
    () => statements.filter((s) => monthFromDate(s.statementMonth) === activeInvoiceMonth),
    [statements, activeInvoiceMonth]
  )

  const statementLabels = useMemo(() => {
    const labels = new Map<string | null, string>()
    for (const statement of invoice.statements) {
      if (statement.statementId) labels.set(statement.statementId, statement.accountName)
    }
    return labels
  }, [invoice.statements])

  const categoryOptions = useMemo(() => {
    const options = new Map<string, { value: string; label: string }>()
    for (const transaction of invoice.transactions) {
      const value = transaction.categoryId ?? 'uncategorized'
      const label = transaction.category?.name ?? 'Uncategorized'
      options.set(value, { value, label })
    }
    return Array.from(options.values()).sort((a, b) => a.label.localeCompare(b.label))
  }, [invoice.transactions])

  const ownerOptions = useMemo(() => {
    const options = new Map<string, { value: string; label: string }>()
    for (const transaction of invoice.transactions) {
      for (const owner of transaction.owners) {
        if (owner.ownerId) {
          options.set(owner.ownerId, { value: owner.ownerId, label: owner.name })
        }
      }
    }
    const sorted = Array.from(options.values()).sort((a, b) => a.label.localeCompare(b.label))
    return [{ value: 'unassigned', label: 'Unassigned' }, ...sorted]
  }, [invoice.transactions])

  const filteredTransactions = useMemo(() => {
    const filtered = invoice.transactions.filter((transaction) => {
      const matchesSearch = transaction.description
        .toLowerCase()
        .includes(search.trim().toLowerCase())
      const transactionCategory = transaction.categoryId ?? 'uncategorized'
      const matchesCategory = categoryFilter === 'all' || transactionCategory === categoryFilter
      const matchesType = typeFilter === 'all' || transaction.type === typeFilter
      const isInv = transaction.category?.type === 'investment'
      const isOneTime = Boolean(transaction.isOneTime)
      const matchesNature =
        natureFilter === 'all'
          ? true
          : natureFilter === 'investment'
            ? isInv
            : natureFilter === 'one_time'
              ? isOneTime && !isInv
              : !isOneTime && !isInv
      const matchesOwner =
        ownerFilter.length === 0 ||
        (ownerFilter.includes('unassigned') && transaction.owners.length === 0) ||
        transaction.owners.some((o) => o.ownerId && ownerFilter.includes(o.ownerId))

      return matchesSearch && matchesCategory && matchesType && matchesNature && matchesOwner
    })

    if (!sortField) return filtered

    return [...filtered].sort((a, b) => {
      let comparison = 0
      if (sortField === 'amount') {
        comparison = parseFloat(a.amount) - parseFloat(b.amount)
      } else if (sortField === 'date') {
        comparison = new Date(a.date).getTime() - new Date(b.date).getTime()
      }
      return sortDirection === 'asc' ? comparison : -comparison
    })
  }, [
    invoice.transactions,
    categoryFilter,
    search,
    typeFilter,
    natureFilter,
    ownerFilter,
    sortField,
    sortDirection,
  ])

  const filteredTransactionIds = useMemo(
    () => filteredTransactions.map((t) => t.id),
    [filteredTransactions]
  )

  const selectedFilteredCount = useMemo(
    () => filteredTransactionIds.filter((id) => selectedTransactionIds.has(id)).length,
    [filteredTransactionIds, selectedTransactionIds]
  )

  const filteredTotal = useMemo(
    () =>
      filteredTransactions.reduce((acc, t) => {
        const amount = Math.abs(parseFloat(t.amount))
        return acc + (t.type === 'debit' ? -amount : amount)
      }, 0),
    [filteredTransactions]
  )

  const filteredAverage = useMemo(() => {
    if (filteredTransactions.length === 0) return 0
    return filteredTotal / filteredTransactions.length
  }, [filteredTotal, filteredTransactions])

  const allFilteredSelected =
    filteredTransactionIds.length > 0 && selectedFilteredCount === filteredTransactionIds.length

  const draftHasChanges = useMemo(() => {
    if (invoice.status !== 'draft') return false
    const originalIds = (invoice.statements ?? [])
      .map((s) => s.statementId)
      .filter((id): id is string => Boolean(id))
      .sort()
    const nextIds = [...draftStatementIds].sort()
    return draftName.trim() !== invoice.name || originalIds.join('|') !== nextIds.join('|')
  }, [invoice, draftName, draftStatementIds])

  const handleSort = (field: 'date' | 'amount') => {
    if (sortField === field) {
      if (sortDirection === 'asc') setSortDirection('desc')
      else {
        setSortField(null)
        setSortDirection('asc')
      }
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  const handleSaveDraft = async () => {
    if (invoice.status !== 'draft' || !draftName.trim() || draftStatementIds.length === 0) return
    setSavingDraft(true)
    try {
      await apiClient.fetch(`/v1/invoices/${invoice.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: draftName.trim(), statementIds: draftStatementIds }),
      })
      toast.success('Draft saved')
      await onRefreshList(invoice.id)
      await onReloadDetail(invoice.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save draft')
    } finally {
      setSavingDraft(false)
    }
  }

  const handleGenerateInvoice = async () => {
    if (invoice.status !== 'draft') return
    setGenerating(true)
    try {
      await apiClient.fetch(`/v1/invoices/${invoice.id}/generate`, { method: 'POST' })
      toast.success('Invoice generated')
      await onRefreshList(invoice.id)
      await onReloadDetail(invoice.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to generate invoice')
    } finally {
      setGenerating(false)
    }
  }

  const handleMoveToDraft = async () => {
    if (invoice.status !== 'generated') return
    setMovingToDraft(true)
    try {
      await apiClient.fetch(`/v1/invoices/${invoice.id}/draft`, { method: 'POST' })
      toast.success('Invoice moved back to draft')
      await onRefreshList(invoice.id)
      await onReloadDetail(invoice.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to move invoice to draft')
    } finally {
      setMovingToDraft(false)
    }
  }

  const handleDeleteInvoice = async () => {
    setDeletingInvoice(true)
    try {
      await apiClient.fetch(`/v1/invoices/${invoice.id}`, { method: 'DELETE' })
      toast.success('Invoice deleted')
      await onDeleted()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete invoice')
    } finally {
      setDeletingInvoice(false)
    }
  }

  const applyOwnerChange = useCallback(
    async (transactionIds: string[], ownerIds: string[]) => {
      if (invoice.status !== 'draft' || transactionIds.length === 0) return
      if (transactionIds.length === 1) {
        await apiClient.fetch(`/v1/transactions/${transactionIds[0]}/owners`, {
          method: 'PUT',
          body: JSON.stringify({ ownerIds }),
        })
      } else {
        await apiClient.fetch('/v1/transactions/bulk/owners', {
          method: 'PATCH',
          body: JSON.stringify({ transactionIds, ownerIds }),
        })
      }
      await onReloadDetail(invoice.id, true)
    },
    [invoice.id, invoice.status, onReloadDetail]
  )

  const handleOwnerUpdate = async (transactionId: string, ownerIds: string[]) => {
    if (invoice.status !== 'draft') return
    try {
      const selectedIds = filteredTransactionIds.filter((id) => selectedTransactionIds.has(id))
      if (selectedIds.length > 1 && selectedTransactionIds.has(transactionId)) {
        setPendingOwnerChange({ transactionId, ownerIds, selectedIds })
        return
      }
      await applyOwnerChange([transactionId], ownerIds)
      toast.success('Owners updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update owners')
    }
  }

  const applyCategoryChange = useCallback(
    async (transactionIds: string[], categoryId: string | null) => {
      if (invoice.status !== 'draft' || transactionIds.length === 0) return
      if (transactionIds.length === 1) {
        await apiClient.fetch(`/v1/transactions/${transactionIds[0]}`, {
          method: 'PATCH',
          body: JSON.stringify({ categoryId }),
        })
      } else {
        await apiClient.fetch('/v1/transactions/bulk/category', {
          method: 'PATCH',
          body: JSON.stringify({ transactionIds, categoryId }),
        })
      }
      await onReloadDetail(invoice.id, true)
    },
    [invoice.id, invoice.status, onReloadDetail]
  )

  const applyOneTimeChange = useCallback(
    async (transactionIds: string[], isOneTime: boolean) => {
      if (invoice.status !== 'draft' || transactionIds.length === 0) return
      if (transactionIds.length === 1) {
        await apiClient.fetch(`/v1/transactions/${transactionIds[0]}`, {
          method: 'PATCH',
          body: JSON.stringify({ isOneTime }),
        })
      } else {
        await apiClient.fetch('/v1/transactions/bulk/one-time', {
          method: 'PATCH',
          body: JSON.stringify({ transactionIds, isOneTime }),
        })
      }
      await onReloadDetail(invoice.id, true)
    },
    [invoice.id, invoice.status, onReloadDetail]
  )

  const handleToggleOneTime = async (transaction: InvoiceTransaction) => {
    if (invoice.status !== 'draft') return
    try {
      await applyOneTimeChange([transaction.id], !transaction.isOneTime)
      toast.success(transaction.isOneTime ? 'Marked as regular' : 'Marked as one-time expense')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update transaction')
    }
  }

  const handleBulkOneTime = async (isOneTime: boolean) => {
    if (invoice.status !== 'draft') return
    const selectedIds = filteredTransactionIds.filter((id) => selectedTransactionIds.has(id))
    if (selectedIds.length === 0) return
    try {
      await applyOneTimeChange(selectedIds, isOneTime)
      toast.success(
        `Marked ${selectedIds.length} transaction${selectedIds.length === 1 ? '' : 's'} as ${isOneTime ? 'one-time' : 'regular'}`
      )
      setSelectedTransactionIds(new Set())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update transactions')
    }
  }

  const handleCategoryUpdate = async (transactionId: string, categoryId: string | null) => {
    if (invoice.status !== 'draft') return
    try {
      const selectedIds = filteredTransactionIds.filter((id) => selectedTransactionIds.has(id))
      if (selectedIds.length > 1 && selectedTransactionIds.has(transactionId)) {
        setPendingCategoryChange({ transactionId, categoryId, selectedIds })
        return
      }
      await applyCategoryChange([transactionId], categoryId)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update category')
    }
  }

  const toggleFilteredSelection = (checked: boolean) => {
    setSelectedTransactionIds((prev) => {
      const next = new Set(prev)
      for (const id of filteredTransactionIds) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  const toggleTransactionSelection = (id: string, checked: boolean) => {
    setSelectedTransactionIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const handleApplyToSelectedRows = async () => {
    if (!pendingCategoryChange) return
    setApplyingCategoryChange(true)
    try {
      await applyCategoryChange(pendingCategoryChange.selectedIds, pendingCategoryChange.categoryId)
      toast.success(
        `Updated category for ${pendingCategoryChange.selectedIds.length} selected transaction${pendingCategoryChange.selectedIds.length === 1 ? '' : 's'}`
      )
      setPendingCategoryChange(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update categories')
    } finally {
      setApplyingCategoryChange(false)
    }
  }

  const handleApplyOnlyThisRow = async () => {
    if (!pendingCategoryChange) return
    setApplyingCategoryChange(true)
    try {
      await applyCategoryChange([pendingCategoryChange.transactionId], pendingCategoryChange.categoryId)
      toast.success('Updated category for this row')
      setPendingCategoryChange(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update category')
    } finally {
      setApplyingCategoryChange(false)
    }
  }

  const handleApplyOwnersToSelectedRows = async () => {
    if (!pendingOwnerChange) return
    setApplyingOwnerChange(true)
    try {
      await applyOwnerChange(pendingOwnerChange.selectedIds, pendingOwnerChange.ownerIds)
      toast.success(
        `Updated owners for ${pendingOwnerChange.selectedIds.length} selected transaction${pendingOwnerChange.selectedIds.length === 1 ? '' : 's'}`
      )
      setPendingOwnerChange(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update owners')
    } finally {
      setApplyingOwnerChange(false)
    }
  }

  const handleApplyOwnersOnlyThisRow = async () => {
    if (!pendingOwnerChange) return
    setApplyingOwnerChange(true)
    try {
      await applyOwnerChange([pendingOwnerChange.transactionId], pendingOwnerChange.ownerIds)
      toast.success('Updated owners for this row')
      setPendingOwnerChange(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update owners')
    } finally {
      setApplyingOwnerChange(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-2xl border border-border bg-card/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-3">
            {invoice.status === 'draft' ? (
              <Input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="h-11 max-w-xl border-border bg-background text-xl font-semibold text-foreground"
              />
            ) : (
              <div>
                <h2 className="text-2xl font-semibold text-foreground">{invoice.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Generated on{' '}
                  {invoice.generatedAt ? formatLongDate(invoice.generatedAt) : '—'}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-border bg-background/80 px-3 py-1 text-xs font-semibold text-foreground/80">
                {formatMonth(invoice.invoiceMonth)}
              </span>
              <span
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide',
                  invoice.status === 'draft'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                )}
              >
                {invoice.status}
              </span>
            </div>
          </div>

          {invoice.status === 'draft' ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => setDeleteConfirmOpen(true)}
                disabled={deletingInvoice}
                className="gap-2 border-rose-500/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-200"
              >
                <Trash2 size={15} />
                Delete Invoice
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleSaveDraft()}
                disabled={savingDraft || !draftHasChanges || draftStatementIds.length === 0}
                className="gap-2 border-border text-foreground/90"
              >
                <Save size={15} />
                {savingDraft ? 'Saving...' : 'Save Draft'}
              </Button>
              <Button
                onClick={() => void handleGenerateInvoice()}
                disabled={generating || draftStatementIds.length === 0}
                className="gap-2 bg-emerald-600 text-white hover:bg-emerald-500"
              >
                <Sparkles size={15} />
                {generating ? 'Generating...' : 'Generate Invoice'}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <InvoiceExportMenu invoice={invoice} />
              <Button
                variant="outline"
                onClick={() => void handleMoveToDraft()}
                disabled={movingToDraft}
                className="gap-2 border-border text-foreground/90 hover:bg-muted"
              >
                <FileText size={15} />
                {movingToDraft ? 'Moving to Draft...' : 'Move to Draft'}
              </Button>
              <Button
                variant="outline"
                onClick={() => setDeleteConfirmOpen(true)}
                disabled={deletingInvoice}
                className="gap-2 border-rose-500/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-200"
              >
                <Trash2 size={15} />
                Delete
              </Button>
            </div>
          )}
        </div>

        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              <FileText size={14} />
              Statements
            </div>
            {invoice.status === 'draft' && activeInvoiceAvailableStatements.length > 0 && (
              <button
                type="button"
                onClick={toggleStatementsSelectorCollapse}
                className="flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
              >
                <span>
                  {isStatementsSelectorCollapsed ? 'Edit statements' : 'Collapse statement selection'}
                </span>
                {isStatementsSelectorCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {invoice.statements.map((statement) => (
              <span
                key={statement.id}
                className="rounded-full border border-border bg-background/80 px-3 py-1 text-xs text-foreground/80"
              >
                {statement.accountName}
              </span>
            ))}
          </div>

          {invoice.status === 'draft' && !isStatementsSelectorCollapsed ? (
            <div className="grid gap-2 pt-2 md:grid-cols-2">
              {activeInvoiceAvailableStatements.map((statement) => {
                const checked = draftStatementIds.includes(statement.id)
                return (
                  <label
                    key={statement.id}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
                      checked
                        ? 'border-primary/50 bg-primary/10'
                        : 'border-border bg-background/70 hover:bg-card'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setDraftStatementIds((prev) =>
                          e.target.checked
                            ? [...prev, statement.id]
                            : prev.filter((value) => value !== statement.id)
                        )
                      }}
                      className="mt-1 h-4 w-4 rounded border-border bg-card text-primary"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">
                        {statement.account.accountName}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {statement.account.bankName} · {statement.importedCount} transactions
                      </p>
                    </div>
                  </label>
                )
              })}
            </div>
          ) : null}
        </div>
      </div>

      {/* Analysis First, Transactions Second */}
      <Tabs defaultValue={defaultTab} className="w-full space-y-4">
        <TabsList variant="line" className="mb-2">
          <TabsTrigger value="analysis" className="flex items-center gap-2">
            <Sparkles size={14} />
            Analysis (Statement)
          </TabsTrigger>
          <TabsTrigger value="transactions" className="flex items-center gap-2">
            <Receipt size={14} />
            Transactions ({invoice.transactions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="analysis" className="outline-none">
          <InvoicePaperAnalysis invoice={invoice} />
        </TabsContent>

        <TabsContent value="transactions" className="space-y-4 outline-none">
          <div className="rounded-2xl border border-border bg-card/50 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Transactions</h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {filteredTransactions.length} of {invoice.transactions.length} transactions
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {invoice.status === 'draft' && selectedTransactionIds.size > 0 && (
                  <div className="flex items-center gap-1.5 mr-1 pr-2 border-r border-border">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleBulkOneTime(true)}
                      className="h-9 gap-1.5 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-xs"
                    >
                      <Zap size={13} />
                      Mark One-Time
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleBulkOneTime(false)}
                      className="h-9 gap-1.5 border-border bg-background text-foreground/80 hover:bg-muted text-xs"
                    >
                      Mark Regular
                    </Button>
                  </div>
                )}

                <div className="relative min-w-52">
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by description"
                    className="border-border bg-background pl-8 text-foreground text-xs"
                  />
                </div>

                <Select
                  value={natureFilter}
                  onValueChange={(value) =>
                    setNatureFilter(value as 'all' | 'regular' | 'one_time' | 'investment')
                  }
                >
                  <SelectTrigger className="w-[170px] border-border bg-background text-foreground/90 text-xs">
                    <SelectValue placeholder="Nature" />
                  </SelectTrigger>
                  <SelectContent className="border-border bg-card">
                    <SelectItem value="all">All items</SelectItem>
                    <SelectItem value="regular">Regular spending</SelectItem>
                    <SelectItem value="one_time">One-time only</SelectItem>
                    <SelectItem value="investment">Investments only</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={categoryFilter}
                  onValueChange={(value) => setCategoryFilter(value ?? 'all')}
                >
                  <SelectTrigger className="w-[160px] border-border bg-background text-foreground/90 text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <Filter size={13} className="text-muted-foreground shrink-0" />
                      <SelectValue placeholder="Category" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="border-border bg-card">
                    <SelectItem value="all">All categories</SelectItem>
                    {categoryOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="outline"
                        className="w-[160px] justify-start border-border bg-background text-foreground/90 hover:bg-background hover:text-foreground text-xs"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <User size={13} className="text-muted-foreground" />
                          <span className="truncate">
                            {ownerFilter.length === 0
                              ? 'All assignees'
                              : ownerFilter.length === 1
                                ? ownerOptions.find((o) => o.value === ownerFilter[0])?.label ??
                                  '1 selected'
                                : `${ownerFilter.length} selected`}
                          </span>
                        </div>
                      </Button>
                    }
                  />
                  <DropdownMenuContent className="w-[160px] border-border bg-card">
                    {ownerOptions.map((option) => (
                      <DropdownMenuCheckboxItem
                        key={option.value}
                        checked={ownerFilter.includes(option.value)}
                        onCheckedChange={(checked) => {
                          setOwnerFilter((prev) =>
                            checked
                              ? [...prev, option.value]
                              : prev.filter((v) => v !== option.value)
                          )
                        }}
                      >
                        {option.label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                <Select
                  value={typeFilter}
                  onValueChange={(value) => setTypeFilter(value as 'all' | 'debit' | 'credit')}
                >
                  <SelectTrigger className="w-[140px] border-border bg-background text-foreground/90 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="border-border bg-card">
                    <SelectItem value="all">All amounts</SelectItem>
                    <SelectItem value="debit">Debit only</SelectItem>
                    <SelectItem value="credit">Credit only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                  <Receipt size={24} className="text-muted-foreground/70" />
                </div>
                <p className="text-sm font-semibold text-muted-foreground">
                  No matching transactions
                </p>
                <p className="mt-1 text-xs text-muted-foreground/70">
                  Adjust the filters or add more statements to this invoice.
                </p>
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-2xl border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-background/80">
                    <tr className="border-b border-border">
                      {invoice.status === 'draft' ? (
                        <th className="sticky left-0 z-20 bg-card border-r border-border/50 px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={(e) => toggleFilteredSelection(e.target.checked)}
                            className="h-4 w-4 rounded border-border bg-card text-primary"
                            aria-label="Select all filtered transactions"
                          />
                        </th>
                      ) : null}
                      <th
                        onClick={() => handleSort('date')}
                        className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground cursor-pointer hover:bg-muted/50 select-none"
                      >
                        <div className="flex items-center gap-1.5">
                          <span>Date</span>
                          {sortField === 'date' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp size={12} className="text-primary" />
                            ) : (
                              <ArrowDown size={12} className="text-primary" />
                            )
                          ) : (
                            <ArrowUpDown size={12} className="opacity-40" />
                          )}
                        </div>
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Description
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Category
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        One-Time?
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Statement
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Owners
                      </th>
                      <th
                        onClick={() => handleSort('amount')}
                        className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground cursor-pointer hover:bg-muted/50 select-none"
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <span>Amount</span>
                          {sortField === 'amount' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp size={12} className="text-primary" />
                            ) : (
                              <ArrowDown size={12} className="text-primary" />
                            )
                          ) : (
                            <ArrowUpDown size={12} className="opacity-40" />
                          )}
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {filteredTransactions.map((transaction) => (
                      <tr key={transaction.id} className="group hover:bg-muted/30">
                        {invoice.status === 'draft' ? (
                          <td className="sticky left-0 z-10 bg-card group-hover:bg-muted/30 border-r border-border/50 px-4 py-3 align-top">
                            <input
                              type="checkbox"
                              checked={selectedTransactionIds.has(transaction.id)}
                              onChange={(e) =>
                                toggleTransactionSelection(transaction.id, e.target.checked)
                              }
                              className="mt-0.5 h-4 w-4 rounded border-border bg-card text-primary"
                              aria-label={`Select transaction ${transaction.description}`}
                            />
                          </td>
                        ) : null}
                        <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                          {formatShortDate(transaction.date)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="max-w-md truncate text-foreground">
                            {transaction.description}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {invoice.status === 'draft' ? (
                            <CategoryPicker
                              categoryId={transaction.categoryId}
                              category={transaction.category}
                              onUpdate={(categoryId) =>
                                handleCategoryUpdate(transaction.id, categoryId)
                              }
                            />
                          ) : transaction.category ? (
                            <div className="flex items-center gap-1.5">
                              <CategoryBadge
                                name={transaction.category.name}
                                color={transaction.category.color ?? '#6366f1'}
                              />
                              {transaction.category.type &&
                                transaction.category.type !== 'expense' && (
                                  <span
                                    className={cn(
                                      'text-[9px] px-1 py-0.2 rounded font-medium uppercase',
                                      transaction.category.type === 'investment'
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                        : transaction.category.type === 'income'
                                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30'
                                          : 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30'
                                    )}
                                  >
                                    {transaction.category.type === 'investment'
                                      ? 'Invest'
                                      : transaction.category.type}
                                  </span>
                                )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">— Uncategorized</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {invoice.status === 'draft' ? (
                            <button
                              type="button"
                              onClick={() => void handleToggleOneTime(transaction)}
                              className={cn(
                                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                                transaction.isOneTime
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                                  : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                              )}
                              title="Click to toggle One-Time vs Regular"
                            >
                              {transaction.isOneTime ? (
                                <>
                                  <Zap size={12} className="text-amber-600 dark:text-amber-400" />
                                  One-Time
                                </>
                              ) : (
                                'Regular'
                              )}
                            </button>
                          ) : (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium',
                                transaction.isOneTime
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'border-border bg-muted/40 text-muted-foreground'
                              )}
                            >
                              {transaction.isOneTime ? (
                                <>
                                  <Zap size={12} className="text-amber-600 dark:text-amber-400" />
                                  One-Time
                                </>
                              ) : (
                                'Regular'
                              )}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {statementLabels.get(transaction.statementId) ?? 'Statement removed'}
                        </td>
                        <td className="px-4 py-3">
                          <OwnerPicker
                            transactionOwners={transaction.owners}
                            owners={owners}
                            amount={transaction.amount}
                            disabled={invoice.status !== 'draft'}
                            onUpdate={(ownerIds) => handleOwnerUpdate(transaction.id, ownerIds)}
                          />
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          <span
                            className={
                              transaction.type === 'debit' ? 'text-rose-400' : 'text-emerald-400'
                            }
                          >
                            {transaction.type === 'debit' ? '−' : '+'}
                            {formatINR(transaction.amount)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-background/50 border-t border-border">
                    <tr>
                      {invoice.status === 'draft' ? (
                        <td className="sticky left-0 z-10 bg-card border-r border-border/50 px-4 py-4"></td>
                      ) : null}
                      <td
                        className="px-4 py-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                        colSpan={6}
                      >
                        Sub-total{' '}
                        <span className="normal-case font-normal text-muted-foreground/75 ml-1.5">
                          (Avg: {formatINR(filteredAverage)})
                        </span>
                      </td>
                      <td className="px-4 py-4 text-right font-mono whitespace-nowrap">
                        <span
                          className={cn(
                            'text-base font-bold',
                            filteredTotal < 0 ? 'text-rose-400' : 'text-emerald-400'
                          )}
                        >
                          {filteredTotal < 0 ? '−' : '+'}
                          {formatINR(Math.abs(filteredTotal))}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title="Delete invoice"
        description={`Delete "${invoice.name}"? This removes the invoice snapshot and draft metadata, but keeps the original transactions and statements.`}
        confirmLabel="Delete invoice"
        destructive={true}
        loading={deletingInvoice}
        onConfirm={handleDeleteInvoice}
      />

      <Dialog
        open={!!pendingCategoryChange}
        onOpenChange={(open) => {
          if (!open && !applyingCategoryChange) setPendingCategoryChange(null)
        }}
      >
        <DialogContent className="border-border bg-card text-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-foreground">Apply category to selected rows?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {pendingCategoryChange
                ? `You have ${pendingCategoryChange.selectedIds.length} selected filtered rows. Do you want to apply this category change to all of them?`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="border-border bg-background/60">
            <Button
              variant="ghost"
              onClick={() => setPendingCategoryChange(null)}
              disabled={applyingCategoryChange}
              className="text-muted-foreground hover:bg-muted hover:text-foreground/90"
            >
              No
            </Button>
            <Button
              variant="outline"
              onClick={() => void handleApplyOnlyThisRow()}
              disabled={applyingCategoryChange}
              className="border-border text-foreground/90 hover:bg-muted"
            >
              No, only this row
            </Button>
            <Button
              onClick={() => void handleApplyToSelectedRows()}
              disabled={applyingCategoryChange}
              className="bg-primary text-white hover:bg-primary"
            >
              {applyingCategoryChange ? 'Applying...' : 'Yes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!pendingOwnerChange}
        onOpenChange={(open) => {
          if (!open && !applyingOwnerChange) setPendingOwnerChange(null)
        }}
      >
        <DialogContent className="border-border bg-card text-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-foreground">Apply owners to selected rows?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {pendingOwnerChange
                ? `You have ${pendingOwnerChange.selectedIds.length} selected filtered rows. Do you want to apply this ownership change to all of them?`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="border-border bg-background/60">
            <Button
              variant="ghost"
              onClick={() => setPendingOwnerChange(null)}
              disabled={applyingOwnerChange}
              className="text-muted-foreground hover:bg-muted hover:text-foreground/90"
            >
              No
            </Button>
            <Button
              variant="outline"
              onClick={() => void handleApplyOwnersOnlyThisRow()}
              disabled={applyingOwnerChange}
              className="border-border text-foreground/90 hover:bg-muted"
            >
              No, only this row
            </Button>
            <Button
              onClick={() => void handleApplyOwnersToSelectedRows()}
              disabled={applyingOwnerChange}
              className="bg-primary text-white hover:bg-primary"
            >
              {applyingOwnerChange ? 'Applying...' : 'Yes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
