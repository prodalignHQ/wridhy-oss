const DEFAULT_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000']

function configuredOrigins(): string[] {
  const configured = process.env['BETTER_AUTH_TRUSTED_ORIGINS'] ?? process.env['AUTH_TRUSTED_ORIGINS']
  const origins = configured
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  const base = origins?.length ? origins : DEFAULT_ORIGINS
  const webUrl = process.env['WEB_URL'] ?? process.env['NEXT_PUBLIC_APP_URL']
  return webUrl ? [...base, webUrl.replace(/\/$/, '')] : base
}

/**
 * The origins allowed to call the API with a login: the configured ones, plus the address
 * the request itself was made to, so an install opened by LAN IP or on another port works.
 */
export function getTrustedOrigins(request?: Request): string[] {
  const origins = configuredOrigins()
  const origin = request?.headers.get('origin')
  const host = request?.headers.get('host')
  if (origin && host && URL.canParse(origin) && new URL(origin).host === host) {
    origins.push(origin)
  }
  return origins
}

export function isTrustedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  return !origin || getTrustedOrigins(request).includes(origin)
}
