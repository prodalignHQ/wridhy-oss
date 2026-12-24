'use client'

import { MaskAmounts } from '@/components/privacy/MaskAmounts'
import { useEffect, useState } from 'react'
import { Plus, Trash2, Lock, Pencil, Link2, Copy, Check, Mail, Loader2, CheckCircle2 } from 'lucide-react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { apiClient } from '@/lib/api'
import { fetchSetupStatus } from '@/lib/setup-status'
import { LocalLinkDialog } from '@/components/profile/LocalLinkDialog'
import {
  clearPendingHouseholdInvite,
  fetchHouseholdInviteDetails,
  getPendingHouseholdInviteToken,
  HOUSEHOLD_INVITE_EVENT,
  type HouseholdInviteDetails,
} from '@/lib/household-invite'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

interface Owner {
  id: string
  name: string
  notes: string | null
  color: string
  isDefault: boolean
  isCurrentUser: boolean
  /** Has their own login in this household */
  isMember: boolean
  role: 'admin' | 'member' | null
  linkedUserId?: string | null
  gmailSyncShared?: boolean
  linkedUser?: { id: string; name: string; email: string } | null
  hasGmailConnected?: boolean
  gmailEmails?: string[]
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return (parts[0][0]! + parts[1][0]!).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

const colorMap: Record<string, string> = {
  indigo: 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-400 border-indigo-500/30',
  emerald: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  rose: 'bg-rose-500/20 text-rose-700 dark:text-rose-400 border-rose-500/30',
  amber: 'bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-500/30',
  sky: 'bg-sky-500/20 text-sky-700 dark:text-sky-400 border-sky-500/30',
  violet: 'bg-violet-500/20 text-violet-700 dark:text-violet-400 border-violet-500/30',
}

const ownerSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  notes: z.string().max(40, 'Notes must be 40 characters or less').optional(),
})

type OwnerFormValues = z.infer<typeof ownerSchema>

export function HouseholdTab() {
  const [owners, setOwners] = useState<Owner[]>([])
  const [loading, setLoading] = useState(true)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [ownerToDelete, setOwnerToDelete] = useState<Owner | null>(null)
  const [ownerToUnlink, setOwnerToUnlink] = useState<Owner | null>(null)
  const [roleChange, setRoleChange] = useState<{ owner: Owner; role: 'admin' | 'member' } | null>(null)
  const [ownerToEdit, setOwnerToEdit] = useState<Owner | null>(null)
  const [editName, setEditName] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [inviteDialog, setInviteDialog] = useState<{ ownerName: string; inviteUrl: string } | null>(null)
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [isLocal, setIsLocal] = useState(false)
  const [ownerToLink, setOwnerToLink] = useState<Owner | null>(null)
  const [pendingInvite, setPendingInvite] = useState<{ token: string; details: HouseholdInviteDetails } | null>(null)
  const [shareGmailSync, setShareGmailSync] = useState(true)
  const [acceptingInvite, setAcceptingInvite] = useState(false)

  const { register, handleSubmit, formState: { errors }, reset } = useForm<OwnerFormValues>({
    resolver: zodResolver(ownerSchema),
    defaultValues: { name: '', notes: '' },
  })

  useEffect(() => {
    if (isAddOpen) {
      reset({ name: '', notes: '' })
    }
  }, [isAddOpen, reset])

  useEffect(() => {
    fetchOwners()
    fetchSetupStatus().then((status) => setIsLocal(Boolean(status?.isLocal)))
  }, [])

  useEffect(() => {
    const loadPendingInvite = async () => {
      const token = getPendingHouseholdInviteToken()
      if (!token) {
        setPendingInvite(null)
        return
      }
      try {
        const details = await fetchHouseholdInviteDetails(token)
        setPendingInvite(details ? { token, details } : null)
      } catch {
        // Transient error: keep existing state
      }
    }

    loadPendingInvite()
    window.addEventListener(HOUSEHOLD_INVITE_EVENT, loadPendingInvite)
    return () => {
      window.removeEventListener(HOUSEHOLD_INVITE_EVENT, loadPendingInvite)
    }
  }, [])

  const handleAcceptPendingInvite = async () => {
    if (!pendingInvite) return
    setAcceptingInvite(true)
    try {
      await apiClient.fetch('/v1/owners/accept-invite', {
        method: 'POST',
        body: JSON.stringify({ token: pendingInvite.token, shareGmailSync }),
      })
      clearPendingHouseholdInvite()
      // Every page now shows the shared household, so start from a fresh load
      window.location.assign('/dashboard?profile=household')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to accept invite')
    } finally {
      setAcceptingInvite(false)
    }
  }

  const handleDeclinePendingInvite = () => {
    clearPendingHouseholdInvite()
    setPendingInvite(null)
    toast.info('Household invitation cleared')
  }

  const fetchOwners = async () => {
    try {
      const data = await apiClient.fetch<Owner[]>('/v1/owners')
      setOwners(data)
    } catch {
      toast.error('Failed to load household members')
    } finally {
      setLoading(false)
    }
  }

  const handleGenerateInvite = async (owner: Owner) => {
    try {
      const data = await apiClient.fetch<{ inviteUrl: string }>(`/v1/owners/${owner.id}/invite`, {
        method: 'POST',
      })
      setCopiedInvite(false)
      setInviteDialog({ ownerName: owner.name, inviteUrl: data.inviteUrl })
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate invite link')
    }
  }

  const handleCopyInvite = async () => {
    if (!inviteDialog) return
    await navigator.clipboard.writeText(inviteDialog.inviteUrl)
    setCopiedInvite(true)
    toast.success('Invite link copied to clipboard')
  }

  const handleOpenEdit = (owner: Owner) => {
    setOwnerToEdit(owner)
    setEditName(owner.name)
    setEditError(null)
  }

  const onSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ownerToEdit) return

    const trimmed = editName.trim()
    if (!trimmed) {
      setEditError('Name is required')
      return
    }

    setIsSavingEdit(true)
    try {
      const updated = await apiClient.fetch<Owner>(`/v1/owners/${ownerToEdit.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmed }),
      })
      setOwners((prev) => prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)))
      toast.success('Name updated successfully')
      setOwnerToEdit(null)
    } catch (err: any) {
      toast.error(err.message || 'Failed to update name')
    } finally {
      setIsSavingEdit(false)
    }
  }

  const onSubmitAdd = async (values: OwnerFormValues) => {
    try {
      await apiClient.fetch('/v1/owners', {
        method: 'POST',
        body: JSON.stringify(values),
      })
      toast.success('Household member added')
      setIsAddOpen(false)
      reset()
      fetchOwners()
    } catch (err: any) {
      toast.error(err.message || 'Failed to add member')
    }
  }

  const onDeleteConfirm = async () => {
    if (!ownerToDelete) return
    try {
      await apiClient.fetch(`/v1/owners/${ownerToDelete.id}`, { method: 'DELETE' })
      toast.success('Member removed')
      setOwners((prev) => prev.filter((o) => o.id !== ownerToDelete.id))
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove member')
    } finally {
      setOwnerToDelete(null)
    }
  }

  const onUnlinkConfirm = async () => {
    if (!ownerToUnlink) return
    const leaving = ownerToUnlink.isCurrentUser
    try {
      await apiClient.fetch(`/v1/owners/${ownerToUnlink.id}/membership`, { method: 'DELETE' })
      if (leaving) {
        window.location.assign('/dashboard?profile=household')
        return
      }
      toast.success('Access removed')
      fetchOwners()
    } catch (err: any) {
      toast.error(err.message || (leaving ? 'Failed to leave the household' : 'Failed to remove access'))
    } finally {
      setOwnerToUnlink(null)
    }
  }

  const onRoleConfirm = async () => {
    if (!roleChange) return
    try {
      await apiClient.fetch(`/v1/owners/${roleChange.owner.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: roleChange.role }),
      })
      toast.success('Role updated')
    } catch (err: any) {
      toast.error(err.message || 'Failed to update role')
    } finally {
      setRoleChange(null)
      fetchOwners()
    }
  }

  const adminCount = owners.filter((o) => o.role === 'admin').length
  const isAdmin = owners.some((o) => o.isCurrentUser && o.role === 'admin')
  const memberCount = owners.filter((o) => o.isMember).length

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-8">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading household members...
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-xl text-foreground">Household</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Members with their own login share all of this household's data.
          </p>
        </div>
        <Button size="sm" onClick={() => setIsAddOpen(true)} className="gap-1.5 shrink-0">
          <Plus className="h-3.5 w-3.5" />
          Add Person
        </Button>
      </div>

      {pendingInvite && (
        <Card className="p-4 border-primary/30 bg-primary/5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <Link2 className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-foreground">Pending Household Invitation</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {pendingInvite.details.inviterName} ({pendingInvite.details.inviterEmail}) invited you to join their
                household as <strong className="text-foreground">{pendingInvite.details.ownerName}</strong>. You will both
                see and be able to edit all of its accounts, transactions, invoices, net worth, salary and income.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-background/70 cursor-pointer">
            <input
              type="checkbox"
              checked={shareGmailSync}
              onChange={(e) => setShareGmailSync(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border"
            />
            <span className="text-xs text-muted-foreground leading-relaxed">
              Allow <strong className="text-foreground">{pendingInvite.details.inviterName}</strong> to sync statements from my connected Gmail (Opt-In)
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={handleDeclinePendingInvite} disabled={acceptingInvite}>
              Decline
            </Button>
            <Button size="sm" onClick={handleAcceptPendingInvite} disabled={acceptingInvite} className="gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {acceptingInvite ? 'Linking...' : 'Accept & Link Profile'}
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {owners.map((owner) => (
          <Card
            key={owner.id}
            className="relative group bg-card border-border rounded-xl p-4 flex flex-col items-center justify-center text-center transition-all duration-200 hover:border-primary/30"
          >
            {!owner.isDefault && !owner.isMember && (
              <Button aria-label={`Remove ${owner.name}`}
                variant="ghost"
                size="icon"
                className="absolute top-2 right-2 h-7 w-7 text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-950/20 opacity-0 group-hover:opacity-100 transition-all rounded-full shrink-0"
                onClick={(e) => {
                  e.preventDefault()
                  setOwnerToDelete(owner)
                }}
                title="Remove member"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}

            {owner.isCurrentUser && (
              <div className="absolute top-2 right-2 flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-all rounded-full shrink-0"
                  onClick={(e) => {
                    e.preventDefault()
                    handleOpenEdit(owner)
                  }}
                  title="Change name"
                  aria-label="Change name"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger aria-label="This is you" className="h-7 w-7 flex items-center justify-center text-muted-foreground cursor-default">
                      <Lock size={13} />
                    </TooltipTrigger>
                    <TooltipContent side="top">This is you</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
            )}

            <div
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center font-bold text-sm border-2 mb-3 shrink-0',
                colorMap[owner.color] || colorMap['indigo']
              )}
            >
              {getInitials(owner.name)}
            </div>

            <div className="w-full">
              {owner.isCurrentUser ? (
                <button
                  type="button"
                  onClick={() => handleOpenEdit(owner)}
                  className="group/name inline-flex items-center justify-center gap-1.5 max-w-full px-2 py-0.5 rounded-lg hover:bg-muted/60 transition-colors cursor-pointer"
                  title="Click to change name"
                >
                  <h3 className="font-semibold text-foreground text-sm tracking-tight truncate group-hover/name:text-primary transition-colors">
                    {owner.name}
                  </h3>
                  <Pencil className="h-3 w-3 text-muted-foreground group-hover/name:text-primary transition-colors shrink-0" />
                </button>
              ) : (
                <h3 className="font-semibold text-foreground text-sm tracking-tight truncate">{owner.name}</h3>
              )}
              {owner.notes && (
                <p className="text-xs text-muted-foreground mt-1 italic line-clamp-2 leading-relaxed px-1">
                  <MaskAmounts text={owner.notes} />
                </p>
              )}

              <div className="mt-3 pt-2.5 border-t border-border/60 w-full flex flex-col items-center gap-1.5">
                {owner.linkedUser ? (
                  <>
                    <Badge variant="outline" className="text-2xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                      {owner.isCurrentUser
                        ? 'You'
                        : owner.isMember
                          ? `Member · ${owner.linkedUser.name}`
                          : `Gmail only · ${owner.linkedUser.name}`}
                    </Badge>
                    {owner.gmailSyncShared && owner.hasGmailConnected && (
                      <span className="inline-flex items-center gap-1 text-2xs text-primary">
                        <Mail className="h-3 w-3 shrink-0" />
                        <span>
                          Gmail Sync Shared
                          {owner.gmailEmails && owner.gmailEmails.length > 1
                            ? ` (${owner.gmailEmails.length})`
                            : ''}
                        </span>
                      </span>
                    )}
                  </>
                ) : owner.hasGmailConnected && owner.gmailEmails && owner.gmailEmails.length > 0 ? (
                  <span className="inline-flex items-center gap-1 text-2xs text-primary max-w-full truncate" title={owner.gmailEmails.join(', ')}>
                    <Mail className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {owner.gmailEmails.length === 1
                        ? owner.gmailEmails[0]
                        : `${owner.gmailEmails.length} Gmail accounts`}
                    </span>
                  </span>
                ) : null}

                {!owner.isMember && isAdmin && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => (isLocal ? setOwnerToLink(owner) : handleGenerateInvite(owner))}
                    className="h-7 text-2xs gap-1.5"
                  >
                    <Link2 className="h-3 w-3" />
                    Link Profile
                  </Button>
                )}
                {!owner.isMember && !isAdmin && !owner.linkedUser && (
                  <span className="text-2xs text-muted-foreground">No login</span>
                )}

                {owner.role === 'admin' && memberCount > 1 && (
                  <Badge variant="outline" className="text-2xs">Admin</Badge>
                )}

                {isAdmin && owner.isMember && memberCount > 1 && (owner.role !== 'admin' || adminCount > 1) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRoleChange({ owner, role: owner.role === 'admin' ? 'member' : 'admin' })}
                    className="h-7 text-2xs text-muted-foreground hover:text-foreground"
                  >
                    {owner.role === 'admin' ? 'Remove admin' : 'Make admin'}
                  </Button>
                )}

                {owner.isCurrentUser && memberCount > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setOwnerToUnlink(owner)}
                    className="h-7 text-2xs text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400"
                  >
                    Leave household
                  </Button>
                )}
                {!owner.isCurrentUser && owner.linkedUser && isAdmin && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setOwnerToUnlink(owner)}
                    className="h-7 text-2xs text-muted-foreground hover:text-rose-700 dark:hover:text-rose-400"
                  >
                    Remove access
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
          className="group relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border p-4 min-h-[150px] text-center hover:border-primary/50 hover:bg-primary/5 transition-all duration-200 cursor-pointer"
        >
          <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-muted border border-muted-foreground/15 group-hover:bg-primary/10 group-hover:border-primary/25 transition-colors">
            <Plus className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </div>
          <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">Add Person</span>
          <p className="text-2xs text-muted-foreground uppercase tracking-widest mt-0.5">Split Expenses</p>
        </button>
      </div>

      {/* Add Owner Modal */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[400px] bg-card border-border">
          <DialogHeader>
            <DialogTitle>Add Household Member</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Add someone you split expenses with.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmitAdd)} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="household-add-name">Name</Label>
              <Input id="household-add-name" placeholder="e.g. Priya" className="bg-background border-border" {...register('name')} />
              {errors.name && <p className="text-rose-700 dark:text-rose-400 text-xs">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="household-add-notes">Notes</Label>
              <Input
                id="household-add-notes"
                placeholder="Short note (max 40 chars)"
                className="bg-background border-border"
                {...register('notes')}
              />
              {errors.notes && <p className="text-rose-700 dark:text-rose-400 text-xs">{errors.notes.message}</p>}
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setIsAddOpen(false)}>Cancel</Button>
              <Button type="submit">Add Member</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <LocalLinkDialog owner={ownerToLink} onClose={() => setOwnerToLink(null)} onLinked={fetchOwners} />

      {/* Household Invite Link Modal */}
      <Dialog open={Boolean(inviteDialog)} onOpenChange={(open) => !open && setInviteDialog(null)}>
        <DialogContent className="sm:max-w-[460px] bg-card border-border">
          <DialogHeader>
            <DialogTitle>Link {inviteDialog?.ownerName} to a Profile</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Send this link to {inviteDialog?.ownerName} only. Whoever accepts it can see and edit everything in your household: accounts, transactions, invoices, net worth, salary and income. It works once and expires in 7 days.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 pt-2">
            <Input readOnly value={inviteDialog?.inviteUrl ?? ''} className="bg-background border-border text-xs font-mono" />
            <Button type="button" variant="outline" size="icon" onClick={handleCopyInvite}>
              {copiedInvite ? <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <DialogFooter className="pt-2">
            <Button type="button" onClick={() => setInviteDialog(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change Name Modal (Default Owner) */}
      <Dialog
        open={!!ownerToEdit}
        onOpenChange={(open) => {
          if (!open) {
            setOwnerToEdit(null)
            setEditError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-[400px] bg-card border-border">
          <DialogHeader>
            <DialogTitle>Change Name</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Update your household display name.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmitEdit} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="household-edit-name">Name</Label>
              <Input
                id="household-edit-name"
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value)
                  if (editError) setEditError(null)
                }}
                placeholder="e.g. Rohan"
                className="bg-background border-border"
                autoFocus
              />
              {editError && <p className="text-rose-700 dark:text-rose-400 text-xs">{editError}</p>}
            </div>
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOwnerToEdit(null)}
                disabled={isSavingEdit}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingEdit}>
                {isSavingEdit ? 'Saving...' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Leave / Remove Access Confirmation */}
      <AlertDialog open={!!ownerToUnlink} onOpenChange={() => setOwnerToUnlink(null)}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {ownerToUnlink?.isCurrentUser ? 'Leave this household?' : `Remove ${ownerToUnlink?.name}'s access?`}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {ownerToUnlink?.isCurrentUser
                ? 'You will start over with an empty household. Everything here, including what you added, stays with the other members.'
                : ownerToUnlink?.isMember
                  ? 'They will no longer see this household. Everything they added stays here, and they start over with an empty household.'
                  : 'They will no longer be linked, and their Gmail will not be scanned for this household.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-muted text-foreground hover:bg-secondary border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onUnlinkConfirm} className="bg-rose-500 hover:bg-rose-600 text-white">
              {ownerToUnlink?.isCurrentUser ? 'Leave Household' : 'Remove Access'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Role Change Confirmation */}
      <AlertDialog open={!!roleChange} onOpenChange={() => setRoleChange(null)}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {roleChange?.role === 'admin'
                ? `Make ${roleChange.owner.name} an admin?`
                : roleChange?.owner.isCurrentUser
                  ? 'Stop being an admin?'
                  : `Remove ${roleChange?.owner.name} as admin?`}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {roleChange?.role === 'admin'
                ? 'Admins can invite and remove members, including you, change who is an admin and manage connectors.'
                : roleChange?.owner.isCurrentUser
                  ? 'You will stay in the household as a member. Only another admin can make you an admin again.'
                  : 'They will stay in the household as a member.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-muted text-foreground hover:bg-secondary border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onRoleConfirm}>
              {roleChange?.role === 'admin' ? 'Make Admin' : 'Remove Admin'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!ownerToDelete} onOpenChange={() => setOwnerToDelete(null)}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {ownerToDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This will remove them from your household. Any transactions previously assigned to them will be reassigned to {owners.find((o) => o.isDefault)?.name || 'Self'}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-muted text-foreground hover:bg-secondary border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDeleteConfirm} className="bg-rose-500 hover:bg-rose-600 text-white">
              Confirm Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
