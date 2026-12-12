'use client'

import Link from 'next/link'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, parseISO } from 'date-fns'
import { TrendingDown, TrendingUp } from 'lucide-react'
import type { DashboardSummary } from '@wridhy/types'
import { Card, CardContent } from '@/components/ui/card'
import { formatINR } from '@/lib/format'
import { cn } from '@/lib/utils'

const monthName = (month: string, pattern: string) => format(parseISO(`${month}-01`), pattern)

const compactINR = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })

export function SpendOverviewCard({ summary, month }: { summary: DashboardSummary; month: string }) {
  const { comparison, totalSpend, totalIncome, netFlow, trend, accounts } = summary
  const up = comparison !== null && comparison.diff > 0

  return (
    <Card className="bg-card border-border h-full">
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Spent in {monthName(month, 'MMMM')}
            </span>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
              <span className="text-2xl xl:text-3xl font-bold tracking-tight font-mono tabular-nums text-foreground">
                {formatINR(totalSpend)}
              </span>
              {comparison && (
                <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 font-mono font-medium',
                      up ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                    {formatINR(Math.abs(comparison.diff))} {up ? 'more' : 'less'}
                  </span>
                  than {comparison.sameDays ? 'the same days in ' : ''}
                  {monthName(comparison.previousMonth, 'MMMM')}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              {totalIncome === 0 ? (
                `No income imported for ${monthName(month, 'MMMM')}`
              ) : (
                <>
                  Income <span className="font-mono">{formatINR(totalIncome)}</span> · Net flow{' '}
                  <span
                    className={cn(
                      'font-mono font-medium',
                      netFlow >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    )}
                  >
                    {netFlow >= 0 ? '+' : ''}
                    {formatINR(netFlow)}
                  </span>
                </>
              )}
            </p>
          </div>
          <Link href="/insights" className="text-xs text-muted-foreground hover:text-foreground shrink-0">
            Insights &rarr;
          </Link>
        </div>

        <div className="h-48 w-full [--spend:#2a78d6] [--income:#008300] dark:[--spend:#3987e5]" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ top: 0, right: 0, left: 0, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="month"
                tickFormatter={(m: string) => monthName(m, 'MMM')}
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              />
              <YAxis
                width={48}
                tickFormatter={(v: number) => `₹${compactINR.format(v)}`}
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              />
              <Tooltip
                cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                labelStyle={{ color: 'var(--popover-foreground)' }}
                itemStyle={{ color: 'var(--popover-foreground)' }}
                labelFormatter={(m) => monthName(String(m), 'MMMM yyyy')}
                formatter={(value) => formatINR(Number(value))}
              />
              <Legend
                verticalAlign="top"
                align="right"
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ fontSize: '11px', paddingBottom: '8px' }}
                formatter={(name) => <span className="text-muted-foreground">{name}</span>}
              />
              <Bar name="Spend" dataKey="spend" fill="var(--spend)" radius={[4, 4, 0, 0]} maxBarSize={18} />
              <Bar name="Income" dataKey="income" fill="var(--income)" radius={[4, 4, 0, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* The same figures for screen readers */}
        <table className="sr-only">
          <caption>Spend and income for the last six months</caption>
          <thead>
            <tr>
              <th>Month</th>
              <th>Spend</th>
              <th>Income</th>
            </tr>
          </thead>
          <tbody>
            {trend.map((t) => (
              <tr key={t.month}>
                <th>{monthName(t.month, 'MMMM yyyy')}</th>
                <td>{formatINR(t.spend)}</td>
                <td>{formatINR(t.income)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {accounts.length > 0 && (
          <p className="text-2xs text-muted-foreground border-t border-border pt-3">
            Latest transactions:{' '}
            {accounts
              .map((a) => `${a.name} ${a.lastDate ? format(parseISO(a.lastDate), 'd MMM yyyy') : 'none yet'}`)
              .join(' · ')}
            {comparison && comparison.excludedAccounts.length > 0 &&
              `. Comparison leaves out ${comparison.excludedAccounts.join(', ')}.`}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
