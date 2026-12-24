'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { AppShell } from '@/components/layout/AppShell'
import { WridhyLogo } from '@/components/layout/WridhyLogo'
import { authClient } from '@/lib/auth.client'
import { buildAuthPathWithRedirect } from '@/lib/redirect'

/** The session check of the static export, where no server can do it before the page loads. */
export function StaticSessionGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { data, isPending } = authClient.useSession()
  const signedOut = !isPending && !data

  useEffect(() => {
    if (signedOut) {
      const { pathname, search } = window.location
      router.replace(buildAuthPathWithRedirect('/login', `${pathname}${search}`))
    }
  }, [signedOut, router])

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <WridhyLogo size="lg" />
      </div>
    )
  }

  return <AppShell user={data.user}>{children}</AppShell>
}
