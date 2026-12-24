'use client'

import { DynamicIcon, type IconName } from 'lucide-react/dynamic'

/** The email connector, always first. The others come from the server, one per category. */
export const GMAIL_SECTION = { id: 'gmail', label: 'Email', icon: 'mail' } as const

/** Holdings sources (a CAS, later brokers) that keep Net Worth up to date. Listed after Email. */
export const INVESTMENTS_SECTION = { id: 'investments', label: 'Investments', icon: 'trending-up' } as const

/**
 * A lucide icon by name, so a category declared on the server needs no web change.
 * An unknown name shows a plug instead of nothing.
 */
export function ConnectorIcon({ name, size = 14, className }: { name: string; size?: number; className?: string }) {
  return (
    <DynamicIcon
      name={name as IconName}
      size={size}
      className={className}
      fallback={() => <span style={{ width: size, height: size }} className={className} />}
    />
  )
}
