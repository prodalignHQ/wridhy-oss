'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export interface Person {
  id: string
  name: string
  isCurrentUser?: boolean
}

/** The people in the household, with the logged-in one first */
export function useHouseholdPeople() {
  const [people, setPeople] = useState<Person[]>([])
  useEffect(() => {
    apiClient
      .fetch<Person[]>('/v1/owners')
      .then((list) => setPeople([...list].sort((a, b) => Number(b.isCurrentUser) - Number(a.isCurrentUser))))
      .catch(console.error)
  }, [])
  return people
}

/** `value` is a person's id, or null for a joint account. Hidden while there is only one person. */
export function AccountHolderPicker({
  people,
  value,
  onChange,
}: {
  people: Person[]
  value: string | null
  onChange: (value: string | null) => void
}) {
  if (people.length < 2) return null

  const options = [
    ...people.map((p) => ({ id: p.id as string | null, label: p.isCurrentUser ? `${p.name} (You)` : p.name })),
    { id: null, label: 'Joint' },
  ]

  return (
    <div className="space-y-1.5">
      <Label>Whose account is this?</Label>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Account holder">
        {options.map((option) => (
          <button
            key={option.id ?? 'joint'}
            type="button"
            role="radio"
            aria-checked={value === option.id}
            onClick={() => onChange(option.id)}
            className={cn(
              'h-8 rounded-full border px-3 text-xs transition-colors cursor-pointer',
              value === option.id
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-muted/60 text-muted-foreground border-border hover:text-foreground'
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}
