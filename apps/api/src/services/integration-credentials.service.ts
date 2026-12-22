import { and, eq } from 'drizzle-orm'
import { db, integrationCredentials } from '@wridhy/db'
import type { CredentialField } from '@wridhy/enrichers'
import { decryptSecret, encryptSecret } from '../lib/crypto.js'

/** Longest value accepted for one field. Keys and tokens are far shorter. */
const MAX_VALUE_LENGTH = 4096

export class CredentialsError extends Error {
  readonly code = 'BAD_CREDENTIALS'
  constructor(message: string) {
    super(message)
    this.name = 'CredentialsError'
  }
}

export interface CredentialStatus {
  status: 'active' | 'invalid'
  updatedAt: Date
  lastSyncedAt: Date | null
}

/**
 * Checks what a household typed against the fields the provider declared, and returns
 * the cleaned values. Unknown keys are refused rather than stored, so a stray value
 * never ends up in the encrypted blob.
 */
export function validateCredentialValues(
  fields: readonly CredentialField[],
  input: Record<string, unknown>
): Record<string, string> {
  const known = new Set(fields.map((f) => f.key))
  const unknown = Object.keys(input).filter((k) => !known.has(k))
  if (unknown.length > 0) throw new CredentialsError(`Unexpected field: ${unknown.join(', ')}`)

  const values: Record<string, string> = {}
  for (const field of fields) {
    const raw = input[field.key]
    const value = typeof raw === 'string' ? raw.trim() : ''
    if (!value) {
      if (field.optional) continue
      throw new CredentialsError(`${field.label} is required.`)
    }
    if (value.length > MAX_VALUE_LENGTH) throw new CredentialsError(`${field.label} is too long.`)
    values[field.key] = value
  }
  return values
}

/** Stores (or replaces) a household's credentials for a provider. A new value clears an `invalid` mark. */
export async function saveCredentials(params: {
  householdId: string
  userId: string
  providerId: string
  values: Record<string, string>
}): Promise<void> {
  const { householdId, userId, providerId, values } = params
  const secrets = encryptSecret(JSON.stringify(values))
  const now = new Date()
  await db
    .insert(integrationCredentials)
    .values({ householdId, userId, provider: providerId, secrets, status: 'active', updatedAt: now })
    .onConflictDoUpdate({
      target: [integrationCredentials.householdId, integrationCredentials.provider],
      set: { userId, secrets, status: 'active', updatedAt: now },
    })
}

export async function deleteCredentials(householdId: string, providerId: string): Promise<void> {
  await db
    .delete(integrationCredentials)
    .where(and(eq(integrationCredentials.householdId, householdId), eq(integrationCredentials.provider, providerId)))
}

/** The stored values, decrypted, for use by a source. Never send these to the browser. */
export async function loadCredentials(
  householdId: string,
  providerId: string
): Promise<{ values: Record<string, string>; status: 'active' | 'invalid'; id: string } | null> {
  const row = await db.query.integrationCredentials.findFirst({
    where: and(eq(integrationCredentials.householdId, householdId), eq(integrationCredentials.provider, providerId)),
  })
  if (!row) return null
  try {
    return { id: row.id, status: row.status, values: JSON.parse(decryptSecret(row.secrets)) as Record<string, string> }
  } catch {
    // The key changed or the row is damaged: the household has to enter the values again
    return { id: row.id, status: 'invalid', values: {} }
  }
}

/** Which providers have credentials, and whether they still work. Contains no values. */
export async function listCredentialStatuses(householdId: string): Promise<Map<string, CredentialStatus>> {
  const rows = await db.query.integrationCredentials.findMany({
    where: eq(integrationCredentials.householdId, householdId),
    columns: { provider: true, status: true, updatedAt: true, lastSyncedAt: true },
  })
  return new Map(rows.map((r) => [r.provider, { status: r.status, updatedAt: r.updatedAt, lastSyncedAt: r.lastSyncedAt }]))
}

export async function markCredentialsInvalid(id: string): Promise<void> {
  await db.update(integrationCredentials).set({ status: 'invalid', updatedAt: new Date() }).where(eq(integrationCredentials.id, id))
}

export async function markCredentialsSynced(id: string): Promise<void> {
  await db.update(integrationCredentials).set({ lastSyncedAt: new Date() }).where(eq(integrationCredentials.id, id))
}
