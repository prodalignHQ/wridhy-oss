export type {
  EmailAttachment,
  RawEmail,
  RawApiRecord,
  GmailSource,
  ApiSource,
  ApiFetchContext,
  CredentialField,
  EnrichmentSource,
  EnrichmentCategoryDef,
  OrderDetail,
  MatchOptions,
  OrderItem,
  OrderCharge,
  OrderPayment,
  ParsedOrder,
  EnrichmentProvider,
  EmailEnrichmentProvider,
  ApiEnrichmentProvider,
} from './types.js'
export { CredentialsRejectedError, isEmailProvider, isApiProvider } from './types.js'
export type { EnrichmentProviderInfo, EnrichmentSourceInfo } from './registry.js'
export {
  getEnrichmentProvider,
  listEnrichmentProviders,
  resolveEnrichmentProviders,
  buildEnrichmentSearchQuery,
  providerForTransaction,
  listEnrichmentCategories,
} from './registry.js'
export { ENRICHMENT_CATEGORIES } from './categories.js'
export { matchOrders } from './matcher.js'
export type { MatchableTransaction, MatchResult, OrderMatch } from './matcher.js'
export { swiggyProvider } from './providers/swiggy.provider.js'
export { zomatoProvider, parseZomatoInvoiceItems } from './providers/zomato.provider.js'
export { htmlToLines, parseMoney, decodeEntities } from './html.js'
export { pdfToText } from './pdf.js'
