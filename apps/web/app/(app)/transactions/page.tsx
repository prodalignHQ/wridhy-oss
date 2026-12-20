'use client'

import { useEffect, useState, useRef, useMemo } from 'react'
import {
  Search,
  Download,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Loader2,
  Zap,
  Calendar,
  ListFilter,
  User,
  X,
  Check,
  UtensilsCrossed,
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { OwnerAvatars } from '@/components/ui/custom/OwnerAvatars'
import { SplitOwnerModal } from '@/components/transactions/split-owner-modal'
import { OwnerPicker } from '@/components/transactions/owner-picker'
import { OrderDetailsPopover } from '@/components/transactions/order-details-popover'
import { EnrichOrdersDialog } from '@/components/enrichment/EnrichOrdersDialog'
import { CategoryPicker, type PickerCategory } from '@/components/transactions/category-picker'
import { useRulePrompt } from '@/components/rules/use-rule-prompt'
import {
  useTransactionsStore,
  type Transaction,
  type Owner,
  type Category,
} from '@/lib/store/transactions.store'
import { useUIStore } from '@/lib/store/ui.store'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'
import { shiftMonth } from '@/lib/month'

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatINR = (value: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    Math.abs(parseFloat(String(value)))
  )

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function toYMD(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0')
  const d = String(day).padStart(2, '0')
  return `${year}-${m}-${d}`
}

function getMonthRange(year: number, monthIndex: number): { startDate: string; endDate: string } {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate()
  return {
    startDate: toYMD(year, monthIndex, 1),
    endDate: toYMD(year, monthIndex, lastDay),
  }
}

function formatDateFilterLabel(startDate?: string, endDate?: string): string {
  if (!startDate && !endDate) return 'All Dates'

  if (startDate && endDate) {
    const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate)
    const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate)
    if (startMatch && endMatch) {
      const sy = Number(startMatch[1])
      const sm = Number(startMatch[2]) - 1
      const sd = Number(startMatch[3])
      const ey = Number(endMatch[1])
      const em = Number(endMatch[2]) - 1
      const ed = Number(endMatch[3])
      const lastDay = new Date(sy, sm + 1, 0).getDate()
      if (sy === ey && sm === em && sd === 1 && ed === lastDay) {
        return `${MONTH_NAMES[sm]} ${sy}`
      }
    }
  }

  const fmt = (d: string) =>
    new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })

  if (startDate && endDate) return `${fmt(startDate)} – ${fmt(endDate)}`
  if (startDate) return `From ${fmt(startDate)}`
  return `Until ${fmt(endDate!)}`
}

interface FinancialAccount {
  id: string
  accountName: string
  accountType?: string
  bankName: string
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function TransactionsPage() {
  const {
    transactions,
    total,
    uncategorizedCount,
    totalPages,
    isLoading,
    filters,
    setFilters,
    fetchTransactions,
    updateTransactionOwners,
    updateTransactionCategory,
    updateTransactionOneTime,
    bulkUpdateOneTime,
    bulkUpdateCategory,
    bulkUpdateOwners,
  } = useTransactionsStore()

  const [owners, setOwners] = useState<Owner[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [accounts, setAccounts] = useState<FinancialAccount[]>([])
  const [searchInput, setSearchInput] = useState(filters.search ?? '')
  const [ownerFilter, setOwnerFilter] = useState<string[]>([])

  // Popover states
  const [datePopoverOpen, setDatePopoverOpen] = useState(false)
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear())
  const [morePopoverOpen, setMorePopoverOpen] = useState(false)
  const [enrichOpen, setEnrichOpen] = useState(false)

  // Selection & Bulk actions
  const [selectedTransactionIds, setSelectedTransactionIds] = useState<Set<string>>(new Set())
  const [splitTarget, setSplitTarget] = useState<Transaction | null>(null)
  const [isBulkOwnerAssign, setIsBulkOwnerAssign] = useState(false)
  const [reapplyLoading, setReapplyLoading] = useState(false)

  // Prompts for bulk applying changes from a selected row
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

  const searchRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const accountsVersion = useUIStore((state) => state.accountsVersion)
  const { notifyCategoryChange, ruleDialog } = useRulePrompt()
  const descriptionOf = (txnId: string) => transactions.find((t) => t.id === txnId)?.description

  // Initial data load
  useEffect(() => {
    fetchTransactions()
    apiClient.fetch<Owner[]>('/v1/owners').then(setOwners).catch(console.error)
    apiClient.fetch<Category[]>('/v1/categories').then(setCategories).catch(console.error)
  }, [fetchTransactions])

  useEffect(() => {
    apiClient.fetch<FinancialAccount[]>('/v1/accounts').then(setAccounts).catch(console.error)
  }, [accountsVersion])

  // Re-fetch when store filters change
  useEffect(() => {
    fetchTransactions()
    setSelectedTransactionIds(new Set())
  }, [fetchTransactions, filters])

  // Sync ownerFilter array from filters.ownerId
  useEffect(() => {
    if (!filters.ownerId || filters.ownerId === 'all') {
      setOwnerFilter([])
    } else {
      setOwnerFilter(filters.ownerId.split(',').map((s) => s.trim()).filter(Boolean))
    }
  }, [filters.ownerId])

  // Search input debouncing
  const handleSearchChange = (value: string) => {
    setSearchInput(value)
    if (searchRef.current) clearTimeout(searchRef.current)
    searchRef.current = setTimeout(() => {
      setFilters({ search: value.trim() || undefined, page: 1 })
    }, 300)
  }

  // Owner options for assignee filter
  const ownerOptions = useMemo(() => {
    const sorted = [...owners]
      .map((o) => ({ value: o.id, label: o.name }))
      .sort((a, b) => a.label.localeCompare(b.label))

    return [{ value: 'unassigned', label: 'Unassigned' }, ...sorted]
  }, [owners])

  const handleOwnerFilterToggle = (ownerId: string) => {
    const next = ownerFilter.includes(ownerId)
      ? ownerFilter.filter((id) => id !== ownerId)
      : [...ownerFilter, ownerId]
    setOwnerFilter(next)
    setFilters({
      ownerId: next.length === 0 ? undefined : next.join(','),
      page: 1,
    })
  }

  const handleCategoryCreated = (created: PickerCategory) => {
    setCategories((prev) => {
      if (prev.some((c) => c.id === created.id)) return prev
      return [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
    })
  }

  // Selection handlers
  const allSelected =
    transactions.length > 0 && transactions.every((t) => selectedTransactionIds.has(t.id))

  const toggleAllSelection = (checked: boolean) => {
    setSelectedTransactionIds((prev) => {
      const next = new Set(prev)
      for (const t of transactions) {
        if (checked) next.add(t.id)
        else next.delete(t.id)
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

  // Single row updates
  const handleToggleOneTime = async (txn: Transaction) => {
    try {
      await updateTransactionOneTime(txn.id, !txn.isOneTime)
      toast.success(txn.isOneTime ? 'Marked as regular' : 'Marked as one-time expense')
    } catch {
      toast.error('Failed to update transaction')
    }
  }

  const handleCategoryUpdate = async (txnId: string, categoryId: string | null) => {
    const selectedIds = Array.from(selectedTransactionIds)
    const shouldPrompt = selectedIds.length > 1 && selectedTransactionIds.has(txnId)

    if (shouldPrompt) {
      setPendingCategoryChange({
        transactionId: txnId,
        categoryId,
        selectedIds,
      })
      return
    }

    try {
      const description = descriptionOf(txnId)
      await updateTransactionCategory(txnId, categoryId)
      notifyCategoryChange('Category updated', description, categoryId)
    } catch {
      toast.error('Failed to update category')
    }
  }

  const handleInlineOwnerUpdate = async (txnId: string, ownerIds: string[]) => {
    const selectedIds = Array.from(selectedTransactionIds)
    const shouldPrompt = selectedIds.length > 1 && selectedTransactionIds.has(txnId)

    if (shouldPrompt) {
      setPendingOwnerChange({
        transactionId: txnId,
        ownerIds,
        selectedIds,
      })
      return
    }

    try {
      await updateTransactionOwners(txnId, ownerIds)
      toast.success('Owners updated')
    } catch {
      toast.error('Failed to update owners')
    }
  }

  const handleOwnerSave = async (ownerIds: string[]) => {
    if (!splitTarget) return

    if (isBulkOwnerAssign) {
      const ids = Array.from(selectedTransactionIds)
      setIsBulkOwnerAssign(false)
      setSplitTarget(null)
      try {
        await bulkUpdateOwners(ids, ownerIds)
        toast.success(`Updated owners for ${ids.length} selected transactions`)
        setSelectedTransactionIds(new Set())
      } catch {
        toast.error('Failed to update owners')
      }
      return
    }

    const selectedIds = Array.from(selectedTransactionIds)
    const shouldPrompt = selectedIds.length > 1 && selectedTransactionIds.has(splitTarget.id)

    if (shouldPrompt) {
      setPendingOwnerChange({
        transactionId: splitTarget.id,
        ownerIds,
        selectedIds,
      })
      setSplitTarget(null)
      return
    }

    try {
      await updateTransactionOwners(splitTarget.id, ownerIds)
      toast.success('Owners updated')
      setSplitTarget(null)
    } catch {
      toast.error('Failed to update owners')
    }
  }

  // Bulk actions
  const handleBulkOneTime = async (isOneTime: boolean) => {
    const ids = Array.from(selectedTransactionIds)
    if (ids.length === 0) return

    try {
      await bulkUpdateOneTime(ids, isOneTime)
      toast.success(
        `Marked ${ids.length} transaction${ids.length === 1 ? '' : 's'} as ${isOneTime ? 'one-time' : 'regular'
        }`
      )
      setSelectedTransactionIds(new Set())
    } catch {
      toast.error('Failed to update transactions')
    }
  }

  // Bulk category modal actions
  const handleApplyCategoryToSelectedRows = async () => {
    if (!pendingCategoryChange) return
    setApplyingCategoryChange(true)
    try {
      const description = descriptionOf(pendingCategoryChange.transactionId)
      await bulkUpdateCategory(pendingCategoryChange.selectedIds, pendingCategoryChange.categoryId)
      notifyCategoryChange(
        `Updated category for ${pendingCategoryChange.selectedIds.length} selected transaction${pendingCategoryChange.selectedIds.length === 1 ? '' : 's'
        }`,
        description,
        pendingCategoryChange.categoryId
      )
      setSelectedTransactionIds(new Set())
      setPendingCategoryChange(null)
    } catch {
      toast.error('Failed to update categories')
    } finally {
      setApplyingCategoryChange(false)
    }
  }

  const handleApplyCategoryOnlyThisRow = async () => {
    if (!pendingCategoryChange) return
    setApplyingCategoryChange(true)
    try {
      const description = descriptionOf(pendingCategoryChange.transactionId)
      await updateTransactionCategory(
        pendingCategoryChange.transactionId,
        pendingCategoryChange.categoryId
      )
      notifyCategoryChange('Updated category for this row', description, pendingCategoryChange.categoryId)
      setPendingCategoryChange(null)
    } catch {
      toast.error('Failed to update category')
    } finally {
      setApplyingCategoryChange(false)
    }
  }

  // Bulk owner modal actions
  const handleApplyOwnersToSelectedRows = async () => {
    if (!pendingOwnerChange) return
    setApplyingOwnerChange(true)
    try {
      await bulkUpdateOwners(pendingOwnerChange.selectedIds, pendingOwnerChange.ownerIds)
      toast.success(
        `Updated owners for ${pendingOwnerChange.selectedIds.length} selected transaction${pendingOwnerChange.selectedIds.length === 1 ? '' : 's'
        }`
      )
      setSelectedTransactionIds(new Set())
      setPendingOwnerChange(null)
    } catch {
      toast.error('Failed to update owners')
    } finally {
      setApplyingOwnerChange(false)
    }
  }

  const handleApplyOwnersOnlyThisRow = async () => {
    if (!pendingOwnerChange) return
    setApplyingOwnerChange(true)
    try {
      await updateTransactionOwners(pendingOwnerChange.transactionId, pendingOwnerChange.ownerIds)
      toast.success('Updated owners for this row')
      setPendingOwnerChange(null)
    } catch {
      toast.error('Failed to update owners')
    } finally {
      setApplyingOwnerChange(false)
    }
  }

  const handleExport = () => {
    const params = new URLSearchParams()
    if (filters.accountId) params.set('accountId', filters.accountId)
    if (filters.startDate) params.set('startDate', filters.startDate)
    if (filters.endDate) params.set('endDate', filters.endDate)
    if (filters.categoryId && filters.categoryId !== 'all') params.set('categoryId', filters.categoryId)
    if (filters.ownerId && filters.ownerId !== 'all') params.set('ownerId', filters.ownerId)
    if (filters.type && filters.type !== 'all') params.set('type', filters.type)
    if (filters.nature && filters.nature !== 'all') params.set('nature', filters.nature)
    if (filters.isOneTime !== undefined) params.set('isOneTime', String(filters.isOneTime))
    if (filters.search) params.set('search', filters.search)
    const baseURL = process.env.NEXT_PUBLIC_API_URL || ''
    window.open(`${baseURL}/v1/transactions/export?${params.toString()}`, '_blank')
  }

  const handleReapplyRules = async () => {
    setReapplyLoading(true)
    try {
      const result = await apiClient.fetch<{ updatedCount: number }>('/v1/rules/reapply', {
        method: 'POST',
      })
      toast.success(`Updated ${result.updatedCount} transactions`)
      fetchTransactions()
    } catch (err) {
      console.error('Failed to reapply rules:', err)
      toast.error('Failed to reapply rules')
    } finally {
      setReapplyLoading(false)
    }
  }

  const advancedFilterCount =
    (filters.nature && filters.nature !== 'all' ? 1 : 0) +
    (ownerFilter.length > 0 ? 1 : 0) +
    (filters.type && filters.type !== 'all' ? 1 : 0)

  const hasActiveFilters = Boolean(
    filters.search ||
    filters.accountId ||
    filters.startDate ||
    filters.endDate ||
    (filters.categoryId && filters.categoryId !== 'all') ||
    advancedFilterCount > 0
  )

  const handleClearFilters = () => {
    setSearchInput('')
    setOwnerFilter([])
    setFilters({
      search: undefined,
      accountId: undefined,
      startDate: undefined,
      endDate: undefined,
      categoryId: undefined,
      ownerId: undefined,
      type: undefined,
      nature: undefined,
      isOneTime: undefined,
      page: 1,
    })
  }

  const isUncategorizedActive = filters.categoryId === 'uncategorized'
  const dateLabel = formatDateFilterLabel(filters.startDate, filters.endDate)

  // Steps from the start of a custom range when going back and from its end when going
  // forward. With no date filter, either arrow lands on the current month.
  function stepMonth(delta: -1 | 1) {
    const anchor =
      delta < 0 ? filters.startDate || filters.endDate : filters.endDate || filters.startDate
    const now = new Date()
    const month = anchor
      ? shiftMonth(anchor.slice(0, 7), delta)
      : toYMD(now.getFullYear(), now.getMonth(), 1).slice(0, 7)
    const [year, monthNumber] = month.split('-').map(Number)
    setPickerYear(year)
    setFilters({ ...getMonthRange(year, monthNumber - 1), page: 1 })
  }

  return (
    <div className="space-y-5">
      {/* ── Header ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-bold tracking-tight text-2xl sm:text-3xl text-foreground">
            Transactions
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {total > 0
              ? `${total.toLocaleString('en-IN')} total transaction${total === 1 ? '' : 's'}`
              : isLoading
                ? 'Loading transactions…'
                : '0 total transactions'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="rounded-xl border-border bg-card/60 text-foreground/85 hover:text-foreground gap-2 text-xs h-9 px-3.5"
            onClick={handleReapplyRules}
            disabled={reapplyLoading}
          >
            {reapplyLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            <span>Re-apply Rules</span>
          </Button>
          <Button
            variant="outline"
            className="rounded-xl border-border bg-card/60 text-foreground/85 hover:text-foreground gap-2 text-xs h-9 px-3.5"
            onClick={handleExport}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </Button>
        </div>
      </div>

      {/* ── Single-Layer Filter Bar ── */}
      <div className="rounded-2xl border border-border bg-card/60 p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search */}
          <div className="relative min-w-[210px] flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Filter by description..."
              className="rounded-xl border-border bg-background/70 pl-8.5 text-foreground text-xs h-9"
            />
          </div>

          {/* Month / Date Picker Popover */}
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              onClick={() => stepMonth(-1)}
              className="rounded-xl border-border bg-background/70 hover:bg-background text-muted-foreground hover:text-foreground h-9 w-8 px-0"
              aria-label="Previous month"
            >
              <ChevronLeft size={15} />
            </Button>
            <Popover open={datePopoverOpen} onOpenChange={setDatePopoverOpen}>
              <PopoverTrigger
                render={
                  <Button
                    variant="outline"
                    className={cn(
                      'rounded-xl border-border bg-background/70 hover:bg-background text-xs h-9 px-3 gap-2 font-normal',
                      filters.startDate || filters.endDate
                        ? 'text-foreground border-primary/40'
                        : 'text-foreground/85'
                    )}
                  >
                    <span>{dateLabel}</span>
                    <Calendar size={14} className="text-muted-foreground shrink-0" />
                  </Button>
                }
              />
              <PopoverContent className="w-72 p-3 bg-card border-border space-y-3" align="start">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setPickerYear((y) => y - 1)}
                    className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label="Previous year"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className="text-xs font-semibold text-foreground">{pickerYear}</span>
                  <button
                    type="button"
                    onClick={() => setPickerYear((y) => y + 1)}
                    className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label="Next year"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {SHORT_MONTHS.map((label, idx) => {
                    const range = getMonthRange(pickerYear, idx)
                    const isSelected =
                      filters.startDate === range.startDate && filters.endDate === range.endDate
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setFilters({ ...range, page: 1 })
                          setDatePopoverOpen(false)
                        }}
                        className={cn(
                          'py-1.5 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer',
                          isSelected
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted/50 text-foreground/80 hover:bg-muted hover:text-foreground'
                        )}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>

                <div className="pt-2 border-t border-border/60 space-y-2">
                  <span className="text-2xs font-medium text-muted-foreground block">
                    Custom range
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      value={filters.startDate ?? ''}
                      className="h-8 bg-background/70 border-border text-foreground/85 text-2xs"
                      onChange={(e) =>
                        setFilters({ startDate: e.target.value || undefined, page: 1 })
                      }
                    />
                    <Input
                      type="date"
                      value={filters.endDate ?? ''}
                      className="h-8 bg-background/70 border-border text-foreground/85 text-2xs"
                      onChange={(e) =>
                        setFilters({ endDate: e.target.value || undefined, page: 1 })
                      }
                    />
                  </div>
                </div>

                {(filters.startDate || filters.endDate) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFilters({ startDate: undefined, endDate: undefined, page: 1 })
                      setDatePopoverOpen(false)
                    }}
                    className="w-full h-7 text-xs text-muted-foreground hover:text-foreground"
                  >
                    All Dates
                  </Button>
                )}
              </PopoverContent>
            </Popover>
            <Button
              variant="outline"
              onClick={() => stepMonth(1)}
              className="rounded-xl border-border bg-background/70 hover:bg-background text-muted-foreground hover:text-foreground h-9 w-8 px-0"
              aria-label="Next month"
            >
              <ChevronRight size={15} />
            </Button>
          </div>

          {/* Category filter */}
          <CategoryPicker
            categoryId={
              filters.categoryId && filters.categoryId !== 'all' && filters.categoryId !== 'uncategorized'
                ? filters.categoryId
                : null
            }
            category={
              filters.categoryId && filters.categoryId !== 'all' && filters.categoryId !== 'uncategorized'
                ? categories.find((c) => c.id === filters.categoryId) ?? null
                : null
            }
            categories={categories}
            topOption={{
              label: 'All Categories',
              selected: !filters.categoryId || filters.categoryId === 'all',
              onSelect: () => setFilters({ categoryId: undefined, page: 1 }),
            }}
            allowCreate={false}
            triggerClassName={cn(
              'w-[165px] flex items-center justify-between rounded-xl border border-border bg-background/70 hover:bg-background px-3 text-xs h-9',
              filters.categoryId && filters.categoryId !== 'all'
                ? 'text-foreground border-primary/40'
                : 'text-foreground/85'
            )}
            trigger={
              <>
                <span className="flex items-center gap-2 truncate">
                  {filters.categoryId === 'uncategorized' ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-muted-foreground/60 shrink-0" />
                      <span className="truncate">Uncategorized</span>
                    </>
                  ) : filters.categoryId && filters.categoryId !== 'all' ? (
                    (() => {
                      const activeCat = categories.find((c) => c.id === filters.categoryId)
                      return activeCat ? (
                        <>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: activeCat.color }}
                          />
                          <span className="truncate">{activeCat.name}</span>
                        </>
                      ) : (
                        <span className="truncate">Category</span>
                      )
                    })()
                  ) : (
                    <span className="truncate">All Categories</span>
                  )}
                </span>
                <ChevronDown size={14} className="text-muted-foreground shrink-0 opacity-70 ml-1" />
              </>
            }
            onUpdate={(categoryId) => {
              setFilters({
                categoryId: categoryId ?? 'uncategorized',
                page: 1,
              })
            }}
          />

          {/* Account filter */}
          <Select
            value={filters.accountId ?? 'all'}
            onValueChange={(v) =>
              setFilters({ accountId: v === 'all' || !v ? undefined : v, page: 1 })
            }
          >
            <SelectTrigger className="w-[155px] rounded-xl border-border bg-background/70 text-foreground/85 text-xs h-9">
              <SelectValue placeholder="All Accounts" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="all">All Accounts</SelectItem>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.accountName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Uncategorized Pill Toggle */}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setFilters({
                categoryId: isUncategorizedActive ? undefined : 'uncategorized',
                page: 1,
              })
            }
            className={cn(
              'rounded-xl h-9 px-3 text-xs gap-2 font-medium transition-colors',
              isUncategorizedActive
                ? 'border-primary/50 bg-primary/15 text-foreground hover:bg-primary/20'
                : 'border-border bg-background/70 text-muted-foreground hover:text-foreground hover:bg-background'
            )}
          >
            <span
              className={cn(
                'w-1.5 h-1.5 rounded-full',
                isUncategorizedActive ? 'bg-primary' : 'bg-muted-foreground/70'
              )}
            />
            <span>
              Uncategorized{uncategorizedCount > 0 ? ` (${uncategorizedCount})` : ''}
            </span>
          </Button>

          {/* More (Advanced Filters) Popup */}
          <Popover open={morePopoverOpen} onOpenChange={setMorePopoverOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    'rounded-xl h-9 px-3 text-xs gap-2 font-medium',
                    advancedFilterCount > 0
                      ? 'border-primary/50 bg-primary/15 text-foreground'
                      : 'border-border bg-background/70 text-foreground/85 hover:text-foreground hover:bg-background'
                  )}
                >
                  <ListFilter size={14} />
                  <span>More</span>
                  {advancedFilterCount > 0 && (
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-primary text-primary-foreground text-2xs font-semibold">
                      {advancedFilterCount}
                    </span>
                  )}
                </Button>
              }
            />
            <PopoverContent className="w-80 p-4 bg-card border-border space-y-4" align="end">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">Advanced Filters</span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClearFilters()
                      setMorePopoverOpen(false)
                    }}
                    className="inline-flex items-center gap-1 text-2xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X size={12} />
                    Reset all
                  </button>
                )}
              </div>

              {/* Nature */}
              <div className="space-y-1.5">
                <label className="text-2xs font-medium text-muted-foreground">
                  Spending Nature
                </label>
                <Select
                  value={filters.nature ?? 'all'}
                  onValueChange={(val) =>
                    setFilters({
                      nature:
                        val === 'all' ? undefined : (val as 'regular' | 'one_time' | 'investment'),
                      page: 1,
                    })
                  }
                >
                  <SelectTrigger className="w-full border-border bg-background/80 text-foreground/90 text-xs h-8">
                    <SelectValue placeholder="Nature" />
                  </SelectTrigger>
                  <SelectContent className="border-border bg-card">
                    <SelectItem value="all">All items</SelectItem>
                    <SelectItem value="regular">Regular spending</SelectItem>
                    <SelectItem value="one_time">⚡ One-time only</SelectItem>
                    <SelectItem value="investment">📈 Investments only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Amount Type */}
              <div className="space-y-1.5">
                <label className="text-2xs font-medium text-muted-foreground">
                  Transaction Type
                </label>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-muted/60 rounded-lg text-xs">
                  {(
                    [
                      { value: 'all', label: 'All' },
                      { value: 'debit', label: 'Debit' },
                      { value: 'credit', label: 'Credit' },
                    ] as const
                  ).map((opt) => {
                    const active = (filters.type ?? 'all') === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setFilters({
                            type: opt.value === 'all' ? undefined : opt.value,
                            page: 1,
                          })
                        }
                        className={cn(
                          'py-1.5 rounded-md font-medium transition-colors cursor-pointer',
                          active
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Assignees / Owners */}
              <div className="space-y-1.5">
                <label className="text-2xs font-medium text-muted-foreground">
                  Assignees
                </label>
                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {ownerOptions.map((option) => {
                    const checked = ownerFilter.includes(option.value)
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => handleOwnerFilterToggle(option.value)}
                        className={cn(
                          'w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer',
                          checked
                            ? 'bg-primary/15 text-foreground font-medium'
                            : 'text-foreground/80 hover:bg-muted'
                        )}
                      >
                        <span>{option.label}</span>
                        {checked && <Check size={13} className="text-primary" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            variant="outline"
            onClick={() => setEnrichOpen(true)}
            className="rounded-xl h-9 px-3 text-xs gap-2 font-medium border-border bg-background/70 text-foreground/85 hover:text-foreground hover:bg-background"
          >
            <UtensilsCrossed size={14} />
            <span>Order details</span>
          </Button>
        </div>
      </div>

      {/* ── Bulk Actions Banner ── */}
      {selectedTransactionIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 px-4 rounded-xl border border-primary/30 bg-primary/10 animate-in fade-in-0 duration-150">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              {selectedTransactionIds.size} transaction{selectedTransactionIds.size === 1 ? '' : 's'} selected
            </span>
            <span className="text-xs text-muted-foreground">·</span>
            <button
              type="button"
              onClick={() => setSelectedTransactionIds(new Set())}
              className="text-xs text-primary hover:underline font-medium cursor-pointer"
            >
              Deselect all
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleBulkOneTime(true)}
              className="h-8 gap-1.5 border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 text-xs"
            >
              <Zap size={13} />
              Mark One-Time
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleBulkOneTime(false)}
              className="h-8 gap-1.5 border-border bg-card text-foreground/90 hover:bg-muted text-xs"
            >
              Mark Regular
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const selectedList = transactions.filter((t) => selectedTransactionIds.has(t.id))
                const totalSelectedAmount = selectedList.reduce(
                  (sum, t) => sum + Math.abs(parseFloat(t.amount || '0')),
                  0
                )
                setIsBulkOwnerAssign(true)
                setSplitTarget({
                  id: 'bulk',
                  userId: '',
                  accountId: '',
                  statementId: null,
                  date: new Date().toISOString(),
                  description: `${selectedTransactionIds.size} selected transactions`,
                  merchant: null,
                  amount: String(totalSelectedAmount),
                  type: 'debit',
                  isOneTime: false,
                  categoryId: null,
                  comment: null,
                  dedupHash: '',
                  createdAt: '',
                  updatedAt: '',
                  category: null,
                  transactionOwners: [],
                })
              }}
              className="h-8 gap-1.5 border-border bg-card text-foreground/90 hover:bg-muted text-xs"
            >
              <User size={13} />
              Assign Owners
            </Button>
          </div>
        </div>
      )}

      {/* ── Table ── */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24 gap-3">
          <div className="w-8 h-8 border-2 border-border border-t-primary rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Loading transactions…</p>
        </div>
      ) : transactions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center rounded-2xl border border-border bg-card/30">
          <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mb-4">
            <ArrowLeftRight size={26} className="text-muted-foreground/70" />
          </div>
          <p className="text-sm font-semibold text-muted-foreground mb-1">No transactions found</p>
          <p className="text-xs text-muted-foreground/70 mb-3">
            {hasActiveFilters
              ? 'Try adjusting or clearing your filters'
              : 'Upload a bank statement to get started'}
          </p>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={handleClearFilters} className="text-xs h-8">
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-border overflow-x-auto bg-card/40">
          <table className="w-full text-sm">
            <thead className="bg-background/60 border-b border-border">
              <tr>
                <th className="sticky left-0 z-20 bg-card/95 px-4 py-3.5 text-left w-11">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) => toggleAllSelection(e.target.checked)}
                    className="h-4 w-4 rounded border-border bg-card text-primary cursor-pointer"
                    aria-label="Select all transactions on page"
                  />
                </th>
                <th className="px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                  Date
                </th>
                <th className="px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Description
                </th>
                <th className="px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Category
                </th>
                <th className="px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                  One-Time
                </th>
                <th className="px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground hidden lg:table-cell whitespace-nowrap">
                  Account
                </th>
                <th className="px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                  Owner
                </th>
                <th className="px-4 py-3.5 text-right text-2xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {transactions.map((txn) => (
                <tr key={txn.id} className="group hover:bg-muted/30 transition-colors">
                  {/* Row Checkbox */}
                  <td className="sticky left-0 z-10 bg-card/95 group-hover:bg-muted/30 px-4 py-3 align-middle">
                    <input
                      type="checkbox"
                      checked={selectedTransactionIds.has(txn.id)}
                      onChange={(e) => toggleTransactionSelection(txn.id, e.target.checked)}
                      className="h-4 w-4 rounded border-border bg-card text-primary cursor-pointer"
                      aria-label={`Select transaction ${txn.description}`}
                    />
                  </td>

                  {/* Date */}
                  <td className="px-4 py-3 text-muted-foreground font-mono tabular-nums whitespace-nowrap text-xs">
                    {new Date(txn.date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: '2-digit',
                    })}
                  </td>

                  {/* Description */}
                  <td className="px-4 py-3 text-foreground/95 max-w-xs">
                    <div className="flex items-start gap-1.5">
                      <div className="font-mono text-xs font-medium leading-relaxed line-clamp-2" title={txn.description}>
                        {txn.description}
                      </div>
                      {txn.enrichment && <OrderDetailsPopover enrichment={txn.enrichment} />}
                    </div>
                    {txn.enrichment?.vendorName && (
                      <span className="text-2xs text-muted-foreground truncate block mt-0.5">
                        {txn.enrichment.vendorName}
                      </span>
                    )}
                    {txn.comment && (
                      <span className="text-2xs text-muted-foreground truncate block mt-0.5">
                        {txn.comment}
                      </span>
                    )}
                  </td>

                  {/* Category Picker */}
                  <td className="px-4 py-3 whitespace-nowrap">
                    <CategoryPicker
                      categoryId={txn.categoryId}
                      category={txn.category}
                      categories={categories}
                      onUpdate={(categoryId) => handleCategoryUpdate(txn.id, categoryId)}
                      onCategoryCreated={handleCategoryCreated}
                    />
                  </td>

                  {/* One-Time Toggle */}
                  <td className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => void handleToggleOneTime(txn)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full text-xs transition-colors cursor-pointer',
                        txn.isOneTime
                          ? 'border border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 px-2.5 py-0.5 font-medium'
                          : 'text-muted-foreground hover:text-foreground hover:bg-muted/60 px-2 py-1'
                      )}
                      title="Click to toggle One-Time vs Regular"
                    >
                      {txn.isOneTime ? (
                        <>
                          <Zap size={11} className="text-amber-600 dark:text-amber-400" />
                          One-Time
                        </>
                      ) : (
                        'Regular'
                      )}
                    </button>
                  </td>

                  {/* Account Name */}
                  <td className="px-4 py-3 text-muted-foreground text-xs hidden lg:table-cell whitespace-nowrap">
                    {txn.account?.accountName ?? '—'}
                  </td>

                  {/* Owner */}
                  <td className="px-4 py-3 whitespace-nowrap">
                    <OwnerPicker
                      transactionOwners={txn.transactionOwners.map((to) => ({
                        ownerId: to.ownerId,
                        name: to.owner.name,
                        color: to.owner.color,
                      }))}
                      owners={owners}
                      amount={txn.amount}
                      trigger={
                        <OwnerAvatars
                          variant="pill"
                          owners={txn.transactionOwners.map((to) => ({
                            name: to.owner.name,
                            color: to.owner.color,
                          }))}
                        />
                      }
                      onUpdate={(ownerIds) => handleInlineOwnerUpdate(txn.id, ownerIds)}
                    />
                  </td>

                  {/* Amount */}
                  <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-xs font-medium">
                    <span className={txn.type === 'debit' ? 'text-rose-400' : 'text-emerald-400'}>
                      {txn.type === 'debit' ? '-' : '+'}
                      {formatINR(txn.amount)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Pagination ── */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-muted-foreground">
            Page {filters.page} of {totalPages} · {total.toLocaleString('en-IN')} transactions
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-border text-foreground/80 h-8 px-2"
              disabled={filters.page <= 1}
              onClick={() => setFilters({ page: filters.page - 1 })}
            >
              <ChevronLeft size={14} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-border text-foreground/80 h-8 px-2"
              disabled={filters.page >= totalPages}
              onClick={() => setFilters({ page: filters.page + 1 })}
            >
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* ── Split Owner Modal ── */}
      <SplitOwnerModal
        open={!!splitTarget}
        onClose={() => {
          setSplitTarget(null)
          setIsBulkOwnerAssign(false)
        }}
        transaction={splitTarget}
        owners={owners}
        onSave={handleOwnerSave}
      />

      {/* ── Bulk Category Confirmation Dialog ── */}
      <Dialog
        open={!!pendingCategoryChange}
        onOpenChange={(open) => {
          if (!open && !applyingCategoryChange) {
            setPendingCategoryChange(null)
          }
        }}
      >
        <DialogContent className="border-border bg-card text-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-foreground">Apply category to selected rows?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {pendingCategoryChange
                ? `You have ${pendingCategoryChange.selectedIds.length} selected rows. Do you want to apply this category change to all of them?`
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
              onClick={() => void handleApplyCategoryOnlyThisRow()}
              disabled={applyingCategoryChange}
              className="border-border text-foreground/90 hover:bg-muted"
            >
              No, only this row
            </Button>
            <Button
              onClick={() => void handleApplyCategoryToSelectedRows()}
              disabled={applyingCategoryChange}
              className="bg-primary text-white hover:bg-primary"
            >
              {applyingCategoryChange ? 'Applying...' : 'Yes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Bulk Owner Confirmation Dialog ── */}
      <Dialog
        open={!!pendingOwnerChange}
        onOpenChange={(open) => {
          if (!open && !applyingOwnerChange) {
            setPendingOwnerChange(null)
          }
        }}
      >
        <DialogContent className="border-border bg-card text-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-foreground">Apply owners to selected rows?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {pendingOwnerChange
                ? `You have ${pendingOwnerChange.selectedIds.length} selected rows. Do you want to apply this ownership change to all of them?`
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

      {ruleDialog}

      <EnrichOrdersDialog
        open={enrichOpen}
        onOpenChange={setEnrichOpen}
        initialStart={filters.startDate}
        initialEnd={filters.endDate}
        onDone={() => void fetchTransactions()}
      />
    </div>
  )
}
