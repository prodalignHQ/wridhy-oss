import { apiClient } from '@/lib/api'

export interface HouseholdInviteDetails {
  ownerName: string
  inviterName: string
  inviterEmail: string
  expiresAt: string
}

const PENDING_TOKEN_KEY = 'momoney.pendingHouseholdInviteToken'
const DISMISSED_TOKEN_KEY = 'momoney.dismissedHouseholdInviteToken'
export const HOUSEHOLD_INVITE_EVENT = 'momoney:household-invite-updated'

function notifyInviteUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HOUSEHOLD_INVITE_EVENT))
  }
}

export function getPendingHouseholdInviteToken(): string | null {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(PENDING_TOKEN_KEY)
}

export function savePendingHouseholdInviteToken(token: string) {
  if (typeof window === 'undefined' || !token) return
  const existing = window.localStorage.getItem(PENDING_TOKEN_KEY)
  window.localStorage.setItem(PENDING_TOKEN_KEY, token)
  if (existing !== token) {
    // A newly opened invite token should resurface the dashboard banner
    window.localStorage.removeItem(DISMISSED_TOKEN_KEY)
  }
  notifyInviteUpdated()
}

export function saveInviteTokenFromRedirect(redirectTo: string | null | undefined) {
  if (!redirectTo || !redirectTo.startsWith('/link-household')) return
  try {
    const url = new URL(redirectTo, 'http://localhost')
    const token = url.searchParams.get('token')
    if (token) {
      savePendingHouseholdInviteToken(token)
    }
  } catch {
    // Ignore malformed redirect strings
  }
}

export function clearPendingHouseholdInvite() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(PENDING_TOKEN_KEY)
  window.localStorage.removeItem(DISMISSED_TOKEN_KEY)
  notifyInviteUpdated()
}

export function isDashboardInviteBannerDismissed(token: string): boolean {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(DISMISSED_TOKEN_KEY) === token
}

export function dismissDashboardInviteBanner(token: string) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(DISMISSED_TOKEN_KEY, token)
  notifyInviteUpdated()
}

export async function fetchHouseholdInviteDetails(
  token: string
): Promise<HouseholdInviteDetails | null> {
  try {
    return await apiClient.fetch<HouseholdInviteDetails>(
      `/v1/owners/invite/${encodeURIComponent(token)}`
    )
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status
    if (status === 400 || status === 404) {
      // Clear expired, already-accepted, or invalid invite tokens
      clearPendingHouseholdInvite()
      return null
    }
    throw err
  }
}
