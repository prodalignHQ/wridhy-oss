import {
  CredentialsRejectedError,
  type ApiEnrichmentProvider,
  type ParsedOrder,
  type RawApiRecord,
} from '@wridhy/enrichers'
import {
  loadCredentials,
  markCredentialsInvalid,
  markCredentialsSynced,
} from '../integration-credentials.service.js'
import { emptyOutcome, type SourceOutcome, type SourceRunParams } from './types.js'

/** Records kept per provider per run */
const MAX_RECORDS_PER_PROVIDER = 500
/** A vendor that does not answer in this long is treated as failed */
const REQUEST_TIMEOUT_MS = 20_000

/** The `fetch` handed to providers: the same, with a timeout, so one slow vendor cannot hang a run. */
const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) })

/**
 * Calls each provider's own `source.fetch` with the household's stored credentials,
 * then parses the records. Providers are independent: one failing does not stop the rest.
 */
export async function runApiSource(
  providers: readonly ApiEnrichmentProvider[],
  params: SourceRunParams
): Promise<SourceOutcome> {
  const out = emptyOutcome()

  for (const provider of providers) {
    const stored = await loadCredentials(params.householdId, provider.id)
    if (!stored) {
      out.problems.push({
        providerId: provider.id,
        kind: 'NOT_CONNECTED',
        message: `Connect ${provider.displayName} first.`,
      })
      continue
    }
    if (stored.status === 'invalid') {
      // Not retried until the household enters the values again, so a bad key is not hammered
      out.problems.push({
        providerId: provider.id,
        kind: 'CREDENTIALS_REJECTED',
        message: `${provider.displayName} did not accept the saved credentials. Enter them again.`,
      })
      continue
    }

    let records: RawApiRecord[]
    try {
      records = (
        await provider.source.fetch({
          credentials: stored.values,
          from: params.from,
          to: params.to,
          fetch: fetchWithTimeout,
        })
      ).slice(0, MAX_RECORDS_PER_PROVIDER)
    } catch (err) {
      if (err instanceof CredentialsRejectedError) {
        await markCredentialsInvalid(stored.id)
        out.problems.push({
          providerId: provider.id,
          kind: 'CREDENTIALS_REJECTED',
          message: `${provider.displayName} did not accept the saved credentials. Enter them again.`,
        })
      } else {
        // Log the cause, but tell the browser nothing: an error can quote a URL or a header
        console.warn(`Enrichment: ${provider.id} could not fetch:`, err instanceof Error ? err.message : err)
        out.problems.push({
          providerId: provider.id,
          kind: 'FETCH_FAILED',
          message: `Could not reach ${provider.displayName}. Try again later.`,
        })
      }
      continue
    }

    out.scanned.push(provider.displayName)
    for (const record of records) {
      out.recordsRead++
      let order: ParsedOrder | null = null
      try {
        order = await provider.parse(record)
      } catch (err) {
        console.warn(`Enrichment: ${provider.id} could not read record ${record.id}:`, err)
      }
      if (order) out.orders.push(order)
      else out.recordsSkipped++
    }
    await markCredentialsSynced(stored.id)
  }
  return out
}
