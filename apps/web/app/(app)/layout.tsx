import { Suspense } from 'react'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { Sidebar } from "@/components/layout/Sidebar"
import { LayoutWrapper } from "@/components/layout/LayoutWrapper"
import { AppAccessGuard } from '@/components/auth/AppAccessGuard'
import { AuthHydrator } from '@/components/auth/AuthHydrator'
import { PrivacyModeSync } from '@/components/privacy/PrivacyModeSync'
import { ProfileModal } from '@/components/profile/ProfileModal'
import { getServerSession } from '@/lib/auth.server'
import { buildAuthPathWithRedirect } from '@/lib/redirect'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession()

  if (!session) {
    const headerList = await headers()
    const currentPath = headerList.get('x-current-path')
    redirect(buildAuthPathWithRedirect('/login', currentPath))
  }

  return (
    <div className="flex min-h-screen bg-background">
      <PrivacyModeSync />
      <AuthHydrator user={session.user} />
      <Sidebar user={session.user} emailVerified={session.user.emailVerified} />
      <Suspense fallback={null}>
        <ProfileModal />
      </Suspense>
      <LayoutWrapper>
        <AppAccessGuard emailVerified={session.user.emailVerified}>
          {children}
        </AppAccessGuard>
      </LayoutWrapper>
    </div>
  )
}
