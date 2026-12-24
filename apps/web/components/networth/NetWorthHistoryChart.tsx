'use client'

import { ownerColor } from '@/lib/owner-color'
import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { format } from 'date-fns'
import { TrendingUp } from 'lucide-react'
import { formatINRShort } from '@/lib/format'

interface Snapshot {
  id: string
  snapshotDate: string | Date
  totalAssets: string | number
  totalLiabilities: string | number
  netWorth: string | number
  ownerId?: string | null
  owner?: {
    id: string
    name: string
    color: string
  } | null
}

interface Owner {
  id: string
  name: string
  notes: string | null
  color: string
  isDefault: boolean
}

interface NetWorthHistoryChartProps {
  snapshots: Snapshot[]
  owners: Owner[]
  selectedOwnerIds: string[]
}


const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-muted border border-border rounded-lg px-3 py-2 text-sm shadow-xl">
      <p className="text-muted-foreground text-xs mb-1.5">{label}</p>
      {payload.map((entry: any) => (
        <div key={entry.name} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ background: entry.color }} />
          <span className="text-foreground/80">{entry.name}:</span>
          <span className="font-mono font-semibold text-foreground">
            {formatINRShort(entry.value)}
          </span>
        </div>
      ))}
    </div>
  )
}

export function NetWorthHistoryChart({ snapshots, owners, selectedOwnerIds }: NetWorthHistoryChartProps) {
  const defaultOwnerId = owners.find((o) => o.isDefault)?.id
  const isAll = selectedOwnerIds.length === 0 || selectedOwnerIds.length === owners.length
  const isSingle = selectedOwnerIds.length === 1
  const activeOwners = isAll
    ? owners
    : owners.filter((o) => selectedOwnerIds.includes(o.id))

  let chartData: any[] = []
  if (!isSingle) {
    // Group snapshots by date
    const groupedByDate: Record<string, Snapshot[]> = {}
    for (const s of snapshots) {
      const dateKey = format(new Date(s.snapshotDate), 'yyyy-MM-dd')
      if (!groupedByDate[dateKey]) {
        groupedByDate[dateKey] = []
      }
      groupedByDate[dateKey].push(s)
    }

    const sortedDateKeys = Object.keys(groupedByDate).sort()

    // Keep track of the last known net worth for each active owner
    const lastKnownNetWorth: Record<string, number> = {}
    for (const o of activeOwners) {
      lastKnownNetWorth[o.id] = 0
    }

    chartData = sortedDateKeys.map((dateKey) => {
      const snapshotsForDate = groupedByDate[dateKey]
      
      // Update last known net worth with snapshots from this date
      for (const s of snapshotsForDate) {
        const oId = s.ownerId || defaultOwnerId || 'default'
        if (lastKnownNetWorth[oId] !== undefined) {
          lastKnownNetWorth[oId] = parseFloat(s.netWorth as string)
        }
      }

      const dateLabel = format(new Date(dateKey), 'dd MMM')
      const dataPoint: any = {
        dateLabel,
      }

      let totalNetWorth = 0
      for (const o of activeOwners) {
        const val = lastKnownNetWorth[o.id] ?? 0
        dataPoint[o.name] = val
        totalNetWorth += val
      }
      dataPoint['Total Net Worth'] = totalNetWorth
      return dataPoint
    })
  } else {
    chartData = snapshots.map((s) => ({
      dateLabel: format(new Date(s.snapshotDate), 'dd MMM'),
      Assets: parseFloat(s.totalAssets as string),
      Liabilities: parseFloat(s.totalLiabilities as string),
      'Net Worth': parseFloat(s.netWorth as string),
    }))
  }

  if (chartData.length < 2) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
        {/* Ghost chart SVG */}
        <svg
          width="280"
          height="100"
          viewBox="0 0 280 100"
          className="opacity-10"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <polyline
            points="0,80 40,60 80,45 120,55 160,30 200,20 240,25 280,10"
            stroke="var(--primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points="0,90 40,85 80,80 120,82 160,75 200,70 240,72 280,68"
            stroke="var(--viz-3)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div>
          <p className="text-muted-foreground font-medium">Not enough data to show a trend</p>
          <p className="text-muted-foreground text-sm mt-1">
            Save at least 2 snapshots to see your net worth over time
          </p>
        </div>
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="dateLabel"
          tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tickFormatter={formatINRShort}
          tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          width={60}
        />
        <Tooltip content={<CustomTooltip />} />
        <Legend
          iconSize={8}
          iconType="circle"
          formatter={(val) => <span className="text-xs text-muted-foreground">{val}</span>}
        />
        
        {!isSingle ? (
          <>
            <defs>
              <linearGradient id="totalNetWorthGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.25} />
                <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="Total Net Worth"
              stroke="var(--primary)"
              strokeWidth={2.5}
              fill="url(#totalNetWorthGradient)"
              dot={{ fill: 'var(--primary)', r: 4, strokeWidth: 0 }}
              activeDot={{ r: 6, fill: 'var(--primary)' }}
            />
            {activeOwners.map((owner) => (
              <Line
                key={owner.id}
                type="monotone"
                dataKey={owner.name}
                stroke={ownerColor(owner.color)}
                strokeWidth={2}
                dot={{ fill: ownerColor(owner.color), r: 3, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            ))}
          </>
        ) : (
          <>
            <defs>
              <linearGradient id="netWorthGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.25} />
                <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="Net Worth"
              stroke="var(--primary)"
              strokeWidth={2}
              fill="url(#netWorthGradient)"
              dot={{ fill: 'var(--primary)', r: 3, strokeWidth: 0 }}
              activeDot={{ r: 5, fill: 'var(--primary)' }}
            />
            <Line
              type="monotone"
              dataKey="Assets"
              stroke="var(--viz-1)"
              strokeWidth={2}
              dot={{ fill: 'var(--viz-1)', r: 3, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
            <Line
              type="monotone"
              dataKey="Liabilities"
              stroke="var(--viz-3)"
              strokeDasharray="5 4"
              strokeWidth={2}
              dot={{ fill: 'var(--viz-3)', r: 3, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
          </>
        )}
      </ComposedChart>
    </ResponsiveContainer>
  )
}
