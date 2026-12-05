'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { History, Plus, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PrivacyFlip } from '@/components/privacy/PrivacyFlip'
import { InvoiceDetailView } from '@/components/invoices/InvoiceDetailView'
import {
  formatMonth,
  monthFromDate,
  type InvoiceDetail,
  type InvoiceOwner,
  type InvoiceStatementOption,
  type InvoiceSummary,
} from '@/lib/invoice-types'
import { apiClient } from '@/lib/api'
import { cn } from '@/lib/utils'

function InvoicesContent() {
  const searchParams = useSearchParams()
  const requestedMonth = searchParams.get('month')?.slice(0, 7) ?? ''
  const requestedNew = searchParams.get('new') === '1'
  const requestedId = searchParams.get('id')

  const [statements, setStatements] = useState<InvoiceStatementOption[]>([])
  const [owners, setOwners] = useState<InvoiceOwner[]>([])
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([])
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null)
  const [activeInvoice, setActiveInvoice] = useState<InvoiceDetail | null>(null)
  const [composerOpen, setComposerOpen] = useState(true)

  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [creating, setCreating] = useState(false)

  const [newInvoiceName, setNewInvoiceName] = useState('')
  const [newInvoiceMonth, setNewInvoiceMonth] = useState('')
  const [newStatementIds, setNewStatementIds] = useState<string[]>([])

  const drafts = useMemo(
    () => invoices.filter((invoice) => invoice.status === 'draft'),
    [invoices]
  )

  const generatedInvoices = useMemo(
    () => invoices.filter((invoice) => invoice.status === 'generated'),
    [invoices]
  )

  const newMonthStatements = useMemo(
    () => statements.filter((s) => monthFromDate(s.statementMonth) === newInvoiceMonth),
    [newInvoiceMonth, statements]
  )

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

  const loadInitialData = useCallback(async () => {
    setLoading(true)
    try {
      const [invoiceList, statementList, ownerList] = await Promise.all([
        apiClient.fetch<InvoiceSummary[]>('/v1/invoices'),
        apiClient.fetch<InvoiceStatementOption[]>('/v1/statements'),
        apiClient.fetch<InvoiceOwner[]>('/v1/owners'),
      ])

      setInvoices(invoiceList)
      setStatements(statementList)
      setOwners(ownerList)

      const fallbackMonth =
        requestedMonth &&
        statementList.some((s) => monthFromDate(s.statementMonth) === requestedMonth)
          ? requestedMonth
          : statementList.length > 0
            ? monthFromDate(
                [...statementList].sort((a, b) =>
                  b.statementMonth.localeCompare(a.statementMonth)
                )[0]!.statementMonth
              )
            : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`

      setNewInvoiceMonth(fallbackMonth)
      setNewInvoiceName(
        fallbackMonth ? `${formatMonth(fallbackMonth)} household invoice` : 'New invoice'
      )

      if (requestedMonth || requestedNew) {
        setComposerOpen(true)
        setActiveInvoiceId(null)
        setActiveInvoice(null)
        return
      }

      if (requestedId && invoiceList.some((inv) => inv.id === requestedId)) {
        setComposerOpen(false)
        setActiveInvoiceId(requestedId)
        return
      }

      const firstDraft = invoiceList.find((invoice) => invoice.status === 'draft')
      if (firstDraft) {
        setComposerOpen(false)
        setActiveInvoiceId(firstDraft.id)
        return
      }

      // No active drafts: show the clean Create Invoice workspace
      setComposerOpen(true)
      setActiveInvoiceId(null)
      setActiveInvoice(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load invoices')
    } finally {
      setLoading(false)
    }
  }, [requestedId, requestedMonth, requestedNew])

  useEffect(() => {
    void loadInitialData()
  }, [loadInitialData])

  useEffect(() => {
    if (!composerOpen) return
    setNewStatementIds(newMonthStatements.map((s) => s.id))
  }, [composerOpen, newMonthStatements])

  useEffect(() => {
    if (!activeInvoiceId) {
      setActiveInvoice(null)
      return
    }
    void loadInvoiceDetail(activeInvoiceId)
  }, [activeInvoiceId, loadInvoiceDetail])

  const refreshInvoiceList = useCallback(async (preferredId?: string | null) => {
    const invoiceList = await apiClient.fetch<InvoiceSummary[]>('/v1/invoices')
    setInvoices(invoiceList)

    if (preferredId && invoiceList.some((inv) => inv.id === preferredId)) {
      setActiveInvoiceId(preferredId)
      return preferredId
    }

    const firstDraft = invoiceList.find((inv) => inv.status === 'draft')
    const nextId = firstDraft?.id ?? null
    setActiveInvoiceId(nextId)
    return nextId
  }, [])

  const handleCreateInvoice = async () => {
    if (!newInvoiceName.trim() || !newInvoiceMonth || newStatementIds.length === 0) return

    setCreating(true)
    try {
      const created = await apiClient.fetch<InvoiceSummary>('/v1/invoices', {
        method: 'POST',
        body: JSON.stringify({
          name: newInvoiceName.trim(),
          invoiceMonth: newInvoiceMonth,
          statementIds: newStatementIds,
        }),
      })

      toast.success('Invoice draft created')
      setComposerOpen(false)
      await refreshInvoiceList(created.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create invoice')
    } finally {
      setCreating(false)
    }
  }

  const handleDeleted = async () => {
    const nextId = await refreshInvoiceList()
    if (nextId) {
      setComposerOpen(false)
    } else {
      setComposerOpen(true)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Loading invoices...</div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Clean Top Header (No Sidebar) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Invoices</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Build invoice drafts from monthly statements, review analysis, and generate stored snapshots.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PrivacyFlip />
          <Link href="/invoices/past">
            <Button
              variant="outline"
              size="sm"
              className="gap-2 border-border text-foreground/90 hover:bg-muted"
            >
              <History size={15} />
              Past Invoices ({generatedInvoices.length})
            </Button>
          </Link>
          <Button
            onClick={() => {
              setComposerOpen(true)
              setActiveInvoiceId(null)
              setActiveInvoice(null)
            }}
            className="gap-2 bg-primary text-white hover:bg-primary"
          >
            <Plus size={16} />
            Create Invoice
          </Button>
        </div>
      </div>

      {/* Active Drafts Switcher Strip (only shown when drafts exist) */}
      {drafts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card/40 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Active Drafts ({drafts.length})
          </span>
          {drafts.map((draft) => {
            const isActive = !composerOpen && activeInvoiceId === draft.id
            return (
              <button
                key={draft.id}
                type="button"
                onClick={() => {
                  setComposerOpen(false)
                  setActiveInvoiceId(draft.id)
                }}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors',
                  isActive
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-background/70 text-foreground/80 hover:bg-muted hover:text-foreground'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="truncate max-w-[200px]">{draft.name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {formatMonth(draft.invoiceMonth)}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {/* Full-Width Workspace */}
      {composerOpen ? (
        <div className="rounded-2xl border border-border bg-card/50 p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Receipt size={22} />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-foreground">Create invoice draft</h2>
              <p className="text-sm text-muted-foreground">
                Pick a tagged month, select the statements to include, and edit transactions before generating.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Invoice Name
                </label>
                <Input
                  value={newInvoiceName}
                  onChange={(e) => setNewInvoiceName(e.target.value)}
                  className="border-border bg-background text-foreground"
                  placeholder="March 2026 household invoice"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Invoice Month
                </label>
                <Input
                  type="month"
                  value={newInvoiceMonth}
                  onChange={(e) => setNewInvoiceMonth(e.target.value)}
                  className="border-border bg-background text-foreground"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    Statements For {newInvoiceMonth ? formatMonth(newInvoiceMonth) : 'This Month'}
                  </label>
                  <span className="text-xs text-muted-foreground/70">
                    {newStatementIds.length} selected
                  </span>
                </div>

                {newMonthStatements.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground/70">
                    Upload and tag statements for this month first.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {newMonthStatements.map((statement) => {
                      const checked = newStatementIds.includes(statement.id)
                      return (
                        <label
                          key={statement.id}
                          className={cn(
                            'flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
                            checked
                              ? 'border-primary/50 bg-primary/10'
                              : 'border-border bg-background/70 hover:bg-card'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setNewStatementIds((prev) =>
                                e.target.checked
                                  ? [...prev, statement.id]
                                  : prev.filter((value) => value !== statement.id)
                              )
                            }}
                            className="mt-1 h-4 w-4 rounded border-border bg-card text-primary"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-foreground">
                              {statement.account.accountName}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {statement.account.bankName} · {statement.importedCount} transactions
                            </p>
                          </div>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-background/70 p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                What happens next
              </p>
              <div className="mt-4 space-y-4 text-sm text-muted-foreground">
                <div>
                  <p className="font-medium text-foreground/90">1. Draft is created</p>
                  <p className="mt-1">
                    Your draft stays in Active Drafts until you generate a snapshot.
                  </p>
                </div>
                <div>
                  <p className="font-medium text-foreground/90">2. Categorize &amp; assign</p>
                  <p className="mt-1">
                    Tag one-time items, assign household members, and review the paper statement analysis.
                  </p>
                </div>
                <div>
                  <p className="font-medium text-foreground/90">3. Generate &amp; export PDF</p>
                  <p className="mt-1">
                    Generated invoices move to Past Invoices where you can export All-User or Per-User PDFs.
                  </p>
                </div>
              </div>

              <Button
                onClick={() => void handleCreateInvoice()}
                disabled={creating || !newInvoiceName.trim() || newStatementIds.length === 0}
                className="mt-6 w-full gap-2 bg-primary text-white hover:bg-primary"
              >
                <Plus size={16} />
                {creating ? 'Creating Draft...' : 'Create Invoice'}
              </Button>
            </div>
          </div>
        </div>
      ) : detailLoading ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-border bg-card/40">
          <div className="text-muted-foreground">Loading invoice...</div>
        </div>
      ) : !activeInvoice ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-border bg-card/40">
          <div className="text-muted-foreground">Select a draft or create a new invoice.</div>
        </div>
      ) : (
        <InvoiceDetailView
          invoice={activeInvoice}
          owners={owners}
          statements={statements}
          onReloadDetail={loadInvoiceDetail}
          onRefreshList={refreshInvoiceList}
          onDeleted={handleDeleted}
          defaultTab="analysis"
        />
      )}
    </div>
  )
}

export default function InvoicesPage() {
  return (
    <Suspense
      fallback={<div className="p-8 text-center text-muted-foreground">Loading invoices...</div>}
    >
      <InvoicesContent />
    </Suspense>
  )
}
