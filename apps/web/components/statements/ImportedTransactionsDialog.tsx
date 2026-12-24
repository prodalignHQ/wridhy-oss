'use client'

import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { apiClient } from '@/lib/api'

export interface ImportedTransactionDetail {
  id: string
  date: string
  description: string
  amount: number | string
  type: 'debit' | 'credit'
  category?: {
    id: string
    name: string
    color?: string | null
    icon?: string | null
  } | null
}

interface ImportedTransactionsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  statementId: string | null
  title?: string
  importedCount: number
}

export function ImportedTransactionsDialog({
  open,
  onOpenChange,
  statementId,
  title,
  importedCount,
}: ImportedTransactionsDialogProps) {
  const [transactions, setTransactions] = useState<ImportedTransactionDetail[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !statementId) return

    let cancelled = false
    setIsLoading(true)
    setError(null)

    apiClient
      .fetch<ImportedTransactionDetail[]>(`/v1/statements/${statementId}/transactions`)
      .then((data) => {
        if (!cancelled) {
          setTransactions(data)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load imported transactions')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, statementId])

  const formatINR = (value: number | string) => {
    const num = typeof value === 'string' ? parseFloat(value) : value
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Math.abs(num || 0))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[750px] max-h-[80vh] flex flex-col bg-card border-border">
        <DialogHeader>
          <DialogTitle>Imported Transactions ({importedCount})</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {title ? `${title} — ` : ''}Transactions imported from this statement.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto border border-border rounded-xl">
          {isLoading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <div className="w-4 h-4 border-2 border-border border-t-primary rounded-full animate-spin" />
              Loading transactions…
            </div>
          ) : error ? (
            <div className="p-6 text-center text-xs text-rose-700 dark:text-rose-400">{error}</div>
          ) : transactions.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground leading-relaxed">
              No transactions found for this statement. They may have been deleted after import.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-card/60">
                  <th className="text-left px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                    Date
                  </th>
                  <th className="text-left px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                    Description
                  </th>
                  <th className="text-left px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                    Category
                  </th>
                  <th className="text-right px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {transactions.map((txn) => (
                  <tr key={txn.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-2.5 text-xs text-muted-foreground font-mono tabular-nums whitespace-nowrap">
                      {new Date(txn.date).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-foreground/85 max-w-[260px] truncate" title={txn.description}>
                      {txn.description}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      {txn.category ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-muted text-foreground/80 border border-border">
                          {txn.category.color && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: txn.category.color }}
                            />
                          )}
                          {txn.category.name}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Uncategorized</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                      <span className={txn.type === 'debit' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        {txn.type === 'debit' ? '-' : '+'}
                        {formatINR(txn.amount)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
