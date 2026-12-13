/**
 * Works out who owes whom: everyone in a transaction's split who did not pay for it
 * owes the payer their share. Pure, and counted in paise so nothing drifts.
 */

export type Person = { ownerId: string; name: string; color: string | null }

export type SettlementTransaction = {
  id: string
  date: Date
  description: string
  /** 'expense' | 'investment' | 'income' | 'transfer' */
  categoryType: string
  isUncategorized: boolean
  type: 'debit' | 'credit'
  owners: Array<{ ownerId: string | null; name: string; color: string | null; amount: string }>
  paidBy?: { ownerId: string | null; name: string; color: string | null } | null
}

type DebtItem = {
  transactionId: string
  date: Date
  description: string
  /** Positive adds to what `from` owes `to`; negative is set off against it */
  amount: number
}

export type Settlement = {
  balances: Array<Person & { paid: number; share: number; balance: number }>
  /** What each pair owes each other, netted, with the transactions behind it */
  debts: Array<{ from: Person; to: Person; amount: number; items: DebtItem[] }>
  /** The fewer payments that clear every balance */
  payments: Array<{ from: Person; to: Person; amount: number }>
  unassignedCount: number
  jointCount: number
  /** Transactions on an invoice generated before the payer was recorded */
  unknownPayerCount: number
}

export function buildSettlement(transactions: SettlementTransaction[]): Settlement {
  const people = new Map<string, Person>()
  const paid = new Map<string, number>()
  const share = new Map<string, number>()
  // Keyed by the two ids in sorted order; a positive total means the first owes the second
  const pairs = new Map<string, { a: string; b: string; total: number; items: DebtItem[] }>()
  let unassignedCount = 0
  let jointCount = 0
  let unknownPayerCount = 0

  const add = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value)
  const remember = ({ ownerId, name, color }: { ownerId: string; name: string; color: string | null }) => {
    if (!people.has(ownerId)) people.set(ownerId, { ownerId, name, color })
  }

  for (const txn of transactions) {
    if (txn.categoryType === 'transfer' || txn.categoryType === 'income') continue
    // Money coming back only undoes a debt when it is a refund of an expense
    const isRefund = txn.type === 'credit'
    if (isRefund && (txn.categoryType !== 'expense' || txn.isUncategorized)) continue

    const payer = txn.paidBy
    if (!payer) {
      unknownPayerCount += 1
      continue
    }
    if (!payer.ownerId) {
      jointCount += 1
      continue
    }
    const shares = txn.owners.filter((o) => o.ownerId)
    if (shares.length === 0) {
      unassignedCount += 1
      continue
    }

    const payerId = payer.ownerId
    remember({ ...payer, ownerId: payerId })

    for (const owner of shares) {
      const ownerId = owner.ownerId!
      remember({ ...owner, ownerId })
      const units = Math.round(Math.abs(parseFloat(owner.amount)) * 100) * (isRefund ? -1 : 1)
      add(paid, payerId, units)
      add(share, ownerId, units)
      if (ownerId === payerId) continue

      const [a, b] = ownerId < payerId ? [ownerId, payerId] : [payerId, ownerId]
      const key = `${a}:${b}`
      const pair = pairs.get(key) ?? { a, b, total: 0, items: [] }
      const signed = ownerId === a ? units : -units
      pair.total += signed
      pair.items.push({ transactionId: txn.id, date: txn.date, description: txn.description, amount: signed })
      pairs.set(key, pair)
    }
  }

  const balances = Array.from(people.values())
    .map((person) => {
      const paidUnits = paid.get(person.ownerId) ?? 0
      const shareUnits = share.get(person.ownerId) ?? 0
      return { ...person, paid: paidUnits, share: shareUnits, balance: paidUnits - shareUnits }
    })
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name))

  const debts = Array.from(pairs.values())
    .filter((pair) => pair.total !== 0)
    .map((pair) => {
      const sign = pair.total > 0 ? 1 : -1
      return {
        from: people.get(sign > 0 ? pair.a : pair.b)!,
        to: people.get(sign > 0 ? pair.b : pair.a)!,
        amount: Math.abs(pair.total) / 100,
        items: pair.items.map((item) => ({ ...item, amount: (item.amount * sign) / 100 })),
      }
    })
    .sort((a, b) => b.amount - a.amount)

  // Repeatedly have whoever owes the most pay whoever is owed the most
  const open = balances.map((b) => ({ ownerId: b.ownerId, units: b.balance }))
  const payments: Settlement['payments'] = []
  for (;;) {
    const creditor = open.reduce((max, p) => (p.units > max.units ? p : max), { ownerId: '', units: 0 })
    const debtor = open.reduce((min, p) => (p.units < min.units ? p : min), { ownerId: '', units: 0 })
    if (!creditor.ownerId || !debtor.ownerId) break
    const units = Math.min(creditor.units, -debtor.units)
    payments.push({ from: people.get(debtor.ownerId)!, to: people.get(creditor.ownerId)!, amount: units / 100 })
    creditor.units -= units
    debtor.units += units
  }

  return {
    balances: balances.map((b) => ({ ...b, paid: b.paid / 100, share: b.share / 100, balance: b.balance / 100 })),
    debts,
    payments,
    unassignedCount,
    jointCount,
    unknownPayerCount,
  }
}
