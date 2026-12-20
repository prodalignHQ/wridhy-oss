/** The order details a transaction row shows. Shared by every endpoint that lists transactions. */
export const enrichmentColumns = {
  id: true,
  provider: true,
  category: true,
  externalOrderId: true,
  vendorName: true,
  vendorAddress: true,
  orderedAt: true,
  totalAmount: true,
  currency: true,
  paymentMethod: true,
  items: true,
  charges: true,
  details: true,
  matchConfidence: true,
} as const
