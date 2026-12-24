'use client'

import { useCallback, useEffect, useState } from 'react'
import { CreditCard, Landmark, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { useUIStore } from '@/lib/store/ui.store'
import { AddAccountDialog } from '@/components/accounts/AddAccountDialog'
import { EditAccountDialog, type EditableAccount } from '@/components/accounts/EditAccountDialog'
import { useHouseholdPeople } from '@/components/accounts/AccountHolder'
import { Button } from '@/components/ui/button'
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

interface Account extends EditableAccount {
  bankName: string
}

export function AccountsTab() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [editingAccount, setEditingAccount] = useState<Account | null>(null)
  const [accountToDelete, setAccountToDelete] = useState<Account | null>(null)

  const isPrivacyMode = useUIStore((s) => s.isPrivacyMode)
  const accountsVersion = useUIStore((s) => s.accountsVersion)
  const notifyAccountsChanged = useUIStore((s) => s.notifyAccountsChanged)
  const people = useHouseholdPeople()

  const fetchAccounts = useCallback(async () => {
    try {
      setAccounts(await apiClient.fetch<Account[]>('/v1/accounts'))
    } catch {
      toast.error('Failed to load accounts')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchAccounts()
  }, [fetchAccounts, accountsVersion])

  const onDeleteConfirm = async () => {
    if (!accountToDelete) return
    try {
      await apiClient.fetch(`/v1/accounts/${accountToDelete.id}`, { method: 'DELETE' })
      toast.success('Account deleted')
      notifyAccountsChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete account')
    } finally {
      setAccountToDelete(null)
    }
  }

  // One list per holder once there is more than one person, otherwise a single list
  const groups =
    people.length < 2
      ? [{ key: 'all', title: null, accounts }]
      : [
          ...people.map((p) => ({
            key: p.id,
            title: p.isCurrentUser ? `${p.name} (You)` : p.name,
            accounts: accounts.filter((a) => a.ownerId === p.id),
          })),
          { key: 'joint', title: 'Joint', accounts: accounts.filter((a) => !a.ownerId) },
        ].filter((g) => g.accounts.length > 0)

  return (
    <div className="space-y-4">
      {/* Right padding keeps the button clear of the dialog's close icon */}
      <div className="flex items-start justify-between gap-3 pr-8">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Banks &amp; Cards</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Savings accounts and credit cards you import statements into.
          </p>
        </div>
        <Button size="sm" onClick={() => setIsAddOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> Add Account
        </Button>
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Loading accounts...</p>
      ) : accounts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
          No accounts yet. Add one to start importing statements.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.key} className="space-y-2">
            {group.title && <h3 className="text-xs font-medium text-muted-foreground">{group.title}</h3>}
            <ul className="divide-y divide-border rounded-xl border border-border">
              {group.accounts.map((account) => {
                const Icon = account.accountType === 'credit_card' ? CreditCard : Landmark
                const last4 = isPrivacyMode ? '••••' : (account.cardLast4 ?? '••••')
                return (
                  <li key={account.id} className="flex items-center gap-3 px-4 py-3">
                    <Icon size={18} className="shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{account.accountName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {account.bankName}
                        {account.cardKind ? ` · ${account.cardKind}` : ''}
                        {' · '}
                        <span className="font-mono">•••• {last4}</span>
                      </p>
                    </div>
                    {account.hasPdfPassword && (
                      <span
                        className="inline-flex items-center gap-1 text-2xs text-emerald-700 dark:text-emerald-400"
                        title="Statement password saved"
                      >
                        <Lock className="h-3 w-3" />
                        <span className="hidden md:inline">Password saved</span>
                      </span>
                    )}
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${account.accountName}`}
                        title="Edit account details"
                        onClick={() => setEditingAccount(account)}
                      >
                        <Pencil size={14} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="hover:text-rose-700 dark:hover:text-rose-400"
                        aria-label={`Delete ${account.accountName}`}
                        title="Delete account"
                        onClick={() => setAccountToDelete(account)}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}

      <AddAccountDialog open={isAddOpen} onOpenChange={setIsAddOpen} onSuccess={notifyAccountsChanged} />

      <EditAccountDialog
        account={editingAccount}
        onClose={() => setEditingAccount(null)}
        onSaved={notifyAccountsChanged}
      />

      <AlertDialog open={!!accountToDelete} onOpenChange={(open) => !open && setAccountToDelete(null)}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {accountToDelete?.accountName}?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This will permanently delete this account. Related transactions will be orphaned.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDeleteConfirm} className="bg-rose-500 hover:bg-rose-600 text-white">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
