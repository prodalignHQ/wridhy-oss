'use client'

import { ArrowRight, ChevronDown, HandCoins } from 'lucide-react'
import { formatINR, formatShortDate, type InvoiceSettlement, type SettlementPerson } from '@/lib/invoice-types'

// Owners store a palette name (see OWNER_COLOR_PALETTE), most of which are not CSS colours
const DOT_CLASS: Record<string, string> = {
  indigo: 'bg-indigo-500',
  emerald: 'bg-emerald-600',
  rose: 'bg-rose-600',
  amber: 'bg-amber-600',
  sky: 'bg-sky-600',
  violet: 'bg-violet-600',
}

interface SettlementSectionProps {
  settlement: InvoiceSettlement
  /** Show only what involves this member */
  memberId?: string | null
}

function Name({ person }: { person: SettlementPerson }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
      <span className={`h-2 w-2 rounded-full shrink-0 ${DOT_CLASS[person.color ?? ''] ?? 'bg-zinc-500'}`} />
      {person.name}
    </span>
  )
}

const plural = (count: number) => `${count} transaction${count === 1 ? '' : 's'}`

export function SettlementSection({ settlement, memberId }: SettlementSectionProps) {
  const involves = (entry: { from: SettlementPerson; to: SettlementPerson }) =>
    !memberId || entry.from.ownerId === memberId || entry.to.ownerId === memberId
  const payments = settlement.payments.filter(involves)
  const debts = settlement.debts.filter(involves)
  const { unassignedCount, jointCount, unknownPayerCount } = settlement

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between border-b border-stone-300 pb-1.5">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-stone-700">
          <HandCoins size={13} className="text-stone-700" />
          Settle Up
        </h3>
        <span className="text-2xs text-stone-700">Who pays whom</span>
      </div>

      {unknownPayerCount > 0 ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          This invoice was generated before payers were recorded. Move it to draft and generate it again to
          see who owes whom.
        </p>
      ) : (
        <>
          {payments.length === 0 ? (
            <p className="py-2 text-xs text-stone-700">Nothing to settle.</p>
          ) : (
            <ul className="space-y-1.5">
              {payments.map((payment) => (
                <li
                  key={`${payment.from.ownerId}-${payment.to.ownerId}`}
                  className="flex items-center justify-between gap-3 rounded-md border border-stone-200 bg-white/80 px-3 py-2 text-xs"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <Name person={payment.from} />
                    <span className="text-stone-700">pays</span>
                    <Name person={payment.to} />
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-stone-950">
                    {formatINR(payment.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {debts.length > 0 && (
            <div className="space-y-1">
              <p className="pt-2 text-2xs font-semibold uppercase tracking-wider text-stone-700">
                Where it comes from: what each pair owes each other
              </p>
              {debts.map((debt) => (
                <details key={`${debt.from.ownerId}-${debt.to.ownerId}`} className="group text-xs">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded py-1.5 hover:bg-stone-100/70">
                    <span className="flex flex-wrap items-center gap-2">
                      <ChevronDown size={12} className="-rotate-90 text-stone-700 group-open:rotate-0" />
                      <Name person={debt.from} />
                      <ArrowRight size={12} className="text-stone-700" />
                      <Name person={debt.to} />
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{formatINR(debt.amount)}</span>
                  </summary>
                  <ul className="ml-5 divide-y divide-stone-200/70 border-l border-stone-200 pl-3">
                    {debt.items.map((item, index) => (
                      <li key={`${item.transactionId}-${index}`} className="flex justify-between gap-3 py-1">
                        <span className="min-w-0 truncate text-stone-700">
                          {formatShortDate(item.date)} · {item.description}
                        </span>
                        <span className="font-mono tabular-nums text-stone-700">
                          {item.amount < 0 ? '−' : ''}
                          {formatINR(item.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          )}
        </>
      )}

      {(unassignedCount > 0 || jointCount > 0) && (
        <p className="text-2xs text-stone-700">
          Not counted:{' '}
          {[
            unassignedCount > 0 && `${plural(unassignedCount)} with nobody assigned`,
            jointCount > 0 && `${plural(jointCount)} paid from a joint account`,
          ]
            .filter(Boolean)
            .join(' and ')}
          .
        </p>
      )}
    </section>
  )
}
