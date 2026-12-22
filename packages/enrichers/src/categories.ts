import type { EnrichmentCategoryDef } from './types.js'

/**
 * The kinds of vendor the app can add order details for. Each one becomes a menu
 * under Settings → Connectors, listing its providers. To add a kind, add an entry
 * here and point a provider's `category` at its id. No UI change is needed.
 */
export const ENRICHMENT_CATEGORIES: readonly EnrichmentCategoryDef[] = [
  {
    id: 'food',
    label: 'Food Delivery Orders',
    description:
      'Add the restaurant, items and bill to transactions paid to these apps. Order emails are read from your connected email.',
    icon: 'utensils-crossed',
  },
  {
    id: 'groceries',
    label: 'Grocery & Quick Commerce',
    description:
      'Add the items and bill to transactions paid to these apps. Orders are fetched through your own browser, from the app’s website.',
    icon: 'shopping-basket',
  },
]
