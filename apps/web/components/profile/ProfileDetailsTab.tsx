'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, Mail, ShieldAlert, User as UserIcon } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { useAuthStore } from '@/lib/store/auth.store'
import { useUIStore } from '@/lib/store/ui.store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'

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
}

function getInitials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
  if (parts.length > 0) {
    return parts.map((p) => p[0]?.toUpperCase() ?? '').join('')
  }
  return email[0]?.toUpperCase() || 'U'
}

export function ProfileDetailsTab() {
  const router = useRouter()
  const authUser = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const closeProfileModal = useUIStore((state) => state.closeProfileModal)

  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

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
      setProfile(updated)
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
      } else {
        router.refresh()
        toast.success('Profile updated')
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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Profile</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Manage your personal details and account information.
        </p>
      </div>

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
              <Badge variant="outline" className="text-[10px] gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                <CheckCircle2 className="h-3 w-3" />
                Verified
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] gap-1 text-amber-600 dark:text-amber-400 border-amber-500/30">
                <ShieldAlert className="h-3 w-3" />
                Unverified
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5">{email}</p>
          {profile?.createdAt && (
            <p className="text-[11px] text-muted-foreground/80 mt-1">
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
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              Changing your email address will require verifying your new email before continuing.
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
          <p className="text-xs text-rose-500">{error}</p>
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
          <Button type="submit" size="sm" disabled={!isDirty || saving}>
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                Saving...
              </>
            ) : (
              'Save Changes'
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
