/**
 * Validates that a redirect target is a safe relative path within this app.
 * Rejects protocol-relative URLs (//evil.com), external URLs, and backslash tricks.
 */
export function getSafeRedirectPath(
  raw: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!raw) return fallback
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback
  }
  return trimmed
}

/**
 * Appends a validated `redirect` query param to an auth route (e.g. /login or /signup)
 * when a non-empty safe redirect target is present.
 */
export function buildAuthPathWithRedirect(
  authPath: string,
  redirectTo: string | null | undefined
): string {
  const safeRedirect = getSafeRedirectPath(redirectTo, '')
  if (!safeRedirect || safeRedirect === '/') {
    return authPath
  }
  const separator = authPath.includes('?') ? '&' : '?'
  return `${authPath}${separator}redirect=${encodeURIComponent(safeRedirect)}`
}
