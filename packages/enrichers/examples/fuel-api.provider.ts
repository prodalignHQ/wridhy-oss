/**
 * The same fuel vendor as fuel-station.provider.ts, but read from the vendor's HTTP
 * API instead of from email. It is the worked example for API sources in
 * docs/customization/enrichers.md. It is NOT registered, so it never appears in the app.
 *
 * It pretends the vendor has:
 *
 *   GET https://api.examplefuel.test/v1/receipts?from=YYYY-MM-DD&to=YYYY-MM-DD&page=N
 *   Authorization: Bearer <api key>
 *   -> { "receipts": [ <receipt>, ... ], "nextPage": 2 | null }
 *
 * where a receipt looks like examples/fixtures/example-fuel-api-receipt.json.
 *
 * A source has two jobs, kept apart from parsing: `fetch` gets the records (here,
 * paging through the API with the household's key), and `parse` turns one record
 * into a normalized order. The credentials the household must type in are declared
 * on the source; the app stores them encrypted and hands them to `fetch`.
 */
import { CredentialsRejectedError } from '../src/types.js'
import type { ApiEnrichmentProvider, ApiFetchContext, OrderCharge, ParsedOrder, RawApiRecord } from '../src/types.js'

const API = 'https://api.examplefuel.test/v1'
const day = (d: Date) => d.toISOString().slice(0, 10)

interface ReceiptPage {
  receipts?: Array<{ receiptId?: string; issuedAt?: string }>
  nextPage?: number | null
}

async function fetchReceipts(ctx: ApiFetchContext): Promise<RawApiRecord[]> {
  const records: RawApiRecord[] = []
  for (let page: number | null = 1; page !== null && page <= 20; ) {
    const url = `${API}/receipts?from=${day(ctx.from)}&to=${day(ctx.to)}&page=${page}`
    const res = await ctx.fetch(url, { headers: { Authorization: `Bearer ${ctx.credentials['apiKey']}` } })
    // A refused key must be reported as such, so the household is told to reconnect
    if (res.status === 401 || res.status === 403) throw new CredentialsRejectedError()
    if (!res.ok) throw new Error(`Example Fuel API answered ${res.status}`)
    const json = (await res.json()) as ReceiptPage
    for (const receipt of json.receipts ?? []) {
      if (!receipt.receiptId) continue
      records.push({ id: receipt.receiptId, occurredAt: new Date(receipt.issuedAt ?? ctx.from), body: receipt })
    }
    page = json.nextPage ?? null
  }
  return records
}

export const exampleFuelApiProvider: ApiEnrichmentProvider = {
  // Stored on every order and in the household's opt-in list. Never change it once released.
  id: 'examplefuel-api',
  displayName: 'Example Fuel Co (API)',
  // Must exist in src/categories.ts. Add a "vehicles" entry there to use this.
  category: 'vehicles',

  source: {
    type: 'api',
    // The form the household fills in. Values reach `fetch` as `ctx.credentials[key]`.
    credentials: [{ key: 'apiKey', label: 'API key', help: 'Find it under Account → Developer in the Example Fuel app.' }],
    fetch: fetchReceipts,
  },

  matchesTransaction(text) {
    return /example\s*fuel/i.test(text)
  },
  matchOptions: { daysAfter: 1 },

  async parse(record: RawApiRecord): Promise<ParsedOrder | null> {
    // Return null for anything that is not a receipt. Never throw on an unfamiliar record.
    const r = record.body as {
      receiptId?: string
      issuedAt?: string
      station?: string
      vehicle?: string
      fuel?: { grade?: string; litres?: number; ratePerLitre?: number; amount?: number }
      gst?: number
      total?: number
      paidVia?: string
    } | null
    if (!r || typeof r !== 'object' || !r.receiptId || typeof r.total !== 'number' || !r.fuel?.grade) return null

    const charges: OrderCharge[] = typeof r.gst === 'number' ? [{ label: 'GST', amount: r.gst, kind: 'tax' }] : []
    return {
      provider: 'examplefuel-api',
      category: 'vehicles',
      externalOrderId: r.receiptId,
      vendorName: 'Example Fuel Co',
      vendorAddress: r.station ?? null,
      orderedAt: r.issuedAt ? new Date(r.issuedAt) : record.occurredAt,
      items: [{ name: r.fuel.grade, quantity: 1, amount: r.fuel.amount ?? null }],
      charges,
      totalPaid: r.total,
      payments: r.paidVia ? [{ method: r.paidVia, amount: r.total }] : [],
      details: [
        ...(r.vehicle ? [{ label: 'Vehicle', value: r.vehicle }] : []),
        ...(typeof r.fuel.litres === 'number' ? [{ label: 'Quantity', value: `${r.fuel.litres} L` }] : []),
      ],
      currency: 'INR',
      sourceMessageId: record.id,
    }
  },
}
