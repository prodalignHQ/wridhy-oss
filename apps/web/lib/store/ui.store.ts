import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ProfileModalTab = 'profile' | 'accounts' | 'connectors' | 'household' | 'preferences'

interface UIState {
  isSidebarCollapsed: boolean
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  isPrivacyMode: boolean
  togglePrivacyMode: () => void
  setPrivacyMode: (enabled: boolean) => void
  isProfileModalOpen: boolean
  profileModalTab: ProfileModalTab
  openProfileModal: (tab?: ProfileModalTab) => void
  closeProfileModal: () => void
  setProfileModalTab: (tab: ProfileModalTab) => void
  /** Which connector is open under Connectors: 'gmail', or a vendor category such as 'food' */
  connectorsSection: string
  setConnectorsSection: (section: string) => void
  /** Bumped whenever an account is added, edited or deleted, so open pages refetch */
  accountsVersion: number
  notifyAccountsChanged: () => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      isSidebarCollapsed: false,
      toggleSidebar: () => set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),
      isPrivacyMode: false,
      togglePrivacyMode: () => set((state) => ({ isPrivacyMode: !state.isPrivacyMode })),
      setPrivacyMode: (enabled) => set({ isPrivacyMode: enabled }),
      isProfileModalOpen: false,
      profileModalTab: 'profile',
      openProfileModal: (tab = 'profile') =>
        set({ isProfileModalOpen: true, profileModalTab: tab, connectorsSection: 'gmail' }),
      closeProfileModal: () => set({ isProfileModalOpen: false }),
      setProfileModalTab: (tab) => set({ profileModalTab: tab }),
      connectorsSection: 'gmail',
      setConnectorsSection: (section) => set({ connectorsSection: section }),
      accountsVersion: 0,
      notifyAccountsChanged: () => set((state) => ({ accountsVersion: state.accountsVersion + 1 })),
    }),
    {
      name: 'wridhy-ui-storage',
      partialize: (state) => ({
        isSidebarCollapsed: state.isSidebarCollapsed,
        isPrivacyMode: state.isPrivacyMode,
      }),
    }
  )
)
