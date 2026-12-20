import { Mail, UtensilsCrossed, type LucideIcon } from 'lucide-react'

export interface ConnectorCategory {
  label: string
  /** What turning a vendor on in this category does */
  description: string
  icon: LucideIcon
}

/**
 * Sub-menus of Connectors. A vendor's `category` (set by its provider in
 * `@wridhy/enrichers`) picks its menu, so a new category such as groceries only
 * needs an entry here, and its vendors appear under it on their own.
 */
export const CONNECTOR_CATEGORIES: Record<string, ConnectorCategory> = {
  food: {
    label: 'Food Delivery Orders',
    description:
      'Add the restaurant, items and bill to transactions paid to these apps. Order emails are read from your connected email.',
    icon: UtensilsCrossed,
  },
}

export const GMAIL_SECTION = { id: 'gmail', label: 'Email', icon: Mail } as const

/** A category the app has no entry for yet still gets a menu, named after its id. */
export function connectorCategory(id: string): ConnectorCategory {
  return (
    CONNECTOR_CATEGORIES[id] ?? {
      label: id.charAt(0).toUpperCase() + id.slice(1),
      description: 'Add order details to transactions paid to these vendors.',
      icon: Mail,
    }
  )
}
