export type {
  EmailAttachment,
  RawEmail,
  EnrichmentCategory,
  OrderItem,
  OrderCharge,
  OrderPayment,
  ParsedOrder,
  EnrichmentProvider,
} from './types.js'
export {
  getEnrichmentProvider,
  listEnrichmentProviders,
  resolveEnrichmentProviders,
  buildEnrichmentSearchQuery,
  providerForTransaction,
} from './registry.js'
export { matchOrders } from './matcher.js'
export type { MatchableTransaction, MatchOptions, MatchResult, OrderMatch } from './matcher.js'
export { swiggyProvider } from './providers/swiggy.provider.js'
export { zomatoProvider, parseZomatoInvoiceItems } from './providers/zomato.provider.js'
export { htmlToLines, parseMoney } from './html.js'
