'use client'

import { useState } from 'react'
import { Check, CheckCircle2, Copy, ExternalLink, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { HOLDINGS_CALLBACK_PATH, rememberPendingLogin } from '@/lib/holdings-login'
import { SyncResult } from './SyncResult'
import type { HoldingsSourceInfo, HoldingsSyncResult, OwnerConnection, SetupFieldInfo, SetupStepInfo, useHoldingsSources } from './useHoldingsSources'

type Hook = ReturnType<typeof useHoldingsSources>

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/** Which screen of the flow is showing. The source decides what `step` screens say; the rest is the app's. */
type Phase = 'manage' | 'welcome' | 'step' | 'consent' | 'signin' | 'result'

function Progress({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1} aria-label={`Step ${index + 1} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= index ? 'bg-primary' : 'bg-muted'}`} />
      ))}
    </div>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
      <div className="min-w-0">
        <p className="text-2xs text-muted-foreground">{label}</p>
        <p className="text-sm font-mono truncate">{value}</p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(value)
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        }}
      >
        {done ? <Check /> : <Copy />}
        {done ? 'Copied' : 'Copy'}
      </Button>
    </div>
  )
}

function GuideScreen({ step }: { step: Extract<SetupStepInfo, { kind: 'guide' }> }) {
  return (
    <div className="space-y-4">
      {step.lead && <p className="text-sm text-muted-foreground">{step.lead}</p>}
      {step.steps && (
        <ol className="space-y-2.5">
          {step.steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-2xs font-semibold text-primary">{i + 1}</span>
              <span className="pt-px">{s}</span>
            </li>
          ))}
        </ol>
      )}
      {step.copy?.map((c) => <CopyRow key={c.label} label={c.label} value={c.value.replaceAll('{appUrl}', window.location.origin).replaceAll('{callbackUrl}', window.location.origin + HOLDINGS_CALLBACK_PATH)} />)}
      {step.note && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">{step.note}</p>}
      {step.links && (
        <div className="flex flex-wrap gap-2">
          {step.links.map((l) => (
            <Button key={l.url} variant="outline" size="sm" nativeButton={false} render={<a href={l.url} target="_blank" rel="noopener noreferrer" />}>
              <ExternalLink />
              {l.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

function FieldControl({ field, value, onChange, saved, who }: { field: SetupFieldInfo; value: string; onChange: (v: string) => void; saved: boolean; who: string }) {
  const label = `${field.label} for ${who}`
  if (field.type === 'select') {
    return (
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        {field.options?.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    )
  }
  return (
    <Input
      type={field.secret ? 'password' : 'text'}
      autoComplete="off"
      placeholder={saved ? 'Saved. Leave blank to keep it' : (field.placeholder ?? '')}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-9 ${field.uppercase ? 'uppercase' : ''}`}
    />
  )
}

function FieldsScreen({
  step,
  valueOf,
  setValue,
  keepSaved,
  who,
}: {
  step: Extract<SetupStepInfo, { kind: 'fields' }>
  valueOf: (f: SetupFieldInfo) => string
  setValue: (key: string, v: string) => void
  keepSaved: boolean
  who: string
}) {
  const row = (f: SetupFieldInfo) =>
    f.type === 'toggle' ? (
      <label key={f.key} className="flex items-start gap-2.5 text-sm cursor-pointer">
        <input type="checkbox" checked={valueOf(f) === 'true'} onChange={(e) => setValue(f.key, e.target.checked ? 'true' : 'false')} className="accent-primary mt-0.5" />
        <span>
          {f.label}
          {f.help && <span className="block text-xs text-muted-foreground">{f.help}</span>}
        </span>
      </label>
    ) : (
      <label key={f.key} className="block space-y-1.5">
        <span className="text-sm font-medium">{f.label}</span>
        <FieldControl field={f} value={valueOf(f)} onChange={(v) => setValue(f.key, v)} saved={Boolean(f.secret && keepSaved)} who={who} />
        {f.help && <span className="block text-xs text-muted-foreground">{f.help}</span>}
      </label>
    )
  const main = step.fields.filter((f) => !f.advanced)
  const more = step.fields.filter((f) => f.advanced)
  return (
    <div className="space-y-4">
      {step.intro && <p className="text-sm text-muted-foreground">{step.intro}</p>}
      {main.map(row)}
      {more.length > 0 && (
        <details className="group rounded-lg border border-border px-3 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground select-none">More options</summary>
          <div className="mt-3 space-y-4">{more.map(row)}</div>
        </details>
      )}
    </div>
  )
}

/**
 * A broker's own sign-in. The person goes to the broker's site and is sent back to this app,
 * which carries on from there. Pasting the address they landed on is the way out when the broker
 * sent them somewhere else (a redirect registered for another address).
 */
function SignInScreen({ source, owner, hook, onDone }: { source: HoldingsSourceInfo; owner: OwnerConnection; hook: Hook; onDone: (r: HoldingsSyncResult | null) => void }) {
  const [pasted, setPasted] = useState('')
  const busy = hook.savingId === source.id
  const [going, setGoing] = useState(false)
  if (!source.login) return null
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{source.login.help}</p>
      <Button
        disabled={going}
        onClick={async () => {
          setGoing(true)
          const url = await hook.loginUrl(source.id, owner.ownerId)
          if (!url) return setGoing(false)
          rememberPendingLogin({ sourceId: source.id, ownerId: owner.ownerId, returnTo: window.location.pathname + window.location.search })
          window.location.assign(url)
        }}
      >
        {going ? <Loader2 className="animate-spin" /> : <ExternalLink />}
        {source.login.label}
      </Button>
      <details className="rounded-lg border border-border px-3 py-2">
        <summary className="cursor-pointer text-xs text-muted-foreground select-none">Not brought back here? Paste the address instead</summary>
        <div className="mt-3 space-y-2">
          <Input autoComplete="off" placeholder="Address of the page you landed on" aria-label="Address after sign-in" value={pasted} onChange={(e) => setPasted(e.target.value)} className="h-9" />
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !pasted.trim()}
            onClick={async () => {
              const r = await hook.sync(source.id, false, { ownerId: owner.ownerId, loginResult: pasted.trim() })
              setPasted('') // the one-time token is spent, whether or not it worked
              onDone(r)
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Sign in and sync
          </Button>
        </div>
      </details>
    </div>
  )
}

/**
 * One person's whole journey with one source, as a dialog: what it is, the source's own setup
 * screens one at a time, consent, a sign-in when the source needs one, a first sync, and done.
 * Once connected the same dialog is where they sync, sign in again, change or withdraw.
 * It knows no source by name: every word comes from what the source declared.
 */
export function SetupDialog({
  sourceId,
  ownerId,
  hook,
  open,
  onClose,
  startAt,
}: {
  sourceId: string
  ownerId: string
  hook: Hook
  open: boolean
  onClose: () => void
  /** Come back from a broker's sign-in: start on the last screen, with what the sync found */
  startAt?: { result: HoldingsSyncResult | null }
}) {
  const source = hook.sources.find((s) => s.id === sourceId)
  const owner = source?.owners.find((o) => o.ownerId === ownerId)
  const refused = owner?.status === 'invalid'
  const [phase, setPhase] = useState<Phase>(startAt ? 'result' : owner?.connected && !refused ? 'manage' : 'welcome')
  const [index, setIndex] = useState(0)
  const [values, setValues] = useState<Record<string, string>>({})
  const [agreed, setAgreed] = useState(false)
  const [backfill, setBackfill] = useState(false)
  const [result, setResult] = useState<HoldingsSyncResult | null>(startAt?.result ?? null)
  const [saveFailed, setSaveFailed] = useState(false)
  if (!source || !owner) return null

  const busy = hook.savingId === source.id
  const steps = source.setup
  const allFields = steps.flatMap((s) => (s.kind === 'fields' ? s.fields : []))
  // Saved values are only kept while they work: a refused one is typed again
  const keepSaved = owner.connected && !refused
  const valueOf = (f: SetupFieldInfo) => values[f.key] ?? (f.secret ? '' : (owner.settings[f.key] ?? f.default ?? ''))
  const filled = (f: SetupFieldInfo) => f.optional || f.type === 'select' || f.type === 'toggle' || Boolean(valueOf(f).trim()) || Boolean(f.secret && keepSaved)

  // Setup is: welcome, the source's screens, consent, then (if the source has one) its sign-in
  const total = 1 + steps.length + 1 + (source.login ? 1 : 0)
  const position = phase === 'welcome' ? 0 : phase === 'step' ? 1 + index : phase === 'consent' ? 1 + steps.length : total - 1
  const current = phase === 'step' ? steps[index] : undefined

  const close = () => {
    onClose()
    // Start fresh next time, from where the person now stands
    setTimeout(() => {
      setPhase(owner.connected && !refused ? 'manage' : 'welcome')
      setIndex(0)
      setValues({})
      setAgreed(false)
      setResult(null)
      setSaveFailed(false)
    }, 200)
  }

  const afterSync = (r: HoldingsSyncResult | null) => {
    setResult(r)
    setPhase(r && r.loginRequired.length > 0 && source.login ? 'signin' : 'result')
  }

  const save = async () => {
    const payload: Record<string, string> = {}
    for (const f of allFields) payload[f.key] = valueOf(f)
    setSaveFailed(false)
    if (!(await hook.saveCredentials(source.id, owner.ownerId, payload))) {
      setSaveFailed(true)
      return
    }
    setValues({})
    setAgreed(false)
    if (source.login) {
      setPhase('signin') // a broker cannot be read before the person signs in
      return
    }
    afterSync(await hook.sync(source.id, backfill, { ownerId: owner.ownerId }))
  }

  const title = phase === 'welcome' ? `Connect ${source.displayName}` : phase === 'consent' ? 'Allow access' : phase === 'signin' ? 'Sign in' : phase === 'result' ? 'All set' : phase === 'manage' ? source.displayName : (current?.title ?? '')
  const who = owner.isMe ? 'you' : owner.ownerName

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-lg gap-5">
        <DialogHeader className="gap-3">
          {(phase === 'welcome' || phase === 'step' || phase === 'consent' || phase === 'signin') && <Progress index={position} total={total} />}
          <DialogTitle className="text-xl">{title}</DialogTitle>
          <DialogDescription className="sr-only">Set up {source.displayName} for {who}</DialogDescription>
          {!owner.isMe && <p className="text-xs text-muted-foreground -mt-1">Setting up for {owner.ownerName}</p>}
        </DialogHeader>

        <div className="min-h-32 min-w-0">
          {phase === 'welcome' && (
            <div className="space-y-4">
              {refused && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">The saved {source.credentialsNoun} {source.credentialsNoun.endsWith('s') ? 'were' : 'was'} refused. Let’s enter {source.credentialsNoun.endsWith('s') ? 'them' : 'it'} again.</p>}
              <p className="text-sm text-muted-foreground">{source.description}</p>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">Have ready</p>
                <ul className="space-y-1.5">
                  {source.needs.map((n) => (
                    <li key={n} className="flex gap-2 text-sm">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                      {n}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-xs text-muted-foreground">{source.howItWorks}</p>
            </div>
          )}

          {current?.kind === 'guide' && <GuideScreen step={current} />}
          {current?.kind === 'fields' && (
            <FieldsScreen step={current} valueOf={valueOf} setValue={(k, v) => setValues((s) => ({ ...s, [k]: v }))} keepSaved={keepSaved} who={owner.ownerName} />
          )}

          {phase === 'consent' && (
            <div className="space-y-4">
              <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm cursor-pointer">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="accent-primary mt-0.5" />
                <span>{source.consentText}</span>
              </label>
              <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer">
                <input type="checkbox" checked={backfill} onChange={(e) => setBackfill(e.target.checked)} className="accent-primary mt-0.5" />
                {source.backfillLabel}
              </label>
              {saveFailed && <p className="text-xs text-rose-600 dark:text-rose-400">That could not be saved. Check the previous screens and try again.</p>}
            </div>
          )}

          {phase === 'signin' && <SignInScreen source={source} owner={owner} hook={hook} onDone={afterSync} />}

          {phase === 'result' && (
            <div className="space-y-3">
              {result ? <SyncResult result={result} assetNoun={source.assetClass === 'stock' ? 'stock' : 'mutual fund'} from={source.readsFrom} /> : <p className="text-sm text-muted-foreground">Saved. The first sync did not run, so try Sync now.</p>}
            </div>
          )}

          {phase === 'manage' && (
            <div className="space-y-4">
              <p className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> Connected
                {owner.lastSyncedAt && <span className="text-muted-foreground">· last synced {new Date(owner.lastSyncedAt).toLocaleDateString()}</span>}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  disabled={busy}
                  onClick={async () => {
                    const r = await hook.sync(source.id, backfill, { ownerId: owner.ownerId })
                    if (r) afterSync(r)
                    else toast.error('Sync failed')
                  }}
                >
                  {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                  Sync now
                </Button>
                {source.login && (
                  <Button variant="outline" onClick={() => setPhase('signin')}>
                    {source.login.label}
                  </Button>
                )}
              </div>
              <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer">
                <input type="checkbox" checked={backfill} onChange={(e) => setBackfill(e.target.checked)} className="accent-primary mt-0.5" />
                {source.backfillLabel}
              </label>
              <div className="flex gap-2 border-t border-border pt-3">
                <Button variant="ghost" size="sm" onClick={() => { setValues({}); setIndex(0); setPhase('step') }} disabled={steps.length === 0}>
                  Change setup
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    await hook.removeCredentials(source.id, owner.ownerId)
                    close()
                  }}
                >
                  Withdraw access
                </Button>
              </div>
            </div>
          )}
        </div>

        {phase !== 'manage' && phase !== 'signin' && (
          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            {phase === 'result' ? (
              <span />
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  if (phase === 'welcome') return close()
                  if (phase === 'step' && index === 0) return setPhase(owner.connected && !refused ? 'manage' : 'welcome')
                  if (phase === 'step') return setIndex(index - 1)
                  if (phase === 'consent') {
                    setIndex(steps.length - 1)
                    return setPhase(steps.length > 0 ? 'step' : 'welcome')
                  }
                }}
              >
                {phase === 'welcome' ? 'Not now' : 'Back'}
              </Button>
            )}
            {phase === 'welcome' && (
              <Button
                onClick={() => {
                  setIndex(0)
                  setPhase(steps.length > 0 ? 'step' : 'consent')
                }}
              >
                Get started
              </Button>
            )}
            {phase === 'step' && (
              <Button
                disabled={current?.kind === 'fields' && !current.fields.every(filled)}
                onClick={() => (index + 1 < steps.length ? setIndex(index + 1) : setPhase('consent'))}
              >
                Continue
              </Button>
            )}
            {phase === 'consent' && (
              <Button disabled={!agreed || busy} onClick={save}>
                {busy && <Loader2 className="animate-spin" />}
                {source.login ? 'Allow and continue' : 'Allow and sync'}
              </Button>
            )}
            {phase === 'result' && <Button onClick={close}>Done</Button>}
          </div>
        )}
        {phase === 'signin' && (
          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            <Button variant="ghost" onClick={() => setPhase('manage')}>
              Not now
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
