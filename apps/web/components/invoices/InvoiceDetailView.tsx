'use client'

import { MaskAmounts } from '@/components/privacy/MaskAmounts'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  FileText,
  Receipt,
  Save,
  Search,
  SlidersHorizontal,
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
import { OrderDetailsPopover } from '@/components/transactions/order-details-popover'
import { useRulePrompt } from '@/components/rules/use-rule-prompt'
import { InvoicePaperAnalysis } from '@/components/invoices/InvoicePaperAnalysis'
import { InvoiceExportMenu } from '@/components/invoices/InvoiceExportMenu'
import {
  formatINR,
  formatLongDate,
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
  onBack?: () => void
  onReloadDetail: (invoiceId: string, backgroundRefresh?: boolean) => Promise<void>
  onRefreshList: (preferredId?: string | null) => Promise<string | null | void>
  onDeleted: () => Promise<void> | void
  defaultTab?: 'analysis' | 'transactions'
}

export function InvoiceDetailView({
  invoice,
  owners,
  statements,
  onBack,
  onReloadDetail,
  onRefreshList,
  onDeleted,
  defaultTab,
}: InvoiceDetailViewProps) {
  const resolvedDefaultTab =
    defaultTab ?? (invoice.status === 'draft' ? 'transactions' : 'analysis')

  const [savingDraft, setSavingDraft] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [movingToDraft, setMovingToDraft] = useState(false)
  const [deletingInvoice, setDeletingInvoice] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [assignHoldersOpen, setAssignHoldersOpen] = useState(false)
  const [assigningHolders, setAssigningHolders] = useState(false)
  const [statementsPanelOpen, setStatementsPanelOpen] = useState(false)

  const [draftName, setDraftName] = useState(invoice.name)
  const [draftStatementIds, setDraftStatementIds] = useState<string[]>([])

  // Transactions filters & sorting
  const [search, setSearch] = useState('')
  const [quickFilter, setQuickFilter] = useState<'all' | 'uncategorized' | 'unassigned'>('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [ownerFilter, setOwnerFilter] = useState<string[]>([])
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

  const { notifyCategoryChange, ruleDialog } = useRulePrompt()
  const descriptionOf = (transactionId: string) =>
    invoice.transactions.find((t) => t.id === transactionId)?.description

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
    setStatementsPanelOpen(false)
  }, [invoice.id, invoice.name, invoice.statements])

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

  const statementCounts = useMemo(() => {
    const counts = new Map<string | null, number>()
    for (const txn of invoice.transactions) {
      counts.set(txn.statementId, (counts.get(txn.statementId) ?? 0) + 1)
    }
    return counts
  }, [invoice.transactions])

  const uncategorizedCount = useMemo(
    () =>
      invoice.transactions.filter((t) => {
        const name = t.category?.name ?? 'Uncategorized'
        return !t.categoryId || name.toLowerCase() === 'uncategorized'
      }).length,
    [invoice.transactions]
  )

  const unassignedCount = useMemo(
    () => invoice.transactions.filter((t) => !t.owners || t.owners.length === 0).length,
    [invoice.transactions]
  )

  const headerSubtitle = useMemo(() => {
    const stmtSummary = invoice.statements
      .map((s) => `${s.accountName} (${statementCounts.get(s.statementId) ?? 0})`)
      .join(' + ')
    const totalOutflow =
      invoice.analysis?.totalOutflow ??
      invoice.summary?.totalOutflow ??
      invoice.transactions.reduce((sum, t) => sum + Math.abs(parseFloat(t.amount)), 0)
    return [stmtSummary, `Total ${formatINR(totalOutflow)}`].filter(Boolean).join(' · ')
  }, [invoice.analysis, invoice.statements, invoice.summary, invoice.transactions, statementCounts])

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
    const q = search.trim().toLowerCase()
    const filtered = invoice.transactions.filter((transaction) => {
      const accountName = (statementLabels.get(transaction.statementId) ?? '').toLowerCase()
      const ownerNames = transaction.owners.map((o) => o.name.toLowerCase()).join(' ')
      const matchesSearch =
        !q ||
        transaction.description.toLowerCase().includes(q) ||
        accountName.includes(q) ||
        ownerNames.includes(q)

      const catName = transaction.category?.name ?? 'Uncategorized'
      const isUncat = !transaction.categoryId || catName.toLowerCase() === 'uncategorized'
      const isUnassigned = !transaction.owners || transaction.owners.length === 0

      const matchesQuick =
        quickFilter === 'all'
          ? true
          : quickFilter === 'uncategorized'
            ? isUncat
            : isUnassigned

      const transactionCategory = transaction.categoryId ?? 'uncategorized'
      const matchesCategory = categoryFilter === 'all' || transactionCategory === categoryFilter

      const matchesOwner =
        ownerFilter.length === 0 ||
        (ownerFilter.includes('unassigned') && transaction.owners.length === 0) ||
        transaction.owners.some((o) => o.ownerId && ownerFilter.includes(o.ownerId))

      return matchesSearch && matchesQuick && matchesCategory && matchesOwner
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
    statementLabels,
    search,
    quickFilter,
    categoryFilter,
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
      toast.success('Draft updated')
      await onRefreshList(invoice.id)
      await onReloadDetail(invoice.id)
      setStatementsPanelOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save draft')
    } finally {
      setSavingDraft(false)
    }
  }

  const handleTitleBlur = () => {
    if (
      invoice.status === 'draft' &&
      draftName.trim() &&
      draftName.trim() !== invoice.name
    ) {
      void handleSaveDraft()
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

  const handleAssignHolders = async () => {
    setAssigningHolders(true)
    try {
      const data = await apiClient.fetch<{ updatedCount: number; skippedCount: number }>(
        `/v1/invoices/${invoice.id}/assign-holders`,
        { method: 'POST' }
      )
      toast.success(
        `Assigned ${data.updatedCount} to their account holders` +
          (data.skippedCount > 0 ? `. ${data.skippedCount} on joint accounts left unassigned` : '')
      )
      await onReloadDetail(invoice.id, true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to assign transactions')
    } finally {
      setAssigningHolders(false)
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
      toast.success('Assignees updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update assignees')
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
      toast.success(transaction.isOneTime ? 'Marked as regular' : 'Marked as one-time')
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
      const description = descriptionOf(transactionId)
      await applyCategoryChange([transactionId], categoryId)
      notifyCategoryChange('Category updated', description, categoryId)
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
      const description = descriptionOf(pendingCategoryChange.transactionId)
      await applyCategoryChange(pendingCategoryChange.selectedIds, pendingCategoryChange.categoryId)
      notifyCategoryChange(
        `Updated category for ${pendingCategoryChange.selectedIds.length} selected transaction${pendingCategoryChange.selectedIds.length === 1 ? '' : 's'}`,
        description,
        pendingCategoryChange.categoryId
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
      const description = descriptionOf(pendingCategoryChange.transactionId)
      await applyCategoryChange([pendingCategoryChange.transactionId], pendingCategoryChange.categoryId)
      notifyCategoryChange('Updated category for this row', description, pendingCategoryChange.categoryId)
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
        `Updated assignees for ${pendingOwnerChange.selectedIds.length} selected transaction${pendingOwnerChange.selectedIds.length === 1 ? '' : 's'}`
      )
      setPendingOwnerChange(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update assignees')
    } finally {
      setApplyingOwnerChange(false)
    }
  }

  const handleApplyOwnersOnlyThisRow = async () => {
    if (!pendingOwnerChange) return
    setApplyingOwnerChange(true)
    try {
      await applyOwnerChange([pendingOwnerChange.transactionId], pendingOwnerChange.ownerIds)
      toast.success('Updated assignees for this row')
      setPendingOwnerChange(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update assignees')
    } finally {
      setApplyingOwnerChange(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Auto-saved Status */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <ArrowLeft size={13} />
            Invoices
          </button>
        )}
        {onBack && <span>/</span>}
        <span className="font-medium text-foreground/80">
          {invoice.status === 'draft' ? 'Draft' : 'Generated'}
        </span>
        {invoice.status === 'draft' ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <CheckCircle2 size={12} className="text-emerald-700 dark:text-emerald-400" />
            {savingDraft ? 'Saving...' : 'Auto-saved'}
          </span>
        ) : invoice.generatedAt ? (
          <span>· Generated on {formatLongDate(invoice.generatedAt)}</span>
        ) : null}
      </div>

      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            {invoice.status === 'draft' ? (
              <Input
                aria-label="Invoice name"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={handleTitleBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }
                }}
                className="h-9 w-auto min-w-[260px] max-w-md border-transparent bg-transparent px-1 text-2xl font-semibold text-foreground hover:border-border focus-visible:border-border focus-visible:bg-background"
              />
            ) : (
              <h1 className="font-bold tracking-tight text-2xl sm:text-3xl text-foreground">{invoice.name}</h1>
            )}
            <span
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-2xs font-semibold capitalize',
                invoice.status === 'draft'
                  ? 'border-border bg-muted/60 text-muted-foreground'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              )}
            >
              {invoice.status}
            </span>
          </div>
          <p className="text-xs text-muted-foreground pl-1"><MaskAmounts text={headerSubtitle} /></p>
        </div>

        {invoice.status === 'draft' ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStatementsPanelOpen((prev) => !prev)}
              className="gap-1.5 border-border bg-card/60 text-foreground/90 hover:bg-muted"
            >
              <SlidersHorizontal size={14} />
              Edit Statements
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteConfirmOpen(true)}
              disabled={deletingInvoice}
              className="gap-1.5 border-rose-500/30 bg-rose-500/5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15"
            >
              <Trash2 size={14} />
              Delete
            </Button>
            <Button
              size="sm"
              onClick={() => void handleGenerateInvoice()}
              disabled={generating || draftStatementIds.length === 0}
              className="gap-1.5"
            >
              <CheckCircle2 size={14} />
              {generating ? 'Generating...' : 'Generate Invoice'}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <InvoiceExportMenu invoice={invoice} size="sm" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleMoveToDraft()}
              disabled={movingToDraft}
              className="gap-1.5 border-border text-foreground/90 hover:bg-muted"
            >
              <FileText size={14} />
              {movingToDraft ? 'Moving...' : 'Move to Draft'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteConfirmOpen(true)}
              disabled={deletingInvoice}
              className="gap-1.5 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15"
            >
              <Trash2 size={14} />
              Delete
            </Button>
          </div>
        )}
      </div>

      {/* Collapsible Edit Statements Panel (only when toggled) */}
      {invoice.status === 'draft' && statementsPanelOpen && (
        <div className="rounded-2xl border border-border bg-card/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Included Statements ({draftStatementIds.length} selected)
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setStatementsPanelOpen(false)}
                className="h-7 text-xs"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => void handleSaveDraft()}
                disabled={savingDraft || !draftHasChanges || draftStatementIds.length === 0}
                className="h-7 gap-1.5 text-xs"
              >
                <Save size={12} />
                {savingDraft ? 'Saving...' : 'Save Statements'}
              </Button>
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            {activeInvoiceAvailableStatements.map((statement) => {
              const checked = draftStatementIds.includes(statement.id)
              return (
                <label
                  key={statement.id}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors',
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
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {statement.account.bankName} · {statement.importedCount} transactions
                    </p>
                  </div>
                </label>
              )
            })}
          </div>
        </div>
      )}

      {/* Tabs: Transactions & Analysis */}
      <Tabs defaultValue={resolvedDefaultTab} className="w-full space-y-4">
        <TabsList variant="line" className="mb-1">
          <TabsTrigger value="transactions" className="flex items-center gap-2">
            <span>Transactions</span>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-2xs font-semibold font-mono tabular-nums text-muted-foreground">
              {invoice.transactions.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="analysis" className="flex items-center gap-2">
            <span>Analysis</span>
            {uncategorizedCount > 0 && (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-2xs font-semibold text-rose-600 dark:text-rose-400">
                {uncategorizedCount} uncategorized
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="transactions" className="space-y-4 outline-none">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={search}
                aria-label="Search transactions"
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search merchant, account, or member..."
                className="h-9 border-border bg-card/60 pl-8 text-xs text-foreground"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all' as const, label: `All (${invoice.transactions.length})` },
                { key: 'uncategorized' as const, label: `Uncategorized (${uncategorizedCount})` },
                { key: 'unassigned' as const, label: `Unassigned (${unassignedCount})` },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setQuickFilter(pill.key)}
                  className={cn(
                    'h-9 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer',
                    quickFilter === pill.key
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {pill.label}
                </button>
              ))}
              {invoice.status === 'draft' && unassignedCount > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAssignHoldersOpen(true)}
                  disabled={assigningHolders}
                  className="h-9 gap-1.5 text-xs"
                >
                  <User size={13} />
                  {assigningHolders ? 'Assigning...' : 'Assign rest to account holders'}
                </Button>
              )}
            </div>

            <Select
              value={categoryFilter}
              onValueChange={(value) => setCategoryFilter(value ?? 'all')}
            >
              <SelectTrigger aria-label="Filter by category" className="h-9 w-[150px] border-border bg-card/60 text-xs text-foreground/90">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent className="border-border bg-card">
                <SelectItem value="all">All Categories</SelectItem>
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
                    className="h-9 w-[135px] justify-start border-border bg-card/60 text-xs text-foreground/90 hover:bg-muted"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <User size={13} className="text-muted-foreground shrink-0" />
                      <span className="truncate">
                        {ownerFilter.length === 0
                          ? 'All Members'
                          : ownerFilter.length === 1
                            ? ownerOptions.find((o) => o.value === ownerFilter[0])?.label ??
                              '1 selected'
                            : `${ownerFilter.length} members`}
                      </span>
                    </div>
                  </Button>
                }
              />
              <DropdownMenuContent className="w-[170px] border-border bg-card">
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

            {invoice.status === 'draft' && selectedTransactionIds.size > 0 && (
              <div className="flex items-center gap-1.5 pl-2 border-l border-border">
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
                  className="h-9 border-border bg-background text-foreground/80 hover:bg-muted text-xs"
                >
                  Mark Regular
                </Button>
              </div>
            )}
          </div>

          {/* Transactions Table */}
          {filteredTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/30 py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                <Receipt size={24} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-semibold text-muted-foreground">
                No matching transactions
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Adjust your filters or add more statements to this invoice.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border bg-card/40">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-background/60">
                  <tr>
                    {invoice.status === 'draft' && (
                      <th className="w-10 px-4 py-3 text-left">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={(e) => toggleFilteredSelection(e.target.checked)}
                          className="h-4 w-4 rounded border-border bg-card text-primary"
                          aria-label="Select all filtered transactions"
                        />
                      </th>
                    )}
                    <th
                      onClick={() => handleSort('date')}
                      className="px-4 py-3 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer hover:text-foreground select-none"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>DATE &amp; MERCHANT</span>
                        {sortField === 'date' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp size={12} className="text-primary" />
                          ) : (
                            <ArrowDown size={12} className="text-primary" />
                          )
                        ) : (
                          <ArrowUpDown size={12} className="opacity-35" />
                        )}
                      </div>
                    </th>
                    <th className="px-4 py-3 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                      ACCOUNT
                    </th>
                    <th className="px-4 py-3 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                      CATEGORY
                    </th>
                    <th className="px-4 py-3 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                      ASSIGNEES
                    </th>
                    <th className="px-4 py-3 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                      TYPE
                    </th>
                    <th
                      onClick={() => handleSort('amount')}
                      className="px-4 py-3 text-right text-2xs font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer hover:text-foreground select-none"
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <span>AMOUNT</span>
                        {sortField === 'amount' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp size={12} className="text-primary" />
                          ) : (
                            <ArrowDown size={12} className="text-primary" />
                          )
                        ) : (
                          <ArrowUpDown size={12} className="opacity-35" />
                        )}
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredTransactions.map((transaction) => (
                    <tr key={transaction.id} className="group hover:bg-muted/30 transition-colors">
                      {invoice.status === 'draft' && (
                        <td className="px-4 py-3.5 align-middle">
                          <input
                            type="checkbox"
                            checked={selectedTransactionIds.has(transaction.id)}
                            onChange={(e) =>
                              toggleTransactionSelection(transaction.id, e.target.checked)
                            }
                            className="h-4 w-4 rounded border-border bg-card text-primary"
                            aria-label={`Select transaction ${transaction.description}`}
                          />
                        </td>
                      )}
                      <td className="px-4 py-3.5 align-middle">
                        <div className="max-w-xs">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate font-medium text-foreground">
                              {transaction.description}
                            </p>
                            {transaction.enrichment && (
                              <OrderDetailsPopover enrichment={transaction.enrichment} />
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {formatLongDate(transaction.date)}
                            {transaction.enrichment?.vendorName ? ` · ${transaction.enrichment.vendorName}` : ''}
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-middle text-xs text-muted-foreground">
                        {statementLabels.get(transaction.statementId) ?? 'Statement removed'}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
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
                              color={transaction.category.color ?? 'var(--viz-other)'}
                            />
                          </div>
                        ) : (
                          <span className="text-xs text-rose-700 dark:text-rose-400">Uncategorized</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <OwnerPicker
                          transactionOwners={transaction.owners}
                          owners={owners}
                          amount={transaction.amount}
                          disabled={invoice.status !== 'draft'}
                          onUpdate={(ownerIds) => handleOwnerUpdate(transaction.id, ownerIds)}
                        />
                      </td>
                      <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                        {invoice.status === 'draft' ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleOneTime(transaction)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors cursor-pointer',
                              transaction.isOneTime
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            )}
                            title="Click to toggle Regular vs One-time"
                          >
                            {transaction.isOneTime ? 'One-time' : 'Regular'}
                          </button>
                        ) : (
                          <span
                            className={cn(
                              'text-xs font-medium',
                              transaction.isOneTime
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-muted-foreground'
                            )}
                          >
                            {transaction.isOneTime ? 'One-time' : 'Regular'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-middle text-right font-mono whitespace-nowrap tabular-nums">
                        <span
                          className={
                            transaction.type === 'credit'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-foreground font-medium'
                          }
                        >
                          {transaction.type === 'credit' ? '+' : ''}
                          {formatINR(transaction.amount)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-border bg-background/50">
                  <tr>
                    {invoice.status === 'draft' && <td className="px-4 py-3.5" />}
                    <td
                      className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                      colSpan={5}
                    >
                      Sub-total{' '}
                      <span className="normal-case font-normal text-muted-foreground ml-1.5">
                        (Avg: <span className="font-mono">{formatINR(filteredAverage)}</span>)
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono whitespace-nowrap tabular-nums">
                      <span
                        className={cn(
                          'text-sm font-bold',
                          filteredTotal < 0 ? 'text-foreground' : 'text-emerald-700 dark:text-emerald-400'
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
        </TabsContent>

        <TabsContent value="analysis" className="outline-none">
          <InvoicePaperAnalysis invoice={invoice} />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={assignHoldersOpen}
        onOpenChange={setAssignHoldersOpen}
        title="Assign the rest to account holders?"
        description={`Every transaction in this invoice with nobody assigned (${unassignedCount}) will be assigned to whoever holds its account, so it creates no debt. Tag anything paid for someone else first. Joint accounts are left as they are.`}
        confirmLabel="Assign"
        onConfirm={handleAssignHolders}
        loading={assigningHolders}
      />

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
              className="bg-primary text-primary-foreground hover:bg-primary"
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
            <DialogTitle className="text-foreground">Apply assignees to selected rows?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {pendingOwnerChange
                ? `You have ${pendingOwnerChange.selectedIds.length} selected filtered rows. Do you want to apply this assignment change to all of them?`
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
              className="bg-primary text-primary-foreground hover:bg-primary"
            >
              {applyingOwnerChange ? 'Applying...' : 'Yes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {ruleDialog}
    </div>
  )
}
