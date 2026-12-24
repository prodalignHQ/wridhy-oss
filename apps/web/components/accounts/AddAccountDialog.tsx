'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Lock,
  Sparkles,
  Wifi,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { AccountHolderPicker, useHouseholdPeople } from '@/components/accounts/AccountHolder'

type Step = 'type' | 'bank' | 'details' | 'review' | 'success'
type AccountTypeChoice = 'bank' | 'credit_card'
type BankKey = 'hdfc' | 'icici'
type NumberInputMode = 'split' | 'full'

interface BankOption {
  key: BankKey
  name: string
  short: string
  tagline: string
  badgeBg: string
  badgeText: string
  cardGradient: string
  cardAccent: string
}

const BANK_OPTIONS: BankOption[] = [
  {
    key: 'hdfc',
    name: 'HDFC Bank',
    short: 'HDFC',
    tagline: 'Savings & Credit Card statements supported',
    badgeBg: 'bg-[#004C8F]',
    badgeText: 'text-white',
    cardGradient: 'from-[#0a1f3d] via-[#004C8F] to-[#133b6e]',
    cardAccent: 'bg-[#ED232A]',
  },
  {
    key: 'icici',
    name: 'ICICI Bank',
    short: 'ICICI',
    tagline: 'Savings & Credit Card statements supported',
    badgeBg: 'bg-[#B02A30]',
    badgeText: 'text-white',
    cardGradient: 'from-[#3d0e14] via-[#8B1E24] to-[#B84A14]',
    cardAccent: 'bg-[#F58220]',
  },
]

const STEP_ORDER: Step[] = ['type', 'bank', 'details', 'review']

interface AddAccountDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (account: any) => void
}

function onlyDigits(value: string) {
  return value.replace(/\D/g, '')
}

function formatCardGroups(digits: string) {
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ')
}

export function AddAccountDialog({ open, onOpenChange, onSuccess }: AddAccountDialogProps) {
  const [step, setStep] = useState<Step>('type')
  const [accountType, setAccountType] = useState<AccountTypeChoice | null>(null)
  const [bankKey, setBankKey] = useState<BankKey | null>(null)
  const [accountName, setAccountName] = useState('')
  const [cardKind, setCardKind] = useState('')
  const [numberMode, setNumberMode] = useState<NumberInputMode>('split')
  const [first4, setFirst4] = useState('')
  const [last4, setLast4] = useState('')
  const [fullNumber, setFullNumber] = useState('')
  const [pdfPassword, setPdfPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Undefined until chosen, which means the logged-in person
  const [holder, setHolder] = useState<string | null | undefined>(undefined)
  const people = useHouseholdPeople()
  const ownerId = holder === undefined ? (people.find((p) => p.isCurrentUser)?.id ?? null) : holder

  useEffect(() => {
    if (open) {
      setStep('type')
      setAccountType(null)
      setBankKey(null)
      setAccountName('')
      setCardKind('')
      setNumberMode('split')
      setFirst4('')
      setLast4('')
      setFullNumber('')
      setPdfPassword('')
      setShowPassword(false)
      setErrorMsg(null)
      setIsSubmitting(false)
      setHolder(undefined)
    }
  }, [open])

  const selectedBank = BANK_OPTIONS.find((b) => b.key === bankKey) ?? null

  const effectiveFirst4 =
    numberMode === 'full' ? (fullNumber.length >= 4 ? fullNumber.slice(0, 4) : '') : first4
  const effectiveLast4 =
    numberMode === 'full' ? (fullNumber.length >= 8 ? fullNumber.slice(-4) : '') : last4

  const handleSelectType = (type: AccountTypeChoice) => {
    setAccountType(type)
    setErrorMsg(null)
    setStep('bank')
  }

  const handleSelectBank = (bank: BankOption) => {
    setBankKey(bank.key)
    const defaultLabel =
      accountType === 'credit_card' ? `${bank.short} Credit Card` : `${bank.short} Savings Account`
    setAccountName((prev) => {
      if (!prev || prev.endsWith('Savings Account') || prev.endsWith('Credit Card')) {
        return defaultLabel
      }
      return prev
    })
    setErrorMsg(null)
    setStep('details')
  }

  const handleDetailsNext = () => {
    setErrorMsg(null)
    if (numberMode === 'split') {
      if (first4 && first4.length !== 4) {
        setErrorMsg('Please enter all 4 starting digits (or leave it blank).')
        return
      }
      if (last4 && last4.length !== 4) {
        setErrorMsg('Please enter all 4 ending digits (or leave it blank).')
        return
      }
    } else {
      if (fullNumber && fullNumber.length < 8) {
        setErrorMsg('Full number should be at least 8 digits, or switch to first & last 4 digits.')
        return
      }
    }
    setStep('review')
  }

  const handleDone = async () => {
    if (!accountType || !selectedBank) return
    setIsSubmitting(true)
    setErrorMsg(null)

    const bankId =
      accountType === 'bank' ? `${selectedBank.key}_savings` : `${selectedBank.key}_credit`

    const fallbackName =
      accountType === 'credit_card'
        ? `${selectedBank.short} Credit Card`
        : `${selectedBank.short} Savings Account`

    const payload = {
      accountName: accountName.trim() || fallbackName,
      accountType,
      bankId,
      bankName: selectedBank.name,
      cardKind: accountType === 'credit_card' ? cardKind.trim() || null : null,
      cardFirst4: effectiveFirst4 || null,
      cardLast4: effectiveLast4 || null,
      accountNumber: numberMode === 'full' && fullNumber.length >= 8 ? fullNumber : null,
      pdfPassword: pdfPassword.trim() || null,
      currency: 'INR',
      // Left out, the API gives it to the logged-in person
      ownerId: holder,
    }

    try {
      const result = await apiClient.fetch<any>('/v1/accounts', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      setStep('success')
      setTimeout(() => {
        onOpenChange(false)
        onSuccess?.(result)
      }, 1250)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add account')
      setIsSubmitting(false)
    }
  }

  const activeStepIndex = STEP_ORDER.indexOf(step)

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !isSubmitting && onOpenChange(nextOpen)}>
      <DialogContent
        showCloseButton={step !== 'success'}
        className="sm:max-w-[460px] bg-card border-border overflow-hidden p-0 gap-0"
      >
        {/* Top Progress Bar (hidden on success screen) */}
        {step !== 'success' && (
          <div className="pl-6 pr-12 pt-5 pb-2">
            <div className="flex items-center gap-1.5">
              {STEP_ORDER.map((s, idx) => (
                <div
                  key={s}
                  className={cn(
                    'h-1 flex-1 rounded-full transition-all duration-300',
                    idx <= activeStepIndex ? 'bg-primary' : 'bg-muted'
                  )}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── STEP 1: Choose Account Type ── */}
        {step === 'type' && (
          <div className="p-6 pt-3 space-y-5 animate-in fade-in-0 slide-in-from-right-2 duration-200">
            <DialogHeader className="space-y-1">
              <DialogTitle>Add an Account</DialogTitle>
              <DialogDescription className="text-muted-foreground text-sm">
                What type of account would you like to connect?
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-1 gap-3">
              <button
                type="button"
                onClick={() => handleSelectType('bank')}
                className={cn(
                  'group flex items-center gap-4 rounded-xl border border-border bg-background/60 p-4 text-left transition-all duration-150',
                  'hover:border-primary hover:bg-primary/5 hover:shadow-xs cursor-pointer'
                )}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-150 group-hover:scale-105">
                  <Landmark className="h-6 w-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-foreground">Savings Account</div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Track deposits, UPI transfers, and monthly bank statements
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
              </button>

              <button
                type="button"
                onClick={() => handleSelectType('credit_card')}
                className={cn(
                  'group flex items-center gap-4 rounded-xl border border-border bg-background/60 p-4 text-left transition-all duration-150',
                  'hover:border-primary hover:bg-primary/5 hover:shadow-xs cursor-pointer'
                )}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-150 group-hover:scale-105">
                  <CreditCard className="h-6 w-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-foreground">Credit Card</div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Track card spends, billing cycles, and card statements
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 2: Choose Bank ── */}
        {step === 'bank' && (
          <div className="p-6 pt-3 space-y-5 animate-in fade-in-0 slide-in-from-right-2 duration-200">
            <DialogHeader className="space-y-1">
              <DialogTitle>Select your bank</DialogTitle>
              <DialogDescription className="text-muted-foreground text-sm">
                Choose the bank for your{' '}
                {accountType === 'credit_card' ? 'Credit Card' : 'Savings Account'}.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-1 gap-3">
              {BANK_OPTIONS.map((bank) => (
                <button
                  key={bank.key}
                  type="button"
                  onClick={() => handleSelectBank(bank)}
                  className={cn(
                    'group flex items-center gap-4 rounded-xl border border-border bg-background/60 p-4 text-left transition-all duration-150',
                    'hover:border-primary hover:bg-primary/5 hover:shadow-xs cursor-pointer'
                  )}
                >
                  <div
                    className={cn(
                      'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-bold text-xs tracking-wider shadow-xs transition-transform duration-150 group-hover:scale-105',
                      bank.badgeBg,
                      bank.badgeText
                    )}
                  >
                    {bank.short}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-foreground">{bank.name}</div>
                    <p className="text-xs text-muted-foreground mt-0.5">{bank.tagline}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStep('type')}
                className="text-muted-foreground"
              >
                <ArrowLeft className="h-4 w-4 mr-1.5" /> Back
              </Button>
              <span className="text-2xs text-muted-foreground inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> More banks coming soon
              </span>
            </div>
          </div>
        )}

        {/* ── STEP 3: Account / Card Details + Statement Password ── */}
        {step === 'details' && selectedBank && (
          <div className="p-6 pt-3 space-y-4 animate-in fade-in-0 slide-in-from-right-2 duration-200">
            <DialogHeader className="space-y-1">
              <DialogTitle>
                {accountType === 'credit_card' ? 'Your Credit Card details' : 'Your Savings Account details'}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground text-sm">
                We only need the first 4 and last 4 digits — or enter the full number if you prefer.
              </DialogDescription>
            </DialogHeader>

            {/* CREDIT CARD VISUAL */}
            {accountType === 'credit_card' ? (
              <div className="space-y-3">
                <div
                  className={cn(
                    'relative rounded-2xl p-5 text-white shadow-lg overflow-hidden bg-gradient-to-br',
                    selectedBank.cardGradient
                  )}
                >
                  {/* Decorative sheen & accent */}
                  <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-xl" />
                  <div
                    className={cn(
                      'pointer-events-none absolute bottom-0 left-0 right-0 h-1 opacity-80',
                      selectedBank.cardAccent
                    )}
                  />

                  {/* Top Row: Bank + Contactless */}
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold tracking-widest uppercase opacity-95">
                        {selectedBank.name}
                      </div>
                      <div className="text-2xs tracking-wider uppercase text-white/65">
                        {cardKind.trim() || 'Credit Card'}
                      </div>
                    </div>
                    <Wifi className="h-5 w-5 rotate-90 text-white/75" />
                  </div>

                  {/* EMV Chip */}
                  <div className="mt-4 mb-4 flex items-center gap-3">
                    <div className="h-7 w-10 rounded-md bg-gradient-to-br from-amber-200 via-amber-300 to-amber-500/90 border border-amber-100/50 shadow-inner relative overflow-hidden">
                      <div className="absolute inset-x-0 top-1/2 h-[1px] bg-amber-900/30" />
                      <div className="absolute inset-y-0 left-1/3 w-[1px] bg-amber-900/30" />
                      <div className="absolute inset-y-0 right-1/3 w-[1px] bg-amber-900/30" />
                    </div>
                  </div>

                  {/* Card Number Inputs directly on the painted card */}
                  {numberMode === 'split' ? (
                    <div className="flex items-center justify-between gap-2 font-mono">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={19}
                        value={first4}
                        onChange={(e) => {
                          const digits = onlyDigits(e.target.value)
                          if (digits.length > 4) {
                            setNumberMode('full')
                            setFullNumber(digits.slice(0, 19))
                          } else {
                            setFirst4(digits)
                          }
                        }}
                        placeholder="4315"
                        aria-label="First 4 digits"
                        className="w-16 rounded-md bg-white/15 border border-white/25 px-2 py-1 text-center text-sm font-semibold tracking-widest text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-white/60"
                      />
                      <span className="text-white/55 tracking-widest text-sm select-none">••••</span>
                      <span className="text-white/55 tracking-widest text-sm select-none">••••</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={last4}
                        onChange={(e) => setLast4(onlyDigits(e.target.value).slice(0, 4))}
                        placeholder="8012"
                        aria-label="Last 4 digits"
                        className="w-16 rounded-md bg-white/15 border border-white/25 px-2 py-1 text-center text-sm font-semibold tracking-widest text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-white/60"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={23}
                        value={formatCardGroups(fullNumber)}
                        onChange={(e) => setFullNumber(onlyDigits(e.target.value).slice(0, 19))}
                        placeholder="4315 1234 5678 8012"
                        aria-label="Full credit card number"
                        className="w-full rounded-md bg-white/15 border border-white/25 px-3 py-1.5 font-mono text-sm font-semibold tracking-widest text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-white/60"
                      />
                    </div>
                  )}

                  {/* Bottom row */}
                  <div className="mt-4 flex items-center justify-between text-2xs text-white/75">
                    <span className="truncate max-w-[220px] font-medium">
                      {accountName.trim() || `${selectedBank.short} Credit Card`}
                    </span>
                    <span className="font-mono uppercase">INR</span>
                  </div>
                </div>

                {/* Mode toggle + Card Variant */}
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null)
                      setNumberMode(numberMode === 'split' ? 'full' : 'split')
                    }}
                    className="text-primary hover:underline font-medium cursor-pointer"
                  >
                    {numberMode === 'split'
                      ? 'Have the full card number? Enter full number'
                      : 'Enter first & last 4 digits instead'}
                  </button>
                  {numberMode === 'full' && fullNumber.length >= 8 && (
                    <span className="text-2xs text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                      <Lock className="h-3 w-3" /> Encrypted
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="cardKind" className="text-xs">
                      Card Name <span className="text-muted-foreground font-normal">(optional)</span>
                    </Label>
                    <Input
                      id="cardKind"
                      value={cardKind}
                      onChange={(e) => setCardKind(e.target.value)}
                      placeholder="e.g. Regalia, Amazon Pay"
                      className="bg-background border-border text-xs h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="accountName" className="text-xs">
                      Nickname <span className="text-muted-foreground font-normal">(optional)</span>
                    </Label>
                    <Input
                      id="accountName"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                      placeholder={`${selectedBank.short} Credit Card`}
                      className="bg-background border-border text-xs h-9"
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* SAVINGS ACCOUNT FLOW */
              <div className="space-y-3.5">
                <div className="rounded-xl border border-border bg-background/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={cn(
                          'flex h-8 w-8 items-center justify-center rounded-lg text-2xs font-bold tracking-wider',
                          selectedBank.badgeBg,
                          selectedBank.badgeText
                        )}
                      >
                        {selectedBank.short}
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-foreground">{selectedBank.name}</div>
                        <div className="text-2xs text-muted-foreground">Savings Account Number</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null)
                        setNumberMode(numberMode === 'split' ? 'full' : 'split')
                      }}
                      className="text-2xs text-primary hover:underline font-medium cursor-pointer"
                    >
                      {numberMode === 'split' ? 'Enter full number' : 'First & last 4 only'}
                    </button>
                  </div>

                  {numberMode === 'split' ? (
                    <div className="flex items-center justify-center gap-3 pt-1">
                      <div className="flex-1 space-y-1">
                        <Label htmlFor="savings-first4" className="text-2xs text-muted-foreground">
                          First 4 digits
                        </Label>
                        <Input
                          id="savings-first4"
                          inputMode="numeric"
                          maxLength={24}
                          value={first4}
                          onChange={(e) => {
                            const digits = onlyDigits(e.target.value)
                            if (digits.length > 4) {
                              setNumberMode('full')
                              setFullNumber(digits.slice(0, 24))
                            } else {
                              setFirst4(digits)
                            }
                          }}
                          placeholder="0042"
                          className="bg-card border-border font-mono text-center text-sm tracking-widest h-10"
                        />
                      </div>
                      <span className="pt-5 text-muted-foreground font-mono text-sm select-none">
                        •••• ••••
                      </span>
                      <div className="flex-1 space-y-1">
                        <Label htmlFor="savings-last4" className="text-2xs text-muted-foreground">
                          Last 4 digits
                        </Label>
                        <Input
                          id="savings-last4"
                          inputMode="numeric"
                          maxLength={4}
                          value={last4}
                          onChange={(e) => setLast4(onlyDigits(e.target.value).slice(0, 4))}
                          placeholder="9184"
                          className="bg-card border-border font-mono text-center text-sm tracking-widest h-10"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      <Label htmlFor="savings-full" className="text-2xs text-muted-foreground">
                        Full Account Number (stored encrypted)
                      </Label>
                      <Input
                        id="savings-full"
                        inputMode="numeric"
                        maxLength={28}
                        value={fullNumber}
                        onChange={(e) => setFullNumber(onlyDigits(e.target.value).slice(0, 24))}
                        placeholder="Enter your full savings account number"
                        className="bg-card border-border font-mono text-sm tracking-wider h-10"
                      />
                      {fullNumber.length >= 8 && (
                        <p className="text-2xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Lock className="h-3 w-3" />
                          Will match statements as {effectiveFirst4} •••• {effectiveLast4}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="savings-nickname" className="text-xs">
                    Account Nickname <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>
                  <Input
                    id="savings-nickname"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder={`e.g. ${selectedBank.short} Salary Account`}
                    className="bg-background border-border text-xs h-9"
                  />
                </div>
              </div>
            )}

            {/* Statement Password (Same Page for both Savings & Credit Card) */}
            <div className="space-y-1.5 pt-1 border-t border-border">
              <Label htmlFor="statement-password" className="text-xs flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                Account Statement Password
                <span className="text-muted-foreground font-normal">(optional)</span>
              </Label>
              <div className="relative">
                <Input
                  id="statement-password"
                  type={showPassword ? 'text' : 'password'}
                  value={pdfPassword}
                  onChange={(e) => setPdfPassword(e.target.value)}
                  placeholder="Enter PDF statement password if protected"
                  className="bg-background border-border text-xs h-9 pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="text-2xs text-muted-foreground">
                Encrypted and used only to unlock password-protected bank statements.
              </p>
            </div>

            <AccountHolderPicker people={people} value={ownerId} onChange={setHolder} />

            {errorMsg && <p className="text-xs text-rose-700 dark:text-rose-400 font-medium">{errorMsg}</p>}

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setErrorMsg(null)
                  setStep('bank')
                }}
              >
                <ArrowLeft className="h-4 w-4 mr-1.5" /> Back
              </Button>
              <Button
                type="button"
                onClick={handleDetailsNext}
                className="bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                Next <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {/* ── STEP 4: Review Page ── */}
        {step === 'review' && selectedBank && (
          <div className="p-6 pt-3 space-y-5 animate-in fade-in-0 slide-in-from-right-2 duration-200">
            <DialogHeader className="space-y-1">
              <DialogTitle>Review your account</DialogTitle>
              <DialogDescription className="text-muted-foreground text-sm">
                Confirm your details before adding this account.
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-xl border border-border bg-background/70 divide-y divide-border overflow-hidden">
              <div className="p-4 flex items-center gap-3 bg-muted/30">
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-2xs font-bold tracking-wider',
                    selectedBank.badgeBg,
                    selectedBank.badgeText
                  )}
                >
                  {selectedBank.short}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-foreground truncate">
                    {accountName.trim() ||
                      (accountType === 'credit_card'
                        ? `${selectedBank.short} Credit Card`
                        : `${selectedBank.short} Savings Account`)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {selectedBank.name} ·{' '}
                    {accountType === 'credit_card' ? 'Credit Card' : 'Savings Account'}
                  </div>
                </div>
              </div>

              <div className="p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Account Number</span>
                  <span className="font-mono font-medium text-foreground">
                    {effectiveFirst4 || effectiveLast4
                      ? `${effectiveFirst4 || '••••'} •••• ${effectiveLast4 || '••••'}`
                      : 'Not provided'}
                  </span>
                </div>

                {numberMode === 'full' && fullNumber.length >= 8 && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Full Number</span>
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <Lock className="h-3 w-3" /> Stored encrypted
                    </span>
                  </div>
                )}

                {accountType === 'credit_card' && cardKind.trim() && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Card Variant</span>
                    <span className="font-medium text-foreground">{cardKind.trim()}</span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Statement Password</span>
                  <span className="font-medium text-foreground">
                    {pdfPassword.trim() ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <Lock className="h-3 w-3" /> Saved &amp; encrypted
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Not set</span>
                    )}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStep('details')}
                disabled={isSubmitting}
              >
                <ArrowLeft className="h-4 w-4 mr-1.5" /> Back
              </Button>
              <Button
                type="button"
                onClick={handleDone}
                disabled={isSubmitting}
                className="bg-primary hover:bg-primary/90 text-primary-foreground min-w-[100px]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="animate-spin h-4 w-4 mr-2" />
                    Adding...
                  </>
                ) : (
                  'Done'
                )}
              </Button>
            </div>
          </div>
        )}

        {/* ── STEP 5: Neat Added Animation ── */}
        {step === 'success' && (
          <div className="px-6 py-12 flex flex-col items-center justify-center text-center space-y-4 animate-in fade-in-0 zoom-in-95 duration-300">
            <div className="relative flex items-center justify-center">
              <span className="absolute h-20 w-20 rounded-full bg-emerald-500/20 animate-ping" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30 animate-in zoom-in-50 duration-300">
                <Check className="h-8 w-8 stroke-[2.75]" />
              </div>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-foreground">Account Added!</h3>
              <p className="text-xs text-muted-foreground max-w-[260px]">
                {accountName.trim() ||
                  (selectedBank
                    ? `${selectedBank.short} ${
                        accountType === 'credit_card' ? 'Credit Card' : 'Savings Account'
                      }`
                    : 'Your account')}{' '}
                is now connected.
              </p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
