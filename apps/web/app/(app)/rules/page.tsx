'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { toast } from 'sonner'
import {
  Plus, Trash2, Edit2, Lock, ArrowRight, Search,
  Sliders, Check, Loader2, RefreshCw, X, ChevronsUpDown, ChevronDown,
  Info, Eye, ListFilter
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle
} from '@/components/ui/dialog'
import {
  Tabs, TabsContent, TabsList, TabsTrigger
} from '@/components/ui/tabs'
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue
} from '@/components/ui/select'
import {
  Popover, PopoverContent, PopoverTrigger
} from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'

// ─── Types ───────────────────────────────────────────────────────────────────

interface Category {
  id: string
  name: string
  color: string
  icon: string | null
  type?: 'expense' | 'investment' | 'income' | 'transfer'
  isSystem: boolean
}

function isProtectedCategory(cat: Category): boolean {
  if (!cat.isSystem) return false
  const lowerName = cat.name.trim().toLowerCase()
  return (
    lowerName === 'income' ||
    lowerName === 'investments' ||
    lowerName === 'investment' ||
    lowerName === 'transfers' ||
    lowerName === 'transfer' ||
    lowerName === 'uncategorized' ||
    cat.type === 'income' ||
    cat.type === 'investment' ||
    cat.type === 'transfer'
  )
}

function getCategoryTypeBadgeClass(type: Category['type'], withBorder = true): string {
  if (type === 'investment') {
    return cn(
      'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
      withBorder && 'border border-emerald-600/30 dark:border-emerald-500/30'
    )
  }
  if (type === 'income') {
    return cn(
      'bg-sky-500/15 text-sky-800 dark:text-sky-300',
      withBorder && 'border border-sky-600/30 dark:border-sky-500/30'
    )
  }
  return cn(
    'bg-purple-500/15 text-purple-800 dark:text-purple-300',
    withBorder && 'border border-purple-600/30 dark:border-purple-500/30'
  )
}

interface Rule {
  id: string
  matchField: 'merchant' | 'description' | 'amount'
  matchType: 'contains' | 'equals' | 'regex' | 'gt' | 'lt'
  matchValue: string
  categoryId: string
  priority: number
  source: 'system' | 'user'
  isActive: boolean
  category?: Category
}

interface Transaction {
  id: string
  date: Date | string
  description: string
  amount: string
  type: 'debit' | 'credit'
  accountName?: string | null
}

function formatPreviewDate(dateValue: Date | string): string {
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

interface PreviewResult {
  count: number
  samples: Transaction[]
}

// ─── Components ────────────────────────────────────────────────────────────

function RuleRow({
  rule,
  onEdit,
  onDelete,
  onToggle
}: {
  rule: Rule
  onEdit: (rule: Rule) => void
  onDelete: (rule: Rule) => void
  onToggle: (rule: Rule, active: boolean) => void
}) {
  const isSystem = rule.source === 'system'

  return (
    <div className={cn(
      'flex items-center gap-4 px-4 py-3 rounded-lg border transition-all',
      rule.isActive
        ? 'bg-card border-border'
        : 'bg-card/50 border-border opacity-60'
    )}>
      {/* Priority */}
      <div className="w-10 text-center">
        <span className="inline-flex items-center justify-center w-8 h-6 rounded-full bg-muted text-xs font-mono text-muted-foreground">
          {rule.priority}
        </span>
      </div>

      {/* Match info */}
      <div className="flex-1 min-w-0 grid grid-cols-3 gap-2 text-sm">
        <div className="text-muted-foreground capitalize">{rule.matchField}</div>
        <div className="text-muted-foreground">{rule.matchType}</div>
        <div className="font-mono text-foreground/80 truncate" title={rule.matchValue}>
          {rule.matchValue}
        </div>
      </div>

      {/* Arrow */}
      <ArrowRight className="w-4 h-4 text-muted-foreground/70 flex-shrink-0" />

      {/* Category */}
      <div className="w-36 flex items-center gap-2">
        {rule.category && (
          <>
            <span
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: rule.category.color }}
            />
            <span className="text-foreground/80 text-sm truncate">
              {rule.category.name}
            </span>
          </>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        {isSystem && (
          <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-muted text-muted-foreground/80 uppercase tracking-wider">
            Default
          </span>
        )}
        <Switch
          checked={rule.isActive}
          onCheckedChange={(checked) => onToggle(rule, checked)}
          className="data-[state=checked]:bg-primary"
        />
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground/80"
          onClick={() => onEdit(rule)}
          title="Edit Rule"
        >
          <Edit2 size={14} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-rose-400"
          onClick={() => onDelete(rule)}
          title="Delete Rule"
        >
          <Trash2 size={14} />
        </Button>
      </div>
    </div>
  )
}

function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  loading,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: string
  loading?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-card border-border text-foreground max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {description}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="border-border text-foreground/80">
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={loading}
            className="bg-rose-600 hover:bg-rose-700"
          >
            {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Main Page ─────────────────────────────────────────────────────────────

export default function RulesPage() {
  const [rules, setRules] = useState<Rule[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<Rule | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Rule | null>(null)
  const [reapplyLoading, setReapplyLoading] = useState(false)

  // Category form state
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryType, setCategoryType] = useState<'expense' | 'investment' | 'income' | 'transfer'>('expense')
  const [categoryColor, setCategoryColor] = useState('#6366f1')
  const [categoryLoading, setCategoryLoading] = useState(false)

  // Category deletion state
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<Category | null>(null)
  const [categoryUsage, setCategoryUsage] = useState<{
    transactionCount: number
    ruleCount: number
    isProtected: boolean
  } | null>(null)
  const [loadingCategoryUsage, setLoadingCategoryUsage] = useState(false)
  const [categoryRemapTargetId, setCategoryRemapTargetId] = useState<string>('')
  const [reassignAction, setReassignAction] = useState<'remap' | 'uncategorize'>('remap')
  const [deletingCategory, setDeletingCategory] = useState(false)

  const PRESET_COLORS = [
    '#6366f1', // Indigo
    '#10b981', // Emerald
    '#f43f5e', // Rose
    '#f59e0b', // Amber
    '#0ea5e9', // Sky
    '#8b5cf6', // Violet
    '#ec4899', // Pink
    '#71717a', // Zinc
  ]


  // Form state
  const [formMatchField, setFormMatchField] = useState<string>('description')
  const [formMatchType, setFormMatchType] = useState<string>('contains')
  const [formMatchValue, setFormMatchValue] = useState('')
  const [formCategoryId, setFormCategoryId] = useState('')
  const [formPriority, setFormPriority] = useState(100)
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false)
  const [priorityPopoverOpen, setPriorityPopoverOpen] = useState(false)
  const [selectCreatedCategoryForRule, setSelectCreatedCategoryForRule] = useState(false)
  const [categorySearchQuery, setCategorySearchQuery] = useState('')
  const categorySearchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (categoryPickerOpen) {
      const id = requestAnimationFrame(() => {
        categorySearchInputRef.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    } else {
      setCategorySearchQuery('')
    }
  }, [categoryPickerOpen])

  const fetchData = useCallback(async () => {
    try {
      const [rulesData, categoriesData] = await Promise.all([
        apiClient.fetch<Rule[]>('/v1/rules'),
        apiClient.fetch<Category[]>('/v1/categories'),
      ])
      setRules(rulesData)
      setCategories(categoriesData)
    } catch (err) {
      console.error('Failed to fetch data:', err)
      toast.error('Failed to load rules')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Reset form when dialog opens
  useEffect(() => {
    if (dialogOpen) {
      if (editingRule) {
        setFormMatchField(editingRule.matchField)
        setFormMatchType(editingRule.matchType)
        setFormMatchValue(editingRule.matchValue)
        setFormCategoryId(editingRule.categoryId)
        setFormPriority(editingRule.priority)
      } else {
        setFormMatchField('description')
        setFormMatchType('contains')
        setFormMatchValue('')
        setFormPriority(100)
        // Only set default if not already set or categories just loaded
        if (categories.length > 0 && !formCategoryId) {
          setFormCategoryId(categories[0].id)
        }
      }
    }
  }, [dialogOpen, editingRule, categories.length])

  // Fetch preview when form changes
  useEffect(() => {
    if (!formMatchValue || !formCategoryId) {
      setPreview(null)
      return
    }

    const timer = setTimeout(async () => {
      setPreviewLoading(true)
      try {
        const result = await apiClient.fetch<PreviewResult>('/v1/rules/preview', {
          method: 'POST',
          body: JSON.stringify({
            matchField: formMatchField,
            matchType: formMatchType,
            matchValue: formMatchValue,
            categoryId: formCategoryId,
          }),
        })
        setPreview(result)
      } catch (err) {
        console.error('Preview error:', err)
        setPreview(null)
      } finally {
        setPreviewLoading(false)
      }
    }, 500)

    return () => clearTimeout(timer)
  }, [formMatchField, formMatchType, formMatchValue, formCategoryId])

  const userRules = rules.filter(r => r.source === 'user')
  const systemRules = rules.filter(r => r.source === 'system')

  const handleSelectChange = (value: string) => {
    setFormCategoryId(value)
  }

  const handleSave = () => {
    const data = {
      matchField: formMatchField,
      matchType: formMatchType,
      matchValue: formMatchValue,
      categoryId: formCategoryId,
      priority: formPriority,
    }

    if (editingRule) {
      apiClient.fetch(`/v1/rules/${editingRule.id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }).then(() => {
        toast.success('Rule updated')
        fetchData()
      }).catch(err => {
        console.error('Failed to update rule:', err)
        toast.error('Failed to update rule')
      })
    } else {
      apiClient.fetch('/v1/rules', {
        method: 'POST',
        body: JSON.stringify(data),
      }).then(() => {
        toast.success('Rule created')
        fetchData()
      }).catch(err => {
        console.error('Failed to create rule:', err)
        toast.error('Failed to create rule')
      })
    }
    setDialogOpen(false)
    setEditingRule(null)
  }

  const handleCreateCategory = async () => {
    if (!categoryName.trim()) return

    setCategoryLoading(true)
    try {
      const created = await apiClient.fetch<Category>('/v1/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: categoryName.trim(),
          type: categoryType,
          color: categoryColor,
          icon: null,
        }),
      })
      toast.success('Category created')
      setCategoryName('')
      setCategoryType('expense')
      setCategoryDialogOpen(false)
      if (selectCreatedCategoryForRule && created?.id) {
        setFormCategoryId(created.id)
        setSelectCreatedCategoryForRule(false)
      }
      await fetchData()
    } catch (err) {
      console.error('Failed to create category:', err)
      toast.error('Failed to create category')
    } finally {
      setCategoryLoading(false)
    }
  }

  const handleInitiateDeleteCategory = async (cat: Category) => {
    if (isProtectedCategory(cat)) return
    setDeleteCategoryTarget(cat)
    setCategoryUsage(null)
    setCategoryRemapTargetId('')
    setReassignAction('remap')
    setLoadingCategoryUsage(true)
    try {
      const res = await apiClient.fetch<{
        transactionCount: number
        ruleCount: number
        isProtected: boolean
      }>(`/v1/categories/${cat.id}/usage`)
      setCategoryUsage(res)
      const otherCats = categories.filter(c => c.id !== cat.id)
      if (otherCats.length > 0) {
        setCategoryRemapTargetId(otherCats[0].id)
      }
    } catch (err) {
      console.error('Failed to fetch category usage:', err)
      toast.error('Failed to check category usage')
    } finally {
      setLoadingCategoryUsage(false)
    }
  }

  const handleConfirmDeleteCategory = async () => {
    if (!deleteCategoryTarget) return
    setDeletingCategory(true)
    try {
      let moveToCategoryId: string | null | undefined = undefined
      if (categoryUsage && categoryUsage.transactionCount > 0) {
        moveToCategoryId = reassignAction === 'remap' ? categoryRemapTargetId : null
      }

      const res = await apiClient.fetch<{
        deletedCategoryId: string
        remappedToCategoryId: string | null
        remappedTransactionsCount: number
      }>(`/v1/categories/${deleteCategoryTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ moveToCategoryId }),
      })

      if (res.remappedTransactionsCount > 0) {
        toast.success(
          `Category deleted and ${res.remappedTransactionsCount} transaction${res.remappedTransactionsCount > 1 ? 's' : ''} remapped`
        )
      } else {
        toast.success('Category deleted')
      }

      setDeleteCategoryTarget(null)
      fetchData()
    } catch (err: any) {
      console.error('Failed to delete category:', err)
      toast.error(err?.message || 'Failed to delete category')
    } finally {
      setDeletingCategory(false)
    }
  }


  const handleDeleteRule = async () => {
    if (!deleteTarget) return
    try {
      await apiClient.fetch(`/v1/rules/${deleteTarget.id}`, {
        method: 'DELETE',
      })
      toast.success('Rule deleted')
      setDeleteTarget(null)
      fetchData()
    } catch (err) {
      console.error('Failed to delete rule:', err)
      toast.error('Failed to delete rule')
    }
  }

  const handleToggleRule = async (rule: Rule, active: boolean) => {
    try {
      await apiClient.fetch(`/v1/rules/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: active }),
      })
      fetchData()
    } catch (err) {
      console.error('Failed to toggle rule:', err)
      toast.error('Failed to update rule')
    }
  }

  const handleReapply = async () => {
    setReapplyLoading(true)
    try {
      const result = await apiClient.fetch<{ updatedCount: number }>('/v1/rules/reapply', {
        method: 'POST',
      })
      toast.success(`Updated ${result.updatedCount} transactions`)
    } catch (err) {
      console.error('Failed to reapply rules:', err)
      toast.error('Failed to reapply rules')
    } finally {
      setReapplyLoading(false)
    }
  }

  const openEditDialog = (rule: Rule) => {
    setEditingRule(rule)
    setDialogOpen(true)
  }

  const openCreateDialog = () => {
    setEditingRule(null)
    setDialogOpen(true)
  }

  const selectedCategory = categories.find(c => c.id === formCategoryId)

  const filteredFormCategories = categories.filter((cat) =>
    cat.name.toLowerCase().includes(categorySearchQuery.toLowerCase())
  )

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3">
        <div className="w-8 h-8 border-2 border-border border-t-primary rounded-full animate-spin" />
        <p className="text-sm text-muted-foreground">Loading rules...</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Rules</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Auto-categorize transactions based on patterns
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="border-border text-foreground/80 gap-2"
            onClick={handleReapply}
            disabled={reapplyLoading}
          >
            {reapplyLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            Re-apply Rules
          </Button>
          <Button className="bg-primary hover:bg-primary gap-2" onClick={openCreateDialog}>
            <Plus className="w-4 h-4" />
            New Rule
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="my-rules" className="w-full">
        <TabsList variant="line" className="mb-4">
          <TabsTrigger value="my-rules">
            My Rules ({userRules.length})
          </TabsTrigger>
          <TabsTrigger value="system-rules">
            System Rules ({systemRules.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="my-rules" className="mt-4 space-y-3">
          {userRules.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center border border-dashed border-border rounded-xl">
              <Sliders className="w-10 h-10 text-muted-foreground/70 mb-3" />
              <h3 className="text-foreground/80 font-medium mb-1">No custom rules yet</h3>
              <p className="text-sm text-muted-foreground max-w-sm mb-4">
                Create rules like &quot;description contains NETFLIX → Subscriptions&quot; to auto-categorize transactions
              </p>
              <Button className="bg-primary hover:bg-primary" onClick={openCreateDialog}>
                <Plus className="w-4 h-4 mr-2" />
                Create First Rule
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {userRules
                .sort((a, b) => a.priority - b.priority)
                .map(rule => (
                  <RuleRow
                    key={rule.id}
                    rule={rule}
                    onEdit={openEditDialog}
                    onDelete={setDeleteTarget}
                    onToggle={handleToggleRule}
                  />
                ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="system-rules" className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground mb-4">
            System rules are maintained by MoMoney. Create a My Rule with a lower priority number to override them.
          </p>
          <div className="space-y-2">
            {systemRules
              .sort((a, b) => a.priority - b.priority)
              .map(rule => (
                <RuleRow
                  key={rule.id}
                  rule={rule}
                  onEdit={() => { }}
                  onDelete={() => { }}
                  onToggle={() => { }}
                />
              ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Categories Section */}
      <div className="mt-8 pt-6 border-t border-border">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-foreground">Categories</h2>
          <Button
            variant="outline"
            size="sm"
            className="border-border text-foreground/80 gap-2 h-8"
            onClick={() => setCategoryDialogOpen(true)}
          >
            <Plus className="w-3 h-3" />
            New Category
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">

          {categories.map(cat => {
            const isProtected = isProtectedCategory(cat)
            return (
              <div
                key={cat.id}
                className={cn(
                  'inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm',
                  cat.isSystem
                    ? 'bg-muted text-foreground/80'
                    : 'bg-muted/60 text-foreground/80 border border-border'
                )}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: cat.color }}
                />
                {cat.name}
                {cat.type && cat.type !== 'expense' && (
                  <span className={cn(
                    "text-[10px] px-1.5 py-0.2 rounded font-medium uppercase tracking-wider",
                    getCategoryTypeBadgeClass(cat.type, false)
                  )}>
                    {cat.type}
                  </span>
                )}
                {isProtected ? (
                  <span title="Core system category (required for accounting & reports)">
                    <Lock className="w-3 h-3 text-muted-foreground/70" />
                  </span>
                ) : (
                  <button
                    onClick={() => handleInitiateDeleteCategory(cat)}
                    className="hover:text-rose-400 transition-colors ml-1"
                    title={cat.isSystem ? 'Delete system category' : 'Delete category'}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>


      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => {
        setDialogOpen(open)
        if (!open) {
          setEditingRule(null)
          setCategoryPickerOpen(false)
          setPriorityPopoverOpen(false)
        }
      }}>
        <DialogContent className="sm:max-w-[640px] max-h-[90vh] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-card border-border text-foreground p-6 gap-5">
          <DialogHeader className="pb-4 border-b border-border -mx-6 px-6 shrink-0">
            <DialogTitle className="font-serif text-xl font-semibold tracking-tight">
              {editingRule ? 'Edit Rule' : 'Create New Rule'}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-sm">
              Automatically categorize matching transactions as they arrive.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 min-h-0 min-w-0 overflow-y-auto space-y-5">
          {/* Rule Condition Card */}
          <div className="rounded-xl border border-border bg-surface-container-low/60 dark:bg-surface-container/40 p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* If Field */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground block">If Field</label>
                <div className="grid grid-cols-2 p-1 rounded-lg bg-surface-container-lowest/80 dark:bg-background/70 border border-border">
                  {(['description', 'amount'] as const).map((field) => {
                    const active = formMatchField === field
                    return (
                      <button
                        key={field}
                        type="button"
                        onClick={() => setFormMatchField(field)}
                        className={cn(
                          'h-8 rounded-md text-xs font-medium capitalize transition-all cursor-pointer',
                          active
                            ? 'bg-surface-container-high dark:bg-secondary text-foreground shadow-xs border border-border/60'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {field}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Condition */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground block">Condition</label>
                <div className="grid grid-cols-3 p-1 rounded-lg bg-surface-container-lowest/80 dark:bg-background/70 border border-border">
                  {(['contains', 'equals', 'regex'] as const).map((type) => {
                    const active = formMatchType === type
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setFormMatchType(type)}
                        className={cn(
                          'h-8 rounded-md text-xs font-medium capitalize transition-all cursor-pointer',
                          active
                            ? 'bg-surface-container-high dark:bg-secondary text-foreground shadow-xs border border-border/60'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {type}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Match Value */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground block">Match Value</label>
                <Input
                  value={formMatchValue}
                  onChange={(e) => setFormMatchValue(e.target.value)}
                  placeholder={formMatchType === 'regex' ? '.*NETFLIX.*' : 'NETFLIX'}
                  className="h-10 bg-surface-container-lowest/80 dark:bg-background/70 border-border font-mono text-sm"
                />
              </div>

              {/* Then Assign Category */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground block">Then Assign Category</label>
                <Popover open={categoryPickerOpen} onOpenChange={setCategoryPickerOpen}>
                  <PopoverTrigger
                    type="button"
                    className="w-full flex h-10 items-center justify-between rounded-md border border-border bg-surface-container-lowest/80 dark:bg-background/70 px-3 py-2 text-sm text-foreground/90 shadow-xs hover:bg-muted/60 focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                  >
                    {selectedCategory ? (
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: selectedCategory.color }}
                        />
                        <span className="truncate">{selectedCategory.name}</span>
                        {selectedCategory.type && selectedCategory.type !== 'expense' && (
                          <span className={cn(
                            "text-[9px] px-1 py-0.2 rounded font-medium uppercase ml-1",
                            getCategoryTypeBadgeClass(selectedCategory.type)
                          )}>
                            {selectedCategory.type === 'investment' ? 'Invest' : selectedCategory.type}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Select Category</span>
                    )}
                    <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 opacity-70 ml-2" />
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-(--anchor-width) min-w-[260px] p-2 bg-card border-border shadow-lg"
                    align="start"
                    side="bottom"
                    sideOffset={4}
                  >
                    <div className="relative mb-2">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                      <Input
                        ref={categorySearchInputRef}
                        placeholder="Search categories..."
                        value={categorySearchQuery}
                        onChange={(e) => setCategorySearchQuery(e.target.value)}
                        className="pl-8 h-8 bg-muted border-border text-xs text-foreground/90"
                      />
                    </div>
                    <div className="max-h-56 overflow-y-auto space-y-0.5">
                      {filteredFormCategories.map((cat) => {
                        const isSelected = cat.id === formCategoryId
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setFormCategoryId(cat.id)
                              setCategoryPickerOpen(false)
                            }}
                            className={cn(
                              "w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-colors text-left cursor-pointer",
                              isSelected
                                ? "bg-primary/10 text-primary font-medium"
                                : "hover:bg-muted text-foreground/90"
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: cat.color }}
                              />
                              <span className="truncate">{cat.name}</span>
                              {cat.type && cat.type !== 'expense' && (
                                <span className={cn(
                                  "text-[9px] px-1 py-0.2 rounded font-medium uppercase",
                                  getCategoryTypeBadgeClass(cat.type)
                                )}>
                                  {cat.type === 'investment' ? 'Invest' : cat.type}
                                </span>
                              )}
                            </div>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-primary shrink-0 ml-2" />
                            )}
                          </button>
                        )
                      })}
                      {filteredFormCategories.length === 0 && !categorySearchQuery.trim() && (
                        <p className="text-xs text-muted-foreground text-center py-4">
                          No categories found
                        </p>
                      )}
                    </div>
                    {categorySearchQuery.trim() &&
                      !categories.some(
                        (c) => c.name.trim().toLowerCase() === categorySearchQuery.trim().toLowerCase()
                      ) && (
                        <div className="pt-1.5 mt-1.5 border-t border-border">
                          <button
                            type="button"
                            onClick={() => {
                              setCategoryName(categorySearchQuery.trim())
                              setCategoryType('expense')
                              setSelectCreatedCategoryForRule(true)
                              setCategoryPickerOpen(false)
                              setCategoryDialogOpen(true)
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-primary hover:bg-primary/10 transition-colors text-left cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              Create &ldquo;{categorySearchQuery.trim()}&rdquo;
                            </span>
                          </button>
                        </div>
                      )}
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Priority Row */}
            <div className="pt-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ListFilter className="w-4 h-4 text-muted-foreground shrink-0" />
                <span>
                  Priority: <strong className="font-semibold text-foreground">{formPriority}</strong>{' '}
                  <span>(custom rules override system rules)</span>
                </span>
              </div>

              <Popover open={priorityPopoverOpen} onOpenChange={setPriorityPopoverOpen}>
                <PopoverTrigger
                  type="button"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface-container-lowest/80 dark:bg-background/70 text-xs font-medium text-foreground/90 hover:bg-muted/70 transition-colors cursor-pointer"
                >
                  <span>Adjust (1–100)</span>
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                </PopoverTrigger>
                <PopoverContent
                  className="w-60 p-3 bg-card border-border shadow-lg space-y-3"
                  align="end"
                  side="bottom"
                  sideOffset={4}
                >
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Rule Priority (1–999)</label>
                    <Input
                      type="number"
                      min={1}
                      max={999}
                      value={formPriority}
                      onChange={(e) => {
                        const parsed = parseInt(e.target.value, 10)
                        setFormPriority(Number.isNaN(parsed) ? 100 : Math.min(999, Math.max(1, parsed)))
                      }}
                      className="h-8 bg-muted border-border text-xs font-mono"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Lower number = higher priority.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[10, 25, 50, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setFormPriority(preset)
                          setPriorityPopoverOpen(false)
                        }}
                        className={cn(
                          'flex-1 h-7 rounded text-xs font-mono border transition-colors cursor-pointer',
                          formPriority === preset
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-muted/60 text-muted-foreground border-border hover:text-foreground'
                        )}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Matching Transactions Preview */}
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">Matching Transactions</span>
                {previewLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
              </div>
              {preview && !previewLoading && (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-surface-container border border-border text-muted-foreground">
                  {preview.count} {preview.count === 1 ? 'match' : 'matches'}
                </span>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface-container-low/60 dark:bg-surface-container/30 overflow-hidden min-w-0">
              {previewLoading ? (
                <div className="h-28 flex items-center justify-center">
                  <div className="w-5 h-5 border-2 border-border border-t-primary rounded-full animate-spin" />
                </div>
              ) : !formMatchValue.trim() ? (
                <div className="py-8 flex flex-col items-center justify-center text-center px-4">
                  <Search className="w-6 h-6 text-muted-foreground/50 mb-2" />
                  <p className="text-xs text-muted-foreground">
                    Enter a match value to preview matching transactions
                  </p>
                </div>
              ) : preview && preview.samples.length > 0 ? (
                <div className="max-h-52 overflow-y-auto divide-y divide-border min-w-0">
                  {preview.samples.slice(0, 5).map((txn) => (
                    <div
                      key={txn.id}
                      className="px-4 py-3 flex items-center justify-between gap-4 min-w-0"
                    >
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <p className="font-mono text-xs sm:text-sm text-foreground truncate">
                          {txn.description}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {formatPreviewDate(txn.date)}
                          {txn.accountName ? ` · ${txn.accountName}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-xs sm:text-sm tabular-nums text-foreground">
                          {txn.type === 'debit' ? '−' : '+'} ₹{Math.abs(parseFloat(txn.amount)).toLocaleString('en-IN')}
                        </span>
                        {selectedCategory && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container border border-border text-xs text-foreground/90">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: selectedCategory.color }}
                            />
                            <span className="truncate max-w-[110px]">{selectedCategory.name}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center px-4">
                  <p className="text-xs text-muted-foreground">
                    No existing transactions match this rule yet
                  </p>
                </div>
              )}
            </div>
          </div>
          </div>

          <DialogFooter className="-mx-6 -mb-6 px-6 py-4 border-t border-border shrink-0 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Applies to new &amp; uncategorized transactions
            </p>
            <div className="flex items-center gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => setDialogOpen(false)}
                className="border-border text-foreground/80"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={!formMatchValue.trim() || !formCategoryId}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {editingRule ? 'Save Changes' : 'Create Rule'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteRule}
        title="Delete Rule"
        description={`Are you sure you want to delete the rule "${deleteTarget?.matchValue}"? This cannot be undone.`}
      />

      {/* Category Dialog */}
      <Dialog
        open={categoryDialogOpen}
        onOpenChange={(open) => {
          setCategoryDialogOpen(open)
          if (!open) {
            setSelectCreatedCategoryForRule(false)
          }
        }}
      >
        <DialogContent className="sm:max-w-[520px] grid-cols-[minmax(0,1fr)] overflow-hidden bg-card border-border text-foreground p-6 gap-5">
          <DialogHeader className="pb-4 border-b border-border -mx-6 px-6">
            <DialogTitle className="font-serif text-xl font-semibold tracking-tight">
              New Category
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-sm">
              Create a custom category for your rules and transactions.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 min-w-0">
            {/* Category Name + Live Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <label className="text-xs font-medium text-muted-foreground">
                  Category Name
                </label>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-muted-foreground shrink-0">Preview:</span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container border border-border text-xs max-w-[220px]">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: categoryColor }}
                    />
                    <span className="text-foreground font-medium truncate">
                      {categoryName.trim() || 'Category Name'}
                    </span>
                    {categoryType !== 'expense' && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground font-medium uppercase tracking-wide shrink-0">
                        {categoryType}
                      </span>
                    )}
                  </span>
                </div>
              </div>
              <Input
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="e.g. Gifts, Mutual Funds, Salary"
                className="h-10 bg-surface-container-lowest/80 dark:bg-background/70 border-border text-sm"
              />
            </div>

            {/* Category Type 2x2 Cards */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Category Type</label>
                <Popover>
                  <PopoverTrigger
                    type="button"
                    className="inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-full focus:outline-none cursor-pointer"
                    aria-label="Category type information"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-80 p-3.5 bg-card border-border shadow-xl text-xs space-y-2.5 z-50"
                    side="right"
                    align="start"
                  >
                    <div className="font-semibold text-foreground border-b border-border pb-1.5 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-primary" />
                      <span>Why Category Type Matters</span>
                    </div>
                    <p className="text-muted-foreground leading-relaxed">
                      Category types determine how transactions are treated across spending analytics, invoice settlements, and net worth reports:
                    </p>
                    <div className="space-y-2 pt-0.5">
                      <div className="rounded p-1.5 bg-muted/40">
                        <span className="font-semibold text-foreground">Expense: </span>
                        <span className="text-muted-foreground">
                          Regular living costs (groceries, bills, dining). Included in monthly burn rate and expense splits.
                        </span>
                      </div>
                      <div className="rounded p-1.5 bg-emerald-500/10 border border-emerald-500/20">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">Investment: </span>
                        <span className="text-muted-foreground">
                          Wealth-building savings (SIPs, stocks, PPF). Tracked separately so investments don’t falsely inflate your living expenses or distort roommate/partner splits.
                        </span>
                      </div>
                      <div className="rounded p-1.5 bg-sky-500/10 border border-sky-500/20">
                        <span className="font-semibold text-sky-700 dark:text-sky-400">Income: </span>
                        <span className="text-muted-foreground">
                          Earnings and inflows (salary, freelancing, interest). Counted towards positive cash flow and savings rate.
                        </span>
                      </div>
                      <div className="rounded p-1.5 bg-purple-500/10 border border-purple-500/20">
                        <span className="font-semibold text-purple-700 dark:text-purple-400">Transfer: </span>
                        <span className="text-muted-foreground">
                          Internal money movement between your own accounts or CC bill payments. Excluded from expense totals to avoid double-counting.
                        </span>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      value: 'expense',
                      title: 'Expense',
                      description: 'Counts toward monthly spending',
                    },
                    {
                      value: 'investment',
                      title: 'Investment / Savings',
                      description: 'Tracked as wealth, not spending',
                    },
                    {
                      value: 'income',
                      title: 'Income',
                      description: 'Counts toward earnings & inflows',
                    },
                    {
                      value: 'transfer',
                      title: 'Transfer',
                      description: 'Internal move, neutral to totals',
                    },
                  ] as const
                ).map((option) => {
                  const selected = categoryType === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setCategoryType(option.value)}
                      className={cn(
                        'relative rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                        selected
                          ? 'border-primary/80 bg-surface-container-high/50 dark:bg-surface-container-high/40 shadow-xs'
                          : 'border-border bg-surface-container-low/50 dark:bg-surface-container/30 hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {option.title}
                        </span>
                        {selected && (
                          <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 mt-0.5">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {option.description}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Badge Color */}
            <div className="space-y-2.5">
              <label className="text-xs font-medium text-muted-foreground block">
                Badge Color
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {PRESET_COLORS.map((color) => {
                  const selected = categoryColor === color
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setCategoryColor(color)}
                      aria-label={`Select color ${color}`}
                      className={cn(
                        'w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer',
                        selected
                          ? 'ring-2 ring-primary ring-offset-2 ring-offset-card scale-105'
                          : 'hover:scale-105 opacity-90 hover:opacity-100'
                      )}
                      style={{ backgroundColor: color }}
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="-mx-6 -mb-6 px-6 py-4 border-t border-border flex flex-row items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setCategoryDialogOpen(false)}
              className="border-border text-foreground/80"
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreateCategory}
              disabled={!categoryName.trim() || categoryLoading}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {categoryLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Create Category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Category Deletion / Remapping Dialog */}
      <Dialog
        open={!!deleteCategoryTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteCategoryTarget(null)
            setCategoryUsage(null)
          }
        }}
      >
        <DialogContent className="max-w-md bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-400" />
              Delete Category
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {deleteCategoryTarget && (
                <span>
                  Deleting <strong className="text-foreground">{deleteCategoryTarget.name}</strong>
                  {deleteCategoryTarget.isSystem && (
                    <span className="ml-1.5 text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">
                      system
                    </span>
                  )}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          {loadingCategoryUsage ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span>Checking assigned transactions and rules...</span>
            </div>
          ) : categoryUsage && categoryUsage.transactionCount > 0 ? (
            <div className="space-y-4 py-2">
              <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-sm space-y-1">
                <p className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <span>⚠️</span> {categoryUsage.transactionCount} Transaction{categoryUsage.transactionCount > 1 ? 's' : ''} Affected
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  There are currently {categoryUsage.transactionCount} transaction{categoryUsage.transactionCount > 1 ? 's' : ''} categorized under &quot;{deleteCategoryTarget?.name}&quot;. Choose how you would like to handle them:
                </p>
              </div>

              <div className="space-y-3 pt-1">
                {/* Option 1: Remap */}
                <label className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/40 cursor-pointer hover:bg-muted/70 transition-colors">
                  <input
                    type="radio"
                    name="categoryAction"
                    checked={reassignAction === 'remap'}
                    onChange={() => setReassignAction('remap')}
                    className="mt-1"
                  />
                  <div className="flex-1 space-y-2">
                    <div>
                      <div className="text-sm font-medium text-foreground">Reassign to another category</div>
                      <div className="text-xs text-muted-foreground">Map all existing transactions to a different category</div>
                    </div>
                    {reassignAction === 'remap' && (
                      <Select
                        value={categoryRemapTargetId}
                        onValueChange={(val) => setCategoryRemapTargetId(val || '')}
                      >
                        <SelectTrigger className="w-full bg-background border-border">
                          <SelectValue placeholder="Select target category" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {categories
                            .filter(c => c.id !== deleteCategoryTarget?.id)
                            .map(cat => (
                              <SelectItem key={cat.id} value={cat.id} label={cat.name}>
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                    style={{ backgroundColor: cat.color }}
                                  />
                                  <span>{cat.name}</span>
                                  {cat.type && cat.type !== 'expense' && (
                                    <span className="text-[10px] px-1 py-0.2 rounded font-mono text-muted-foreground uppercase">
                                      {cat.type}
                                    </span>
                                  )}
                                </div>
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </label>

                {/* Option 2: Uncategorized */}
                <label className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/40 cursor-pointer hover:bg-muted/70 transition-colors">
                  <input
                    type="radio"
                    name="categoryAction"
                    checked={reassignAction === 'uncategorize'}
                    onChange={() => setReassignAction('uncategorize')}
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-medium text-foreground">Move to Uncategorized</div>
                    <div className="text-xs text-muted-foreground">Reset these transactions to Uncategorized status</div>
                  </div>
                </label>
              </div>

              {categoryUsage.ruleCount > 0 && (
                <p className="text-xs text-muted-foreground italic">
                  Note: {categoryUsage.ruleCount} categorization rule{categoryUsage.ruleCount > 1 ? 's' : ''} pointing to this category will also be updated.
                </p>
              )}
            </div>
          ) : (
            <div className="py-4 text-sm text-muted-foreground">
              Are you sure you want to delete <strong className="text-foreground">{deleteCategoryTarget?.name}</strong>?
              {categoryUsage && categoryUsage.transactionCount === 0 && (
                <span className="block mt-1 text-xs text-muted-foreground">
                  This category has no assigned transactions.
                </span>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setDeleteCategoryTarget(null)}
              disabled={deletingCategory}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDeleteCategory}
              disabled={
                Boolean(
                  deletingCategory ||
                  loadingCategoryUsage ||
                  (categoryUsage && categoryUsage.transactionCount > 0 && reassignAction === 'remap' && !categoryRemapTargetId)
                )
              }
            >
              {deletingCategory ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : categoryUsage && categoryUsage.transactionCount > 0 ? (
                'Reassign & Delete'
              ) : (
                'Delete Category'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

