/**
 * A broker's sign-in happens on the broker's site and ends with a redirect back to this app. The
 * app forgets everything in between, so who was signing in to what, and where to go afterwards, is
 * remembered here. It holds no secret: the one-time token arrives in the redirect itself.
 */

/** Where the broker sends the person back to. Register `<this app's address>` + this as the redirect URL */
export const HOLDINGS_CALLBACK_PATH = '/holdings/callback'

const KEY = 'holdings.pendingLogin'
/** A login that is not finished in this long is forgotten */
const MAX_AGE_MS = 30 * 60_000

interface PendingLogin {
  sourceId: string
  ownerId: string
  /** The page to return to when done */
  returnTo: string
  at: number
}

export function rememberPendingLogin(p: Omit<PendingLogin, 'at'>) {
  localStorage.setItem(KEY, JSON.stringify({ ...p, at: Date.now() } satisfies PendingLogin))
}

/** What was being signed in, once. Reading it forgets it, so a reload cannot reuse a spent token. */
export function takePendingLogin(): PendingLogin | null {
  const raw = localStorage.getItem(KEY)
  localStorage.removeItem(KEY)
  if (!raw) return null
  try {
    const p = JSON.parse(raw) as PendingLogin
    const safeReturn = typeof p.returnTo === 'string' && p.returnTo.startsWith('/') && !p.returnTo.startsWith('//')
    return Date.now() - p.at < MAX_AGE_MS && p.sourceId && p.ownerId && safeReturn ? p : null
  } catch {
    return null
  }
}
