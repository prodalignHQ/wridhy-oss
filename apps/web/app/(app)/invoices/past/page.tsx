'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  FileText,
  History,
  Plus,
  Receipt,
  Search,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PrivacyFlip } from '@/components/privacy/PrivacyFlip'
import { InvoiceDetailView } from '@/components/invoices/InvoiceDetailView'
import {
  formatINR,
  formatLongDate,
  formatMonth,
  type InvoiceDetail,
  type InvoiceOwner,
  type InvoiceStatementOption,
  type InvoiceSummary,
} from '@/lib/invoice-types'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'

function PastInvoicesContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const selectedId = searchParams.get('id')

  const [invoices, setInvoices] = useState<InvoiceSummary[]>([])
  const [statements, setStatements] = useState<InvoiceStatementOption[]>([])
  const [owners, setOwners] = useState<InvoiceOwner[]>([])
  const [activeInvoice, setActiveInvoice] = useState<InvoiceDetail | null>(null)

  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState<'all' | 'generated' | 'draft'>('all')
  const [search, setSearch] = useState('')

  const loadListData = useCallback(async () => {
    try {
      const [invoiceList, statementList, ownerList] = await Promise.all([
        apiClient.fetch<InvoiceSummary[]>('/v1/invoices'),
        apiClient.fetch<InvoiceStatementOption[]>('/v1/statements'),
        apiClient.fetch<InvoiceOwner[]>('/v1/owners'),
      ])
      setInvoices(invoiceList)
      setStatements(statementList)
      setOwners(ownerList)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load past invoices')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadInvoiceDetail = useCallback(async (invoiceId: string, backgroundRefresh = false) => {
    if (!backgroundRefresh) setDetailLoading(true)
    try {
      const detail = await apiClient.fetch<InvoiceDetail>(`/v1/invoices/${invoiceId}`)
      setActiveInvoice(detail)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load invoice')
    } finally {
      if (!backgroundRefresh) setDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadListData()
  }, [loadListData])

  useEffect(() => {
    if (!selectedId) {
      setActiveInvoice(null)
      return
    }
    void loadInvoiceDetail(selectedId)
  }, [selectedId, loadInvoiceDetail])

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase()
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false
      if (!q) return true
      const monthLabel = formatMonth(inv.invoiceMonth).toLowerCase()
      const stmtMatch = inv.statements.some((s) => s.accountName.toLowerCase().includes(q))
      return inv.name.toLowerCase().includes(q) || monthLabel.includes(q) || stmtMatch
    })
  }, [invoices, statusFilter, search])

  const generatedCount = useMemo(
    () => invoices.filter((i) => i.status === 'generated').length,
    [invoices]
  )
  const draftCount = useMemo(
    () => invoices.filter((i) => i.status === 'draft').length,
    [invoices]
  )

  const handleSelectInvoice = (invoiceId: string) => {
    router.push(`/invoices/past?id=${encodeURIComponent(invoiceId)}`)
  }

  const handleBackToCards = () => {
    router.push('/invoices/past')
  }

  const handleRefreshList = async () => {
    await loadListData()
  }

  const handleDeleted = async () => {
    await loadListData()
    router.push('/invoices/past')
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Loading past invoices...</div>
      </div>
    )
  }

  // Detail View when an invoice card is clicked
  if (selectedId) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleBackToCards}
              className="gap-2 border-border text-foreground/90 hover:bg-muted"
            >
              <ArrowLeft size={15} />
              Back to Past Invoices
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <PrivacyFlip />
            <Link href="/invoices?new=1">
              <Button size="sm" className="gap-2 bg-primary text-white hover:bg-primary">
                <Plus size={15} />
                Create Invoice
              </Button>
            </Link>
          </div>
        </div>

        {detailLoading ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-border bg-card/40">
            <div className="text-muted-foreground">Loading invoice...</div>
          </div>
        ) : !activeInvoice ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card/40">
            <p className="text-muted-foreground">Invoice not found.</p>
            <Button variant="outline" size="sm" onClick={handleBackToCards}>
              Return to Past Invoices
            </Button>
          </div>
        ) : (
          <InvoiceDetailView
            invoice={activeInvoice}
            owners={owners}
            statements={statements}
            onReloadDetail={loadInvoiceDetail}
            onRefreshList={handleRefreshList}
            onDeleted={handleDeleted}
            defaultTab="analysis"
          />
        )}
      </div>
    )
  }

  // Cards Grid View
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Past Invoices</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Browse generated statements and drafts with summary totals, analysis, and PDF exports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PrivacyFlip />
          <Link href="/invoices">
            <Button variant="outline" size="sm" className="gap-2 border-border text-foreground/90">
              <FileText size={15} />
              Invoice Workspace
            </Button>
          </Link>
          <Link href="/invoices?new=1">
            <Button className="gap-2 bg-primary text-white hover:bg-primary">
              <Plus size={16} />
              Create Invoice
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/40 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'all' as const, label: `All (${invoices.length})` },
            { key: 'generated' as const, label: `Generated (${generatedCount})` },
            { key: 'draft' as const, label: `Drafts (${draftCount})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                statusFilter === tab.key
                  ? 'bg-primary text-white'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, month, or account..."
            className="h-9 border-border bg-background pl-8 text-xs text-foreground"
          />
        </div>
      </div>

      {/* Cards Grid */}
      {filteredInvoices.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/30 py-16 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
            <History size={24} className="text-muted-foreground/70" />
          </div>
          <p className="text-base font-semibold text-foreground">No invoices found</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            {invoices.length === 0
              ? 'Create your first invoice draft from monthly statements to get started.'
              : 'Try clearing your search or switching the status filter.'}
          </p>
          {invoices.length === 0 && (
            <Link href="/invoices?new=1" className="mt-4">
              <Button size="sm" className="gap-2 bg-primary text-white">
                <Plus size={15} />
                Create Invoice
              </Button>
            </Link>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredInvoices.map((invoice) => {
            const summary = invoice.summary
            return (
              <button
                key={invoice.id}
                type="button"
                onClick={() => handleSelectInvoice(invoice.id)}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-card/50 p-5 text-left transition-all hover:border-primary/50 hover:bg-card/80 hover:shadow-md"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                            invoice.status === 'draft'
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          )}
                        >
                          {invoice.status}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Calendar size={11} />
                          {formatMonth(invoice.invoiceMonth)}
                        </span>
                      </div>
                      <h3 className="truncate text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                        {invoice.name}
                      </h3>
                    </div>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background/60 text-muted-foreground group-hover:border-primary/40 group-hover:text-primary transition-colors">
                      <ArrowUpRight size={15} />
                    </div>
                  </div>

                  {/* Summary Metrics */}
                  {summary ? (
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-border/70 bg-background/60 p-3">
                      <div>
                        <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          <Wallet size={10} className="text-rose-400" />
                          Spend
                        </p>
                        <p className="mt-1 font-mono text-xs font-bold text-rose-400 truncate">
                          {formatINR(summary.totalSpend)}
                        </p>
                      </div>
                      <div>
                        <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          <TrendingUp size={10} className="text-emerald-400" />
                          Invest
                        </p>
                        <p className="mt-1 font-mono text-xs font-bold text-emerald-400 truncate">
                          {formatINR(summary.totalInvestments)}
                        </p>
                      </div>
                      <div>
                        <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          <Receipt size={10} className="text-primary" />
                          Outflow
                        </p>
                        <p className="mt-1 font-mono text-xs font-bold text-foreground truncate">
                          {formatINR(summary.totalOutflow)}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* Member Share Pills */}
                  {summary && summary.ownerTotals.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {summary.ownerTotals.map((owner) => (
                        <span
                          key={`${invoice.id}-${owner.ownerId ?? owner.name}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-2.5 py-0.5 text-[11px] text-foreground/85"
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: owner.color ?? '#71717a' }}
                          />
                          <span className="font-medium">{owner.name}:</span>
                          <span className="font-mono text-muted-foreground">
                            {formatINR(owner.total)}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card Footer: Statements & Metadata */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
                  <div className="flex flex-wrap gap-1.5 min-w-0">
                    {invoice.statements.slice(0, 2).map((s) => (
                      <span
                        key={s.id}
                        className="truncate rounded-md border border-border bg-background/60 px-2 py-0.5 text-[10px] text-foreground/75"
                      >
                        {s.accountName}
                      </span>
                    ))}
                    {invoice.statements.length > 2 && (
                      <span className="rounded-md border border-border bg-background/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                        +{invoice.statements.length - 2} more
                      </span>
                    )}
                  </div>
                  <span className="shrink-0">
                    {summary ? `${summary.transactionCount} txns · ` : ''}
                    {invoice.generatedAt
                      ? formatLongDate(invoice.generatedAt)
                      : formatLongDate(invoice.updatedAt)}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function PastInvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground">Loading past invoices...</div>
      }
    >
      <PastInvoicesContent />
    </Suspense>
  )
}
