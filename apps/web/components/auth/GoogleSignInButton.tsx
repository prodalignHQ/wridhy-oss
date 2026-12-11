'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { authClient } from '@/lib/auth.client'
import { Button } from '@/components/ui/button'
import { getSafeRedirectPath } from '@/lib/redirect'

export function GoogleSignInButton({
  label = 'Continue with Google',
  redirectTo,
}: {
  label?: string
  redirectTo?: string | null
}) {
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    const baseUrl =
      process.env.NEXT_PUBLIC_API_URL ||
      (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001')

    fetch(`${baseUrl.replace(/\/$/, '')}/api/auth/providers`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.google) {
          setEnabled(true)
        }
      })
      .catch(() => {
        // Ignore if providers endpoint is unreachable
      })

    return () => {
      active = false
    }
  }, [])

  if (!enabled) {
    return null
  }

  const handleGoogleSignIn = async () => {
    setLoading(true)
    try {
      const origin = window.location.origin
      const safeRedirect = getSafeRedirectPath(redirectTo, '')
      const callbackURL = safeRedirect ? `${origin}${safeRedirect}` : `${origin}/dashboard`
      const newUserCallbackURL = safeRedirect
        ? `${origin}${safeRedirect}`
        : `${origin}/dashboard?profile=profile&setup=1`

      const { error } = await authClient.signIn.social({
        provider: 'google',
        callbackURL,
        newUserCallbackURL,
      })

      if (error) {
        toast.error(error.message || 'Failed to sign in with Google')
        setLoading(false)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to sign in with Google')
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-2 text-muted-foreground">or</span>
        </div>
      </div>

      <Button
        type="button"
        variant="outline"
        className="w-full gap-2.5 border-border bg-background hover:bg-muted"
        disabled={loading}
        onClick={handleGoogleSignIn}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
        )}
        <span>{loading ? 'Redirecting to Google...' : label}</span>
      </Button>
    </div>
  )
}
