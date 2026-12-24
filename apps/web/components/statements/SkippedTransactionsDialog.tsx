'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

export interface SkippedTransactionDetail {
  date: string
  description: string
  amount: number
  type: 'debit' | 'credit'
  reason: string
}

interface SkippedTransactionsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  skippedCount: number
  transactions: SkippedTransactionDetail[]
}

export function SkippedTransactionsDialog({
  open,
  onOpenChange,
  title,
  skippedCount,
  transactions,
}: SkippedTransactionsDialogProps) {
  const formatINR = (value: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] max-h-[80vh] flex flex-col bg-card border-border">
        <DialogHeader>
          <DialogTitle>Skipped Transactions ({skippedCount})</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {title ? `${title} — ` : ''}Transactions excluded during import and the reason each was skipped.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto border border-border rounded-xl">
          {transactions.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground leading-relaxed">
              Detailed skip reasons were not recorded for this older statement. Transactions are skipped when a
              duplicate (same account, date, amount, and description) already exists or an insert error occurs.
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
                  <th className="text-right px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                    Amount
                  </th>
                  <th className="text-left px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground font-medium">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {transactions.map((txn, idx) => (
                  <tr key={idx} className="hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-2.5 text-xs text-muted-foreground font-mono tabular-nums whitespace-nowrap">
                      {new Date(txn.date).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-foreground/85 max-w-[220px] truncate" title={txn.description}>
                      {txn.description}
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                      <span className={txn.type === 'debit' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        {formatINR(txn.amount)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-amber-600 dark:text-amber-400">{txn.reason}</td>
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
