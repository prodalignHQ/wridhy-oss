import { format } from 'date-fns'

export interface AssetBreakdownItem {
  name: string
  type: string
  value: number
  equityDebtTag?: string
  metadata?: any
}

export interface LiabilityBreakdownItem {
  name: string
  type: string
  amount: number
  interestRate?: number
  monthlyPayment?: number
}

export interface SnapshotOwner {
  id: string
  name: string
  color: string
  isDefault?: boolean
}

export interface Snapshot {
  id: string
  snapshotDate: string
  totalAssets: string
  totalLiabilities: string
  netWorth: string
  ownerId?: string | null
  owner?: SnapshotOwner | null
  assetBreakdown?: AssetBreakdownItem[] | null
  liabilityBreakdown?: LiabilityBreakdownItem[] | null
}

export interface AggregatedSnapshotGroup {
  dateKey: string
  date: Date
  snapshots: Snapshot[]
  totalAssets: number
  totalLiabilities: number
  netWorth: number
}

export interface ComparisonColumn {
  key: string
  date: Date
  dateLabel: string
  snapshots: Snapshot[]
  members: SnapshotOwner[]
  totalAssets: number
  totalLiabilities: number
  netWorth: number
}

export interface ComparisonParticipant {
  key: string
  name: string
  type: string
  owner: SnapshotOwner | null
  values: (number | null)[]
  stepDeltas: (number | null)[]
  overallDelta: number
  overallDeltaPct: number | null
}

export interface ComparisonCategory {
  id: string
  label: string
  isLiability: boolean
  totals: number[]
  stepDeltas: (number | null)[]
  overallDelta: number
  overallDeltaPct: number | null
  participants: ComparisonParticipant[]
}

export const ASSET_CATEGORY_DEFS: Array<{
  id: string
  label: string
  types: string[]
}> = [
  { id: 'mutual_fund', label: 'Mutual Funds', types: ['mutual_fund'] },
  { id: 'stock', label: 'Stocks', types: ['stock'] },
  { id: 'deposits', label: 'Deposits & PPF', types: ['fixed_deposit', 'recurring_deposit', 'ppf'] },
  { id: 'savings', label: 'Savings Accounts', types: ['savings_account'] },
  { id: 'other', label: 'Other Assets', types: ['real_estate', 'crypto', 'cash', 'other'] },
]

export function groupSnapshotsByDate(snapshots: Snapshot[]): AggregatedSnapshotGroup[] {
  const groups: Record<string, Snapshot[]> = {}

  for (const snap of snapshots) {
    const d = new Date(snap.snapshotDate)
    const dateKey = format(d, 'yyyy-MM-dd')
    if (!groups[dateKey]) {
      groups[dateKey] = []
    }
    groups[dateKey].push(snap)
  }

  return Object.keys(groups)
    .sort((a, b) => b.localeCompare(a))
    .map((dateKey) => {
      const snaps = groups[dateKey]!
      const totalAssets = snaps.reduce((sum, s) => sum + parseFloat(s.totalAssets || '0'), 0)
      const totalLiabilities = snaps.reduce((sum, s) => sum + parseFloat(s.totalLiabilities || '0'), 0)
      const netWorth = totalAssets - totalLiabilities
      return {
        dateKey,
        date: new Date(snaps[0]!.snapshotDate),
        snapshots: snaps,
        totalAssets,
        totalLiabilities,
        netWorth,
      }
    })
}

export function buildComparisonColumns(
  snapshots: Snapshot[],
  owners: SnapshotOwner[],
  mode: 'single' | 'aggregated',
  selection: string[]
): ComparisonColumn[] {
  const ownerMap = new Map(owners.map((o) => [o.id, o]))

  if (mode === 'single') {
    const selectedSet = new Set(selection)
    return snapshots
      .filter((s) => selectedSet.has(s.id))
      .sort((a, b) => new Date(a.snapshotDate).getTime() - new Date(b.snapshotDate).getTime())
      .map((snap) => {
        const d = new Date(snap.snapshotDate)
        const owner = snap.owner || (snap.ownerId ? ownerMap.get(snap.ownerId) ?? null : null)
        return {
          key: snap.id,
          date: d,
          dateLabel: format(d, 'dd MMM yyyy'),
          snapshots: [snap],
          members: owner ? [owner] : [],
          totalAssets: parseFloat(snap.totalAssets || '0'),
          totalLiabilities: parseFloat(snap.totalLiabilities || '0'),
          netWorth: parseFloat(snap.netWorth || '0'),
        }
      })
  }

  // Aggregated mode: selection is dateKeys (yyyy-MM-dd)
  const selectedDates = new Set(selection)
  const groups = groupSnapshotsByDate(snapshots)
    .filter((g) => selectedDates.has(g.dateKey))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))

  return groups.map((g) => {
    const membersMap = new Map<string, SnapshotOwner>()
    for (const s of g.snapshots) {
      const owner = s.owner || (s.ownerId ? ownerMap.get(s.ownerId) : undefined)
      if (owner) {
        membersMap.set(owner.id, owner)
      }
    }
    return {
      key: g.dateKey,
      date: g.date,
      dateLabel: format(g.date, 'dd MMM yyyy'),
      snapshots: g.snapshots,
      members: Array.from(membersMap.values()),
      totalAssets: g.totalAssets,
      totalLiabilities: g.totalLiabilities,
      netWorth: g.netWorth,
    }
  })
}

function computeDeltas(values: (number | null)[]): {
  stepDeltas: (number | null)[]
  overallDelta: number
  overallDeltaPct: number | null
} {
  const stepDeltas: (number | null)[] = values.map((val, idx) => {
    if (idx === 0) return null
    return (val ?? 0) - (values[idx - 1] ?? 0)
  })
  const firstVal = values[0] ?? 0
  const lastVal = values[values.length - 1] ?? 0
  const overallDelta = lastVal - firstVal
  const overallDeltaPct = firstVal !== 0 ? (overallDelta / Math.abs(firstVal)) * 100 : null
  return { stepDeltas, overallDelta, overallDeltaPct }
}

export function buildCategoryComparisons(
  columns: ComparisonColumn[],
  owners: SnapshotOwner[],
  isAggregated: boolean
): ComparisonCategory[] {
  if (columns.length === 0) return []

  const ownerMap = new Map(owners.map((o) => [o.id, o]))
  const categories: ComparisonCategory[] = []

  // 1. Asset categories
  for (const catDef of ASSET_CATEGORY_DEFS) {
    const typeSet = new Set(catDef.types)
    const participantMap = new Map<
      string,
      {
        name: string
        type: string
        owner: SnapshotOwner | null
        values: (number | null)[]
      }
    >()

    columns.forEach((col, colIdx) => {
      for (const snap of col.snapshots) {
        const owner = snap.owner || (snap.ownerId ? ownerMap.get(snap.ownerId) ?? null : null)
        const ownerKey = isAggregated ? snap.ownerId || 'default' : 'single'

        for (const item of snap.assetBreakdown ?? []) {
          if (!typeSet.has(item.type)) continue
          const normName = item.name.trim().toLowerCase()
          const key = `${ownerKey}::${item.type}::${normName}`

          let entry = participantMap.get(key)
          if (!entry) {
            entry = {
              name: item.name,
              type: item.type,
              owner: isAggregated ? owner : null,
              values: Array(columns.length).fill(null),
            }
            participantMap.set(key, entry)
          }
          entry.values[colIdx] = (entry.values[colIdx] ?? 0) + (item.value || 0)
        }
      }
    })

    if (participantMap.size === 0) continue

    const participants: ComparisonParticipant[] = Array.from(participantMap.entries()).map(
      ([key, entry]) => {
        const { stepDeltas, overallDelta, overallDeltaPct } = computeDeltas(entry.values)
        return {
          key,
          name: entry.name,
          type: entry.type,
          owner: entry.owner,
          values: entry.values,
          stepDeltas,
          overallDelta,
          overallDeltaPct,
        }
      }
    )

    const totals = columns.map((_, colIdx) =>
      participants.reduce((sum, p) => sum + (p.values[colIdx] ?? 0), 0)
    )
    const catDeltas = computeDeltas(totals)

    categories.push({
      id: catDef.id,
      label: catDef.label,
      isLiability: false,
      totals,
      stepDeltas: catDeltas.stepDeltas,
      overallDelta: catDeltas.overallDelta,
      overallDeltaPct: catDeltas.overallDeltaPct,
      participants,
    })
  }

  // 2. Liabilities category
  const liabilityMap = new Map<
    string,
    {
      name: string
      type: string
      owner: SnapshotOwner | null
      values: (number | null)[]
    }
  >()

  columns.forEach((col, colIdx) => {
    for (const snap of col.snapshots) {
      const owner = snap.owner || (snap.ownerId ? ownerMap.get(snap.ownerId) ?? null : null)
      const ownerKey = isAggregated ? snap.ownerId || 'default' : 'single'

      for (const item of snap.liabilityBreakdown ?? []) {
        const normName = item.name.trim().toLowerCase()
        const key = `${ownerKey}::${item.type}::${normName}`

        let entry = liabilityMap.get(key)
        if (!entry) {
          entry = {
            name: item.name,
            type: item.type,
            owner: isAggregated ? owner : null,
            values: Array(columns.length).fill(null),
          }
          liabilityMap.set(key, entry)
        }
        entry.values[colIdx] = (entry.values[colIdx] ?? 0) + (item.amount || 0)
      }
    }
  })

  if (liabilityMap.size > 0) {
    const participants: ComparisonParticipant[] = Array.from(liabilityMap.entries()).map(
      ([key, entry]) => {
        const { stepDeltas, overallDelta, overallDeltaPct } = computeDeltas(entry.values)
        return {
          key,
          name: entry.name,
          type: entry.type,
          owner: entry.owner,
          values: entry.values,
          stepDeltas,
          overallDelta,
          overallDeltaPct,
        }
      }
    )

    const totals = columns.map((_, colIdx) =>
      participants.reduce((sum, p) => sum + (p.values[colIdx] ?? 0), 0)
    )
    const catDeltas = computeDeltas(totals)

    categories.push({
      id: 'liabilities',
      label: 'Liabilities',
      isLiability: true,
      totals,
      stepDeltas: catDeltas.stepDeltas,
      overallDelta: catDeltas.overallDelta,
      overallDeltaPct: catDeltas.overallDeltaPct,
      participants,
    })
  }

  return categories
}

export function formatAssetTypeLabel(type: string): string {
  switch (type) {
    case 'mutual_fund':
      return 'Mutual Fund'
    case 'stock':
      return 'Stock'
    case 'fixed_deposit':
      return 'FD'
    case 'recurring_deposit':
      return 'RD'
    case 'ppf':
      return 'PPF'
    case 'savings_account':
      return 'Savings'
    case 'real_estate':
      return 'Real Estate'
    case 'crypto':
      return 'Crypto'
    case 'cash':
      return 'Cash'
    default:
      return type.replace(/_/g, ' ')
  }
}
