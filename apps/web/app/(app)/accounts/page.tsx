'use client'

import { useEffect, useState } from 'react'
import { Landmark, CreditCard, Plus, Trash2, Pencil, Lock, Hash, Users } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { useUIStore } from '@/lib/store/ui.store'

import { Button } from '@/components/ui/button'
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
import { cn } from '@/lib/utils'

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
  isFamilyAccount?: boolean
  isReadOnly?: boolean
  ownerId?: string | null
  ownerName?: string | null
  ownerColor?: string | null
}

type FilterTab = 'all' | 'credit_card' | 'bank'

function getBankBadge(bankName: string) {
  const upper = bankName.toUpperCase()
  if (upper.includes('HDFC')) {
    return { label: 'HDFC', className: 'bg-[#004C8F] text-white' }
  }
  if (upper.includes('ICICI')) {
    return { label: 'ICICI', className: 'bg-[#9A2526] text-white' }
  }
  return {
    label: bankName.substring(0, 2).toUpperCase(),
    className: 'bg-muted text-muted-foreground',
  }
}

function getCreditCardTheme(account: Account) {
  const kind = (account.cardKind ?? '').toLowerCase()
  const name = account.accountName.toLowerCase()
  const bank = account.bankName.toUpperCase()

  if (kind.includes('amazon') || name.includes('amazon')) {
    return {
      surface: 'bg-gradient-to-br from-[#1A1E29] via-[#1C2B4B] to-[#1A1E29] text-[#F8FAFC]',
      pill: 'bg-[#1C2B4B] text-[#D9E2FF] border border-[#D9E2FF]/20',
    }
  }
  if (bank.includes('HDFC')) {
    return {
      surface: 'bg-gradient-to-br from-[#051635] via-[#1C2B4B] to-[#051635] text-white',
      pill: 'bg-white text-[#051635]',
    }
  }
  return {
    surface: 'bg-gradient-to-br from-[#5C1B2A] via-[#6B2133] to-[#5C1B2A] text-[#FFF5F7]',
    pill: 'bg-[#FFF5F7] text-[#5C1B2A]',
  }
}

function EmvChip() {
  return (
    <div className="h-6 w-8 rounded-[5px] border border-white/35 bg-white/10 relative overflow-hidden shrink-0">
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] bg-white/30" />
      <div className="absolute inset-y-0 left-1/3 w-[1px] bg-white/30" />
      <div className="absolute inset-y-0 right-1/3 w-[1px] bg-white/30" />
    </div>
  )
}

function FamilyAccountBadge({ ownerName }: { ownerName?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 border border-sky-500/20 px-2.5 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300">
      <Users className="h-3 w-3" />
      {ownerName ? `${ownerName}'s account` : 'Family account'}
    </span>
  )
}

function AccountCardActions({
  account,
  onEdit,
  onDelete,
}: {
  account: Account
  onEdit: (acc: Account) => void
  onDelete: (id: string) => void
}) {
  if (account.isReadOnly) {
    return (
      <span className="text-[11px] text-muted-foreground">
        Managed by {account.ownerName ?? 'owner'}
      </span>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:text-foreground"
        title="Edit account details"
        onClick={() => onEdit(account)}
      >
        <Pencil size={14} />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:text-rose-500"
        title="Delete account"
        onClick={() => onDelete(account.id)}
      >
        <Trash2 size={14} />
      </Button>
    </div>
  )
}

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<FilterTab>('all')
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [accountToDelete, setAccountToDelete] = useState<string | null>(null)
  const [editingAccount, setEditingAccount] = useState<Account | null>(null)
  const [editKind, setEditKind] = useState('')
  const [editFirst4, setEditFirst4] = useState('')
  const [editLast4, setEditLast4] = useState('')
  const [editPassword, setEditPassword] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const isPrivacyMode = useUIStore((s) => s.isPrivacyMode)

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
      toast.success('Account details updated')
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
      setAccounts(accounts.filter((a) => a.id !== accountToDelete))
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete account')
    } finally {
      setAccountToDelete(null)
    }
  }

  const creditCards = accounts.filter((a) => a.accountType === 'credit_card')
  const savingsAccounts = accounts.filter((a) => a.accountType !== 'credit_card')

  const showCreditCards =
    (activeTab === 'all' || activeTab === 'credit_card') && creditCards.length > 0
  const showSavingsAccounts =
    (activeTab === 'all' || activeTab === 'bank') && savingsAccounts.length > 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground">
            Accounts
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Manage your connected savings accounts and credit cards.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <PrivacyFlip />
          <Button
            onClick={() => setIsAddOpen(true)}
            className="bg-primary hover:bg-primary/90 text-white font-medium rounded-xl h-9 px-4"
          >
            <Plus className="mr-1.5 h-4 w-4" /> Add Account
          </Button>
        </div>
      </div>

      {/* Filter Tabs + Encryption Note */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-muted/50 p-1 w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-all cursor-pointer',
              activeTab === 'all'
                ? 'bg-background text-foreground font-semibold shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <span>All Accounts</span>
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              {accounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('credit_card')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-all cursor-pointer',
              activeTab === 'credit_card'
                ? 'bg-background text-foreground font-semibold shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <CreditCard className="h-3.5 w-3.5" />
            <span>Credit Cards</span>
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              {creditCards.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bank')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-all cursor-pointer',
              activeTab === 'bank'
                ? 'bg-background text-foreground font-semibold shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>Savings Accounts</span>
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              {savingsAccounts.length}
            </span>
          </button>
        </div>

        <p className="text-[11px] text-muted-foreground">
          Statement passwords encrypted locally for auto-import
        </p>
      </div>

      {/* Body */}
      {loading ? (
        <div className="flex justify-center py-12 text-muted-foreground text-sm">
          Loading accounts...
        </div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center border border-dashed border-border rounded-2xl">
          <Landmark size={44} className="text-muted-foreground/70 mb-4" />
          <h2 className="font-serif text-lg font-semibold text-foreground/80 mb-1.5">
            No accounts yet
          </h2>
          <p className="text-sm text-muted-foreground max-w-sm mb-6">
            Add your first savings account or credit card to start tracking your transactions.
          </p>
          <Button onClick={() => setIsAddOpen(true)} variant="outline" className="rounded-xl">
            <Plus className="mr-1.5 h-4 w-4" /> Add Account
          </Button>
        </div>
      ) : !showCreditCards && !showSavingsAccounts ? (
        <div className="flex flex-col items-center justify-center py-16 text-center border border-dashed border-border rounded-2xl">
          <p className="text-sm text-muted-foreground mb-4">
            No {activeTab === 'credit_card' ? 'credit cards' : 'savings accounts'} added yet.
          </p>
          <Button onClick={() => setIsAddOpen(true)} variant="outline" size="sm" className="rounded-xl">
            <Plus className="mr-1.5 h-4 w-4" /> Add Account
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* ── Credit Cards Section ── */}
          {showCreditCards && (
            <section className="space-y-3.5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-serif text-xl font-semibold text-foreground">Credit Cards</h2>
                <span className="text-xs font-mono text-muted-foreground">
                  {creditCards.length} {creditCards.length === 1 ? 'Card' : 'Cards'}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {creditCards.map((account) => {
                  const bankBadge = getBankBadge(account.bankName)
                  const theme = getCreditCardTheme(account)
                  const first4 = isPrivacyMode ? '••••' : account.cardFirst4 ?? '••••'
                  const last4 = isPrivacyMode ? '••••' : account.cardLast4 ?? '••••'

                  return (
                    <div
                      key={account.id}
                      className="rounded-2xl border border-border bg-card overflow-hidden shadow-2xs transition-shadow hover:shadow-sm"
                    >
                      {/* Painted Dark Card Face */}
                      <div className={cn('p-5 text-white space-y-6', theme.surface)}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={cn(
                                'h-10 w-10 rounded-lg flex items-center justify-center font-bold text-[10px] tracking-wider shrink-0 shadow-xs',
                                bankBadge.className
                              )}
                            >
                              {bankBadge.label}
                            </div>
                            <div className="min-w-0">
                              <h3
                                className="font-serif text-base font-semibold text-white truncate"
                                title={account.accountName}
                              >
                                {account.accountName}
                              </h3>
                              <p className="text-xs text-white/65 truncate">{account.bankName}</p>
                            </div>
                          </div>

                          {account.cardKind && (
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold tracking-tight shadow-2xs',
                                theme.pill
                              )}
                            >
                              {account.cardKind}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-3">
                            <EmvChip />
                            <span className="font-mono text-xs sm:text-sm tracking-[0.18em] text-white/90">
                              {first4} &nbsp;•••• &nbsp;•••• &nbsp;{last4}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] uppercase text-white/70">
                            {account.currency}
                          </span>
                        </div>
                      </div>

                      {/* Footer Bar */}
                      <div className="px-5 py-3 bg-card flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/80 px-2.5 py-1 text-[11px] font-medium text-foreground/80">
                            <CreditCard className="h-3 w-3 text-muted-foreground" />
                            Credit Card
                          </span>
                          {account.isFamilyAccount && (
                            <FamilyAccountBadge ownerName={account.ownerName} />
                          )}
                          {account.hasPdfPassword && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              <Lock className="h-3 w-3" />
                              Password saved
                            </span>
                          )}
                        </div>

                        <AccountCardActions
                          account={account}
                          onEdit={openEdit}
                          onDelete={(id) => setAccountToDelete(id)}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* ── Savings Accounts Section ── */}
          {showSavingsAccounts && (
            <section className="space-y-3.5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-serif text-xl font-semibold text-foreground">
                  Savings Accounts
                </h2>
                <span className="text-xs font-mono text-muted-foreground">
                  {savingsAccounts.length} {savingsAccounts.length === 1 ? 'Account' : 'Accounts'}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {savingsAccounts.map((account) => {
                  const bankBadge = getBankBadge(account.bankName)
                  const first4 = isPrivacyMode ? '••••' : account.cardFirst4 ?? '••••'
                  const last4 = isPrivacyMode ? '••••' : account.cardLast4 ?? '••••'

                  return (
                    <div
                      key={account.id}
                      className="rounded-2xl border border-border bg-card overflow-hidden shadow-2xs transition-shadow hover:shadow-sm"
                    >
                      {/* Top Body */}
                      <div className="p-5 space-y-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={cn(
                                'h-10 w-10 rounded-lg flex items-center justify-center font-bold text-[10px] tracking-wider shrink-0 shadow-xs',
                                bankBadge.className
                              )}
                            >
                              {bankBadge.label}
                            </div>
                            <div className="min-w-0">
                              <h3
                                className="font-serif text-base font-semibold text-foreground truncate"
                                title={account.accountName}
                              >
                                {account.accountName}
                              </h3>
                              <p className="text-xs text-muted-foreground truncate">
                                {account.bankName}
                              </p>
                            </div>
                          </div>

                          <span className="shrink-0 rounded-full border border-border bg-background/80 px-2.5 py-0.5 text-[11px] font-mono text-muted-foreground">
                            {account.currency}
                          </span>
                        </div>

                        {/* Account Number Strip */}
                        <div className="rounded-xl border border-border/80 bg-background/70 px-4 py-2.5 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Hash className="h-3.5 w-3.5 text-muted-foreground/70" />
                            Account No.
                          </span>
                          <span className="font-mono text-xs sm:text-sm font-medium tracking-[0.14em] text-foreground">
                            {first4} &nbsp;•••• &nbsp;{last4}
                          </span>
                        </div>
                      </div>

                      {/* Footer Bar */}
                      <div className="px-5 py-3 bg-muted/25 border-t border-border/60 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/80 px-2.5 py-1 text-[11px] font-medium text-foreground/80">
                            <Landmark className="h-3 w-3 text-muted-foreground" />
                            Savings Account
                          </span>
                          {account.isFamilyAccount && (
                            <FamilyAccountBadge ownerName={account.ownerName} />
                          )}
                          {account.hasPdfPassword && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              <Lock className="h-3 w-3" />
                              Password saved
                            </span>
                          )}
                        </div>

                        <AccountCardActions
                          account={account}
                          onEdit={openEdit}
                          onDelete={(id) => setAccountToDelete(id)}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Multi-step Add Account Modal */}
      <AddAccountDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        onSuccess={fetchAccounts}
      />

      {/* Edit Account Details Modal */}
      <Dialog open={Boolean(editingAccount)} onOpenChange={(open) => !open && setEditingAccount(null)}>
        <DialogContent className="sm:max-w-[420px] bg-card border-border">
          <DialogHeader>
            <DialogTitle>Edit Account — {editingAccount?.accountName}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Update your account digits or statement password used for auto-import.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4 pt-2">
            {editingAccount?.accountType === 'credit_card' && (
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
                Statement Password {editingAccount?.hasPdfPassword ? '(leave blank to keep saved)' : ''}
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
              <Button type="button" variant="ghost" onClick={() => setEditingAccount(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? 'Saving...' : 'Save Details'}
              </Button>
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
            <AlertDialogCancel className="bg-muted text-foreground hover:bg-secondary hover:text-white border-border">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={onDeleteConfirm} className="bg-rose-500 hover:bg-rose-600 text-white">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
