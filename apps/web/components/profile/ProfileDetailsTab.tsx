'use client'

import { MyInvestmentSources } from '@/components/holdings/MyInvestmentSources'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, Mail, ShieldAlert, Trash2, User as UserIcon } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { authClient } from '@/lib/auth.client'
import { isLocalMode } from '@/lib/local-mode'
import { useAuthStore } from '@/lib/store/auth.store'
import { useUIStore } from '@/lib/store/ui.store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface UserProfile {
  id: string
  name: string
  email: string
  emailVerified: boolean
  image: string | null
  createdAt: string
  updatedAt: string
  emailChanged?: boolean
  requiresVerification?: boolean
  linkedProviders?: string[]
  googleOAuthConfigured?: boolean
}

function getInitials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
  if (parts.length > 0) {
    return parts.map((p) => p[0]?.toUpperCase() ?? '').join('')
  }
  return email[0]?.toUpperCase() || 'U'
}

export function ProfileDetailsTab({
  isSetup = false,
  onSetupComplete,
}: {
  isSetup?: boolean
  onSetupComplete?: () => void
}) {
  const router = useRouter()
  const authUser = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const closeProfileModal = useUIStore((state) => state.closeProfileModal)

  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [linkingGoogle, setLinkingGoogle] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [name, setName] = useState(authUser?.name ?? '')
  const [email, setEmail] = useState(authUser?.email ?? '')
  const [image, setImage] = useState(authUser?.image ?? '')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const data = await apiClient.fetch<UserProfile>('/v1/profile')
        if (!active) return
        setProfile(data)
        setName(data.name)
        setEmail(data.email)
        setImage(data.image ?? '')
      } catch (err: any) {
        if (!active) return
        toast.error(err?.message || 'Failed to load profile')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const isDirty =
    profile !== null &&
    (name.trim() !== profile.name ||
      email.trim().toLowerCase() !== profile.email.toLowerCase() ||
      image.trim() !== (profile.image ?? ''))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    const trimmedImage = image.trim()

    if (!trimmedName) {
      setError('Name is required')
      return
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address')
      return
    }
    if (trimmedImage && !/^https?:\/\//i.test(trimmedImage)) {
      setError('Avatar URL must start with http:// or https://')
      return
    }

    setSaving(true)
    try {
      const updated = await apiClient.fetch<UserProfile>('/v1/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          image: trimmedImage || null,
        }),
      })
      setProfile((prev) => ({
        ...updated,
        linkedProviders: updated.emailChanged
          ? (prev?.linkedProviders ?? []).filter((p) => p !== 'google')
          : prev?.linkedProviders,
        googleOAuthConfigured: prev?.googleOAuthConfigured,
      }))
      setName(updated.name)
      setEmail(updated.email)
      setImage(updated.image ?? '')
      setUser({
        ...(authUser ?? {}),
        id: updated.id,
        name: updated.name,
        email: updated.email,
        emailVerified: updated.emailVerified,
        image: updated.image,
      })
      if (updated.requiresVerification || !updated.emailVerified) {
        closeProfileModal()
        toast.success('Email updated. Please verify your new email address to continue.')
        router.replace('/dashboard?verification=required')
        router.refresh()
      } else if (isSetup) {
        router.refresh()
        toast.success('Wridhy profile setup complete!')
        onSetupComplete?.()
      } else {
        router.refresh()
        toast.success(
          updated.emailChanged
            ? 'Email updated. Google sign-in link and Gmail consent were reset.'
            : 'Profile updated'
        )
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to update profile'
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-8">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading profile...
      </div>
    )
  }

  const initials = getInitials(name || profile?.name || '', email || profile?.email || '')
  const validPreviewImage = image.trim() && /^https?:\/\//i.test(image.trim()) ? image.trim() : null

  const handleLinkGoogle = async () => {
    setLinkingGoogle(true)
    try {
      const origin = window.location.origin
      const { error: linkError } = await authClient.linkSocial({
        provider: 'google',
        callbackURL: `${origin}/dashboard?profile=profile`,
        errorCallbackURL: `${origin}/dashboard?profile=profile`,
      })
      if (linkError) {
        toast.error(linkError.message || 'Failed to link Google account')
        setLinkingGoogle(false)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to link Google account')
      setLinkingGoogle(false)
    }
  }

  const isGoogleLinked = profile?.linkedProviders?.includes('google') ?? false
  const canConfirmDelete =
    profile !== null &&
    deleteConfirmEmail.trim().toLowerCase() === profile.email.toLowerCase()

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canConfirmDelete || deleting) return

    setDeleteError(null)
    setDeleting(true)
    try {
      await apiClient.fetch<{ deleted: boolean }>('/v1/profile', {
        method: 'DELETE',
        body: JSON.stringify({ confirmEmail: deleteConfirmEmail.trim() }),
      })
      toast.success('Your account has been permanently deleted.')
      setUser(null)
      setDeleteDialogOpen(false)
      closeProfileModal()
      window.location.href = '/login'
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete account'
      setDeleteError(msg)
      toast.error(msg)
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-bold text-xl text-foreground">
          {isSetup ? 'Set Up Your Wridhy Profile' : 'Profile'}
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {isSetup
            ? 'Welcome to Wridhy! Confirm your name and profile details to get started.'
            : 'Manage your personal details and account information.'}
        </p>
      </div>

      {isSetup && (
        <div className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-3 text-xs text-foreground">
          Your Google account is connected. Review your display name and email below, then click{' '}
          <span className="font-semibold">Complete Setup</span>.
        </div>
      )}

      {/* Identity Header */}
      <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 p-4">
        {validPreviewImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={validPreviewImage}
            alt={name || 'Profile avatar'}
            className="h-14 w-14 rounded-full object-cover border border-border shrink-0"
          />
        ) : (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary font-semibold text-lg border border-primary/25">
            {initials}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-foreground truncate">{name || 'Unnamed User'}</p>
            {profile?.emailVerified ? (
              <Badge variant="outline" className="text-2xs gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                <CheckCircle2 className="h-3 w-3" />
                Verified
              </Badge>
            ) : (
              <Badge variant="outline" className="text-2xs gap-1 text-amber-600 dark:text-amber-400 border-amber-500/30">
                <ShieldAlert className="h-3 w-3" />
                Unverified
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5">{email}</p>
          {profile?.createdAt && (
            <p className="text-2xs text-muted-foreground mt-1">
              Member since {new Date(profile.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
            </p>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="profile-name" className="flex items-center gap-1.5 text-xs font-medium">
            <UserIcon className="h-3.5 w-3.5 text-muted-foreground" />
            Full Name
          </Label>
          <Input
            id="profile-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (error) setError(null)
            }}
            placeholder="Your name"
            maxLength={100}
            className="bg-background border-border"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="profile-email" className="flex items-center gap-1.5 text-xs font-medium">
            <Mail className="h-3.5 w-3.5 text-muted-foreground" />
            Email Address
          </Label>
          <Input
            id="profile-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (error) setError(null)
            }}
            placeholder="you@example.com"
            maxLength={255}
            className="bg-background border-border"
          />
          {profile && email.trim().toLowerCase() !== profile.email.toLowerCase() && (
            <p className="text-2xs text-amber-600 dark:text-amber-400">
              Changing your email address will require re-verifying your new email and reconnecting Google / Gmail.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="profile-image" className="text-xs font-medium">
            Avatar URL <span className="text-muted-foreground font-normal">(optional)</span>
          </Label>
          <Input
            id="profile-image"
            type="url"
            value={image}
            onChange={(e) => {
              setImage(e.target.value)
              if (error) setError(null)
            }}
            placeholder="https://example.com/avatar.png"
            maxLength={500}
            className="bg-background border-border"
          />
        </div>

        {error && (
          <p className="text-xs text-rose-700 dark:text-rose-400">{error}</p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!isDirty || saving}
            onClick={() => {
              if (!profile) return
              setName(profile.name)
              setEmail(profile.email)
              setImage(profile.image ?? '')
              setError(null)
            }}
          >
            Reset
          </Button>
          <Button type="submit" size="sm" disabled={saving || (!isDirty && !isSetup)}>
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                Saving...
              </>
            ) : isSetup ? (
              'Complete Setup'
            ) : (
              'Save Changes'
            )}
          </Button>
        </div>
      </form>

      {!isSetup && <MyInvestmentSources />}

      {!isLocalMode() && profile?.googleOAuthConfigured && (
        <div className="pt-4 border-t border-border space-y-3">
          <div>
            <h3 className="text-sm font-medium text-foreground">Sign-In Methods</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Link Google to sign in with one click. Must match your email on file ({profile.email}).
            </p>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex items-center gap-2.5">
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              <span className="text-sm font-medium text-foreground">Google</span>
            </div>
            {isGoogleLinked ? (
              <Badge variant="outline" className="text-2xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                Linked
              </Badge>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={linkingGoogle}
                onClick={handleLinkGoogle}
              >
                {linkingGoogle ? 'Linking...' : 'Link Google Account'}
              </Button>
            )}
          </div>
        </div>
      )}

      {!isLocalMode() && !isSetup && profile && (
        <div className="pt-4 border-t border-border space-y-3">
          <div>
            <h3 className="text-sm font-medium text-destructive">Danger Zone</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Permanently delete your account and all associated financial data.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">Delete Account</p>
              <p className="text-xs text-muted-foreground">
                Removes your profile, statements, transactions, invoices, net worth, and salary data permanently.
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="shrink-0"
              onClick={() => {
                setDeleteConfirmEmail('')
                setDeleteError(null)
                setDeleteDialogOpen(true)
              }}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1.5" />
              Delete Account
            </Button>
          </div>
        </div>
      )}

      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          if (deleting) return
          setDeleteDialogOpen(open)
          if (!open) {
            setDeleteConfirmEmail('')
            setDeleteError(null)
          }
        }}
      >
        <AlertDialogContent>
          <form onSubmit={handleDeleteAccount} className="space-y-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete account permanently?</AlertDialogTitle>
              <AlertDialogDescription>
                This action cannot be undone. Your account and all associated data—including bank accounts, statements, transactions, invoices, net worth snapshots, salary records, and Gmail connections—will be permanently deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="space-y-2">
              <Label htmlFor="delete-confirm-email" className="text-xs font-medium">
                Type <span className="font-mono text-foreground">{profile?.email}</span> to confirm
              </Label>
              <Input
                id="delete-confirm-email"
                type="email"
                value={deleteConfirmEmail}
                onChange={(e) => {
                  setDeleteConfirmEmail(e.target.value)
                  if (deleteError) setDeleteError(null)
                }}
                placeholder={profile?.email ?? 'you@example.com'}
                autoComplete="off"
                disabled={deleting}
                className="bg-background border-border"
              />
              {deleteError && <p className="text-xs text-destructive">{deleteError}</p>}
            </div>

            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={deleting}>
                Cancel
              </AlertDialogCancel>
              <Button
                type="submit"
                variant="destructive"
                disabled={!canConfirmDelete || deleting}
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Deleting...
                  </>
                ) : (
                  'Permanently Delete Account'
                )}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
