import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { buildAuthPathWithRedirect } from '@/lib/redirect'

export async function middleware(request: NextRequest) {
  const sessionToken = request.cookies.get('better-auth.session_token')
  const { pathname, search } = request.nextUrl
  const currentPath = `${pathname}${search}`

  const isPublicRoute =
    pathname === "/" ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/verify-email")

  if (!sessionToken && !isPublicRoute) {
    return NextResponse.redirect(
      new URL(buildAuthPathWithRedirect('/login', currentPath), request.url)
    )
  }

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-current-path', currentPath)

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
}

export const config = {
  matcher: [
    '/((?!api|v1|health|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|wridhy-mark.png).*)',
  ],
}
