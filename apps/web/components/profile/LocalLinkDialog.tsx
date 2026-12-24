'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type Account = { id: string; name: string; email: string }

type LocalLinkDialogProps = {
  owner: { id: string; name: string } | null
  onClose: () => void
  onLinked: () => void
}

/** "Link Profile" on a local install: create the person's login, or pick one already here. */
export function LocalLinkDialog({ owner, onClose, onLinked }: LocalLinkDialogProps) {
  return (
    <Dialog open={Boolean(owner)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[420px] bg-card border-border">
        {owner && <LinkForm key={owner.id} owner={owner} onClose={onClose} onLinked={onLinked} />}
      </DialogContent>
    </Dialog>
  )
}

function LinkForm({ owner, onClose, onLinked }: LocalLinkDialogProps & { owner: { id: string; name: string } }) {
  const [mode, setMode] = useState<'create' | 'existing'>('create')
  const [accounts, setAccounts] = useState<Account[]>([])
  const [search, setSearch] = useState('')
  const [name, setName] = useState(owner.name)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    apiClient
      .fetch<Account[]>('/v1/owners/linkable-accounts')
      .then(setAccounts)
      .catch(() => toast.error('Failed to load accounts'))
  }, [])

  const link = async (path: string, body: object) => {
    setSaving(true)
    try {
      await apiClient.fetch(`/v1/owners/${owner.id}/${path}`, { method: 'POST', body: JSON.stringify(body) })
      toast.success(`${owner.name} can now sign in`)
      onLinked()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to link the profile')
    } finally {
      setSaving(false)
    }
  }

  const query = search.trim().toLowerCase()
  const matches = accounts.filter((a) => `${a.name} ${a.email}`.toLowerCase().includes(query))

  return (
    <>
      <DialogHeader>
        <DialogTitle>Link {owner.name} to a Profile</DialogTitle>
        <DialogDescription className="text-muted-foreground">
          They will be able to see and edit everything in your household: accounts, transactions, invoices, net worth,
          salary and income.
        </DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-2 gap-2">
        <Button type="button" size="sm" variant={mode === 'create' ? 'default' : 'outline'} onClick={() => setMode('create')}>
          New profile
        </Button>
        <Button type="button" size="sm" variant={mode === 'existing' ? 'default' : 'outline'} onClick={() => setMode('existing')}>
          Existing profile
        </Button>
      </div>

      {mode === 'create' ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void link('login', { name, email, password })
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="link-name">Name</Label>
            <Input id="link-name" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-email">Email</Label>
            <Input id="link-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-password">Password</Label>
            <Input
              id="link-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? 'Creating...' : 'Create and link'}
          </Button>
        </form>
      ) : (
        <div className="space-y-3">
          <Input aria-label="Search profiles" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="max-h-56 overflow-y-auto divide-y divide-border">
            {matches.map((account) => (
              <div key={account.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{account.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{account.email}</p>
                </div>
                <Button size="sm" variant="outline" disabled={saving} onClick={() => void link('link-account', { userId: account.id })}>
                  Link
                </Button>
              </div>
            ))}
            {matches.length === 0 && (
              <p className="py-3 text-xs text-muted-foreground">
                No profile to link. Only profiles without any data of their own can join.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
