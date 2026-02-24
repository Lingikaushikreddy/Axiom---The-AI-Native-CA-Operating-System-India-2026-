/**
 * @module @axiom/gst-reconciler
 * GST invoice reconciliation engine for the Axiom platform.
 * Provides invoice matching, vendor risk scoring, and reconciliation reporting.
 *
 * @example
 * ```ts
 * import {
 *   InvoiceMatcher,
 *   VendorRiskScorer,
 *   ReconciliationReportGenerator,
 * } from '@axiom/gst-reconciler';
 *
 * const matcher = new InvoiceMatcher();
 * const results = matcher.reconcile(invoices, gstr2bEntries);
 * ```
 */

// Matcher
export { InvoiceMatcher } from './matcher';
export type { MatchingConfig } from './matcher';

// Risk Scorer
export { VendorRiskScorer } from './risk-scorer';
export type { RiskScoringConfig } from './risk-scorer';

// Report Generator
export { ReconciliationReportGenerator } from './reconciliation-report';

// Types
export type {
  Invoice,
  GSTR2BEntry,
  MatchCategory,
  MatchResult,
  MatchDiscrepancy,
  ITCImpact,
  MatchAction,
  RiskLevel,
  VendorRisk,
  MonthlyFilingStatus,
  RiskFactor,
  ReconciliationReport,
  ReconciliationSummary,
  ITCSummary,
  ActionItem,
} from './types';
