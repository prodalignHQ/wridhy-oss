import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ProfileModalTab = 'profile' | 'connectors' | 'household' | 'preferences'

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
        set({ isProfileModalOpen: true, profileModalTab: tab }),
      closeProfileModal: () => set({ isProfileModalOpen: false }),
      setProfileModalTab: (tab) => set({ profileModalTab: tab }),
    }),
    {
      name: 'momoney-ui-storage',
      partialize: (state) => ({
        isSidebarCollapsed: state.isSidebarCollapsed,
        isPrivacyMode: state.isPrivacyMode,
      }),
    }
  )
)
