'use client'

import { Suspense, useEffect, useMemo, useState, Fragment } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  GitCompareArrows,
  Loader2,
  TrendingDown,
  TrendingUp,
  Minus,
  Users,
  ArrowUpDown,
  Filter,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { formatINR } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { PrivacyFlip } from '@/components/privacy/PrivacyFlip'
import {
  buildCategoryComparisons,
  buildComparisonColumns,
  formatAssetTypeLabel,
  type ComparisonCategory,
  type ComparisonColumn,
  type ComparisonParticipant,
  type Snapshot,
  type SnapshotOwner,
} from '@/lib/networth-compare'

const OWNER_BADGE_COLORS: Record<string, string> = {
  indigo: 'bg-primary/10 text-primary border-primary/20',
  emerald: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  rose: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  sky: 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20',
  violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/20',
}

const AVATAR_COLOR_MAP: Record<string, string> = {
  indigo: 'bg-primary',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
}

function getDeltaTone(delta: number, isLiability = false): 'positive' | 'negative' | 'neutral' {
  if (Math.abs(delta) < 0.01) return 'neutral'
  const isUp = delta > 0
  if (isLiability) {
    return isUp ? 'negative' : 'positive'
  }
  return isUp ? 'positive' : 'negative'
}

function DeltaBadge({
  delta,
  pct,
  isLiability = false,
  compact = false,
}: {
  delta: number
  pct?: number | null
  isLiability?: boolean
  compact?: boolean
}) {
  const tone = getDeltaTone(delta, isLiability)
  const isZero = Math.abs(delta) < 0.01

  const colorClass =
    tone === 'positive'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'negative'
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-muted-foreground'

  if (isZero) {
    return (
      <span className={cn('inline-flex items-center gap-1 font-mono tabular-nums text-muted-foreground', compact ? 'text-[10px]' : 'text-xs')}>
        <Minus size={compact ? 10 : 12} />
        <span>₹0</span>
      </span>
    )
  }

  const sign = delta > 0 ? '+' : '−'
  const formattedAmt = `${sign}${formatINR(Math.abs(delta))}`
  const formattedPct =
    pct !== undefined && pct !== null
      ? ` (${delta > 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%)`
      : ''

  return (
    <span className={cn('inline-flex items-center gap-1 font-mono tabular-nums', colorClass, compact ? 'text-[10px]' : 'text-xs font-medium')}>
      {delta > 0 ? (
        <TrendingUp size={compact ? 10 : 12} className="shrink-0" />
      ) : (
        <TrendingDown size={compact ? 10 : 12} className="shrink-0" />
      )}
      <span>{formattedAmt}{formattedPct}</span>
    </span>
  )
}

function SummaryMetricCard({
  label,
  columns,
  getValue,
  isLiability = false,
}: {
  label: string
  columns: ComparisonColumn[]
  getValue: (col: ComparisonColumn) => number
  isLiability?: boolean
}) {
  const first = columns[0] ? getValue(columns[0]) : 0
  const last = columns[columns.length - 1] ? getValue(columns[columns.length - 1]!) : 0
  const overallDelta = last - first
  const overallPct = first !== 0 ? (overallDelta / Math.abs(first)) * 100 : null

  return (
    <div className="bg-card border border-border rounded-xl p-5 flex flex-col gap-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <DeltaBadge delta={overallDelta} pct={overallPct} isLiability={isLiability} />
      </div>

      <div className={cn('grid gap-3 pt-1', columns.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
        {columns.map((col) => {
          const val = getValue(col)
          return (
            <div key={col.key} className="min-w-0">
              <div className="text-[11px] text-muted-foreground truncate">{col.dateLabel}</div>
              <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-foreground mt-0.5 truncate">
                {val < 0 ? '−' : ''}
                {formatINR(Math.abs(val))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ComparePageContent() {
  const searchParams = useSearchParams()
  const modeParam = searchParams.get('mode') === 'aggregated' ? 'aggregated' : 'single'
  const idsParam = searchParams.get('ids') || ''
  const datesParam = searchParams.get('dates') || ''
  const ownerIdsParam = searchParams.get('ownerIds') || ''

  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [owners, setOwners] = useState<SnapshotOwner[]>([])
  const [loading, setLoading] = useState(true)

  const [expandedCategories, setExpandedCategories] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<'change' | 'name'>('change')
  const [changedOnly, setChangedOnly] = useState(false)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      try {
        const ownerQuery = ownerIdsParam ? `?ownerIds=${encodeURIComponent(ownerIdsParam)}` : ''
        const [hist, ownList] = await Promise.all([
          apiClient.fetch<Snapshot[]>(`/v1/networth/history${ownerQuery}`),
          apiClient.fetch<SnapshotOwner[]>('/v1/owners'),
        ])
        if (!active) return
        setSnapshots(hist)
        setOwners(ownList)
      } catch {
        if (active) toast.error('Failed to load snapshot history for comparison')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [ownerIdsParam])

  const selection = useMemo(() => {
    const raw = modeParam === 'aggregated' ? datesParam : idsParam
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3)
  }, [modeParam, datesParam, idsParam])

  const columns = useMemo(
    () => buildComparisonColumns(snapshots, owners, modeParam, selection),
    [snapshots, owners, modeParam, selection]
  )

  const isAggregated = modeParam === 'aggregated'

  const categories = useMemo(
    () => buildCategoryComparisons(columns, owners, isAggregated),
    [columns, owners, isAggregated]
  )

  const toggleCategory = (catId: string) => {
    setExpandedCategories((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    )
  }

  const toggleExpandAll = () => {
    if (expandedCategories.length === categories.length) {
      setExpandedCategories([])
    } else {
      setExpandedCategories(categories.map((c) => c.id))
    }
  }

  const getFilteredAndSortedParticipants = (cat: ComparisonCategory): ComparisonParticipant[] => {
    let list = cat.participants
    if (changedOnly) {
      list = list.filter(
        (p) =>
          Math.abs(p.overallDelta) >= 0.01 ||
          p.stepDeltas.some((d) => d !== null && Math.abs(d) >= 0.01)
      )
    }
    return [...list].sort((a, b) => {
      if (sortBy === 'change') {
        const diff = Math.abs(b.overallDelta) - Math.abs(a.overallDelta)
        if (Math.abs(diff) >= 0.01) return diff
      }
      return a.name.localeCompare(b.name)
    })
  }

  if (loading) {
    return (
      <div className="p-6 max-w-7xl mx-auto flex items-center justify-center min-h-[420px]">
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 size={18} className="animate-spin text-primary" />
          <span>Loading snapshot comparison...</span>
        </div>
      </div>
    )
  }

  if (columns.length < 2) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <Link
          href="/networth"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft size={15} />
          Back to Net Worth
        </Link>
        <div className="bg-card border border-border rounded-xl p-10 text-center space-y-3">
          <GitCompareArrows size={32} className="mx-auto text-muted-foreground/60" />
          <h1 className="text-lg font-semibold text-foreground">Not enough snapshots to compare</h1>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Please select at least 2 snapshots from the Snapshot History table on the Net Worth page.
          </p>
          <div className="pt-2">
            <Link href="/networth">
              <Button size="sm">Go to Net Worth</Button>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const netWorthOverallDelta =
    columns[columns.length - 1]!.netWorth - columns[0]!.netWorth
  const netWorthOverallPct =
    columns[0]!.netWorth !== 0
      ? (netWorthOverallDelta / Math.abs(columns[0]!.netWorth)) * 100
      : null

  const totalAssetsOverallDelta =
    columns[columns.length - 1]!.totalAssets - columns[0]!.totalAssets
  const totalAssetsOverallPct =
    columns[0]!.totalAssets !== 0
      ? (totalAssetsOverallDelta / Math.abs(columns[0]!.totalAssets)) * 100
      : null

  const totalLiabilitiesOverallDelta =
    columns[columns.length - 1]!.totalLiabilities - columns[0]!.totalLiabilities
  const totalLiabilitiesOverallPct =
    columns[0]!.totalLiabilities !== 0
      ? (totalLiabilitiesOverallDelta / Math.abs(columns[0]!.totalLiabilities)) * 100
      : null

  const selectedOwnersList = ownerIdsParam
    ? owners.filter((o) => ownerIdsParam.split(',').includes(o.id))
    : owners

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            href="/networth"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft size={14} />
            Back to Net Worth
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <GitCompareArrows size={22} className="text-primary" />
              Snapshot Comparison
            </h1>
            {isAggregated ? (
              <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-medium">
                <Users size={12} />
                Aggregated View
                {selectedOwnersList.length > 0 && selectedOwnersList.length < owners.length
                  ? ` (${selectedOwnersList.map((o) => o.name).join(', ')})`
                  : ' (All Members)'}
              </span>
            ) : (
              columns[0]?.members[0] && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full border font-medium',
                    OWNER_BADGE_COLORS[columns[0].members[0].color] ||
                      'bg-primary/10 text-primary border-primary/20'
                  )}
                >
                  <span
                    className={cn(
                      'w-2 h-2 rounded-full',
                      AVATAR_COLOR_MAP[columns[0].members[0].color] || 'bg-primary'
                    )}
                  />
                  {columns[0].members[0].name}
                </span>
              )
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Comparing {columns.map((c) => c.dateLabel).join(' → ')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <PrivacyFlip />
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <SummaryMetricCard
          label="Net Worth"
          columns={columns}
          getValue={(c) => c.netWorth}
        />
        <SummaryMetricCard
          label="Total Assets"
          columns={columns}
          getValue={(c) => c.totalAssets}
        />
        <SummaryMetricCard
          label="Total Liabilities"
          columns={columns}
          getValue={(c) => c.totalLiabilities}
          isLiability
        />
      </div>

      {/* Category & Participant Comparison Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 sm:p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Category & Participant Breakdown
            </h2>
            <p className="text-xs text-muted-foreground">
              Click any category row to expand and inspect individual participant changes.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant={changedOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setChangedOnly((v) => !v)}
              className="h-8 text-xs gap-1.5"
            >
              <Filter size={13} />
              {changedOnly ? 'Changed Only' : 'All Items'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setSortBy((s) => (s === 'change' ? 'name' : 'change'))}
              className="h-8 text-xs gap-1.5"
            >
              <ArrowUpDown size={13} />
              Sort: {sortBy === 'change' ? 'Biggest Change' : 'Name'}
            </Button>

            {categories.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleExpandAll}
                className="h-8 text-xs text-muted-foreground hover:text-foreground"
              >
                {expandedCategories.length === categories.length
                  ? 'Collapse All'
                  : 'Expand All'}
              </Button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase bg-muted/40 border-b border-border text-muted-foreground font-semibold">
              <tr>
                <th className="px-4 py-3 min-w-[240px]">Category / Participant</th>
                {columns.map((col, idx) => (
                  <th key={col.key} className="px-4 py-3 text-right min-w-[150px]">
                    <div className="text-foreground font-semibold">{col.dateLabel}</div>
                    {isAggregated && col.members.length > 0 && (
                      <div className="flex items-center justify-end gap-1 mt-1">
                        {col.members.map((m) => {
                          const initials = m.name
                            .split(' ')
                            .map((w) => w[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase()
                          return (
                            <span
                              key={m.id}
                              title={m.name}
                              className={cn(
                                'w-4 h-4 rounded-full inline-flex items-center justify-center text-[8px] text-white font-bold',
                                AVATAR_COLOR_MAP[m.color] || 'bg-primary'
                              )}
                            >
                              {initials}
                            </span>
                          )
                        })}
                      </div>
                    )}
                    {idx > 0 && (
                      <div className="text-[10px] font-normal normal-case text-muted-foreground mt-0.5">
                        vs {columns[idx - 1]!.dateLabel}
                      </div>
                    )}
                  </th>
                ))}
                <th className="px-4 py-3 text-right min-w-[170px]">
                  <div className="text-foreground font-semibold">Overall Change</div>
                  <div className="text-[10px] font-normal normal-case text-muted-foreground mt-0.5">
                    {columns[0]!.dateLabel} → {columns[columns.length - 1]!.dateLabel}
                  </div>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border/40">
              {categories.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length + 2}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    No asset or liability breakdown data recorded in the selected snapshots.
                  </td>
                </tr>
              ) : (
                categories.map((cat) => {
                  const isExpanded = expandedCategories.includes(cat.id)
                  const visibleParticipants = getFilteredAndSortedParticipants(cat)

                  return (
                    <Fragment key={cat.id}>
                      {/* Category Row */}
                      <tr
                        onClick={() => toggleCategory(cat.id)}
                        className={cn(
                          'cursor-pointer transition-colors',
                          isExpanded ? 'bg-muted/40' : 'hover:bg-muted/25'
                        )}
                      >
                        <td className="px-4 py-3.5 font-semibold text-foreground">
                          <div className="flex items-center gap-2">
                            <span className="p-0.5 rounded text-muted-foreground">
                              {isExpanded ? (
                                <ChevronDown size={16} className="text-primary" />
                              ) : (
                                <ChevronRight size={16} />
                              )}
                            </span>
                            <span>{cat.label}</span>
                            <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                              {cat.participants.length}
                            </span>
                          </div>
                        </td>

                        {cat.totals.map((total, colIdx) => {
                          const stepDelta = cat.stepDeltas[colIdx]
                          const prevTotal = colIdx > 0 ? cat.totals[colIdx - 1]! : 0
                          const stepPct =
                            colIdx > 0 && prevTotal !== 0 && stepDelta !== null
                              ? (stepDelta / Math.abs(prevTotal)) * 100
                              : null

                          return (
                            <td key={columns[colIdx]!.key} className="px-4 py-3.5 text-right align-top">
                              <div
                                className={cn(
                                  'font-mono tabular-nums font-semibold',
                                  cat.isLiability ? 'text-rose-400' : 'text-foreground'
                                )}
                              >
                                {formatINR(total)}
                              </div>
                              {colIdx > 0 && stepDelta !== null && (
                                <div className="mt-0.5">
                                  <DeltaBadge
                                    delta={stepDelta}
                                    pct={stepPct}
                                    isLiability={cat.isLiability}
                                    compact
                                  />
                                </div>
                              )}
                            </td>
                          )
                        })}

                        <td className="px-4 py-3.5 text-right align-top">
                          <DeltaBadge
                            delta={cat.overallDelta}
                            pct={cat.overallDeltaPct}
                            isLiability={cat.isLiability}
                          />
                        </td>
                      </tr>

                      {/* Expanded Participant Rows */}
                      {isExpanded &&
                        (visibleParticipants.length === 0 ? (
                          <tr className="bg-muted/10">
                            <td
                              colSpan={columns.length + 2}
                              className="px-10 py-3 text-xs text-muted-foreground italic"
                            >
                              No participants with changes in this category.
                            </td>
                          </tr>
                        ) : (
                          visibleParticipants.map((p) => (
                            <tr
                              key={p.key}
                              className="bg-muted/15 hover:bg-muted/25 transition-colors text-xs"
                            >
                              <td className="px-4 py-2.5 pl-10">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="w-1.5 h-1.5 rounded-full bg-border shrink-0" />
                                  <span className="font-medium text-foreground">{p.name}</span>
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground capitalize">
                                    {formatAssetTypeLabel(p.type)}
                                  </span>
                                  {isAggregated && p.owner && (
                                    <span
                                      className={cn(
                                        'inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border font-medium',
                                        OWNER_BADGE_COLORS[p.owner.color] ||
                                          'bg-primary/10 text-primary border-primary/20'
                                      )}
                                    >
                                      <span
                                        className={cn(
                                          'w-1.5 h-1.5 rounded-full',
                                          AVATAR_COLOR_MAP[p.owner.color] || 'bg-primary'
                                        )}
                                      />
                                      {p.owner.name}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {p.values.map((val, colIdx) => {
                                const stepDelta = p.stepDeltas[colIdx]
                                const prevVal = colIdx > 0 ? (p.values[colIdx - 1] ?? 0) : 0
                                const stepPct =
                                  colIdx > 0 && prevVal !== 0 && stepDelta !== null
                                    ? (stepDelta / Math.abs(prevVal)) * 100
                                    : null

                                return (
                                  <td
                                    key={columns[colIdx]!.key}
                                    className="px-4 py-2.5 text-right align-top"
                                  >
                                    {val === null ? (
                                      <span className="text-muted-foreground/50 font-mono">—</span>
                                    ) : (
                                      <span className="font-mono tabular-nums text-foreground/90">
                                        {formatINR(val)}
                                      </span>
                                    )}
                                    {colIdx > 0 && stepDelta !== null && Math.abs(stepDelta) >= 0.01 && (
                                      <div className="mt-0.5">
                                        <DeltaBadge
                                          delta={stepDelta}
                                          pct={stepPct}
                                          isLiability={cat.isLiability}
                                          compact
                                        />
                                      </div>
                                    )}
                                  </td>
                                )
                              })}

                              <td className="px-4 py-2.5 text-right align-top">
                                <DeltaBadge
                                  delta={p.overallDelta}
                                  pct={p.overallDeltaPct}
                                  isLiability={cat.isLiability}
                                />
                              </td>
                            </tr>
                          ))
                        ))}
                    </Fragment>
                  )
                })
              )}
            </tbody>

            {/* Totals Footer */}
            <tfoot className="border-t-2 border-border bg-muted/30 text-sm">
              <tr>
                <td className="px-4 py-3 font-medium text-muted-foreground">Total Assets</td>
                {columns.map((col, idx) => {
                  const stepDelta = idx > 0 ? col.totalAssets - columns[idx - 1]!.totalAssets : null
                  const prev = idx > 0 ? columns[idx - 1]!.totalAssets : 0
                  const stepPct =
                    idx > 0 && prev !== 0 && stepDelta !== null
                      ? (stepDelta / Math.abs(prev)) * 100
                      : null
                  return (
                    <td key={col.key} className="px-4 py-3 text-right align-top">
                      <div className="font-mono tabular-nums font-semibold text-emerald-500">
                        {formatINR(col.totalAssets)}
                      </div>
                      {idx > 0 && stepDelta !== null && (
                        <div className="mt-0.5">
                          <DeltaBadge delta={stepDelta} pct={stepPct} compact />
                        </div>
                      )}
                    </td>
                  )
                })}
                <td className="px-4 py-3 text-right align-top">
                  <DeltaBadge delta={totalAssetsOverallDelta} pct={totalAssetsOverallPct} />
                </td>
              </tr>

              <tr className="border-t border-border/50">
                <td className="px-4 py-3 font-medium text-muted-foreground">Total Liabilities</td>
                {columns.map((col, idx) => {
                  const stepDelta =
                    idx > 0 ? col.totalLiabilities - columns[idx - 1]!.totalLiabilities : null
                  const prev = idx > 0 ? columns[idx - 1]!.totalLiabilities : 0
                  const stepPct =
                    idx > 0 && prev !== 0 && stepDelta !== null
                      ? (stepDelta / Math.abs(prev)) * 100
                      : null
                  return (
                    <td key={col.key} className="px-4 py-3 text-right align-top">
                      <div className="font-mono tabular-nums font-semibold text-rose-400">
                        {formatINR(col.totalLiabilities)}
                      </div>
                      {idx > 0 && stepDelta !== null && (
                        <div className="mt-0.5">
                          <DeltaBadge delta={stepDelta} pct={stepPct} isLiability compact />
                        </div>
                      )}
                    </td>
                  )
                })}
                <td className="px-4 py-3 text-right align-top">
                  <DeltaBadge
                    delta={totalLiabilitiesOverallDelta}
                    pct={totalLiabilitiesOverallPct}
                    isLiability
                  />
                </td>
              </tr>

              <tr className="border-t border-border bg-muted/50">
                <td className="px-4 py-3.5 font-bold text-foreground">Net Worth</td>
                {columns.map((col, idx) => {
                  const stepDelta = idx > 0 ? col.netWorth - columns[idx - 1]!.netWorth : null
                  const prev = idx > 0 ? columns[idx - 1]!.netWorth : 0
                  const stepPct =
                    idx > 0 && prev !== 0 && stepDelta !== null
                      ? (stepDelta / Math.abs(prev)) * 100
                      : null
                  return (
                    <td key={col.key} className="px-4 py-3.5 text-right align-top">
                      <div className="font-mono tabular-nums font-bold text-foreground">
                        {col.netWorth < 0 ? '−' : ''}
                        {formatINR(Math.abs(col.netWorth))}
                      </div>
                      {idx > 0 && stepDelta !== null && (
                        <div className="mt-0.5">
                          <DeltaBadge delta={stepDelta} pct={stepPct} compact />
                        </div>
                      )}
                    </td>
                  )
                })}
                <td className="px-4 py-3.5 text-right align-top">
                  <DeltaBadge delta={netWorthOverallDelta} pct={netWorthOverallPct} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}

export default function NetWorthComparePage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 max-w-7xl mx-auto flex items-center justify-center min-h-[420px]">
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 size={18} className="animate-spin text-primary" />
            <span>Loading snapshot comparison...</span>
          </div>
        </div>
      }
    >
      <ComparePageContent />
    </Suspense>
  )
}
