'use client'

import { MaskAmounts } from '@/components/privacy/MaskAmounts'
import { ownerColor } from '@/lib/owner-color'
import { useState } from 'react'
import { ArrowDownLeft, ChevronDown, FileSpreadsheet, TrendingUp, User, Users, Zap } from 'lucide-react'
import { InvoiceExportMenu } from '@/components/invoices/InvoiceExportMenu'
import { SettlementSection } from '@/components/invoices/SettlementSection'
import {
  formatINR,
  formatLongDate,
  formatMonth,
  formatShortDate,
  type InvoiceDetail,
} from '@/lib/invoice-types'
import { cn } from '@/lib/utils'

interface InvoicePaperAnalysisProps {
  invoice: InvoiceDetail
}

export function InvoicePaperAnalysis({ invoice }: InvoicePaperAnalysisProps) {
  const analysis = invoice.analysis
  const [selectedMemberKey, setSelectedMemberKey] = useState<string>('all')
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())

  if (!analysis) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-border bg-card/50 p-10 text-center text-muted-foreground">
        No analysis data available. Add statements to this invoice first.
      </div>
    )
  }

  const toggleCategoryExpand = (ownerKey: string, categoryId: string | null, categoryName: string) => {
    const key = `${ownerKey}:${categoryId ?? 'uncategorized'}:${categoryName}`
    setExpandedCategories((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const activeOwner =
    selectedMemberKey === 'all'
      ? null
      : analysis.ownerTotals.find((o) => `${o.ownerId ?? 'unassigned'}:${o.name}` === selectedMemberKey) ??
        null

  const activeOwnerCat =
    selectedMemberKey === 'all'
      ? null
      : analysis.ownerCategoryTotals.find(
          (o) => `${o.ownerId ?? 'unassigned'}:${o.name}` === selectedMemberKey
        ) ?? null

  const totalSpend = activeOwner ? activeOwner.spendingTotal ?? 0 : analysis.totalSpend ?? 0
  const regularSpend = activeOwner ? activeOwner.regularSpendingTotal ?? 0 : analysis.regularSpend ?? 0
  const oneTimeSpend = activeOwner ? activeOwner.oneTimeSpendingTotal ?? 0 : analysis.oneTimeSpend ?? 0
  const totalInvestments = activeOwner
    ? activeOwner.investmentTotal ?? 0
    : analysis.totalInvestments ?? 0
  const regularInvestments = activeOwner
    ? activeOwner.regularInvestmentTotal ?? 0
    : analysis.regularInvestments ?? 0
  const oneTimeInvestments = activeOwner
    ? activeOwner.oneTimeInvestmentTotal ?? 0
    : analysis.oneTimeInvestments ?? 0
  const totalIncome = activeOwner
    ? activeOwner.incomeTotal ?? 0
    : analysis.totalIncome ?? 0
  const regularIncome = activeOwner
    ? activeOwner.regularIncomeTotal ?? 0
    : analysis.regularIncome ?? 0
  const oneTimeIncome = activeOwner
    ? activeOwner.oneTimeIncomeTotal ?? 0
    : analysis.oneTimeIncome ?? 0
  const totalOutflow = activeOwner ? activeOwner.total : analysis.totalOutflow ?? 0
  const householdOutflow = analysis.totalOutflow ?? 0
  const netFlow = totalIncome - totalOutflow

  const displayedCategories = activeOwnerCat
    ? activeOwnerCat.categories
    : analysis.categoryTotals

  const incomeCategories = displayedCategories.filter((c) => c.type === 'income')
  const expenseCategories = displayedCategories.filter(
    (c) => c.type !== 'investment' && c.type !== 'income'
  )
  const investmentCategories = displayedCategories.filter((c) => c.type === 'investment')
  const hasIncome = totalIncome !== 0 || incomeCategories.length > 0
  const hasHouseholdIncome = (analysis.totalIncome ?? 0) !== 0

  const displayedMemberBreakdowns = activeOwnerCat
    ? [activeOwnerCat]
    : analysis.ownerCategoryTotals

  return (
    <div className="space-y-4">
      {/* Toolbar above the paper sheet */}
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
        {/* Member Scope Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedMemberKey('all')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              selectedMemberKey === 'all'
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-card/60 text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <Users size={12} />
            All Members
          </button>
          {analysis.ownerTotals.map((owner) => {
            const key = `${owner.ownerId ?? 'unassigned'}:${owner.name}`
            const active = selectedMemberKey === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedMemberKey(key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-card/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: ownerColor(owner.color) }}
                />
                {owner.name}
              </button>
            )
          })}
        </div>

        {/* PDF Export Controls (for generated invoices) */}
        <InvoiceExportMenu invoice={invoice} size="sm" />
      </div>

      {/* Crisp Printed Paper Sheet */}
      <article className="on-paper mx-auto max-w-4xl overflow-hidden rounded-lg border border-stone-300/90 bg-[#fcfbf7] text-stone-900 shadow-[0_14px_40px_-10px_rgba(0,0,0,0.35)]">
        {/* Top ink bar */}
        <div className="h-1.5 w-full bg-stone-900" />

        <div className="p-6 sm:p-10 space-y-8">
          {/* Masthead */}
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-300 pb-6">
            <div className="space-y-1.5">
              <p className="text-2xs font-bold uppercase tracking-[0.26em] text-stone-500">
                {activeOwner
                  ? `Member Financial Statement · ${activeOwner.name}`
                  : 'Household Financial Statement'}
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-stone-950">
                {invoice.name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                <span className="font-medium text-stone-800">
                  {formatMonth(invoice.invoiceMonth)}
                </span>
                <span>·</span>
                <span>
                  Statements:{' '}
                  {invoice.statements.map((s) => s.accountName).join(', ') || 'None'}
                </span>
              </div>
            </div>

            <div className="text-right space-y-1.5">
              <span
                className={cn(
                  'inline-block rounded border px-2.5 py-0.5 text-2xs font-bold uppercase tracking-[0.18em]',
                  invoice.status === 'generated'
                    ? 'border-emerald-700/40 bg-emerald-50 text-emerald-800'
                    : 'border-amber-700/40 bg-amber-50 text-amber-800'
                )}
              >
                {invoice.status}
              </span>
              <p className="text-xs text-stone-500">
                {invoice.generatedAt
                  ? `Generated ${formatLongDate(invoice.generatedAt)}`
                  : `Updated ${formatLongDate(invoice.updatedAt)}`}
              </p>
              <p className="text-2xs font-mono text-stone-500">
                {invoice.transactions.length} transactions
              </p>
            </div>
          </header>

          {/* Executive Summary */}
          <section
            className={cn(
              'grid gap-4',
              hasIncome ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
            )}
          >
            {hasIncome && (
              <div className="rounded-md border border-stone-200 bg-white/80 p-4">
                <p className="text-2xs font-bold uppercase tracking-[0.18em] text-stone-500">
                  Total Income
                </p>
                <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-sky-700">
                  {totalIncome < 0 ? '−' : ''}
                  {formatINR(totalIncome)}
                </p>
                <div className="mt-2 flex items-center justify-between border-t border-stone-100 pt-2 text-2xs text-stone-600">
                  <span>
                    Reg:{' '}
                    <strong className="font-mono font-semibold text-stone-800">
                      {formatINR(regularIncome)}
                    </strong>
                  </span>
                  <span>
                    1-Time:{' '}
                    <strong className="font-mono font-semibold text-amber-700">
                      {formatINR(oneTimeIncome)}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            <div className="rounded-md border border-stone-200 bg-white/80 p-4">
              <p className="text-2xs font-bold uppercase tracking-[0.18em] text-stone-500">
                Total Spendings
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-rose-700">
                {totalSpend < 0 ? '−' : ''}
                {formatINR(totalSpend)}
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-stone-100 pt-2 text-2xs text-stone-600">
                <span>
                  Reg:{' '}
                  <strong className="font-mono font-semibold text-stone-800">
                    {formatINR(regularSpend)}
                  </strong>
                </span>
                <span>
                  1-Time:{' '}
                  <strong className="font-mono font-semibold text-amber-700">
                    {formatINR(oneTimeSpend)}
                  </strong>
                </span>
              </div>
            </div>

            <div className="rounded-md border border-stone-200 bg-white/80 p-4">
              <p className="text-2xs font-bold uppercase tracking-[0.18em] text-stone-500">
                Savings &amp; Investments
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-emerald-700">
                {formatINR(totalInvestments)}
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-stone-100 pt-2 text-2xs text-stone-600">
                <span>
                  Reg:{' '}
                  <strong className="font-mono font-semibold text-stone-800">
                    {formatINR(regularInvestments)}
                  </strong>
                </span>
                <span>
                  1-Time:{' '}
                  <strong className="font-mono font-semibold text-amber-700">
                    {formatINR(oneTimeInvestments)}
                  </strong>
                </span>
              </div>
            </div>

            <div className="rounded-md border border-stone-200 bg-stone-900 p-4 text-stone-50">
              <p className="text-2xs font-bold uppercase tracking-[0.18em] text-stone-400">
                Total Cash Outflow
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-white">
                {totalOutflow < 0 ? '−' : ''}
                {formatINR(totalOutflow)}
              </p>
              <p className="mt-2 border-t border-stone-700 pt-2 text-2xs text-stone-300">
                {activeOwner && householdOutflow > 0
                  ? `${((totalOutflow / householdOutflow) * 100).toFixed(1)}% of household outflow`
                  : hasIncome
                    ? <MaskAmounts text={`Net flow: ${netFlow >= 0 ? '+' : '−'}${formatINR(Math.abs(netFlow))}`} />
                    : 'Spendings + Investments'}
              </p>
            </div>
          </section>

          {/* Member Summary Table (only when viewing All Members) */}
          {!activeOwner && analysis.ownerTotals.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-stone-300 pb-1.5">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-stone-800">
                  <User size={13} className="text-stone-500" />
                  Member Summary (Who Spent What)
                </h3>
                <span className="text-2xs text-stone-500">
                  {analysis.ownerTotals.length} member{analysis.ownerTotals.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-stone-300 text-2xs font-bold uppercase tracking-wider text-stone-500">
                      <th className="py-2 pr-3 text-left">Member</th>
                      {hasHouseholdIncome && <th className="py-2 px-2 text-right">Income</th>}
                      <th className="py-2 px-2 text-right">Living Spend</th>
                      <th className="py-2 px-2 text-right">Regular</th>
                      <th className="py-2 px-2 text-right">One-Time</th>
                      <th className="py-2 px-2 text-right">Investments</th>
                      <th className="py-2 px-2 text-right">Net Outflow</th>
                      <th className="py-2 pl-2 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200/80">
                    {analysis.ownerTotals.map((owner) => {
                      const sharePct =
                        householdOutflow !== 0
                          ? ((owner.total / householdOutflow) * 100).toFixed(1)
                          : '0.0'
                      return (
                        <tr
                          key={`${owner.ownerId ?? 'unassigned'}-${owner.name}`}
                          className="hover:bg-stone-100/70"
                        >
                          <td className="py-2.5 pr-3 font-semibold text-stone-900">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: ownerColor(owner.color) }}
                              />
                              <span>{owner.name}</span>
                            </div>
                          </td>
                          {hasHouseholdIncome && (
                            <td className="py-2.5 px-2 text-right font-mono tabular-nums text-sky-700 font-medium">
                              {(owner.incomeTotal ?? 0) < 0 ? '−' : ''}
                              {formatINR(owner.incomeTotal ?? 0)}
                            </td>
                          )}
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-rose-700 font-medium">
                            {(owner.spendingTotal ?? 0) < 0 ? '−' : ''}
                            {formatINR(owner.spendingTotal ?? 0)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-stone-600">
                            {formatINR(owner.regularSpendingTotal ?? 0)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700">
                            {formatINR(owner.oneTimeSpendingTotal ?? 0)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700 font-medium">
                            {formatINR(owner.investmentTotal ?? 0)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-stone-950">
                            {owner.total < 0 ? '−' : ''}
                            {formatINR(owner.total)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-stone-500">
                            {sharePct}%
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-stone-300 bg-stone-100/80 font-bold text-stone-900">
                      <td className="py-2.5 pr-3">Household Total</td>
                      {hasHouseholdIncome && (
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-sky-700">
                          {formatINR(analysis.totalIncome ?? 0)}
                        </td>
                      )}
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-rose-700">
                        {formatINR(analysis.totalSpend ?? 0)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {formatINR(analysis.regularSpend ?? 0)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700">
                        {formatINR(analysis.oneTimeSpend ?? 0)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700">
                        {formatINR(analysis.totalInvestments ?? 0)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {formatINR(analysis.totalOutflow ?? 0)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums">100.0%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* Who owes whom: not shown for the Unassigned view */}
          {(!activeOwner || activeOwner.ownerId) && (
            <SettlementSection settlement={analysis.settlement} memberId={activeOwner?.ownerId} />
          )}

          {/* Income Category Ledger */}
          {incomeCategories.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-stone-300 pb-1.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-stone-800">
                  <ArrowDownLeft size={13} className="text-sky-700" />
                  Income
                </h3>
                <span className="font-mono text-xs font-bold text-sky-700">
                  {formatINR(totalIncome)}
                </span>
              </div>

              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-2xs font-semibold uppercase tracking-wider text-stone-500">
                    <th className="py-1.5 text-left">Category</th>
                    <th className="py-1.5 text-right">Amount</th>
                    <th className="py-1.5 pl-2 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/70">
                  {incomeCategories.map((cat) => {
                    const pct = totalIncome > 0 ? (cat.total / totalIncome) * 100 : 0
                    return (
                      <tr key={`${cat.categoryId ?? 'uncat'}-${cat.category}-inc`}>
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color ?? 'var(--viz-other)' }}
                            />
                            <span className="font-medium text-stone-800">{cat.category}</span>
                            {(cat.oneTimeTotal ?? 0) > 0 && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-2xs font-semibold text-amber-800">
                                <Zap size={8} />
                                <span className="font-mono">{formatINR(cat.oneTimeTotal ?? 0)}</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums font-semibold text-sky-800">
                          {formatINR(cat.total)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums text-stone-500">
                          {pct.toFixed(1)}%
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* Category Ledgers: Living Expenses & Savings/Investments */}
          <section className="grid gap-6 md:grid-cols-2">
            {/* Living Expenses */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-stone-300 pb-1.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-stone-800">
                  <FileSpreadsheet size={13} className="text-rose-700" />
                  Living Expenses
                </h3>
                <span className="font-mono text-xs font-bold text-rose-700">
                  {formatINR(totalSpend)}
                </span>
              </div>

              {expenseCategories.length > 0 ? (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-2xs font-semibold uppercase tracking-wider text-stone-500">
                      <th className="py-1.5 text-left">Category</th>
                      <th className="py-1.5 text-right">Amount</th>
                      <th className="py-1.5 pl-2 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200/70">
                    {expenseCategories.map((cat) => {
                      const pct = totalSpend > 0 ? (cat.total / totalSpend) * 100 : 0
                      return (
                        <tr key={`${cat.categoryId ?? 'uncat'}-${cat.category}`}>
                          <td className="py-2 pr-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: cat.color ?? 'var(--viz-other)' }}
                              />
                              <span className="font-medium text-stone-800">{cat.category}</span>
                              {(cat.oneTimeTotal ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-2xs font-semibold text-amber-800">
                                  <Zap size={8} />
                                  <span className="font-mono">{formatINR(cat.oneTimeTotal ?? 0)}</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums font-semibold text-stone-900">
                            {formatINR(cat.total)}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono tabular-nums text-stone-500">
                            {pct.toFixed(1)}%
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="py-4 text-center text-xs text-stone-500">No expense categories.</p>
              )}
            </div>

            {/* Savings & Investments */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-stone-300 pb-1.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-stone-800">
                  <TrendingUp size={13} className="text-emerald-700" />
                  Savings &amp; Investments
                </h3>
                <span className="font-mono text-xs font-bold text-emerald-700">
                  {formatINR(totalInvestments)}
                </span>
              </div>

              {investmentCategories.length > 0 ? (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-2xs font-semibold uppercase tracking-wider text-stone-500">
                      <th className="py-1.5 text-left">Category</th>
                      <th className="py-1.5 text-right">Amount</th>
                      <th className="py-1.5 pl-2 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200/70">
                    {investmentCategories.map((cat) => {
                      const pct =
                        totalInvestments > 0 ? (cat.total / totalInvestments) * 100 : 0
                      return (
                        <tr key={`${cat.categoryId ?? 'uncat'}-${cat.category}-inv`}>
                          <td className="py-2 pr-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: cat.color ?? 'var(--viz-other)' }}
                              />
                              <span className="font-medium text-stone-800">{cat.category}</span>
                            </div>
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums font-semibold text-emerald-800">
                            {formatINR(cat.total)}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono tabular-nums text-stone-500">
                            {pct.toFixed(1)}%
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="py-4 text-center text-xs text-stone-500">
                  No investment categories in this period.
                </p>
              )}
            </div>
          </section>

          {/* Detailed Member x Category Breakdown (Interactive Drill-down) */}
          {displayedMemberBreakdowns.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-stone-300 pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-stone-800">
                  Itemized Category Breakdown by Member
                </h3>
                <span className="text-2xs text-stone-500">
                  Click any category to inspect transactions
                </span>
              </div>

              <div className="space-y-4">
                {displayedMemberBreakdowns.map((owner) => {
                  const ownerKey = owner.ownerId ?? owner.name
                  return (
                    <div
                      key={`${ownerKey}-paper-block`}
                      className="rounded-md border border-stone-200 bg-white/70 overflow-hidden"
                    >
                      <div className="flex items-center justify-between border-b border-stone-200 bg-stone-100/70 px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: ownerColor(owner.color) }}
                          />
                          <span className="text-sm font-bold text-stone-900">{owner.name}</span>
                          <span className="text-2xs text-stone-500">
                            ({owner.categories.length} categories)
                          </span>
                        </div>
                        <span className="font-mono text-sm font-bold tabular-nums text-stone-950">
                          {owner.total < 0 ? '−' : ''}
                          {formatINR(owner.total)}
                        </span>
                      </div>

                      <div className="divide-y divide-stone-200/70">
                        {owner.categories.map((category) => {
                          const expandKey = `${ownerKey}:${category.categoryId ?? 'uncategorized'}:${category.category}`
                          const isExpanded = expandedCategories.has(expandKey)
                          const isInv = category.type === 'investment'
                          const isInc = category.type === 'income'

                          const matchingTxns = invoice.transactions.filter((t) => {
                            const catMatch = category.categoryId
                              ? t.categoryId === category.categoryId
                              : !t.categoryId
                            if (!catMatch) return false
                            return t.owners.some((o) =>
                              owner.ownerId ? o.ownerId === owner.ownerId : o.name === owner.name
                            )
                          })

                          return (
                            <div key={expandKey}>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleCategoryExpand(
                                    ownerKey,
                                    category.categoryId,
                                    category.category
                                  )
                                }
                                className="flex w-full items-center justify-between px-4 py-2 text-left text-xs hover:bg-stone-100/70 transition-colors"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-stone-800">
                                    {category.category}
                                  </span>
                                  {isInc && (
                                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-2xs font-semibold text-sky-800">
                                      Income
                                    </span>
                                  )}
                                  {isInv && (
                                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-2xs font-semibold text-emerald-800">
                                      Savings
                                    </span>
                                  )}
                                  {(category.oneTimeTotal ?? 0) > 0 && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-2xs font-mono font-semibold text-amber-800">
                                      <Zap size={8} />
                                      {formatINR(category.oneTimeTotal ?? 0)}
                                    </span>
                                  )}
                                  <span className="text-2xs text-stone-500">
                                    ({matchingTxns.length})
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={cn(
                                      'font-mono font-semibold tabular-nums',
                                      isInc
                                        ? 'text-sky-700'
                                        : isInv
                                          ? 'text-emerald-700'
                                          : 'text-stone-900'
                                    )}
                                  >
                                    {formatINR(category.total)}
                                  </span>
                                  <ChevronDown
                                    size={13}
                                    className={cn(
                                      'text-stone-500 transition-transform duration-150',
                                      isExpanded && 'rotate-180'
                                    )}
                                  />
                                </div>
                              </button>

                              {isExpanded && (
                                <div className="border-t border-stone-200/70 bg-stone-50/90 px-4 py-2 space-y-1.5">
                                  {matchingTxns.length === 0 ? (
                                    <p className="py-2 text-center text-2xs text-stone-500">
                                      No items found
                                    </p>
                                  ) : (
                                    matchingTxns.map((txn) => {
                                      const ownerShare = txn.owners.find((o) =>
                                        owner.ownerId
                                          ? o.ownerId === owner.ownerId
                                          : o.name === owner.name
                                      )
                                      const shareAmount = ownerShare
                                        ? Math.abs(parseFloat(ownerShare.amount))
                                        : 0
                                      const signedAmount = isInc
                                        ? txn.type === 'credit'
                                          ? shareAmount
                                          : -shareAmount
                                        : txn.type === 'credit'
                                          ? -shareAmount
                                          : shareAmount

                                      return (
                                        <div
                                          key={txn.id}
                                          className="flex items-center justify-between border-b border-stone-200/50 last:border-b-0 py-1.5 text-2xs"
                                        >
                                          <div className="min-w-0 flex-1 pr-3">
                                            <div className="flex items-center gap-1.5">
                                              <span className="font-mono text-2xs text-stone-500 shrink-0">
                                                {formatShortDate(txn.date)}
                                              </span>
                                              <span className="truncate font-medium text-stone-800">
                                                {txn.description}
                                              </span>
                                              {txn.isOneTime && (
                                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-2xs font-semibold text-amber-800 shrink-0">
                                                  One-Time
                                                </span>
                                              )}
                                            </div>
                                            {ownerShare && (
                                              <p className="mt-0.5 text-2xs font-mono text-stone-500">
                                                Share: {ownerShare.percentage}% of{' '}
                                                {formatINR(txn.amount)}
                                              </p>
                                            )}
                                          </div>
                                          <span
                                            className={cn(
                                              'font-mono font-semibold tabular-nums whitespace-nowrap',
                                              isInc
                                                ? signedAmount >= 0
                                                  ? 'text-sky-700'
                                                  : 'text-rose-700'
                                                : signedAmount < 0
                                                  ? 'text-emerald-700'
                                                  : isInv
                                                    ? 'text-emerald-700'
                                                    : 'text-rose-700'
                                            )}
                                          >
                                            {signedAmount < 0 ? '−' : isInc ? '+' : ''}
                                            {formatINR(Math.abs(signedAmount))}
                                          </span>
                                        </div>
                                      )
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* Document Footer */}
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-300 pt-4 text-2xs uppercase tracking-wider text-stone-500">
            <span>
              Prepared for {activeOwner ? activeOwner.name : 'All Household Members'}
            </span>
            <span>Wridhy Statement · {formatMonth(invoice.invoiceMonth)}</span>
          </footer>
        </div>
      </article>
    </div>
  )
}
