import { cookies } from 'next/headers'

type AuthSession = {
  session: {
    id: string
    userId: string
    expiresAt: string
  }
  user: {
    id: string
    email: string
    emailVerified: boolean
    name: string
    image?: string | null
  }
}

export async function getServerSession(): Promise<AuthSession | null> {
  // The static export has no server to ask: StaticSessionGate checks in the browser
  if (process.env.NEXT_OUTPUT_EXPORT === 'true') {
    return null
  }

  const cookieStore = await cookies()
  const cookieHeader = cookieStore.toString()

  if (!cookieHeader) {
    return null
  }

  try {
    const apiUrl = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
    const response = await fetch(`${apiUrl}/api/auth/get-session`, {
      headers: {
        cookie: cookieHeader,
      },
      cache: 'no-store',
    })

    if (!response.ok) {
      return null
    }

    const result = await response.json()
    return result?.user && result?.session ? result as AuthSession : null
  } catch {
    // If the API server is warming up or unreachable, fail gracefully without crashing SSR
    return null
  }
}
