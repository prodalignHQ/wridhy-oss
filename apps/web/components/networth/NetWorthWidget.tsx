'use client'

import { useEffect, useState } from 'react'
import { TrendingUp, TrendingDown, Minus, Wallet, Loader2 } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { format } from 'date-fns'
import { formatINR } from '@/lib/format'
import { useAuthStore } from '@/lib/store/auth.store'
import { apiClient } from '@/lib/api'
import Link from 'next/link'

interface Snapshot {
  id: string
  snapshotDate: string
  netWorth: string | number
  totalAssets: string | number
  totalLiabilities: string | number
  ownerId?: string | null
}

interface LiveNetWorth {
  totalAssets: number
  totalLiabilities: number
  netWorth: number
}

interface Owner {
  id: string
  name: string
  isDefault: boolean
  color: string
}

interface NetWorthWidgetProps {
  ownerId?: string
  ownerName?: string
  className?: string
}

export function NetWorthWidget({ ownerId: propOwnerId, className }: NetWorthWidgetProps) {
  const user = useAuthStore((state) => state.user)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [liveData, setLiveData] = useState<LiveNetWorth | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    async function load() {
      if (!user) return
      setIsLoading(true)
      try {
        let targetOwnerId = propOwnerId

        if (!targetOwnerId) {
          const owners = await apiClient.fetch<Owner[]>('/v1/owners').catch(() => [])
          const defaultOwner = owners.find((o) => o.isDefault) || owners[0]
          if (defaultOwner) {
            targetOwnerId = defaultOwner.id
          }
        }

        if (targetOwnerId) {
          const query = `?ownerId=${targetOwnerId}`
          const [liveRes, histRes] = await Promise.all([
            apiClient.fetch<LiveNetWorth>(`/v1/networth${query}`).catch(() => null),
            apiClient.fetch<Snapshot[]>(`/v1/networth/history${query}`).catch(() => []),
          ])
          setLiveData(liveRes)
          setSnapshots(histRes)
        } else {
          // Fallback if no owner
          const [liveRes, histRes] = await Promise.all([
            apiClient.fetch<LiveNetWorth>('/v1/networth').catch(() => null),
            apiClient.fetch<Snapshot[]>('/v1/networth/history').catch(() => []),
          ])
          setLiveData(liveRes)
          setSnapshots(histRes)
        }
      } catch (error) {
        console.error('Failed to load net worth history for widget', error)
      } finally {
        setIsLoading(false)
      }
    }
    load()
  }, [user, propOwnerId])

  if (!user) return null

  if (isLoading) {
    return (
      <Card className={`bg-card border-border hover:border-border transition-colors ${className ?? ''}`}>
        <CardContent className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="h-4 w-24 bg-muted rounded animate-pulse" />
            <div className="h-7 w-7 bg-muted rounded-lg animate-pulse" />
          </div>
          <div className="flex items-end justify-between">
            <div className="h-8 w-32 bg-muted rounded animate-pulse" />
            <Loader2 className="animate-spin text-muted-foreground/70 h-4 w-4" />
          </div>
        </CardContent>
      </Card>
    )
  }

  // Determine current value: prioritize live calculated net worth, fallback to latest snapshot
  const latestSnapshot = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null
  const currentNetWorth = liveData !== null ? liveData.netWorth : (latestSnapshot ? Number(latestSnapshot.netWorth) : 0)

  // Find previous snapshot to compute delta against
  let previousSnapshot: Snapshot | null = null
  if (liveData !== null && latestSnapshot) {
    // If live value is active and we have snapshots:
    // If the latest snapshot is from a previous month or date, compare against it.
    // If the latest snapshot is from today and values are identical, compare with snapshot before it.
    if (snapshots.length > 1 && Math.abs(currentNetWorth - Number(latestSnapshot.netWorth)) < 1) {
      previousSnapshot = snapshots[snapshots.length - 2]
    } else {
      previousSnapshot = latestSnapshot
    }
  } else if (snapshots.length > 1) {
    previousSnapshot = snapshots[snapshots.length - 2]
  }

  let delta = 0
  let isPositive = true
  let isNeutral = true

  if (previousSnapshot) {
    const prevVal = Number(previousSnapshot.netWorth)
    delta = currentNetWorth - prevVal
    isPositive = delta > 0
    isNeutral = delta === 0
  } else if (latestSnapshot || liveData !== null) {
    delta = currentNetWorth
    isPositive = delta >= 0
    isNeutral = delta === 0
  }

  const prevDateLabel = previousSnapshot
    ? format(new Date(previousSnapshot.snapshotDate), 'dd MMM yyyy')
    : (latestSnapshot ? format(new Date(latestSnapshot.snapshotDate), 'dd MMM yyyy') : null)

  const hasData = liveData !== null || latestSnapshot !== null

  return (
    <Link href="/networth" className="block focus:outline-none focus:ring-2 focus:ring-primary/50 rounded-xl h-full">
      <Card className={`bg-card border-border hover:border-primary/40 hover:shadow-md transition-all duration-300 cursor-pointer group h-full ${className ?? ''}`}>
        <CardContent className="p-5 flex flex-col justify-between h-full">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground group-hover:text-foreground/90 transition-colors truncate">
              Personal Net Worth
            </span>
            <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Wallet size={14} />
            </div>
          </div>

          <div className="flex flex-col">
            <span className={`text-2xl xl:text-3xl font-bold tracking-tight font-mono tabular-nums ${hasData && currentNetWorth < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}`}>
              {hasData ? formatINR(currentNetWorth) : '—'}
            </span>

            <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1 truncate">
              {hasData && previousSnapshot ? (
                <>
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono font-medium ${
                      isNeutral
                        ? 'text-muted-foreground'
                        : isPositive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isNeutral ? <Minus size={11} /> : isPositive ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                    {isNeutral ? '' : isPositive ? '+' : ''}
                    {formatINR(delta)}
                  </span>
                  <span className="truncate">since {prevDateLabel}</span>
                </>
              ) : latestSnapshot ? (
                <span>Since {prevDateLabel}</span>
              ) : (
                <span>Add assets to track</span>
              )}
            </p>
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}
