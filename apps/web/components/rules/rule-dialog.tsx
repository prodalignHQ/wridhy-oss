'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, Eye, ListFilter, Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle
} from '@/components/ui/dialog'
import {
  Popover, PopoverContent, PopoverTrigger
} from '@/components/ui/popover'
import { CategoryPicker, type PickerCategory } from '@/components/transactions/category-picker'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'

export function getCategoryTypeBadgeClass(type: PickerCategory['type'], withBorder = true): string {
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

export interface EditableRule {
  id: string
  matchField: 'merchant' | 'description' | 'amount'
  matchType: 'contains' | 'equals' | 'regex' | 'gt' | 'lt'
  matchValue: string
  categoryId: string
  priority: number
}

export interface RuleDraft {
  matchValue: string
  categoryId: string
}

interface RuleDialogProps {
  open: boolean
  onClose: () => void
  /** Rule being edited. Omit to create a new one. */
  editingRule?: EditableRule | null
  /** Pre-filled values for a new rule. */
  draft?: RuleDraft | null
  onSaved?: () => void
  onCategoryCreated?: () => void
}

export function RuleDialog({
  open,
  onClose,
  editingRule = null,
  draft = null,
  onSaved,
  onCategoryCreated,
}: RuleDialogProps) {
  const [categories, setCategories] = useState<PickerCategory[]>([])
  const [formMatchField, setFormMatchField] = useState<string>('description')
  const [formMatchType, setFormMatchType] = useState<string>('contains')
  const [formMatchValue, setFormMatchValue] = useState('')
  const [formCategoryId, setFormCategoryId] = useState('')
  // Default rules start above the range offered for a household's own rules
  const maxPriority = editingRule && editingRule.priority > 999 ? 9999 : 999
  const [formPriority, setFormPriority] = useState(100)
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [priorityPopoverOpen, setPriorityPopoverOpen] = useState(false)

  // Load categories and reset the form when the dialog opens
  useEffect(() => {
    if (!open) return
    apiClient.fetch<PickerCategory[]>('/v1/categories').then(setCategories).catch((err) => {
      console.error('Failed to load categories:', err)
      toast.error('Failed to load categories')
    })
  }, [open])

  useEffect(() => {
    if (open) {
      if (editingRule) {
        setFormMatchField(editingRule.matchField)
        setFormMatchType(editingRule.matchType)
        setFormMatchValue(editingRule.matchValue)
        setFormCategoryId(editingRule.categoryId)
        setFormPriority(editingRule.priority)
      } else {
        setFormMatchField('description')
        setFormMatchType('contains')
        setFormMatchValue(draft?.matchValue ?? '')
        setFormPriority(100)
        // Only set default if not already set or categories just loaded
        if (draft) {
          setFormCategoryId(draft.categoryId)
        } else if (categories.length > 0 && !formCategoryId) {
          setFormCategoryId(categories[0].id)
        }
      }
    }
  }, [open, editingRule, draft, categories.length])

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

  const close = () => {
    setPriorityPopoverOpen(false)
    onClose()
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
        onSaved?.()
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
        onSaved?.()
      }).catch(err => {
        console.error('Failed to create rule:', err)
        toast.error('Failed to create rule')
      })
    }
    close()
  }

  const selectedCategory = categories.find(c => c.id === formCategoryId)

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (!next) close()
    }}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-card border-border text-foreground p-6 gap-5">
        <DialogHeader className="pb-4 border-b border-border -mx-6 px-6 shrink-0">
          <DialogTitle>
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
              <CategoryPicker
                categoryId={formCategoryId || null}
                category={selectedCategory ?? null}
                categories={categories}
                allowUncategorized={false}
                popoverClassName="w-(--anchor-width) min-w-[280px] shadow-lg"
                triggerClassName="w-full flex h-10 items-center justify-between rounded-md border border-border bg-surface-container-lowest/80 dark:bg-background/70 px-3 py-2 text-sm text-foreground/90 shadow-xs hover:bg-muted/60 focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                trigger={
                  <>
                    {selectedCategory ? (
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: selectedCategory.color }}
                        />
                        <span className="truncate">{selectedCategory.name}</span>
                        {selectedCategory.type && selectedCategory.type !== 'expense' && (
                          <span
                            className={cn(
                              'text-2xs px-1 py-0.2 rounded font-medium uppercase ml-1',
                              getCategoryTypeBadgeClass(selectedCategory.type)
                            )}
                          >
                            {selectedCategory.type === 'investment' ? 'Invest' : selectedCategory.type}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Select Category</span>
                    )}
                    <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 opacity-70 ml-2" />
                  </>
                }
                onUpdate={(categoryId) => {
                  if (categoryId) setFormCategoryId(categoryId)
                }}
                onCategoryCreated={(created: PickerCategory) => {
                  setCategories((prev) => {
                    if (prev.some((c) => c.id === created.id)) return prev
                    return [...prev, { ...created, isSystem: Boolean(created.isSystem) }]
                  })
                  onCategoryCreated?.()
                }}
              />
            </div>
          </div>

          {/* Priority Row */}
          <div className="pt-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ListFilter className="w-4 h-4 text-muted-foreground shrink-0" />
              <span>
                Priority: <strong className="font-semibold text-foreground">{formPriority}</strong>{' '}
                <span>(your rules run before default rules)</span>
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
                  <label className="text-xs font-medium text-foreground">Rule Priority (1–{maxPriority})</label>
                  <Input
                    type="number"
                    min={1}
                    max={maxPriority}
                    value={formPriority}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10)
                      setFormPriority(Number.isNaN(parsed) ? 100 : Math.min(maxPriority, Math.max(1, parsed)))
                    }}
                    className="h-8 bg-muted border-border text-xs font-mono"
                  />
                  <p className="text-2xs text-muted-foreground">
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
              onClick={close}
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
  )
}
