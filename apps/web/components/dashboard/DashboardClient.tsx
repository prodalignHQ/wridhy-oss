'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import {
  Landmark,
  CreditCard,
  Plus,
  TrendingUp,
  TrendingDown,
  Calendar,
  AlertCircle,
  PieChart,
  Building2,
  FileText,
  Loader2,
} from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { formatINR } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { NetWorthWidget } from '@/components/networth/NetWorthWidget'
import { AddAccountDialog } from '@/components/accounts/AddAccountDialog'
import { PendingHouseholdInviteBanner } from '@/components/dashboard/PendingHouseholdInviteBanner'
import { MonthlyInsight } from '@momoney/types'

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
  const [owners, setOwners] = useState<Owner[]>([])
  const [insights, setInsights] = useState<MonthlyInsight | null>(null)

  const [insightsLoading, setInsightsLoading] = useState(false)
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false)

  // Fetch accounts and owners
  const loadInitialData = useCallback(async () => {
    try {
      const [accList, ownerList] = await Promise.all([
        apiClient.fetch<Account[]>('/v1/accounts').catch(() => []),
        apiClient.fetch<Owner[]>('/v1/owners').catch(() => []),
      ])
      setAccounts(accList)
      setOwners(ownerList)
    } catch (err) {
      console.error('Failed to load dashboard data', err)
      toast.error('Failed to load some dashboard data')
    }
  }, [])

  // Fetch monthly spending insights
  const loadInsights = useCallback(async (month: string) => {
    setInsightsLoading(true)
    try {
      const data = await apiClient.fetch<MonthlyInsight>(`/v1/insights/monthly?month=${month}&mode=transaction`).catch(() => null)
      setInsights(data)
    } catch (err) {
      console.error('Failed to load insights', err)
    } finally {
      setInsightsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadInitialData()
  }, [loadInitialData])

  useEffect(() => {
    loadInsights(currentMonth)
  }, [currentMonth, loadInsights])

  const defaultOwner = owners.find((o) => o.isDefault) || owners[0]

  const bankAccounts = accounts.filter((a) => a.accountType === 'bank')
  const creditCards = accounts.filter((a) => a.accountType === 'credit_card')
  const otherAccounts = accounts.filter((a) => a.accountType !== 'bank' && a.accountType !== 'credit_card')

  const totalSpend = insights ? parseFloat(insights.totalSpend) : 0
  const totalIncome = insights ? parseFloat(insights.totalIncome) : 0
  const netFlow = insights ? parseFloat(insights.netFlow) : 0

  const handleAccountCreated = () => {
    loadInitialData()
  }

  const formatAccountType = (type: string) => {
    switch (type) {
      case 'bank': return 'Bank'
      case 'credit_card': return 'Credit Card'
      case 'wallet': return 'Wallet'
      case 'investment': return 'Investment'
      default: return type
    }
  }

  const displayName = defaultOwner?.name || userName || (userEmail ? userEmail.split('@')[0] : 'there')
  const monthLabel = format(new Date(`${currentMonth}-01`), 'MMMM yyyy')
  const shortMonthLabel = format(new Date(`${currentMonth}-01`), 'MMM yyyy')

  return (
    <div className="space-y-6 pb-12">
      <PendingHouseholdInviteBanner />

      {/* ─── Header & Period Selector ─────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Welcome back, {displayName} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Financial overview for {monthLabel}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 bg-card border border-border px-3 py-1.5 rounded-lg shadow-sm text-xs">
            <Calendar size={14} className="text-muted-foreground shrink-0" />
            <input
              type="month"
              value={currentMonth}
              onChange={(e) => e.target.value && setCurrentMonth(e.target.value)}
              className="bg-transparent text-foreground font-medium outline-none cursor-pointer text-xs"
            />
          </div>

          <Button
            onClick={() => setIsAddAccountOpen(true)}
            size="sm"
            className="bg-primary hover:bg-primary/90 text-white shadow-sm font-medium gap-1.5"
          >
            <Plus size={15} />
            Add Account
          </Button>
        </div>
      </div>

      {/* ─── Top Financial Metric Cards ───────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Personal Net Worth */}
        <NetWorthWidget
          ownerId={defaultOwner?.id}
          ownerName={defaultOwner?.name || 'You'}
        />

        {/* 2. Monthly Spend Card */}
        <Link href="/insights" className="block focus:outline-none focus:ring-2 focus:ring-primary/50 rounded-xl h-full">
          <Card className="bg-card border-border hover:border-primary/40 hover:shadow-md transition-all duration-300 cursor-pointer group h-full">
            <CardContent className="p-5 flex flex-col justify-between h-full">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground group-hover:text-foreground/90 transition-colors truncate">
                  Monthly Spend
                </span>
                <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                  <TrendingDown size={14} />
                </div>
              </div>

              <div className="flex flex-col">
                {insightsLoading ? (
                  <div className="h-8 w-28 bg-muted rounded animate-pulse" />
                ) : (
                  <span className="text-2xl xl:text-3xl font-bold tracking-tight font-mono tabular-nums text-foreground">
                    {formatINR(totalSpend)}
                  </span>
                )}
                <p className="text-xs text-muted-foreground mt-1.5 truncate">
                  {shortMonthLabel} expenses
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* 3. Monthly Income & Net Flow */}
        <Link href="/insights" className="block focus:outline-none focus:ring-2 focus:ring-primary/50 rounded-xl h-full">
          <Card className="bg-card border-border hover:border-primary/40 hover:shadow-md transition-all duration-300 cursor-pointer group h-full">
            <CardContent className="p-5 flex flex-col justify-between h-full">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground group-hover:text-foreground/90 transition-colors truncate">
                  Monthly Income
                </span>
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                  <TrendingUp size={14} />
                </div>
              </div>

              <div className="flex flex-col">
                {insightsLoading ? (
                  <div className="h-8 w-28 bg-muted rounded animate-pulse" />
                ) : (
                  <span className="text-2xl xl:text-3xl font-bold tracking-tight font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatINR(totalIncome)}
                  </span>
                )}
                <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1 truncate">
                  <span>Net flow:</span>
                  <span className={cn('font-mono font-medium', netFlow >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500')}>
                    {netFlow >= 0 ? '+' : ''}{formatINR(netFlow)}
                  </span>
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* 4. Connected Accounts Overview */}
        <Link href="/accounts" className="block focus:outline-none focus:ring-2 focus:ring-primary/50 rounded-xl h-full">
          <Card className="bg-card border-border hover:border-primary/40 hover:shadow-md transition-all duration-300 cursor-pointer group h-full">
            <CardContent className="p-5 flex flex-col justify-between h-full">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground group-hover:text-foreground/90 transition-colors truncate">
                  Accounts
                </span>
                <div className="w-7 h-7 rounded-lg bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0">
                  <Building2 size={14} />
                </div>
              </div>

              <div className="flex flex-col">
                <span className="text-2xl xl:text-3xl font-bold tracking-tight font-mono tabular-nums text-foreground">
                  {accounts.length}
                </span>
                <p className="text-xs text-muted-foreground mt-1.5 truncate">
                  {bankAccounts.length} Bank{bankAccounts.length === 1 ? '' : 's'} · {creditCards.length} Card{creditCards.length === 1 ? '' : 's'}
                  {otherAccounts.length > 0 && ` · ${otherAccounts.length} Other`}
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* ─── Accounts Section ─────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Landmark size={18} className="text-primary" />
            Accounts
            <Badge variant="secondary" className="text-xs font-mono">
              {accounts.length}
            </Badge>
          </h2>

          <Link href="/accounts">
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground">
              Manage &rarr;
            </Button>
          </Link>
        </div>

        {accounts.length === 0 ? (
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
        ) : (
          <div
            className={cn(
              'grid grid-cols-1 gap-4',
              accounts.length === 1 ? 'sm:grid-cols-1' : accounts.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
            )}
          >
            {accounts.map((acc) => {
              const isCard = acc.accountType === 'credit_card'
              return (
                <Card
                  key={acc.id}
                  className="bg-card border-border hover:border-border/80 transition-all rounded-xl p-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs uppercase shrink-0',
                        isCard
                          ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                          : 'bg-primary/10 text-primary border border-primary/20'
                      )}
                    >
                      {isCard ? <CreditCard size={18} /> : acc.bankName.substring(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-semibold text-foreground text-sm truncate" title={acc.accountName}>
                          {acc.accountName}
                        </h4>
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-medium uppercase tracking-wider shrink-0 bg-muted text-muted-foreground"
                        >
                          {formatAccountType(acc.accountType)}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{acc.bankName}</p>
                    </div>
                  </div>

                  <Link
                    href={`/statements?accountId=${acc.id}`}
                    className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-medium shrink-0"
                  >
                    <FileText size={13} />
                    Import
                  </Link>
                </Card>
              )
            })}
          </div>
        )}
      </div>

      {/* ─── Top Spending Categories ──────────────────────────────────────── */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <PieChart size={18} className="text-primary" />
              Top Spending Categories ({monthLabel})
            </CardTitle>
            <Link href="/insights">
              <Button variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground">
                Insights &rarr;
              </Button>
            </Link>
          </div>
        </CardHeader>

        <CardContent>
          {insightsLoading ? (
            <div className="py-10 flex flex-col items-center justify-center text-muted-foreground">
              <Loader2 className="animate-spin h-6 w-6 mb-2" />
              <span className="text-xs">Loading spending categories...</span>
            </div>
          ) : !insights || insights.topCategories.length === 0 ? (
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
              {insights.topCategories.map((cat) => (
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
                      <span className="text-muted-foreground text-[11px]">({cat.percentage.toFixed(1)}%)</span>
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

        {insights && insights.uncategorizedCount > 0 && (
          <div className="px-6 py-3 bg-amber-500/5 border-t border-amber-500/20 flex items-center justify-between text-xs text-amber-700 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0 text-amber-500" />
              <span>
                You have <strong>{insights.uncategorizedCount}</strong> uncategorized transaction
                {insights.uncategorizedCount > 1 ? 's' : ''} this month.
              </span>
            </div>
            <Link href="/transactions" className="font-semibold underline hover:opacity-80">
              Categorize &rarr;
            </Link>
          </div>
        )}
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
