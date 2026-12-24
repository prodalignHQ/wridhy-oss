'use client'

import { MaskAmounts } from '@/components/privacy/MaskAmounts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { OwnerAvatars } from '@/components/ui/custom/OwnerAvatars'
import { cn } from '@/lib/utils'

export interface OwnerPickerOwner {
  id: string
  name: string
  color: string
}

interface OwnerPickerProps {
  transactionOwners: Array<{ ownerId: string | null; name: string; color?: string | null }>
  owners: OwnerPickerOwner[]
  amount?: string | number
  disabled?: boolean
  trigger?: React.ReactNode
  align?: 'start' | 'center' | 'end'
  onUpdate: (ownerIds: string[]) => Promise<void>
}

const COLOR_MAP: Record<string, { bg: string; text: string }> = {
  indigo: { bg: 'bg-indigo-600', text: 'text-indigo-50' },
  emerald: { bg: 'bg-emerald-600', text: 'text-emerald-50' },
  rose: { bg: 'bg-rose-600', text: 'text-rose-50' },
  amber: { bg: 'bg-amber-600', text: 'text-amber-50' },
  sky: { bg: 'bg-sky-600', text: 'text-sky-50' },
  violet: { bg: 'bg-violet-600', text: 'text-violet-50' },
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function formatINR(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value)
}

export function OwnerPicker({
  transactionOwners,
  owners,
  amount,
  disabled = false,
  trigger,
  align = 'start',
  onUpdate,
}: OwnerPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [activeIndex, setActiveIndex] = useState(0)
  const [isSaving, setIsSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const currentOwnerIds = useMemo(
    () => transactionOwners.map((o) => o.ownerId).filter((id): id is string => Boolean(id)),
    [transactionOwners]
  )

  const hasChanges = useMemo(() => {
    if (selectedIds.size !== currentOwnerIds.length) return true
    return currentOwnerIds.some((id) => !selectedIds.has(id))
  }, [selectedIds, currentOwnerIds])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return owners
    return owners.filter((owner) => owner.name.toLowerCase().includes(query))
  }, [owners, search])

  useEffect(() => {
    if (open) {
      setSearch('')
      setSelectedIds(new Set(currentOwnerIds))
      setActiveIndex(0)
      const id = requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    }
  }, [open, currentOwnerIds])

  useEffect(() => {
    setActiveIndex(0)
  }, [search])

  const avatarOwners = transactionOwners.map((owner) => ({
    name: owner.name,
    color: owner.color ?? 'indigo',
  }))

  if (disabled) {
    return (
      <div className="cursor-default">
        {trigger ?? <OwnerAvatars owners={avatarOwners} />}
      </div>
    )
  }

  const toggleOwner = (ownerId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(ownerId)) {
        if (next.size <= 1) return prev
        next.delete(ownerId)
      } else {
        next.add(ownerId)
      }
      return next
    })
  }

  const handleSave = async () => {
    if (isSaving || selectedIds.size === 0) return
    if (!hasChanges) {
      setOpen(false)
      return
    }
    setIsSaving(true)
    try {
      setOpen(false)
      await onUpdate(Array.from(selectedIds))
    } finally {
      setIsSaving(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((prev) =>
        filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
      )
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if ((e.metaKey || e.ctrlKey) && hasChanges) {
        void handleSave()
      } else if (filtered[activeIndex]) {
        toggleOwner(filtered[activeIndex].id)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  const parsedAmount = amount !== undefined ? Math.abs(parseFloat(String(amount))) : 0
  const showSplitSummary = selectedIds.size > 1 && !Number.isNaN(parsedAmount) && parsedAmount > 0

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        className="rounded-lg transition-colors cursor-pointer hover:bg-muted/60 text-left"
      >
        {trigger ?? <OwnerAvatars owners={avatarOwners} />}
      </PopoverTrigger>
      <PopoverContent className="w-64 p-1.5 bg-card border-border gap-1.5" align={align}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search members…"
            className="h-8 w-full rounded-md border border-border bg-muted/60 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/40"
          />
        </div>

        <div className="max-h-56 overflow-y-auto space-y-0.5 py-0.5">
          {filtered.length === 0 ? (
            <div className="px-2 py-4 text-center text-xs text-muted-foreground">
              No members found
            </div>
          ) : (
            filtered.map((owner, index) => {
              const isSelected = selectedIds.has(owner.id)
              const isHighlighted = index === activeIndex
              const colors = COLOR_MAP[owner.color] ?? COLOR_MAP.indigo!

              return (
                <button
                  key={owner.id}
                  type="button"
                  disabled={isSaving}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => toggleOwner(owner.id)}
                  className={cn(
                    'w-full flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors cursor-pointer',
                    isHighlighted ? 'bg-muted' : 'hover:bg-muted/70'
                  )}
                >
                  <div
                    className={cn(
                      'w-6 h-6 rounded-full flex items-center justify-center text-2xs font-semibold shrink-0',
                      colors.bg,
                      colors.text
                    )}
                  >
                    {getInitials(owner.name)}
                  </div>
                  <span
                    className={cn(
                      'flex-1 truncate text-xs',
                      isSelected ? 'font-medium text-foreground' : 'text-foreground/85'
                    )}
                  >
                    {owner.name}
                  </span>
                  <div
                    className={cn(
                      'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                      isSelected
                        ? 'bg-primary border-primary text-primary-foreground'
                        : 'border-border/80'
                    )}
                  >
                    {isSelected && <Check className="size-3 stroke-[2.5]" />}
                  </div>
                </button>
              )
            })
          )}
        </div>

        {(hasChanges || showSplitSummary) && (
          <div className="border-t border-border pt-1.5 flex items-center justify-between gap-2 px-1">
            <span className="text-2xs text-muted-foreground truncate">
              {showSplitSummary
                ? <MaskAmounts text={`Split ${selectedIds.size} ways · ${formatINR(parsedAmount / selectedIds.size)}`} />
                : `${selectedIds.size} selected`}
            </span>
            <Button
              type="button"
              size="sm"
              disabled={isSaving || selectedIds.size === 0 || !hasChanges}
              onClick={() => void handleSave()}
              className="h-6 px-2.5 text-xs"
            >
              {isSaving ? 'Saving…' : 'Apply'}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
