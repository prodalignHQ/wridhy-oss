'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { Check, GitCompareArrows, ArrowRight, Users } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { formatINR } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Snapshot, AggregatedSnapshotGroup, SnapshotOwner } from '@/lib/networth-compare'

const AVATAR_COLOR_MAP: Record<string, string> = {
  indigo: 'bg-primary',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
}

interface CompareSnapshotsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isSingleOwner: boolean
  snapshots: Snapshot[]
  aggregatedGroups: AggregatedSnapshotGroup[]
  owners: SnapshotOwner[]
  selectedOwnerIds: string[]
  isAllSelected: boolean
}

const MAX_COMPARE = 3
const MIN_COMPARE = 2

export function CompareSnapshotsDialog({
  open,
  onOpenChange,
  isSingleOwner,
  snapshots,
  aggregatedGroups,
  owners,
  selectedOwnerIds,
  isAllSelected,
}: CompareSnapshotsDialogProps) {
  const router = useRouter()
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])

  // Reset selection when dialog opens
  useEffect(() => {
    if (open) {
      setSelectedKeys([])
    }
  }, [open])

  const singleSnapshotsDesc = [...snapshots].reverse()

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key)
      }
      if (prev.length >= MAX_COMPARE) {
        return prev
      }
      return [...prev, key]
    })
  }

  const handleNext = () => {
    if (selectedKeys.length < MIN_COMPARE) return

    const params = new URLSearchParams()
    if (isSingleOwner) {
      params.set('mode', 'single')
      params.set('ids', selectedKeys.join(','))
      if (selectedOwnerIds.length === 1 && selectedOwnerIds[0]) {
        params.set('ownerIds', selectedOwnerIds[0])
      }
    } else {
      params.set('mode', 'aggregated')
      params.set('dates', selectedKeys.join(','))
      if (!isAllSelected && selectedOwnerIds.length > 0) {
        params.set('ownerIds', selectedOwnerIds.join(','))
      }
    }

    onOpenChange(false)
    router.push(`/networth/compare?${params.toString()}`)
  }

  const atLimit = selectedKeys.length >= MAX_COMPARE
  const canProceed = selectedKeys.length >= MIN_COMPARE

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl bg-card border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <GitCompareArrows size={18} className="text-primary" />
            Compare Snapshot History
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {isSingleOwner
              ? 'Select 2 or 3 snapshots to compare side by side and see what went up or down.'
              : 'Select 2 or 3 snapshot periods to compare side by side in aggregated view.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between text-xs px-1">
          <div className="flex items-center gap-2">
            <span className="font-medium text-foreground">
              {selectedKeys.length} of {MAX_COMPARE} selected
            </span>
            {!isSingleOwner && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 text-[11px] font-medium">
                <Users size={11} />
                {isAllSelected ? 'All Members' : `${selectedOwnerIds.length} Members`}
              </span>
            )}
          </div>
          {selectedKeys.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedKeys([])}
              className="text-muted-foreground hover:text-foreground underline underline-offset-2 cursor-pointer"
            >
              Clear selection
            </button>
          )}
        </div>

        <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
          {isSingleOwner ? (
            singleSnapshotsDesc.map((snap) => {
              const isSelected = selectedKeys.includes(snap.id)
              const isDisabled = !isSelected && atLimit
              const nwVal = parseFloat(snap.netWorth || '0')

              return (
                <button
                  key={snap.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => toggleKey(snap.id)}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-all',
                    isSelected
                      ? 'border-primary bg-primary/10'
                      : isDisabled
                        ? 'border-border/40 bg-muted/20 opacity-50 cursor-not-allowed'
                        : 'border-border/60 bg-muted/20 hover:bg-muted/40 hover:border-border cursor-pointer'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                        isSelected
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'border-muted-foreground/40 bg-background'
                      )}
                    >
                      {isSelected && <Check size={11} strokeWidth={3} />}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-foreground">
                        {format(new Date(snap.snapshotDate), 'dd MMM yyyy')}
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono tabular-nums">
                        Assets {formatINR(parseFloat(snap.totalAssets || '0'))} · Liabilities{' '}
                        {formatINR(parseFloat(snap.totalLiabilities || '0'))}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Net Worth
                    </div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-foreground">
                      {nwVal >= 0 ? '' : '−'}
                      {formatINR(Math.abs(nwVal))}
                    </div>
                  </div>
                </button>
              )
            })
          ) : (
            aggregatedGroups.map((group) => {
              const isSelected = selectedKeys.includes(group.dateKey)
              const isDisabled = !isSelected && atLimit
              const nwVal = group.netWorth

              return (
                <button
                  key={group.dateKey}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => toggleKey(group.dateKey)}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-all',
                    isSelected
                      ? 'border-primary bg-primary/10'
                      : isDisabled
                        ? 'border-border/40 bg-muted/20 opacity-50 cursor-not-allowed'
                        : 'border-border/60 bg-muted/20 hover:bg-muted/40 hover:border-border cursor-pointer'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                        isSelected
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'border-muted-foreground/40 bg-background'
                      )}
                    >
                      {isSelected && <Check size={11} strokeWidth={3} />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-foreground">
                          {format(group.date, 'dd MMM yyyy')}
                        </span>
                        <div className="flex items-center gap-1">
                          {group.snapshots.map((s) => {
                            const owner = owners.find((o) => o.id === s.ownerId)
                            if (!owner) return null
                            const initials = owner.name
                              .split(' ')
                              .map((w) => w[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()
                            const avatarBg = AVATAR_COLOR_MAP[owner.color] ?? 'bg-primary'
                            return (
                              <span
                                key={s.id}
                                title={owner.name}
                                className={cn(
                                  'w-4 h-4 rounded-full flex items-center justify-center text-[8px] text-white font-bold shrink-0',
                                  avatarBg
                                )}
                              >
                                {initials}
                              </span>
                            )
                          })}
                        </div>
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono tabular-nums">
                        {group.snapshots.length} member{group.snapshots.length === 1 ? '' : 's'} ·
                        Assets {formatINR(group.totalAssets)} · Liabilities{' '}
                        {formatINR(group.totalLiabilities)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Net Worth
                    </div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-foreground">
                      {nwVal >= 0 ? '' : '−'}
                      {formatINR(Math.abs(nwVal))}
                    </div>
                  </div>
                </button>
              )
            })
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!canProceed}
            onClick={handleNext}
            className="gap-1.5"
          >
            Next
            <ArrowRight size={14} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
