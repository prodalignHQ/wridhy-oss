'use client'

import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { shiftMonth } from '@/lib/month'
import { cn } from '@/lib/utils'

interface MonthStepperProps {
  /** `yyyy-MM` */
  value: string
  onChange: (month: string) => void
  className?: string
}

const arrowClass =
  'p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer'

export function MonthStepper({ value, onChange, className }: MonthStepperProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-1 bg-card border border-border p-0.5 rounded-lg shadow-sm text-xs',
        className
      )}
    >
      <button
        type="button"
        onClick={() => onChange(shiftMonth(value, -1))}
        className={arrowClass}
        aria-label="Previous month"
      >
        <ChevronLeft size={15} />
      </button>

      <label className="flex items-center gap-2 self-stretch px-2 rounded-md hover:bg-muted cursor-pointer focus-within:ring-1 focus-within:ring-primary/50">
        <Calendar size={14} className="text-muted-foreground shrink-0" />
        {/* The native picker icon is hidden, so a click anywhere on the field opens the picker */}
        <input
          type="month"
          value={value}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker()
            } catch {
              // Without picker support the month can still be typed
            }
          }}
          aria-label="Month"
          className="bg-transparent text-foreground font-medium outline-none cursor-pointer text-xs [&::-webkit-calendar-picker-indicator]:hidden"
        />
      </label>

      <button
        type="button"
        onClick={() => onChange(shiftMonth(value, 1))}
        className={arrowClass}
        aria-label="Next month"
      >
        <ChevronRight size={15} />
      </button>
    </div>
  )
}
