import { Suspense } from 'react'
import { Sidebar } from '@/components/layout/Sidebar'
import { LayoutWrapper } from '@/components/layout/LayoutWrapper'
import { AppAccessGuard } from '@/components/auth/AppAccessGuard'
import { AuthHydrator } from '@/components/auth/AuthHydrator'
import { PrivacyModeSync } from '@/components/privacy/PrivacyModeSync'
import { ProfileModal } from '@/components/profile/ProfileModal'

type AppShellProps = {
  user: { id: string; email: string; name: string; emailVerified: boolean; image?: string | null }
  children: React.ReactNode
}

export function AppShell({ user, children }: AppShellProps) {
  return (
    <div className="flex min-h-screen bg-background">
      <PrivacyModeSync />
      <AuthHydrator user={user} />
      <Sidebar user={user} emailVerified={user.emailVerified} />
      <Suspense fallback={null}>
        <ProfileModal />
      </Suspense>
      <LayoutWrapper>
        <AppAccessGuard emailVerified={user.emailVerified}>
          {children}
        </AppAccessGuard>
      </LayoutWrapper>
    </div>
  )
}
