import type { HoldingsProvider, SetupField } from './types.js'

/** Keys the app keeps in a person's stored blob. A provider's own fields must not use them. */
export const RESERVED_KEYS: readonly string[] = ['consentedAt', 'accessToken', 'sessionUserId', 'sessionExpiresAt']

/** Every field of every `fields` step, in the order the person sees them. */
export function setupFields(provider: Pick<HoldingsProvider, 'setup'>): SetupField[] {
  return provider.setup.flatMap((step) => (step.kind === 'fields' ? [...step.fields] : []))
}

/** Throws when a provider's setup is malformed, so a bad plugin fails at start-up and not in front of a person. */
export function assertValidSetup(provider: Pick<HoldingsProvider, 'id' | 'setup'>): void {
  const seen = new Set<string>()
  for (const f of setupFields(provider)) {
    const where = `Holdings provider "${provider.id}", field "${f.key}"`
    if (RESERVED_KEYS.includes(f.key)) throw new Error(`${where}: "${f.key}" is reserved by the app.`)
    if (seen.has(f.key)) throw new Error(`${where}: used twice.`)
    seen.add(f.key)
    if (f.type === 'select' && !f.options?.length) throw new Error(`${where}: a select needs options.`)
    if (f.type !== 'select' && f.options) throw new Error(`${where}: only a select has options.`)
    if (f.secret && f.type && f.type !== 'text') throw new Error(`${where}: only a text field can be secret.`)
    if (f.type === 'select' && f.default !== undefined && !f.options?.some((o) => o.value === f.default)) {
      throw new Error(`${where}: the default is not one of the options.`)
    }
    if (f.type === 'toggle' && f.default !== undefined && f.default !== 'true' && f.default !== 'false') {
      throw new Error(`${where}: a toggle's default is "true" or "false".`)
    }
  }
}

/** Fills in defaults for fields the person left out, so a select or toggle always has a value. */
export function withDefaults(fields: readonly SetupField[], values: Record<string, string>): Record<string, string> {
  const out = { ...values }
  for (const f of fields) {
    if (out[f.key] === undefined && f.default !== undefined) out[f.key] = f.default
  }
  return out
}

/** A message when a select or toggle holds something it cannot, else null. */
export function checkChoices(fields: readonly SetupField[], values: Readonly<Record<string, string>>): string | null {
  for (const f of fields) {
    const v = values[f.key]
    if (v === undefined) continue
    if (f.type === 'select' && !f.options?.some((o) => o.value === v)) return `${f.label}: pick one of the choices.`
    if (f.type === 'toggle' && v !== 'true' && v !== 'false') return `${f.label}: must be on or off.`
  }
  return null
}

/**
 * What may be shown back to the browser: the values of fields that are not secret. A saved
 * secret, and the provider's own session keys, never leave the server.
 */
export function visibleSettings(provider: Pick<HoldingsProvider, 'setup'>, stored: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of setupFields(provider)) {
    const v = stored[f.key]
    if (!f.secret && v !== undefined) out[f.key] = v
  }
  return out
}
