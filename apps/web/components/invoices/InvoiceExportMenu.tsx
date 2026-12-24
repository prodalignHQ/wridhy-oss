'use client'

import { ownerColor } from '@/lib/owner-color'
import { ChevronDown, Download, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { exportInvoicePdf } from '@/lib/invoice-export'
import { formatINR, type InvoiceDetail } from '@/lib/invoice-types'

interface InvoiceExportMenuProps {
  invoice: InvoiceDetail
  size?: 'sm' | 'default'
}

export function InvoiceExportMenu({ invoice, size = 'default' }: InvoiceExportMenuProps) {
  const analysis = invoice.analysis
  if (!analysis || invoice.status !== 'generated') return null

  const handleExportPdf = async (ownerFilter?: { ownerId: string | null; name: string }) => {
    try {
      await exportInvoicePdf({ invoice, ownerFilter, includeTransactions: true })
      toast.success(
        ownerFilter
          ? `Exported PDF for ${ownerFilter.name}`
          : 'Exported All-Users Household PDF'
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to export PDF')
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size={size}
            className="gap-2 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
          >
            <Download size={size === 'sm' ? 14 : 15} />
            Export PDF
            <ChevronDown size={size === 'sm' ? 13 : 14} />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-60 border-border bg-card">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-2xs uppercase tracking-wider text-muted-foreground">
            Export Generated Invoice
          </DropdownMenuLabel>
          <DropdownMenuItem
            onClick={() => handleExportPdf()}
            className="cursor-pointer gap-2 font-medium"
          >
            <Users size={14} className="text-primary" />
            <span>All Users (Full Household)</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {analysis.ownerTotals.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-2xs uppercase tracking-wider text-muted-foreground">
                Per-User Statement
              </DropdownMenuLabel>
              {analysis.ownerTotals.map((owner) => (
                <DropdownMenuItem
                  key={`pdf-${owner.ownerId ?? 'unassigned'}-${owner.name}`}
                  onClick={() =>
                    handleExportPdf({ ownerId: owner.ownerId, name: owner.name })
                  }
                  className="cursor-pointer gap-2"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: ownerColor(owner.color) }}
                  />
                  <span className="truncate flex-1">{owner.name}</span>
                  <span className="font-mono text-2xs text-muted-foreground">
                    {formatINR(owner.total)}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
