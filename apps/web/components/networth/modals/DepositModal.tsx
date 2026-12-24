'use client'

import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { resolveAssetLiquidity } from '@wridhy/utils'
import { LiquiditySelect } from './LiquiditySelect'
import { DepositAsset } from '../tables/DepositsTable'

interface Owner {
  id: string
  name: string
  notes: string | null
  color: string
  isDefault: boolean
}

const schema = z.object({
  type: z.enum(['fixed_deposit', 'recurring_deposit', 'ppf']),
  name: z.string().min(1, 'Name is required'),
  accountNumber: z.string().optional(),
  equityDebtTag: z.enum(['equity', 'debt', 'mixed', 'cash']).optional().nullable(),
  liquidity: z.enum(['liquid', 'illiquid']),
  investedAmount: z.number({ required_error: 'Invested amount is required', invalid_type_error: 'Must be a number' }).nonnegative('Must be positive'),
  presentAmount: z.number({ required_error: 'Present amount is required', invalid_type_error: 'Must be a number' }).nonnegative('Must be positive'),
  interestRate: z.union([z.number().nonnegative(), z.nan()]).optional().transform(v => Number.isNaN(v) ? undefined : v),
  maturityDate: z.string().optional(),
  maturityAmount: z.union([z.number().nonnegative(), z.nan()]).optional().transform(v => Number.isNaN(v) ? undefined : v),
  comments: z.string().optional(),
  ownerId: z.string().uuid().optional(),
})

type FormData = z.infer<typeof schema>

interface DepositModalProps {
  open: boolean
  onClose: () => void
  onSave: (data: any, id?: string) => Promise<void>
  asset?: DepositAsset
  owners?: Owner[]
  defaultOwnerId?: string
}

export function DepositModal({ open, onClose, onSave, asset, owners, defaultOwnerId }: DepositModalProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: asset?.type || 'fixed_deposit',
      name: asset?.name || '',
      accountNumber: asset?.metadata?.accountNumber || '',
      equityDebtTag: (asset?.equityDebtTag as any) || 'debt',
      liquidity: resolveAssetLiquidity(asset?.type || 'fixed_deposit', (asset as any)?.liquidity),
      investedAmount: asset?.metadata?.investedAmount || undefined,
      presentAmount: asset ? parseFloat(asset.value) : undefined,
      interestRate: asset?.metadata?.interestRate || undefined,
      maturityDate: asset?.metadata?.maturityDate ? new Date(asset.metadata.maturityDate).toISOString().split('T')[0] : '',
      maturityAmount: asset?.metadata?.maturityAmount || undefined,
      comments: asset?.metadata?.comments || '',
      ownerId: asset?.ownerId || defaultOwnerId || '',
    },
  })

  const typeValue = watch('type')
  const equityDebtTagValue = watch('equityDebtTag')
  const ownerIdValue = watch('ownerId')

  const onSubmit = async (data: FormData) => {
    const payload = {
      name: data.name,
      type: data.type,
      value: data.presentAmount,
      currency: 'INR',
      valuationDate: new Date().toISOString(),
      equityDebtTag: data.equityDebtTag || 'debt',
      liquidity: data.liquidity,
      metadata: {
        accountNumber: data.accountNumber || undefined,
        investedAmount: data.investedAmount,
        interestRate: data.interestRate,
        maturityDate: data.maturityDate ? new Date(data.maturityDate).toISOString() : undefined,
        maturityAmount: data.maturityAmount,
        comments: data.comments || undefined,
      },
      ownerId: data.ownerId || undefined,
    }

    await onSave(payload, asset?.id)
  }

  return (
    <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{asset ? 'Edit Deposit' : 'Add Deposit / PPF'}</DialogTitle>
        </DialogHeader>

        <form id="deposit-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-4 max-h-[70vh] overflow-y-auto px-1">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="type">Deposit Type</Label>
              <Select value={typeValue} onValueChange={(val: any) => { setValue('type', val); setValue('liquidity', resolveAssetLiquidity(val)) }}>
                <SelectTrigger id="type">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fixed_deposit">Fixed Deposit</SelectItem>
                  <SelectItem value="recurring_deposit">Recurring Deposit</SelectItem>
                  <SelectItem value="ppf">PPF</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="name">Name / Bank</Label>
              <Input id="name" placeholder="e.g. HDFC 1Yr FD" {...register('name')} />
              {errors.name && <p className="text-xs text-rose-700 dark:text-rose-400">{errors.name.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="accountNumber">Account Number <span className="text-muted-foreground font-normal">(Optional)</span></Label>
              <Input id="accountNumber" placeholder="e.g. 50100XXXX" {...register('accountNumber')} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="interestRate">Interest Rate (%) <span className="text-muted-foreground font-normal">(Optional)</span></Label>
              <Input id="interestRate" type="number" step="0.01" placeholder="7.10" {...register('interestRate', { valueAsNumber: true })} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="equityDebtTag">Asset Class Tag</Label>
            <Select value={equityDebtTagValue || 'debt'} onValueChange={(val: any) => setValue('equityDebtTag', val)}>
              <SelectTrigger id="equityDebtTag">
                <SelectValue placeholder="Select classification" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="equity">Equity</SelectItem>
                <SelectItem value="debt">Debt</SelectItem>
                <SelectItem value="mixed">Mixed</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border">
            <div className="space-y-2">
              <Label htmlFor="investedAmount">Invested Amount (₹)</Label>
              <Input id="investedAmount" type="number" step="0.01" placeholder="0.00" {...register('investedAmount', { valueAsNumber: true })} />
              {errors.investedAmount && <p className="text-xs text-rose-700 dark:text-rose-400">{errors.investedAmount.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="presentAmount">Present Value (₹)</Label>
              <Input id="presentAmount" type="number" step="0.01" placeholder="0.00" {...register('presentAmount', { valueAsNumber: true })} />
              {errors.presentAmount && <p className="text-xs text-rose-700 dark:text-rose-400">{errors.presentAmount.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="maturityDate">Maturity Date <span className="text-muted-foreground font-normal">(Optional)</span></Label>
              <Input id="maturityDate" type="date" {...register('maturityDate')} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="maturityAmount">Maturity Amount (₹) <span className="text-muted-foreground font-normal">(Optional)</span></Label>
              <Input id="maturityAmount" type="number" step="0.01" placeholder="0.00" {...register('maturityAmount', { valueAsNumber: true })} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="comments">Comments <span className="text-muted-foreground font-normal">(Optional)</span></Label>
            <Input id="comments" placeholder="e.g. Locked in for 5 years" {...register('comments')} />
          </div>

          {owners && owners.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="ownerId">Owner</Label>
              <Select value={ownerIdValue} onValueChange={(val: any) => setValue('ownerId', val)}>
                <SelectTrigger id="ownerId">
                  <SelectValue placeholder="Select owner" />
                </SelectTrigger>
                <SelectContent>
                  {owners.map((owner) => (
                    <SelectItem key={owner.id} value={owner.id}>
                      {owner.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <LiquiditySelect value={watch('liquidity')} onChange={(v) => setValue('liquidity', v)} />
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" form="deposit-form" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Save Deposit'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
