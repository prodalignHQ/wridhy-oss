/**
 * Runs a provider against saved records and prints what it understood.
 *
 *   pnpm --filter @wridhy/enrichers try <provider> <file.eml> [more.eml ...]    # Gmail providers
 *   pnpm --filter @wridhy/enrichers try <provider> <file.json> [more.json ...]  # API providers
 *   pnpm --filter @wridhy/enrichers try <provider> <file.eml> --lines   # also show the text lines of the body
 *
 * A .json file is one API response body (what the vendor's API returns for one record).
 * Nothing is fetched: API providers are never called over the network from here.
 *
 * <provider> is a registered id (`swiggy`) or a path to a provider file
 * (`src/providers/mine.provider.ts`), so you can iterate before registering it.
 * Paths are relative to packages/enrichers. With no provider it lists the registered ones.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getEnrichmentProvider, listEnrichmentProviders, isEmailProvider, type EnrichmentProvider, type ParsedOrder } from '../src/index.js'
import { htmlToLines } from '../src/html.js'
import { parseEml } from '../src/dev/index.js'

function isProvider(value: unknown): value is EnrichmentProvider {
  const v = value as Partial<EnrichmentProvider> | null
  return Boolean(v && typeof v === 'object' && typeof v.id === 'string' && typeof v.parse === 'function')
}

/** A registered id, or the first provider exported by a file. */
async function loadProvider(ref: string): Promise<EnrichmentProvider | undefined> {
  if (!/[\\/]|\.[cm]?[jt]s$/.test(ref)) return getEnrichmentProvider(ref)
  const mod = (await import(pathToFileURL(path.resolve(ref)).href)) as Record<string, unknown>
  return Object.values(mod).find(isProvider)
}

async function main() {
  const args = process.argv.slice(2)
  const showLines = args.includes('--lines')
  const [providerId, ...files] = args.filter((a) => a !== '--lines')

  if (!providerId) {
    console.log('Registered providers:')
    for (const p of listEnrichmentProviders()) console.log(`  ${p.id}  (${p.displayName}, category ${p.category}, source ${p.source.type})`)
    console.log('\nUsage: try <provider-id> <file.eml|file.json> [--lines]')
    return
  }
  const provider = await loadProvider(providerId)
  if (!provider) {
    console.error(`No provider "${providerId}". Use a registered id, or a path to a file that exports a provider.`)
    process.exitCode = 1
    return
  }
  if (files.length === 0) {
    console.error('Give at least one .eml file.')
    process.exitCode = 1
    return
  }

  for (const file of files) {
    console.log(`\n=== ${file}`)
    let order: ParsedOrder | null
    if (isEmailProvider(provider)) {
      const email = parseEml(fs.readFileSync(file), file)
      console.log(`from: ${email.from}\nsubject: ${email.subject}\nattachments: ${email.attachments.map((a) => a.filename).join(', ') || '(none)'}`)
      if (showLines) {
        console.log('\n--- body as text lines (what a parser sees)')
        htmlToLines(email.html ?? email.text ?? '').forEach((l, i) => console.log(`${String(i).padStart(3)}  ${l}`))
      }
      const { senders } = provider.source
      if (!senders.some((s) => email.from.toLowerCase().includes(s))) {
        console.log(`\n! The sender is not in this provider's source \`senders\` (${senders.join(', ')}), so the app would never offer it this email.`)
      }
      order = await provider.parse(email)
    } else {
      const body: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
      order = await provider.parse({ id: path.basename(file), occurredAt: new Date(), body })
    }
    console.log('\n--- parse result')
    console.log(order ? JSON.stringify(order, null, 2) : 'null  (the provider skipped this record)')
  }
}

void main()
