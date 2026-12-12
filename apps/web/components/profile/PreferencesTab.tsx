'use client'

import { Monitor, Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme, type ThemePreference } from '@/components/theme/ThemeProvider'

const appearanceOptions: Array<{
  value: ThemePreference
  label: string
  description: string
  icon: React.ElementType
}> = [
  {
    value: 'auto',
    label: 'Auto',
    description: 'Match your system appearance',
    icon: Monitor,
  },
  {
    value: 'light',
    label: 'Light',
    description: 'Always use light mode',
    icon: Sun,
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Always use dark mode',
    icon: Moon,
  },
]

export function PreferencesTab() {
  const { theme, resolvedTheme, mounted, setTheme } = useTheme()

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Preferences</h2>
        <p className="text-sm text-muted-foreground">
          Customize how MoMoney looks on your device.
        </p>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-foreground">Appearance</h3>
            <p className="text-xs text-muted-foreground">
              {mounted && theme === 'auto'
                ? `Following system preference (currently ${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
                : 'Choose between light, dark, or automatic system theme'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Appearance">
          {appearanceOptions.map((option) => {
            const Icon = option.icon
            const selected = mounted ? theme === option.value : option.value === 'auto'

            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setTheme(option.value)}
                className={cn(
                  'flex flex-col items-start gap-2 rounded-lg border p-3 text-left transition-colors cursor-pointer',
                  selected
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <Icon
                    className={cn(
                      'h-4 w-4',
                      selected ? 'text-primary' : 'text-muted-foreground'
                    )}
                  />
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      selected ? 'bg-primary' : 'bg-transparent'
                    )}
                  />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">{option.label}</p>
                  <p className="text-xs text-muted-foreground">{option.description}</p>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
