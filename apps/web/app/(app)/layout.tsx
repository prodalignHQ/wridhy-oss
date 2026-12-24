import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { AppShell } from '@/components/layout/AppShell'
import { StaticSessionGate } from '@/components/auth/StaticSessionGate'
import { getServerSession } from '@/lib/auth.server'
import { buildAuthPathWithRedirect } from '@/lib/redirect'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NEXT_OUTPUT_EXPORT === 'true') {
    return <StaticSessionGate>{children}</StaticSessionGate>
  }

  const session = await getServerSession()

  if (!session) {
    const headerList = await headers()
    const currentPath = headerList.get('x-current-path')
    redirect(buildAuthPathWithRedirect('/login', currentPath))
  }

  return <AppShell user={session.user}>{children}</AppShell>
}
