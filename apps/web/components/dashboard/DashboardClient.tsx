'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  Landmark,
  Plus,
  Calendar,
  AlertCircle,
  PieChart,
  Upload,
  Loader2,
} from 'lucide-react'
import { format } from 'date-fns'
import { apiClient } from '@/lib/api'
import { formatINR } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { NetWorthWidget } from '@/components/networth/NetWorthWidget'
import { useUIStore } from '@/lib/store/ui.store'
import { AddAccountDialog } from '@/components/accounts/AddAccountDialog'
import { PendingHouseholdInviteBanner } from '@/components/dashboard/PendingHouseholdInviteBanner'
import { SpendOverviewCard } from '@/components/dashboard/SpendOverviewCard'
import type { DashboardSummary } from '@wridhy/types'

interface Account {
  id: string
  accountName: string
  accountType: 'bank' | 'credit_card' | 'wallet' | 'investment'
  bankId: string
  bankName: string
  currency: string
}

interface Owner {
  id: string
  name: string
  notes: string | null
  color: string
  isDefault: boolean
}

interface DashboardClientProps {
  userEmail?: string
  userName?: string
}

export function DashboardClient({ userEmail, userName }: DashboardClientProps) {
  const [currentMonth, setCurrentMonth] = useState(() => format(new Date(), 'yyyy-MM'))
  const [accounts, setAccounts] = useState<Account[]>([])
  const [accountsLoaded, setAccountsLoaded] = useState(false)
  const [owners, setOwners] = useState<Owner[]>([])
  // 'household' or a member's owner id
  const [view, setView] = useState('household')
  const summaryQuery = `month=${currentMonth}${view === 'household' ? '' : `&ownerId=${view}`}`

  // Kept with the query it answers, so loading is derived rather than tracked
  const [result, setResult] = useState<{ query: string; data: DashboardSummary | null } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false)
  const accountsVersion = useUIStore((state) => state.accountsVersion)

  const summaryLoading = result?.query !== summaryQuery
  const summary = result?.data ?? null

  // Fetch accounts and owners
  useEffect(() => {
    Promise.all([
      apiClient.fetch<Account[]>('/v1/accounts').catch(() => []),
      apiClient.fetch<Owner[]>('/v1/owners').catch(() => []),
    ]).then(([accList, ownerList]) => {
      setAccounts(accList)
      setOwners(ownerList)
      setAccountsLoaded(true)
    })
  }, [reloadKey, accountsVersion])

  useEffect(() => {
    // Ignore a slow response for a selection the user has already moved away from
    let stale = false
    apiClient
      .fetch<DashboardSummary>(`/v1/insights/dashboard?${summaryQuery}`)
      .catch((err) => {
        console.error('Failed to load dashboard summary', err)
        return null
      })
      .then((data) => {
        if (!stale) setResult({ query: summaryQuery, data })
      })
    return () => {
      stale = true
    }
  }, [summaryQuery, reloadKey, accountsVersion])

  const defaultOwner = owners.find((o) => o.isDefault) || owners[0]

  const hasNoAccounts = accountsLoaded && accounts.length === 0

  const handleAccountCreated = () => {
    setReloadKey((k) => k + 1)
  }

  const displayName = defaultOwner?.name || userName || (userEmail ? userEmail.split('@')[0] : 'there')
  const viewedOwner = owners.find((o) => o.id === view)
  const netWorthTitle =
    viewedOwner && !viewedOwner.isDefault
      ? `${viewedOwner.name}'s Net Worth`
      : !viewedOwner && owners.length > 1
        ? 'Household Net Worth'
        : 'Personal Net Worth'
  const monthLabel = format(new Date(`${currentMonth}-01`), 'MMMM yyyy')

  return (
    <div className="space-y-6 pb-12">
      <PendingHouseholdInviteBanner />

      {/* ─── Header & Period Selector ─────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-bold tracking-tight text-2xl sm:text-3xl text-foreground">
            Welcome back, {displayName} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Financial overview for {monthLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {owners.length > 1 && (
            <div
              role="group"
              aria-label="Show figures for"
              className="flex flex-wrap items-center gap-0.5 bg-card border border-border p-0.5 rounded-lg shadow-sm text-xs"
            >
              {[
                { id: 'household', label: 'Household' },
                ...[...owners]
                  .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
                  .map((o) => ({ id: o.id, label: o.isDefault ? 'Mine' : o.name })),
              ].map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={view === option.id}
                  onClick={() => setView(option.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors',
                    view === option.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 bg-card border border-border px-3 py-1.5 rounded-lg shadow-sm text-xs">
            <Calendar size={14} className="text-muted-foreground shrink-0" />
            <input
              type="month"
              value={currentMonth}
              onChange={(e) => e.target.value && setCurrentMonth(e.target.value)}
              className="bg-transparent text-foreground font-medium outline-none cursor-pointer text-xs"
            />
          </div>

          {accounts.length > 0 && (
            <Link href="/statements">
              <Button size="sm" className="bg-primary hover:bg-primary/90 text-white shadow-sm font-medium gap-1.5">
                <Upload size={15} />
                Import Statement
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* ─── Needs Attention ──────────────────────────────────────────────── */}
      {!summaryLoading && summary && summary.uncategorizedCount > 0 && (
        <div className="px-4 py-3 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-center justify-between gap-3 text-xs text-amber-700 dark:text-amber-300">
          <div className="flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0 text-amber-500" />
            <span>
              <strong>{summary.uncategorizedCount}</strong> uncategorized transaction
              {summary.uncategorizedCount > 1 ? 's' : ''} in {monthLabel}
            </span>
          </div>
          <Link href="/transactions" className="font-semibold underline hover:opacity-80 shrink-0">
            Categorize &rarr;
          </Link>
        </div>
      )}

      {hasNoAccounts && (
        <Card className="bg-card/70 border border-dashed border-border rounded-2xl p-8 text-center">
          <div className="max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <Landmark size={24} />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">
                Connect your first account
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Add a bank account or credit card to import statements and track your monthly spending.
              </p>
            </div>
            <Button
              onClick={() => setIsAddAccountOpen(true)}
              className="bg-primary hover:bg-primary/90 text-white gap-2 font-medium"
            >
              <Plus size={16} />
              Add Account
            </Button>
          </div>
        </Card>
      )}

      {/* ─── Spend & Net Worth ────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2">
          {summaryLoading ? (
            <div className="h-80 rounded-xl bg-muted animate-pulse" />
          ) : summary ? (
            <SpendOverviewCard summary={summary} month={currentMonth} />
          ) : (
            <Card className="bg-card border-border p-8 text-center text-xs text-muted-foreground">
              Could not load your spending for {monthLabel}. Refresh to try again.
            </Card>
          )}
        </div>
        <NetWorthWidget
          ownerId={view !== 'household' ? view : owners.length > 1 ? 'all' : defaultOwner?.id}
          title={netWorthTitle}
        />
      </div>

      {/* ─── Top Spending Categories ──────────────────────────────────────── */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base text-foreground flex items-center gap-2">
              <PieChart size={18} className="text-primary" />
              Where it went
            </CardTitle>
            <Link href="/insights">
              <Button variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground">
                Insights &rarr;
              </Button>
            </Link>
          </div>
        </CardHeader>

        <CardContent>
          {!summaryLoading && summary && summary.movers.length > 0 && (
            <p className="text-xs text-muted-foreground mb-4">
              Biggest changes:{' '}
              {summary.movers
                .map((m) => `${m.name} ${m.diff > 0 ? '▲' : '▼'} ${formatINR(Math.abs(m.diff))}`)
                .join(' · ')}
            </p>
          )}
          {summaryLoading ? (
            <div className="py-10 flex flex-col items-center justify-center text-muted-foreground">
              <Loader2 className="animate-spin h-6 w-6 mb-2" />
              <span className="text-xs">Loading spending categories...</span>
            </div>
          ) : !summary || summary.categories.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground text-xs border border-dashed border-border/70 rounded-xl">
              <PieChart size={28} className="mx-auto mb-2 opacity-30" />
              <p className="font-medium text-foreground/80">No spending recorded for {monthLabel}</p>
              <Link href="/statements" className="inline-block mt-3">
                <Button variant="outline" size="sm" className="text-xs">
                  Import Statement
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {summary.categories.map((cat) => (
                <div key={cat.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-medium text-foreground min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color || '#3b82f6' }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono shrink-0">
                      <span className="text-foreground font-semibold">{formatINR(cat.amount)}</span>
                      <span className="text-muted-foreground text-2xs">({cat.percentage.toFixed(1)}%)</span>
                      {cat.diff !== null && (
                        <span
                          className={cn(
                            'w-20 text-right text-2xs',
                            cat.diff > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          {Math.abs(cat.diff) < 1 ? '' : `${cat.diff > 0 ? '▲' : '▼'} ${formatINR(Math.abs(cat.diff))}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(2, cat.percentage))}%`,
                        backgroundColor: cat.color || '#3b82f6',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ─── Add Account Modal ────────────────────────────────────────────── */}
      <AddAccountDialog
        open={isAddAccountOpen}
        onOpenChange={setIsAddAccountOpen}
        onSuccess={handleAccountCreated}
      />
    </div>
  )
}
