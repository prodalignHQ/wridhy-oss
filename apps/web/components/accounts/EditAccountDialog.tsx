'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AccountHolderPicker, useHouseholdPeople } from '@/components/accounts/AccountHolder'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export interface EditableAccount {
  id: string
  accountName: string
  accountType: 'bank' | 'credit_card' | 'wallet' | 'investment'
  cardKind?: string | null
  cardFirst4?: string | null
  cardLast4?: string | null
  hasPdfPassword?: boolean
  /** Who holds it. Null for a joint account. */
  ownerId?: string | null
}

interface EditAccountProps {
  onClose: () => void
  onSaved: () => void
}

export function EditAccountDialog({
  account,
  onClose,
  onSaved,
}: EditAccountProps & { account: EditableAccount | null }) {
  return (
    <Dialog open={Boolean(account)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[420px] bg-card border-border">
        {account && <EditAccountForm key={account.id} account={account} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  )
}

// Mounted per account, so the fields start from that account's saved values
function EditAccountForm({ account, onClose, onSaved }: EditAccountProps & { account: EditableAccount }) {
  const [editKind, setEditKind] = useState(account.cardKind ?? '')
  const [editFirst4, setEditFirst4] = useState(account.cardFirst4 ?? '')
  const [editLast4, setEditLast4] = useState(account.cardLast4 ?? '')
  const [editPassword, setEditPassword] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [ownerId, setOwnerId] = useState(account.ownerId ?? null)
  const people = useHouseholdPeople()

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editFirst4 && !/^\d{4}$/.test(editFirst4)) {
      toast.error('First 4 digits must be exactly 4 numbers')
      return
    }
    if (editLast4 && !/^\d{4}$/.test(editLast4)) {
      toast.error('Last 4 digits must be exactly 4 numbers')
      return
    }
    setSavingEdit(true)
    try {
      const payload: Record<string, unknown> = {
        cardKind: editKind.trim() || null,
        cardFirst4: editFirst4.trim() || null,
        cardLast4: editLast4.trim() || null,
      }
      if (ownerId !== (account.ownerId ?? null)) {
        payload['ownerId'] = ownerId
      }
      if (editPassword.trim()) {
        payload['pdfPassword'] = editPassword.trim()
      }
      await apiClient.fetch(`/v1/accounts/${account.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      toast.success('Account details updated')
      onClose()
      onSaved()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update account')
    } finally {
      setSavingEdit(false)
    }
  }

  return (
    <>
          <DialogHeader>
            <DialogTitle>Edit Account — {account?.accountName}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Update who holds this account, its digits or the statement password used for auto-import.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4 pt-2">
            <AccountHolderPicker people={people} value={ownerId} onChange={setOwnerId} />
            {account?.accountType === 'credit_card' && (
              <div className="space-y-1.5">
                <Label htmlFor="edit-kind">Card Name / Variant</Label>
                <Input
                  id="edit-kind"
                  value={editKind}
                  onChange={(e) => setEditKind(e.target.value)}
                  placeholder="e.g. Amazon Pay, Rubyx"
                  className="bg-background border-border"
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-first4">First 4 Digits</Label>
                <Input
                  id="edit-first4"
                  maxLength={4}
                  value={editFirst4}
                  onChange={(e) => setEditFirst4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4315"
                  className="bg-background border-border font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-last4">Last 4 Digits</Label>
                <Input
                  id="edit-last4"
                  maxLength={4}
                  value={editLast4}
                  onChange={(e) => setEditLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="8012"
                  className="bg-background border-border font-mono"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-pwd">
                Statement Password {account?.hasPdfPassword ? '(leave blank to keep saved)' : ''}
              </Label>
              <Input
                id="edit-pwd"
                type="password"
                autoComplete="new-password"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder={account?.hasPdfPassword ? '••••••••' : 'Enter PDF password'}
                className="bg-background border-border"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? 'Saving...' : 'Save Details'}
              </Button>
            </DialogFooter>
          </form>
    </>
  )
}
