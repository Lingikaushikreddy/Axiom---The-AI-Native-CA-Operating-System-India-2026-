/**
 * @axiom/tally-connector
 *
 * Tally Prime XML-over-HTTP connector for Axiom Platform.
 * Bridges Tally data (ledgers, vouchers, GST, outstandings) into Axiom
 * via Tally's built-in HTTP endpoint at localhost:9000.
 *
 * Strategy: "Tally + Axiom" — complement, not replace.
 * Tally remains the source of truth for bookkeeping.
 * Axiom adds AI-powered compliance, GST reconciliation, and advisory.
 */

export { TallyConnector } from './connector.js';
export { buildTallyXmlRequest, buildTallyPingRequest } from './xml-builder.js';
export {
  parseCompanyInfo,
  parseLedgers,
  parseVouchers,
  parseStockItems,
  parseOutstandings,
  parseGSTSummary,
  parseTrialBalance,
  parseTallyError,
} from './data-parser.js';
export type {
  TallyConnectionConfig,
  TallyRequestType,
  TallyCompanyInfo,
  TallyLedger,
  TallyVoucher,
  TallyLedgerEntry,
  TallyStockItem,
  TallyOutstanding,
  TallyGSTSummary,
  TallyTrialBalanceEntry,
  TallySyncResult,
  TallySyncStatus,
} from './types.js';
export { DEFAULT_TALLY_CONFIG, tallyConnectionSchema, tallySyncRequestSchema } from './types.js';
