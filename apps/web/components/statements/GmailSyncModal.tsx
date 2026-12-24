'use client'

import { useState, useEffect, useCallback } from 'react'
import { Mail, Search, Download, CheckCircle2, Lock, AlertCircle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  SkippedTransactionsDialog,
  type SkippedTransactionDetail,
} from '@/components/statements/SkippedTransactionsDialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface FinancialAccount {
  id: string
  accountName: string
  accountType: string
  bankId: string
  bankName: string
  hasPdfPassword?: boolean
  isFamilyAccount?: boolean
  ownerName?: string | null
}

interface ScanCandidate {
  connectionId: string
  sourceEmail: string
  messageId: string
  subject: string
  fromEmail: string
  receivedAt: string
  snippet: string
  attachmentId: string
  filename: string
  size: number
  matchedAccountId: string | null
  matchedAccountName: string | null
  matchScore: number
  matchReasons: string[]
}

interface ImportResultItem {
  connectionId?: string
  messageId: string
  filename: string
  status: 'imported' | 'locked' | 'failed'
  code?: 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD'
  error?: string
  statementId?: string
  statementMonth?: string
  importedCount?: number
  duplicatesSkipped?: number
  skippedTransactions?: SkippedTransactionDetail[]
}

interface GmailSyncModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  accounts: FinancialAccount[]
  onImported: () => void
  initialMonth?: string
  autoScan?: boolean
}

function defaultMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function GmailSyncModal({
  open,
  onOpenChange,
  accounts,
  onImported,
  initialMonth,
  autoScan = false,
}: GmailSyncModalProps) {
  const [month, setMonth] = useState(initialMonth || defaultMonth)
  const [accountFilter, setAccountFilter] = useState<string>('all')
  const [scanning, setScanning] = useState(false)
  const [importing, setImporting] = useState(false)
  const [hasScanned, setHasScanned] = useState(false)
  const [candidates, setCandidates] = useState<ScanCandidate[]>([])
  const [scannedEmails, setScannedEmails] = useState<string[]>([])
  const [needsReconnectEmails, setNeedsReconnectEmails] = useState<string[]>([])
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [accountByKey, setAccountByKey] = useState<Record<string, string>>({})
  const [passwordByKey, setPasswordByKey] = useState<Record<string, string>>({})
  const [savePasswordByKey, setSavePasswordByKey] = useState<Record<string, boolean>>({})
  const [resultsByKey, setResultsByKey] = useState<Record<string, ImportResultItem>>({})
  const [skippedModalItem, setSkippedModalItem] = useState<ImportResultItem | null>(null)

  const itemKey = (c: ScanCandidate) => `${c.connectionId}:${c.messageId}:${c.attachmentId}`

  const handleScan = useCallback(async (overrideMonth?: string) => {
    const targetMonth = overrideMonth ?? month
    setScanning(true)
    setHasScanned(false)
    setResultsByKey({})
    try {
      const data = await apiClient.fetch<{
        candidates: ScanCandidate[]
        sourcesScanned: number
        scannedEmails?: string[]
        needsReconnectEmails?: string[]
      }>('/v1/gmail/scan', {
        method: 'POST',
        body: JSON.stringify({
          month: targetMonth,
          ...(accountFilter !== 'all' ? { accountId: accountFilter } : {}),
        }),
      })
      setCandidates(data.candidates)
      setScannedEmails(data.scannedEmails ?? [])
      setNeedsReconnectEmails(data.needsReconnectEmails ?? [])
      setHasScanned(true)

      const nextSelected = new Set<string>()
      const nextAccounts: Record<string, string> = {}
      for (const c of data.candidates) {
        const k = itemKey(c)
        if (c.matchedAccountId) {
          nextAccounts[k] = c.matchedAccountId
          nextSelected.add(k)
        }
      }
      setSelectedKeys(nextSelected)
      setAccountByKey(nextAccounts)

      if (data.sourcesScanned === 0 && (data.needsReconnectEmails?.length ?? 0) === 0) {
        toast.info('No Gmail accounts connected. Connect Gmail in Profile → Connectors first.')
      } else if (data.sourcesScanned > 0 && data.candidates.length === 0) {
        toast.info(`No "Statement" emails with PDF attachments found for ${targetMonth}.`)
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to scan Gmail')
    } finally {
      setScanning(false)
    }
  }, [month, accountFilter])

  useEffect(() => {
    if (!open) return
    const nextMonth = initialMonth || defaultMonth()
    setMonth(nextMonth)
    if (autoScan) {
      void handleScan(nextMonth)
    }
    // Only trigger when modal opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const toggleKey = (k: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }

  const handleImportSelected = async () => {
    const items = candidates
      .filter((c) => selectedKeys.has(itemKey(c)))
      .map((c) => {
        const k = itemKey(c)
        const targetAccId = accountByKey[k] || ''
        const targetAcc = accounts.find((a) => a.id === targetAccId)
        return {
          connectionId: c.connectionId,
          messageId: c.messageId,
          attachmentId: c.attachmentId,
          filename: c.filename,
          accountId: targetAccId,
          subject: c.subject,
          fromEmail: c.fromEmail,
          receivedAt: c.receivedAt,
          ...(passwordByKey[k]?.trim() ? { password: passwordByKey[k].trim() } : {}),
          savePassword: savePasswordByKey[k] ?? true,
        }
      })

    if (items.length === 0) {
      toast.error('Select at least one statement to import')
      return
    }
    if (items.some((i) => !i.accountId)) {
      toast.error('Please choose a target account for every selected statement')
      return
    }

    setImporting(true)
    try {
      const data = await apiClient.fetch<{ results: ImportResultItem[]; enrichment?: { enriched: number } | null }>('/v1/gmail/import', {
        method: 'POST',
        body: JSON.stringify({ items }),
      })

      const nextResults: Record<string, ImportResultItem> = { ...resultsByKey }
      let importedCount = 0
      let lockedCount = 0
      for (const r of data.results) {
        const match = candidates.find(
          (c) =>
            (!r.connectionId || c.connectionId === r.connectionId) &&
            c.messageId === r.messageId &&
            c.filename === r.filename
        )
        if (match) {
          nextResults[itemKey(match)] = r
        }
        if (r.status === 'imported') importedCount++
        if (r.status === 'locked') lockedCount++
      }
      setResultsByKey(nextResults)

      if (importedCount > 0) {
        toast.success(`Imported ${importedCount} statement(s) successfully`)
        const enriched = data.enrichment?.enriched ?? 0
        if (enriched > 0) {
          toast.success(`Added order details to ${enriched} transaction${enriched !== 1 ? 's' : ''}`)
        }
        onImported()
      }
      if (lockedCount > 0) {
        toast.warning(`${lockedCount} PDF(s) need a password — enter it below and retry.`)
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to import selected statements')
    } finally {
      setImporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[760px] max-h-[85vh] flex flex-col bg-card border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            Sync Statements from Gmail
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Scan connected household Gmail inboxes by month for &ldquo;Statement&rdquo; emails, review matched PDFs, and import them.
          </DialogDescription>
        </DialogHeader>

        {/* Step 1: Month + Account Filter + Scan */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="sync-month" className="text-xs">Statement Email Month</Label>
            <Input
              id="sync-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="bg-background border-border"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Account Filter</Label>
            <Select value={accountFilter} onValueChange={(v) => setAccountFilter(v ?? 'all')}>
              <SelectTrigger aria-label="Account" className="bg-background border-border">
                <SelectValue placeholder="All accounts" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                <SelectItem value="all">All Accounts</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.accountName}
                    {a.isFamilyAccount && a.ownerName ? ` (${a.ownerName})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => handleScan()} disabled={scanning} className="gap-2">
            {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {scanning ? 'Scanning...' : 'Scan Gmail'}
          </Button>
        </div>

        {/* Step 2: Candidate Emails */}
        {hasScanned && scannedEmails.length > 0 && (
          <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
            <span>Scanned {scannedEmails.length === 1 ? 'inbox' : `${scannedEmails.length} inboxes`}:</span>
            {scannedEmails.map((email) => (
              <Badge key={email} variant="outline" className="text-2xs bg-muted/40">
                {email}
              </Badge>
            ))}
          </div>
        )}
        {needsReconnectEmails.length > 0 && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              Authorization expired for <strong>{needsReconnectEmails.join(', ')}</strong>. They will need to click <strong>Reconnect Gmail</strong> in Settings.
            </span>
          </div>
        )}
        <div className="flex-1 overflow-y-auto min-h-[200px] border border-border rounded-xl divide-y divide-border mt-2">
          {!hasScanned ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              Choose a month and click <strong>Scan Gmail</strong> to find statement PDFs.
            </div>
          ) : candidates.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No emails matching &ldquo;Statement&rdquo; with PDF attachments were found for {month}.
            </div>
          ) : (
            candidates.map((c) => {
              const k = itemKey(c)
              const checked = selectedKeys.has(k)
              const targetAccId = accountByKey[k] ?? ''
              const targetAcc = accounts.find((a) => a.id === targetAccId)
              const res = resultsByKey[k]
              const needsPasswordInput = res?.status === 'locked' || (checked && targetAcc && !targetAcc.hasPdfPassword)

              return (
                <div key={k} className="p-3.5 space-y-2.5 hover:bg-muted/30 transition-colors">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleKey(k)}
                      className="mt-1 h-4 w-4 rounded border-border"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-foreground truncate">{c.subject}</p>
                        <span className="text-2xs text-muted-foreground shrink-0">
                          {new Date(c.receivedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        Inbox: <span className="text-foreground/80">{c.sourceEmail}</span> · File:{' '}
                        <span className="font-mono text-foreground/80">{c.filename}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {c.matchReasons.map((r) => (
                          <Badge key={r} variant="outline" className="text-2xs bg-primary/10 text-primary border-primary/30">
                            {r}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Account selector + optional password */}
                  <div className="pl-7 flex flex-col sm:flex-row sm:items-center gap-2">
                    <Select
                      value={targetAccId}
                      onValueChange={(val) => setAccountByKey((prev) => ({ ...prev, [k]: val ?? '' }))}
                    >
                      <SelectTrigger aria-label="Target account" className="h-8 text-xs bg-background border-border sm:w-[260px]">
                        <SelectValue placeholder="Choose target account..." />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border">
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={a.id} className="text-xs">
                            {a.accountName} ({a.bankName})
                            {a.isFamilyAccount && a.ownerName ? ` · ${a.ownerName}` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {needsPasswordInput && (
                      <div className="flex items-center gap-2 flex-1">
                        <Input
                          type="password"
                          placeholder="PDF password"
                          value={passwordByKey[k] ?? ''}
                          onChange={(e) => setPasswordByKey((prev) => ({ ...prev, [k]: e.target.value }))}
                          className="h-8 text-xs bg-background border-border max-w-[160px]"
                        />
                        <label className="flex items-center gap-1 text-2xs text-muted-foreground whitespace-nowrap cursor-pointer">
                          <input
                            type="checkbox"
                            checked={savePasswordByKey[k] ?? true}
                            onChange={(e) => setSavePasswordByKey((prev) => ({ ...prev, [k]: e.target.checked }))}
                          />
                          Save
                        </label>
                      </div>
                    )}
                  </div>

                  {res && (
                    <div className="pl-7 text-xs">
                      {res.status === 'imported' && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Imported {res.importedCount} txns (
                          {(res.duplicatesSkipped ?? 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() => setSkippedModalItem(res)}
                              className="text-amber-600 dark:text-amber-400 underline decoration-dotted underline-offset-2 hover:opacity-80 cursor-pointer"
                              title="View skipped transactions and reasons"
                            >
                              {res.duplicatesSkipped} skipped
                            </button>
                          ) : (
                            `${res.duplicatesSkipped ?? 0} skipped`
                          )}
                          ) · Tagged to {res.statementMonth?.slice(0, 7)}
                        </span>
                      )}
                      {res.status === 'locked' && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Lock className="h-3.5 w-3.5" />
                          {res.error}
                        </span>
                      )}
                      {res.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {res.error}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        <DialogFooter className="pt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
          <Button
            onClick={handleImportSelected}
            disabled={importing || selectedKeys.size === 0}
            className="gap-2"
          >
            {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {importing ? 'Downloading & Importing...' : `Import Selected (${selectedKeys.size})`}
          </Button>
        </DialogFooter>
      </DialogContent>

      <SkippedTransactionsDialog
        open={!!skippedModalItem}
        onOpenChange={(isOpen) => { if (!isOpen) setSkippedModalItem(null) }}
        title={skippedModalItem?.filename}
        skippedCount={skippedModalItem?.duplicatesSkipped ?? 0}
        transactions={skippedModalItem?.skippedTransactions ?? []}
      />
    </Dialog>
  )
}
