'use client'

import { useEffect, useState } from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Loader2 } from 'lucide-react'

export const BANKS = [
  { id: 'icici_savings', label: 'ICICI Bank — Savings Account', defaultType: 'bank' as const },
  { id: 'icici_credit', label: 'ICICI Bank — Credit Card', defaultType: 'credit_card' as const },
  { id: 'hdfc_savings', label: 'HDFC Bank — Savings Account', defaultType: 'bank' as const },
  { id: 'hdfc_credit', label: 'HDFC Bank — Credit Card', defaultType: 'credit_card' as const },
]

export const accountSchema = z.object({
  accountName: z.string().min(1, 'Account name is required'),
  accountType: z.enum(['bank', 'credit_card', 'wallet', 'investment']),
  bankId: z.string().min(1, 'Please select a bank'),
  bankName: z.string().min(1, 'Bank name is required'),
  cardKind: z.string().max(40).optional(),
  cardFirst4: z.string().regex(/^(\d{4})?$/, 'Must be 4 digits').optional(),
  cardLast4: z.string().regex(/^(\d{4})?$/, 'Must be 4 digits').optional(),
  pdfPassword: z.string().optional(),
  currency: z.string(),
})

export type AccountFormValues = z.infer<typeof accountSchema>

interface AddAccountDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (account: any) => void
}

export function AddAccountDialog({ open, onOpenChange, onSuccess }: AddAccountDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { register, handleSubmit, watch, formState: { errors }, setValue, reset } = useForm<AccountFormValues>({
    resolver: zodResolver(accountSchema),
    defaultValues: {
      accountName: '',
      accountType: 'bank',
      bankId: '',
      bankName: '',
      cardKind: '',
      cardFirst4: '',
      cardLast4: '',
      pdfPassword: '',
      currency: 'INR'
    }
  })

  const watchedBankId = watch('bankId') ?? ''
  const watchedAccountType = watch('accountType') ?? 'bank'

  useEffect(() => {
    if (open) {
      reset({
        accountName: '',
        accountType: 'bank',
        bankId: '',
        bankName: '',
        cardKind: '',
        cardFirst4: '',
        cardLast4: '',
        pdfPassword: '',
        currency: 'INR',
      })
      setIsSubmitting(false)
    }
  }, [open, reset])

  const onSubmit = async (values: AccountFormValues) => {
    setIsSubmitting(true)
    try {
      const payload = {
        ...values,
        cardKind: values.cardKind?.trim() || null,
        cardFirst4: values.cardFirst4?.trim() || null,
        cardLast4: values.cardLast4?.trim() || null,
        pdfPassword: values.pdfPassword?.trim() || null,
      }
      const result = await apiClient.fetch<any>('/v1/accounts', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      toast.success('Account created successfully')
      onOpenChange(false)
      reset()
      onSuccess?.(result)
    } catch (err: any) {
      toast.error(err.message || 'Failed to create account')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] bg-card border-border">
        <DialogHeader>
          <DialogTitle>Add Financial Account</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Connect a bank account or credit card to import statements and track transactions.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label>Bank &amp; Statement Type</Label>
            <Select 
              value={watchedBankId} 
              onValueChange={(val) => {
                if (!val) return
                const bank = BANKS.find(b => b.id === val)
                setValue('bankId', val as any)
                if (bank) {
                  setValue('bankName', bank.label.replace(' — ', ' ') as any)
                  setValue('accountType', bank.defaultType)
                }
              }}
            >
              <SelectTrigger className="bg-background border-border focus:ring-primary">
                <SelectValue placeholder="Select bank and statement type" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border text-foreground">
                {BANKS.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.bankId && <p className="text-rose-400 text-xs">{errors.bankId.message}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="accountName">Account Nickname</Label>
            <Input 
              id="accountName" 
              placeholder="e.g. Salary ICICI, Sapphiro Card" 
              className="bg-background border-border focus-visible:ring-primary" 
              {...register('accountName')} 
            />
            {errors.accountName && <p className="text-rose-400 text-xs">{errors.accountName.message}</p>}
          </div>

          <div className="space-y-2">
            <Label>Account Classification</Label>
            <Select 
              value={watchedAccountType} 
              onValueChange={(val) => setValue('accountType', val as any)}
            >
              <SelectTrigger className="bg-background border-border focus:ring-primary">
                <SelectValue placeholder="Select classification" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border text-foreground">
                <SelectItem value="bank">Bank Account (Savings / Checking)</SelectItem>
                <SelectItem value="credit_card">Credit Card</SelectItem>
                <SelectItem value="wallet">Digital Wallet</SelectItem>
                <SelectItem value="investment">Investment Account</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="currency">Currency</Label>
            <Input 
              id="currency" 
              defaultValue="INR" 
              className="bg-background border-border focus-visible:ring-primary font-mono" 
              {...register('currency')} 
            />
          </div>

          <div className="pt-2 border-t border-border space-y-3">
            <p className="text-xs font-medium text-muted-foreground">
              Gmail Statement Matching (Optional)
            </p>
            {(watchedAccountType === 'credit_card' || watchedAccountType === 'bank') && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cardFirst4" className="text-xs">First 4 Digits</Label>
                  <Input
                    id="cardFirst4"
                    maxLength={4}
                    placeholder="e.g. 4315"
                    className="bg-background border-border font-mono text-xs"
                    {...register('cardFirst4')}
                  />
                  {errors.cardFirst4 && <p className="text-rose-400 text-[11px]">{errors.cardFirst4.message}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cardLast4" className="text-xs">Last 4 Digits</Label>
                  <Input
                    id="cardLast4"
                    maxLength={4}
                    placeholder="e.g. 8012"
                    className="bg-background border-border font-mono text-xs"
                    {...register('cardLast4')}
                  />
                  {errors.cardLast4 && <p className="text-rose-400 text-[11px]">{errors.cardLast4.message}</p>}
                </div>
              </div>
            )}
            {watchedAccountType === 'credit_card' && (
              <div className="space-y-1.5">
                <Label htmlFor="cardKind" className="text-xs">Card Variant / Kind</Label>
                <Input
                  id="cardKind"
                  placeholder="e.g. Amazon Pay, Rubyx, Regalia"
                  className="bg-background border-border text-xs"
                  {...register('cardKind')}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="pdfPassword" className="text-xs">Statement PDF Password</Label>
              <Input
                id="pdfPassword"
                type="password"
                placeholder="Stored encrypted for auto-sync"
                className="bg-background border-border text-xs"
                {...register('pdfPassword')}
              />
            </div>
          </div>

          <DialogFooter className="pt-3">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" className="bg-primary hover:bg-primary/90 text-white" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="animate-spin h-4 w-4 mr-2" />
                  Saving...
                </>
              ) : (
                'Save Account'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
