import { jsPDF } from 'jspdf'
import { PDF_MONO, PDF_SANS, PDF_SERIF, brandTable, registerPdfFonts } from './pdf-fonts'
import { format } from 'date-fns'
import type {
  InvoiceAnalysisOwnerCategoryTotal,
  InvoiceAnalysisOwnerTotal,
  InvoiceDetail,
  InvoiceTransaction,
} from './invoice-types'
import { formatLongDate, formatMonth, formatShortDate } from './invoice-types'

export interface InvoicePdfExportOptions {
  invoice: InvoiceDetail
  /**
   * When omitted, exports the full All-Users household invoice.
   * When provided, exports a per-user invoice scoped to that owner
   * (use `null` for Unassigned).
   */
  ownerFilter?: {
    ownerId: string | null
    name: string
  }
  includeTransactions?: boolean
}

function formatPdfINR(num: number): string {
  const isNeg = num < 0
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(num))
  return `${isNeg ? '-₹' : '₹'}${formatted}`
}

function sanitizeFileName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function isTransferTransaction(txn: InvoiceTransaction): boolean {
  const isCredit = txn.type === 'credit'
  const categoryName = txn.category?.name ?? 'Uncategorized'
  const isUncategorized = !txn.category?.id || categoryName.toLowerCase() === 'uncategorized'
  const rawType = txn.category?.type ?? (isCredit ? 'income' : 'expense')
  const upperDesc = (txn.description || '').toUpperCase()
  const isPaymentTransfer =
    isUncategorized &&
    isCredit &&
    (upperDesc.includes('PAYMENT RECEIVED') ||
      upperDesc.includes('BBPS') ||
      upperDesc.includes('AUTOPAY') ||
      upperDesc.includes('AUTO DEBIT') ||
      upperDesc.includes('BILLDESK') ||
      upperDesc.includes('NEFT') ||
      upperDesc.includes('IMPS') ||
      upperDesc.includes('UPI') ||
      upperDesc.includes('CHEQUE PAYMENT'))
  return isPaymentTransfer || rawType === 'transfer'
}

function getMemberTransactions(
  transactions: InvoiceTransaction[],
  ownerId: string | null,
  ownerName: string
): Array<{
  txn: InvoiceTransaction
  shareAmount: number
  sharePercentage: number
}> {
  const results: Array<{
    txn: InvoiceTransaction
    shareAmount: number
    sharePercentage: number
  }> = []

  for (const txn of transactions) {
    if (isTransferTransaction(txn)) continue

    const totalAmt = Math.abs(parseFloat(txn.amount))
    const owners = txn.owners || []
    const allocatedSum = owners.reduce((s, o) => s + Math.abs(parseFloat(o.amount)), 0)
    const unallocated = Math.max(0, totalAmt - allocatedSum)

    if (ownerId === null && ownerName === 'Unassigned') {
      if (owners.length === 0) {
        results.push({ txn, shareAmount: totalAmt, sharePercentage: 100 })
      } else if (unallocated > 0.005) {
        const pct = totalAmt > 0 ? (unallocated / totalAmt) * 100 : 100
        results.push({ txn, shareAmount: unallocated, sharePercentage: pct })
      }
      continue
    }

    const match = owners.find((o) => o.ownerId === ownerId)
    if (match) {
      results.push({
        txn,
        shareAmount: Math.abs(parseFloat(match.amount)),
        sharePercentage: parseFloat(match.percentage || '0'),
      })
    }
  }

  return results
}

function drawSummaryCards(
  doc: jsPDF,
  startY: number,
  margin: number,
  pageWidth: number,
  metrics: {
    totalSpend: number
    regularSpend: number
    oneTimeSpend: number
    totalInvestments: number
    regularInvestments: number
    oneTimeInvestments: number
    totalOutflow: number
    subtitle?: string
  }
): number {
  const contentWidth = pageWidth - margin * 2
  const gap = 12
  const cardWidth = (contentWidth - gap * 2) / 3
  const cardHeight = 62

  const cards = [
    {
      label: 'TOTAL SPENDINGS',
      value: formatPdfINR(metrics.totalSpend),
      accent: [190, 18, 60] as [number, number, number],
      sub: `Reg: ${formatPdfINR(metrics.regularSpend)}  |  1-Time: ${formatPdfINR(metrics.oneTimeSpend)}`,
    },
    {
      label: 'SAVINGS & INVESTMENTS',
      value: formatPdfINR(metrics.totalInvestments),
      accent: [5, 150, 105] as [number, number, number],
      sub: `Reg: ${formatPdfINR(metrics.regularInvestments)}  |  1-Time: ${formatPdfINR(metrics.oneTimeInvestments)}`,
    },
    {
      label: 'TOTAL CASH OUTFLOW',
      value: formatPdfINR(metrics.totalOutflow),
      accent: [30, 41, 59] as [number, number, number],
      sub: metrics.subtitle ?? 'Spendings + Investments',
    },
  ]

  cards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + gap)
    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(226, 232, 240)
    doc.roundedRect(x, startY, cardWidth, cardHeight, 4, 4, 'FD')

    // Subtle top accent bar
    doc.setFillColor(...card.accent)
    doc.rect(x, startY, cardWidth, 3, 'F')

    doc.setFont(PDF_SANS, 'bold')
    doc.setFontSize(7)
    doc.setTextColor(100, 116, 139)
    doc.text(card.label, x + 10, startY + 16)

    doc.setFont(PDF_SANS, 'bold')
    doc.setFontSize(12.5)
    doc.setTextColor(...card.accent)
    doc.text(card.value, x + 10, startY + 34)

    doc.setFont(PDF_SANS, 'normal')
    doc.setFontSize(6.5)
    doc.setTextColor(100, 116, 139)
    doc.text(card.sub, x + 10, startY + 50, { maxWidth: cardWidth - 20 })
  })

  return startY + cardHeight + 18
}

/** Who pays whom, then what each pair owes. Scoped to one member when `memberId` is given. */
function drawSettlement(
  doc: jsPDF,
  invoice: InvoiceDetail,
  startY: number,
  margin: number,
  memberId?: string
): number {
  const settlement = invoice.analysis?.settlement
  if (!settlement || settlement.unknownPayerCount > 0) return startY

  const involves = (entry: { from: { ownerId: string }; to: { ownerId: string } }) =>
    !memberId || entry.from.ownerId === memberId || entry.to.ownerId === memberId
  let y = startY

  const sections = [
    { title: 'Settle Up', head: ['From', 'Pays', 'Amount'], rows: settlement.payments.filter(involves) },
    { title: 'What Each Pair Owes', head: ['From', 'Owes', 'Amount'], rows: settlement.debts.filter(involves) },
  ]

  for (const { title, head, rows } of sections) {
    if (rows.length === 0) continue
    if (y > doc.internal.pageSize.getHeight() - 100) {
      doc.addPage()
      y = 44
    }
    y = drawSectionHeading(doc, title, y, margin)
    brandTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [head],
      body: rows.map((row) => [row.from.name, row.to.name, formatPdfINR(row.amount)]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: { 2: { halign: 'right', fontStyle: 'bold' } },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
  }

  return y
}

function drawSectionHeading(doc: jsPDF, title: string, y: number, margin: number): number {
  doc.setFont(PDF_SERIF, 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(15, 23, 42)
  // Caladea has no ₹ glyph, so a trailing "(₹…)" total is set separately in the mono face
  const [, words = title, amount] = title.match(/^(.*?) (\(₹.*\))$/) ?? []
  doc.text(words, margin, y)
  if (amount) {
    const amountX = margin + doc.getTextWidth(words) + 6
    doc.setFont(PDF_MONO, 'bold')
    doc.text(amount, amountX, y)
  }
  doc.setFont(PDF_SANS, 'bold')
  doc.setDrawColor(226, 232, 240)
  doc.setLineWidth(0.75)
  doc.line(margin, y + 4, doc.internal.pageSize.getWidth() - margin, y + 4)
  return y + 14
}

export async function exportInvoicePdf(options: InvoicePdfExportOptions): Promise<void> {
  const { invoice, ownerFilter, includeTransactions = true } = options
  const analysis = invoice.analysis
  if (!analysis) {
    throw new Error('Invoice analysis is not available for export.')
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  await registerPdfFonts(doc)
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 40
  const contentWidth = pageWidth - margin * 2

  const isPerUser = Boolean(ownerFilter)
  const scopeLabel = isPerUser
    ? `Member Statement: ${ownerFilter!.name}`
    : 'Household Statement (All Members)'

  const drawHeader = () => {
    // Top subtle rule
    doc.setFillColor(15, 23, 42)
    doc.rect(0, 0, pageWidth, 6, 'F')

    doc.setFont(PDF_SERIF, 'bold')
    doc.setFontSize(17)
    doc.setTextColor(15, 23, 42)
    doc.text(invoice.name, margin, 36)
    doc.setFont(PDF_SANS, 'bold')

    doc.setFont(PDF_SANS, 'normal')
    doc.setFontSize(9)
    doc.setTextColor(71, 85, 105)
    doc.text(
      `${formatMonth(invoice.invoiceMonth)}  ·  ${scopeLabel}`,
      margin,
      51
    )

    // Right side status & generated date
    doc.setFont(PDF_SANS, 'bold')
    doc.setFontSize(8)
    doc.setTextColor(5, 150, 105)
    doc.text(invoice.status.toUpperCase(), pageWidth - margin, 34, { align: 'right' })

    doc.setFont(PDF_SANS, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    const genText = invoice.generatedAt
      ? `Generated ${formatLongDate(invoice.generatedAt)}`
      : `Updated ${formatLongDate(invoice.updatedAt)}`
    doc.text(genText, pageWidth - margin, 48, { align: 'right' })

    // Statements line
    const stmtNames = invoice.statements.map((s) => s.accountName).join(', ')
    if (stmtNames) {
      doc.setFontSize(7.5)
      doc.setTextColor(100, 116, 139)
      doc.text(`Statements: ${stmtNames}`, margin, 64, { maxWidth: contentWidth })
    }

    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.75)
    doc.line(margin, 74, pageWidth - margin, 74)
  }

  drawHeader()
  let currentY = 92

  if (isPerUser && ownerFilter) {
    // Find owner totals and owner category totals
    const ownerTotalObj: InvoiceAnalysisOwnerTotal | undefined = analysis.ownerTotals.find(
      (o) =>
        o.ownerId === ownerFilter.ownerId &&
        (ownerFilter.ownerId !== null || o.name === ownerFilter.name)
    )
    const ownerCatObj: InvoiceAnalysisOwnerCategoryTotal | undefined =
      analysis.ownerCategoryTotals.find(
        (o) =>
          o.ownerId === ownerFilter.ownerId &&
          (ownerFilter.ownerId !== null || o.name === ownerFilter.name)
      )

    const totalSpend = ownerTotalObj?.spendingTotal ?? 0
    const regularSpend = ownerTotalObj?.regularSpendingTotal ?? 0
    const oneTimeSpend = ownerTotalObj?.oneTimeSpendingTotal ?? 0
    const totalInvestments = ownerTotalObj?.investmentTotal ?? 0
    const regularInvestments = ownerTotalObj?.regularInvestmentTotal ?? 0
    const oneTimeInvestments = ownerTotalObj?.oneTimeInvestmentTotal ?? 0
    const totalOutflow = ownerTotalObj?.total ?? 0
    const householdOutflow = analysis.totalOutflow ?? 0
    const sharePct =
      householdOutflow > 0 ? ((totalOutflow / householdOutflow) * 100).toFixed(1) : '0.0'

    currentY = drawSummaryCards(doc, currentY, margin, pageWidth, {
      totalSpend,
      regularSpend,
      oneTimeSpend,
      totalInvestments,
      regularInvestments,
      oneTimeInvestments,
      totalOutflow,
      subtitle: `${sharePct}% of household outflow`,
    })

    if (ownerFilter.ownerId) {
      currentY = drawSettlement(doc, invoice, currentY, margin, ownerFilter.ownerId)
    }

    const categories = ownerCatObj?.categories ?? []
    const incomeCats = categories.filter((c) => c.type === 'income')
    const expenseCats = categories.filter((c) => c.type !== 'investment' && c.type !== 'income')
    const investCats = categories.filter((c) => c.type === 'investment')
    const totalIncome = ownerTotalObj?.incomeTotal ?? 0
    const regularIncome = ownerTotalObj?.regularIncomeTotal ?? 0
    const oneTimeIncome = ownerTotalObj?.oneTimeIncomeTotal ?? 0

    if (incomeCats.length > 0) {
      currentY = drawSectionHeading(doc, 'Income by Category', currentY, margin)
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Category', 'Regular', 'One-Time', 'Total']],
        body: incomeCats.map((c) => [
          c.category,
          formatPdfINR(c.regularTotal ?? c.total),
          formatPdfINR(c.oneTimeTotal ?? 0),
          formatPdfINR(c.total),
        ]),
        foot: [
          [
            'Total Income',
            formatPdfINR(regularIncome),
            formatPdfINR(oneTimeIncome),
            formatPdfINR(totalIncome),
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [240, 249, 255], textColor: [3, 105, 161], fontStyle: 'bold' },
        footStyles: { fillColor: [248, 250, 252], textColor: [3, 105, 161], fontStyle: 'bold' },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
    }

    if (expenseCats.length > 0) {
      currentY = drawSectionHeading(doc, 'Living Expenses by Category', currentY, margin)
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Category', 'Regular', 'One-Time', 'Total', 'Share']],
        body: expenseCats.map((c) => {
          const pct = totalSpend > 0 ? `${((c.total / totalSpend) * 100).toFixed(1)}%` : '0.0%'
          return [
            c.category,
            formatPdfINR(c.regularTotal ?? c.total),
            formatPdfINR(c.oneTimeTotal ?? 0),
            formatPdfINR(c.total),
            pct,
          ]
        }),
        foot: [
          [
            'Total Living Expenses',
            formatPdfINR(regularSpend),
            formatPdfINR(oneTimeSpend),
            formatPdfINR(totalSpend),
            '100.0%',
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
          4: { halign: 'right' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
    }

    if (investCats.length > 0) {
      if (currentY > pageHeight - 140) {
        doc.addPage()
        currentY = 44
      }
      currentY = drawSectionHeading(doc, 'Savings & Investments', currentY, margin)
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Category', 'Regular', 'One-Time', 'Total']],
        body: investCats.map((c) => [
          c.category,
          formatPdfINR(c.regularTotal ?? c.total),
          formatPdfINR(c.oneTimeTotal ?? 0),
          formatPdfINR(c.total),
        ]),
        foot: [
          [
            'Total Savings & Investments',
            formatPdfINR(regularInvestments),
            formatPdfINR(oneTimeInvestments),
            formatPdfINR(totalInvestments),
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [236, 253, 245], textColor: [6, 95, 70], fontStyle: 'bold' },
        footStyles: { fillColor: [248, 250, 252], textColor: [6, 95, 70], fontStyle: 'bold' },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
    }

    if (includeTransactions) {
      const memberTxns = getMemberTransactions(
        invoice.transactions,
        ownerFilter.ownerId,
        ownerFilter.name
      )
      if (memberTxns.length > 0) {
        if (currentY > pageHeight - 140) {
          doc.addPage()
          currentY = 44
        }
        currentY = drawSectionHeading(
          doc,
          `Itemized Transactions (${memberTxns.length})`,
          currentY,
          margin
        )
        brandTable(doc, {
          startY: currentY,
          margin: { left: margin, right: margin },
          head: [['Date', 'Description', 'Category', 'Tag', 'Split', 'Your Share']],
          body: memberTxns.map(({ txn, shareAmount, sharePercentage }) => {
            const signedShare = txn.type === 'credit' ? -shareAmount : shareAmount
            return [
              formatShortDate(txn.date),
              txn.description,
              txn.category?.name ?? 'Uncategorized',
              txn.isOneTime ? 'One-Time' : 'Regular',
              `${sharePercentage.toFixed(0)}%`,
              formatPdfINR(signedShare),
            ]
          }),
          theme: 'striped',
          styles: { fontSize: 7.5, cellPadding: 4, textColor: [30, 41, 59] },
          headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
          columnStyles: {
            0: { cellWidth: 55 },
            1: { cellWidth: 'auto' },
            2: { cellWidth: 78 },
            3: { cellWidth: 48 },
            4: { halign: 'right', cellWidth: 34 },
            5: { halign: 'right', cellWidth: 74, fontStyle: 'bold' },
          },
        })
      }
    }
  } else {
    // ALL-USER HOUSEHOLD EXPORT
    const totalSpend = analysis.totalSpend ?? 0
    const regularSpend = analysis.regularSpend ?? 0
    const oneTimeSpend = analysis.oneTimeSpend ?? 0
    const totalInvestments = analysis.totalInvestments ?? 0
    const regularInvestments = analysis.regularInvestments ?? 0
    const oneTimeInvestments = analysis.oneTimeInvestments ?? 0
    const totalOutflow = analysis.totalOutflow ?? 0

    currentY = drawSummaryCards(doc, currentY, margin, pageWidth, {
      totalSpend,
      regularSpend,
      oneTimeSpend,
      totalInvestments,
      regularInvestments,
      oneTimeInvestments,
      totalOutflow,
    })

    // 1. Member Breakdown
    if (analysis.ownerTotals.length > 0) {
      currentY = drawSectionHeading(doc, 'Member Breakdown (Who Spent What)', currentY, margin)
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Member', 'Living Spend', 'Regular', 'One-Time', 'Investments', 'Net Outflow', 'Share']],
        body: analysis.ownerTotals.map((o) => {
          const share =
            totalOutflow !== 0 ? `${((o.total / totalOutflow) * 100).toFixed(1)}%` : '0.0%'
          return [
            o.name,
            formatPdfINR(o.spendingTotal ?? 0),
            formatPdfINR(o.regularSpendingTotal ?? 0),
            formatPdfINR(o.oneTimeSpendingTotal ?? 0),
            formatPdfINR(o.investmentTotal ?? 0),
            formatPdfINR(o.total),
            share,
          ]
        }),
        foot: [
          [
            'Household Total',
            formatPdfINR(totalSpend),
            formatPdfINR(regularSpend),
            formatPdfINR(oneTimeSpend),
            formatPdfINR(totalInvestments),
            formatPdfINR(totalOutflow),
            '100.0%',
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 7.5, cellPadding: 4.5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right', fontStyle: 'bold' },
          6: { halign: 'right' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
    }

    currentY = drawSettlement(doc, invoice, currentY, margin)

    // 2. Income by Category
    const incomeCategories = analysis.categoryTotals.filter((c) => c.type === 'income')
    if (incomeCategories.length > 0) {
      if (currentY > pageHeight - 140) {
        doc.addPage()
        currentY = 44
      }
      currentY = drawSectionHeading(doc, 'Income by Category', currentY, margin)
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Category', 'Regular', 'One-Time', 'Total']],
        body: incomeCategories.map((c) => [
          c.category,
          formatPdfINR(c.regularTotal ?? c.total),
          formatPdfINR(c.oneTimeTotal ?? 0),
          formatPdfINR(c.total),
        ]),
        foot: [
          [
            'Total Income',
            formatPdfINR(analysis.regularIncome ?? 0),
            formatPdfINR(analysis.oneTimeIncome ?? 0),
            formatPdfINR(analysis.totalIncome ?? 0),
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 4.5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [240, 249, 255], textColor: [3, 105, 161], fontStyle: 'bold' },
        footStyles: { fillColor: [248, 250, 252], textColor: [3, 105, 161], fontStyle: 'bold' },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
    }

    // 3. Living Expenses by Category
    const expenseCategories = analysis.categoryTotals.filter(
      (c) => c.type !== 'investment' && c.type !== 'income'
    )
    if (expenseCategories.length > 0) {
      if (currentY > pageHeight - 140) {
        doc.addPage()
        currentY = 44
      }
      currentY = drawSectionHeading(doc, 'Living Expenses by Category', currentY, margin)
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Category', 'Regular', 'One-Time', 'Total', 'Share']],
        body: expenseCategories.map((c) => {
          const share = totalSpend > 0 ? `${((c.total / totalSpend) * 100).toFixed(1)}%` : '0.0%'
          return [
            c.category,
            formatPdfINR(c.regularTotal ?? c.total),
            formatPdfINR(c.oneTimeTotal ?? 0),
            formatPdfINR(c.total),
            share,
          ]
        }),
        foot: [
          [
            'Total Living Expenses',
            formatPdfINR(regularSpend),
            formatPdfINR(oneTimeSpend),
            formatPdfINR(totalSpend),
            '100.0%',
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 4.5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
          4: { halign: 'right' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
    }

    // 3. Savings & Investments by Category
    const investmentCategories = analysis.categoryTotals.filter((c) => c.type === 'investment')
    if (investmentCategories.length > 0) {
      if (currentY > pageHeight - 140) {
        doc.addPage()
        currentY = 44
      }
      currentY = drawSectionHeading(doc, 'Savings & Investments', currentY, margin)
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Category', 'Regular', 'One-Time', 'Total']],
        body: investmentCategories.map((c) => [
          c.category,
          formatPdfINR(c.regularTotal ?? c.total),
          formatPdfINR(c.oneTimeTotal ?? 0),
          formatPdfINR(c.total),
        ]),
        foot: [
          [
            'Total Savings & Investments',
            formatPdfINR(regularInvestments),
            formatPdfINR(oneTimeInvestments),
            formatPdfINR(totalInvestments),
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 4.5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [236, 253, 245], textColor: [6, 95, 70], fontStyle: 'bold' },
        footStyles: { fillColor: [248, 250, 252], textColor: [6, 95, 70], fontStyle: 'bold' },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18
    }

    // 4. Per-Member Category Breakdown
    for (const member of analysis.ownerCategoryTotals) {
      if (member.categories.length === 0) continue
      if (currentY > pageHeight - 140) {
        doc.addPage()
        currentY = 44
      }
      currentY = drawSectionHeading(
        doc,
        `${member.name} — Category Breakdown (${formatPdfINR(member.total)})`,
        currentY,
        margin
      )
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Category', 'Type', 'Regular', 'One-Time', 'Total']],
        body: member.categories.map((c) => [
          c.category,
          c.type === 'income' ? 'Income' : c.type === 'investment' ? 'Investment' : 'Expense',
          formatPdfINR(c.regularTotal ?? c.total),
          formatPdfINR(c.oneTimeTotal ?? 0),
          formatPdfINR(c.total),
        ]),
        theme: 'grid',
        styles: { fontSize: 7.5, cellPadding: 4, textColor: [30, 41, 59] },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: {
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
        },
      })
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16
    }

    // 5. Full Transaction Appendix
    if (includeTransactions && invoice.transactions.length > 0) {
      doc.addPage()
      currentY = 44
      currentY = drawSectionHeading(
        doc,
        `Transactions Ledger (${invoice.transactions.length})`,
        currentY,
        margin
      )
      brandTable(doc, {
        startY: currentY,
        margin: { left: margin, right: margin },
        head: [['Date', 'Description', 'Category', 'Tag', 'Assignees', 'Amount']],
        body: invoice.transactions.map((txn) => {
          const ownersText =
            txn.owners.length > 0
              ? txn.owners.map((o) => `${o.name} (${parseFloat(o.percentage).toFixed(0)}%)`).join(', ')
              : 'Unassigned'
          const signedAmt =
            (txn.type === 'debit' ? -1 : 1) * Math.abs(parseFloat(txn.amount))
          return [
            formatShortDate(txn.date),
            txn.description,
            txn.category?.name ?? 'Uncategorized',
            txn.isOneTime ? 'One-Time' : 'Regular',
            ownersText,
            formatPdfINR(signedAmt),
          ]
        }),
        theme: 'striped',
        styles: { fontSize: 7, cellPadding: 3.5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 50 },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 70 },
          3: { cellWidth: 44 },
          4: { cellWidth: 85 },
          5: { halign: 'right', cellWidth: 72, fontStyle: 'bold' },
        },
      })
    }
  }

  // Page footers
  const pageCount = doc.getNumberOfPages()
  const exportStamp = format(new Date(), 'dd MMM yyyy, HH:mm')
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.5)
    doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32)

    doc.setFont(PDF_SANS, 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(148, 163, 184)
    doc.text(`Exported ${exportStamp}`, margin, pageHeight - 18)
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 18, { align: 'right' })
  }

  const baseName = sanitizeFileName(invoice.name) || 'invoice'
  const suffix = isPerUser && ownerFilter ? `-${sanitizeFileName(ownerFilter.name)}` : '-all-users'
  doc.save(`${baseName}${suffix}.pdf`)
}
