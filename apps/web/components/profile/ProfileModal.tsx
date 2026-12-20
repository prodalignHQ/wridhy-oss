'use client'

import { Fragment, useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { User, Landmark, Plug, Users, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useUIStore, type ProfileModalTab } from '@/lib/store/ui.store'
import { useAuthStore } from '@/lib/store/auth.store'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { AccountsTab } from './AccountsTab'
import { ProfileDetailsTab } from './ProfileDetailsTab'
import { ConnectorsTab } from './ConnectorsTab'
import { HouseholdTab } from './HouseholdTab'
import { PreferencesTab } from './PreferencesTab'
import { useEnrichmentProviders } from '@/components/enrichment/useEnrichmentProviders'
import { GMAIL_SECTION, connectorCategory } from '@/components/enrichment/connector-categories'

const categories: Array<{
  id: ProfileModalTab
  label: string
  icon: React.ElementType
}> = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'accounts', label: 'Banks & Cards', icon: Landmark },
  { id: 'connectors', label: 'Connectors', icon: Plug },
  { id: 'household', label: 'Household', icon: Users },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
]

export function ProfileModal() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const {
    isProfileModalOpen,
    profileModalTab,
    openProfileModal,
    closeProfileModal,
    setProfileModalTab,
    connectorsSection,
    setConnectorsSection,
  } = useUIStore()
  // Loaded only while the modal is open; its vendors decide which connectors are listed
  const orderProviders = useEnrichmentProviders(isProfileModalOpen)
  const connectorItems = [
    { id: GMAIL_SECTION.id, label: GMAIL_SECTION.label, icon: GMAIL_SECTION.icon },
    ...Array.from(new Set(orderProviders.providers.map((p) => p.category))).map((id) => ({
      id,
      label: connectorCategory(id).label,
      icon: connectorCategory(id).icon,
    })),
  ]
  const activeConnector = connectorItems.some((i) => i.id === connectorsSection)
    ? connectorsSection
    : GMAIL_SECTION.id
  const [isProfileSetup, setIsProfileSetup] = useState(false)
  // Accounts stay locked until the email is verified, as the rest of the app is
  const isEmailVerified = useAuthStore((state) => Boolean(state.user?.emailVerified))
  const visibleCategories = categories.filter((cat) => cat.id !== 'accounts' || isEmailVerified)

  useEffect(() => {
    const profileParam = searchParams.get('profile')
    const connectedParam = searchParams.get('connected')
    const emailParam = searchParams.get('email')
    const errorParam = searchParams.get('error')
    const setupParam = searchParams.get('setup')

    if (!profileParam && !connectedParam && !errorParam && !setupParam) return

    if (setupParam === '1') {
      setIsProfileSetup(true)
    }

    if (
      profileParam === 'profile' ||
      profileParam === 'accounts' ||
      profileParam === 'connectors' ||
      profileParam === 'household' ||
      profileParam === 'preferences'
    ) {
      openProfileModal(profileParam)
    } else if (connectedParam || errorParam) {
      // Coming back from Google: show the email connector
      openProfileModal('connectors')
    } else if (setupParam === '1') {
      openProfileModal('profile')
    }

    if (connectedParam === '1') {
      toast.success(
        emailParam
          ? `Gmail connected (${emailParam}) successfully`
          : 'Gmail connected (read-only) successfully'
      )
    } else if (errorParam) {
      if (profileParam === 'profile') {
        const lowerErr = errorParam.toLowerCase()
        if (
          lowerErr.includes('different_email') ||
          lowerErr.includes('email_doesn') ||
          lowerErr.includes('linking_different_emails')
        ) {
          toast.error('Please select the Google account matching your Wridhy email on file.')
        } else {
          toast.error(`Failed to link Google account: ${errorParam}`)
        }
      } else {
        toast.error(`Gmail connection failed: ${errorParam}`)
      }
    }

    const next = new URLSearchParams(searchParams.toString())
    next.delete('profile')
    next.delete('connected')
    next.delete('email')
    next.delete('error')
    next.delete('setup')
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [pathname, router, searchParams, openProfileModal])

  return (
    <Dialog
      open={isProfileModalOpen}
      onOpenChange={(open) => {
        if (!open) {
          setIsProfileSetup(false)
          closeProfileModal()
        }
      }}
    >
      <DialogContent className="sm:max-w-4xl w-[94vw] h-[min(640px,86vh)] p-0 gap-0 overflow-hidden bg-background border-border flex flex-col sm:flex-row">
        <DialogDescription className="sr-only">
          Manage your profile details, banks and cards, connectors, household members, and preferences.
        </DialogDescription>

        {/* Left Sidebar Categories */}
        <aside className="sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-r border-border bg-muted/30 p-3 flex flex-col gap-1">
          <DialogTitle className="font-sans px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Account
          </DialogTitle>
          <nav className="flex sm:flex-col gap-1 overflow-x-auto sm:overflow-x-visible">
            {visibleCategories.map((cat) => {
              const Icon = cat.icon
              const active = profileModalTab === cat.id
              return (
                <Fragment key={cat.id}>
                  <button
                    type="button"
                    onClick={() => setProfileModalTab(cat.id)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap text-left cursor-pointer',
                      active
                        ? 'bg-primary/12 text-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <Icon
                      size={16}
                      className={cn(
                        'shrink-0',
                        active ? 'text-primary' : 'text-muted-foreground'
                      )}
                    />
                    <span>{cat.label}</span>
                  </button>

                  {/* The connectors, listed under Connectors while it is open */}
                  {cat.id === 'connectors' &&
                    active &&
                    connectorItems.map(({ id, label, icon: ItemIcon }) => {
                      const itemActive = activeConnector === id
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-current={itemActive ? 'page' : undefined}
                          onClick={() => setConnectorsSection(id)}
                          className={cn(
                            'flex items-center gap-2 rounded-lg py-1.5 pl-9 pr-3 text-xs font-medium transition-colors whitespace-nowrap text-left cursor-pointer',
                            itemActive
                              ? 'text-foreground bg-muted'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          )}
                        >
                          <ItemIcon size={13} className="shrink-0" />
                          <span>{label}</span>
                        </button>
                      )
                    })}
                </Fragment>
              )
            })}
          </nav>
        </aside>

        {/* Right Content Pane */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6">
          {profileModalTab === 'profile' && (
            <ProfileDetailsTab
              isSetup={isProfileSetup}
              onSetupComplete={() => {
                setIsProfileSetup(false)
                closeProfileModal()
              }}
            />
          )}
          {profileModalTab === 'accounts' && isEmailVerified && <AccountsTab />}
          {profileModalTab === 'connectors' && (
            <ConnectorsTab
              section={activeConnector}
              onSectionChange={setConnectorsSection}
              orderProviders={orderProviders}
              onSwitchToHousehold={() => setProfileModalTab('household')}
            />
          )}
          {profileModalTab === 'household' && <HouseholdTab />}
          {profileModalTab === 'preferences' && <PreferencesTab />}
        </div>
      </DialogContent>
    </Dialog>
  )
}
