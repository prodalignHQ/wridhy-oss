'use client'

import { useEffect, useState } from 'react'
import { Landmark, Plus, Trash2, Pencil, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'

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
import { AddAccountDialog } from '@/components/accounts/AddAccountDialog'
import { PrivacyFlip } from '@/components/privacy/PrivacyFlip'

interface Account {
  id: string
  accountName: string
  accountType: 'bank' | 'credit_card' | 'wallet' | 'investment'
  bankId: string
  bankName: string
  cardKind?: string | null
  cardFirst4?: string | null
  cardLast4?: string | null
  hasPdfPassword?: boolean
  currency: string
}

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [accountToDelete, setAccountToDelete] = useState<string | null>(null)
  const [editingAccount, setEditingAccount] = useState<Account | null>(null)
  const [editKind, setEditKind] = useState('')
  const [editFirst4, setEditFirst4] = useState('')
  const [editLast4, setEditLast4] = useState('')
  const [editPassword, setEditPassword] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const openEdit = (acc: Account) => {
    setEditingAccount(acc)
    setEditKind(acc.cardKind ?? '')
    setEditFirst4(acc.cardFirst4 ?? '')
    setEditLast4(acc.cardLast4 ?? '')
    setEditPassword('')
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingAccount) return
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
      if (editPassword.trim()) {
        payload['pdfPassword'] = editPassword.trim()
      }
      await apiClient.fetch(`/v1/accounts/${editingAccount.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      toast.success('Account sync details updated')
      setEditingAccount(null)
      fetchAccounts()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update account')
    } finally {
      setSavingEdit(false)
    }
  }

  useEffect(() => {
    fetchAccounts()
  }, [])

  const fetchAccounts = async () => {
    try {
      const data = await apiClient.fetch<Account[]>('/v1/accounts')
      setAccounts(data)
    } catch (err: any) {
      toast.error('Failed to load accounts')
    } finally {
      setLoading(false)
    }
  }

  const onDeleteConfirm = async () => {
    if (!accountToDelete) return
    try {
      await apiClient.fetch(`/v1/accounts/${accountToDelete}`, { method: 'DELETE' })
      toast.success('Account deleted')
      setAccounts(accounts.filter(a => a.id !== accountToDelete))
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete account')
    } finally {
      setAccountToDelete(null)
    }
  }

  const formatType = (type: string) => {
    return type.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Accounts</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage your connected bank accounts, credit cards, and digital wallets.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PrivacyFlip />
          <Button onClick={() => setIsAddOpen(true)} className="bg-primary hover:bg-primary/90 text-white font-medium">
            <Plus className="mr-2 h-4 w-4" /> Add Account
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12 text-muted-foreground text-sm">Loading accounts...</div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center border border-dashed border-border rounded-xl">
          <Landmark size={48} className="text-muted-foreground/70 mb-4" />
          <h2 className="text-lg font-semibold text-foreground/80 mb-2">No accounts yet</h2>
          <p className="text-sm text-muted-foreground max-w-sm mb-6">
            Add your first bank account, credit card, or wallet to start managing your transactions.
          </p>
          <Button onClick={() => setIsAddOpen(true)} variant="outline">
            Add Account
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {accounts.map((account) => (
            <Card key={account.id} className="bg-card border-border rounded-xl p-5 relative group flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center space-x-4">
                    <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground font-semibold uppercase shrink-0">
                      {account.bankName.substring(0, 2)}
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground truncate max-w-[150px]" title={account.accountName}>
                        {account.accountName}
                      </h3>
                      <p className="text-sm text-muted-foreground">{account.bankName}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-foreground"
                      title="Edit Gmail match & PDF password"
                      onClick={() => openEdit(account)}
                    >
                      <Pencil size={15} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-rose-400"
                      onClick={() => setAccountToDelete(account.id)}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </div>
                {(account.cardKind || account.cardFirst4 || account.cardLast4 || account.hasPdfPassword) && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    {account.cardKind && (
                      <Badge variant="outline" className="text-[10px]">{account.cardKind}</Badge>
                    )}
                    {(account.cardFirst4 || account.cardLast4) && (
                      <span className="font-mono text-[11px]">
                        {account.cardFirst4 ?? '••••'}••••{account.cardLast4 ?? '••••'}
                      </span>
                    )}
                    {account.hasPdfPassword && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <Lock size={11} /> Password saved
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="mt-5 flex items-center justify-between">
                <Badge variant="secondary" className="bg-muted text-foreground/80 font-medium">
                  {formatType(account.accountType)}
                </Badge>
                <div className="text-sm font-mono text-muted-foreground font-medium">
                  {account.currency}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Reusable Add Account Modal */}
      <AddAccountDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        onSuccess={fetchAccounts}
      />

      {/* Edit Sync & Card Matching Modal */}
      <Dialog open={Boolean(editingAccount)} onOpenChange={(open) => !open && setEditingAccount(null)}>
        <DialogContent className="sm:max-w-[420px] bg-card border-border">
          <DialogHeader>
            <DialogTitle>Sync Details — {editingAccount?.accountName}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Used to match statement PDFs from Gmail and decrypt password-protected statements.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4 pt-2">
            {editingAccount?.accountType === 'credit_card' && (
              <div className="space-y-1.5">
                <Label htmlFor="edit-kind">Card Variant / Kind</Label>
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
                  onChange={(e) => setEditFirst4(e.target.value)}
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
                  onChange={(e) => setEditLast4(e.target.value)}
                  placeholder="8012"
                  className="bg-background border-border font-mono"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-pwd">
                Statement PDF Password {editingAccount?.hasPdfPassword ? '(leave blank to keep saved)' : ''}
              </Label>
              <Input
                id="edit-pwd"
                type="password"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder={editingAccount?.hasPdfPassword ? '••••••••' : 'Enter PDF password'}
                className="bg-background border-border"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setEditingAccount(null)}>Cancel</Button>
              <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save Details'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!accountToDelete} onOpenChange={() => setAccountToDelete(null)}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This will permanently delete this account. Related transactions will be orphaned.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-muted text-foreground hover:bg-secondary hover:text-white border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDeleteConfirm} className="bg-rose-500 hover:bg-rose-600 text-white">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
