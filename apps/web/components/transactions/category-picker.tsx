'use client'

import { useEffect, useState, useRef } from 'react'
import { Plus, Loader2, ArrowLeft, Check } from 'lucide-react'
import { toast } from 'sonner'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { CategoryBadge } from '@/components/ui/custom/CategoryBadge'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'

export interface PickerCategory {
  id: string
  name: string
  color: string
  icon: string | null
  type?: 'expense' | 'investment' | 'income' | 'transfer'
  isSystem?: boolean
}

const CATEGORY_COLORS = [
  '#2E7D55',
  '#4A6DB0',
  '#B4503A',
  '#00919C',
  '#B9801F',
  '#94589A',
  '#7A8450',
  '#6E786C',
]

const CATEGORY_TYPES: Array<{ value: 'expense' | 'investment' | 'income' | 'transfer'; label: string }> = [
  { value: 'expense', label: 'Expense' },
  { value: 'investment', label: 'Invest' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
]

interface CategoryPickerProps {
  categoryId: string | null
  category: { id: string | null; name: string; color?: string | null; type?: string | null } | null
  categories?: PickerCategory[]
  onUpdate: (categoryId: string | null) => Promise<void> | void
  onCategoryCreated?: (category: PickerCategory) => void
  allowUncategorized?: boolean
  topOption?: {
    label: string
    selected: boolean
    onSelect: () => void
  }
  allowCreate?: boolean
  trigger?: React.ReactNode
  triggerClassName?: string
  popoverClassName?: string
  align?: 'start' | 'center' | 'end'
  showCheckmark?: boolean
}

export function CategoryPicker({
  categoryId,
  category,
  categories: providedCategories,
  onUpdate,
  onCategoryCreated,
  allowUncategorized = true,
  topOption,
  allowCreate = true,
  trigger,
  triggerClassName,
  popoverClassName,
  align = 'start',
  showCheckmark = true,
}: CategoryPickerProps) {
  const [open, setOpen] = useState(false)
  const [fetchedCategories, setFetchedCategories] = useState<PickerCategory[]>([])
  const [search, setSearch] = useState('')
  const [typeTab, setTypeTab] = useState<'all' | 'expense' | 'investment' | 'income' | 'transfer'>('all')

  // Inline create state
  const [isCreating, setIsCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'expense' | 'investment' | 'income' | 'transfer'>('expense')
  const [newColor, setNewColor] = useState('#2E7D55')
  const [creating, setCreating] = useState(false)

  const categories = providedCategories ?? fetchedCategories

  useEffect(() => {
    if (open) {
      if (!providedCategories) {
        apiClient.fetch<PickerCategory[]>('/v1/categories').then(setFetchedCategories).catch(console.error)
      }
    } else {
      setIsCreating(false)
      setSearch('')
    }
  }, [open, providedCategories])

  const filtered = categories.filter((item) => {
    const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase())
    const itemType = item.type ?? 'expense'
    const matchesType = typeTab === 'all' || itemType === typeTab
    return matchesSearch && matchesType
  })

  const trimmedSearch = search.trim()
  const hasExactMatch =
    trimmedSearch.length > 0 &&
    categories.some((c) => c.name.trim().toLowerCase() === trimmedSearch.toLowerCase())

  const handleSelect = async (selected: PickerCategory | null) => {
    setOpen(false)
    await onUpdate(selected?.id ?? null)
  }

  const openCreateForm = (initialName = '') => {
    setNewName(initialName)
    setNewType(typeTab !== 'all' ? typeTab : 'expense')
    setNewColor(CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length] ?? '#2E7D55')
    setIsCreating(true)
  }

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = newName.trim()
    if (!name || creating) return

    setCreating(true)
    try {
      const created = await apiClient.fetch<PickerCategory>('/v1/categories', {
        method: 'POST',
        body: JSON.stringify({
          name,
          type: newType,
          color: newColor,
          icon: null,
        }),
      })
      setFetchedCategories((prev) => [...prev, created])
      onCategoryCreated?.(created)
      toast.success(`Category "${created.name}" created`)
      setOpen(false)
      setIsCreating(false)
      setNewName('')
      setSearch('')
      await onUpdate(created.id)
    } catch (err) {
      console.error('Failed to create category:', err)
      toast.error('Failed to create category')
    } finally {
      setCreating(false)
    }
  }

  const inputRef = useRef<HTMLInputElement>(null)
  const createInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => {
        if (isCreating) {
          createInputRef.current?.focus({ preventScroll: true })
        } else {
          inputRef.current?.focus({ preventScroll: true })
        }
      })
      return () => cancelAnimationFrame(id)
    }
  }, [open, isCreating])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        className={cn(
          'cursor-pointer transition-opacity text-left',
          !trigger && 'hover:opacity-85',
          triggerClassName
        )}
      >
        {trigger ? (
          trigger
        ) : category ? (
          <div className="flex items-center gap-1.5">
            <CategoryBadge name={category.name} color={category.color ?? '#2E7D55'} />
            {category.type && category.type !== 'expense' && (
              <span
                className={cn(
                  'text-2xs px-1 py-0.2 rounded font-medium uppercase',
                  category.type === 'investment'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    : category.type === 'income'
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30'
                      : 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30'
                )}
              >
                {category.type === 'investment' ? 'Invest' : category.type}
              </span>
            )}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted/70 text-muted-foreground border border-border/80 hover:text-foreground transition-colors">
            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60 flex-shrink-0" />
            Uncategorized
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent className={cn('w-72 p-2.5 bg-card border-border', popoverClassName)} align={align}>
        {isCreating ? (
          <form onSubmit={(e) => void handleCreateCategory(e)} className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <button aria-label="Back to categories"
                type="button"
                onClick={() => setIsCreating(false)}
                className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title="Back to categories"
              >
                <ArrowLeft size={14} />
              </button>
              <span className="text-xs font-semibold text-foreground">New Category</span>
            </div>

            <Input
              ref={createInputRef}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Category name"
              className="h-8 bg-muted border-border text-sm text-foreground"
              disabled={creating}
            />

            <div className="grid grid-cols-4 gap-1 p-1 bg-muted/70 rounded-lg text-2xs border border-border/50">
              {CATEGORY_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setNewType(t.value)}
                  className={cn(
                    'py-1.5 px-1 rounded-md transition-colors text-center font-medium cursor-pointer',
                    newType === t.value
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-background/50'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              {CATEGORY_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  className={cn(
                    'w-5 h-5 rounded-full transition-transform cursor-pointer',
                    newColor === color ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card scale-110' : 'hover:scale-105'
                  )}
                  style={{ backgroundColor: color }}
                  aria-label={`Select color ${color}`}
                />
              ))}
            </div>

            <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border/60">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsCreating(false)}
                disabled={creating}
                className="h-7 px-2 text-xs text-muted-foreground"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!newName.trim() || creating}
                className="h-7 px-2.5 text-xs bg-primary text-primary-foreground"
              >
                {creating ? <Loader2 size={12} className="animate-spin mr-1" /> : null}
                Create & Assign
              </Button>
            </div>
          </form>
        ) : (
          <>
            <Input
              ref={inputRef}
              placeholder="Search or create category…"
              className="mb-2 h-8 bg-muted border-border text-sm text-foreground/90"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {/* Type Filter Tabs */}
            <div className="flex items-center gap-1 mb-2 p-0.5 bg-muted/60 rounded-md text-2xs">
              <button
                type="button"
                onClick={() => setTypeTab('all')}
                className={cn(
                  'flex-1 py-1 px-1 rounded transition-colors text-center font-medium cursor-pointer',
                  typeTab === 'all' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setTypeTab('expense')}
                className={cn(
                  'flex-1 py-1 px-1 rounded transition-colors text-center font-medium cursor-pointer',
                  typeTab === 'expense' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Expenses
              </button>
              <button
                type="button"
                onClick={() => setTypeTab('investment')}
                className={cn(
                  'flex-1 py-1 px-1 rounded transition-colors text-center font-medium cursor-pointer',
                  typeTab === 'investment' ? 'bg-background text-emerald-600 dark:text-emerald-300 shadow-xs' : 'text-muted-foreground hover:text-emerald-700 dark:hover:text-emerald-400'
                )}
              >
                Investments
              </button>
              <button
                type="button"
                onClick={() => setTypeTab('income')}
                className={cn(
                  'flex-1 py-1 px-1 rounded transition-colors text-center font-medium cursor-pointer',
                  typeTab === 'income' ? 'bg-background text-sky-600 dark:text-sky-300 shadow-xs' : 'text-muted-foreground hover:text-sky-700 dark:hover:text-sky-400'
                )}
              >
                Income
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto space-y-0.5">
              {topOption && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    topOption.onSelect()
                  }}
                  className={cn(
                    'w-full text-left flex items-center justify-between px-2 py-1.5 text-xs rounded transition-colors cursor-pointer',
                    topOption.selected
                      ? 'bg-muted text-foreground font-medium'
                      : 'text-foreground/80 hover:bg-muted'
                  )}
                >
                  <span>{topOption.label}</span>
                  {showCheckmark && topOption.selected && (
                    <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                  )}
                </button>
              )}
              {allowUncategorized && (
                <button
                  type="button"
                  onClick={() => void handleSelect(null)}
                  className={cn(
                    'w-full text-left flex items-center justify-between px-2 py-1.5 text-xs rounded transition-colors cursor-pointer',
                    !topOption?.selected && categoryId === null
                      ? 'bg-muted text-foreground font-medium'
                      : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  <span>— Uncategorized</span>
                  {showCheckmark && !topOption?.selected && categoryId === null && (
                    <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                  )}
                </button>
              )}
              {filtered.map((item) => {
                const isSelected = !topOption?.selected && categoryId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleSelect(item)}
                    className={cn(
                      'w-full text-left flex items-center justify-between px-2 py-1.5 text-xs rounded transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-muted text-foreground font-medium'
                        : 'text-foreground/80 hover:bg-muted'
                    )}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.type && item.type !== 'expense' && (
                        <span
                          className={cn(
                            'text-2xs px-1 py-0.2 rounded font-medium uppercase',
                            item.type === 'investment'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : item.type === 'income'
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                          )}
                        >
                          {item.type}
                        </span>
                      )}
                      {showCheckmark && isSelected && (
                        <Check className="w-3.5 h-3.5 text-primary" />
                      )}
                    </div>
                  </button>
                )
              })}
              {filtered.length === 0 && !trimmedSearch && (
                <p className="text-xs text-muted-foreground px-2 py-2">No categories found</p>
              )}
            </div>

            {allowCreate && (
              <div className="mt-1.5 pt-1.5 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => openCreateForm(hasExactMatch ? '' : trimmedSearch)}
                  className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-primary hover:bg-muted rounded transition-colors cursor-pointer"
                >
                  <Plus size={13} />
                  {trimmedSearch && !hasExactMatch ? (
                    <span className="truncate">Create &ldquo;{trimmedSearch}&rdquo;</span>
                  ) : (
                    <span>New category</span>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
