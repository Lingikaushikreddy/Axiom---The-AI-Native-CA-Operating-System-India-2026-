/**
 * @module @axiom/gst-reconciler/types
 * Type definitions for GST reconciliation.
 * Covers purchase invoices, GSTR-2B entries, match results,
 * vendor risk scoring, and reconciliation reports.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Invoice Types
// ---------------------------------------------------------------------------

/** GST invoice from the buyer's purchase register */
export interface Invoice {
  /** Internal invoice ID in the buyer's system */
  readonly invoiceId: string;
  /** Supplier's GSTIN */
  readonly supplierGSTIN: string;
  /** Supplier's legal name */
  readonly supplierName: string;
  /** Invoice number as on the supplier's document */
  readonly invoiceNumber: string;
  /** Invoice date (ISO 8601) */
  readonly invoiceDate: string;
  /** Taxable value (excluding tax) in INR */
  readonly taxableValue: number;
  /** CGST amount */
  readonly cgstAmount: number;
  /** SGST amount */
  readonly sgstAmount: number;
  /** IGST amount */
  readonly igstAmount: number;
  /** Cess amount */
  readonly cessAmount: number;
  /** Total invoice value (taxable + all taxes) */
  readonly totalValue: number;
  /** Place of supply (state code) */
  readonly placeOfSupply: string;
  /** Whether it's a reverse charge invoice */
  readonly reverseCharge: boolean;
  /** Invoice type */
  readonly invoiceType: 'REGULAR' | 'SEZ' | 'DEEMED_EXPORT' | 'DEBIT_NOTE' | 'CREDIT_NOTE';
  /** HSN/SAC code */
  readonly hsnCode: string;
  /** Filing period (MMYYYY) */
  readonly filingPeriod: string;
}

/** GSTR-2B entry from the GST portal (auto-populated ITC statement) */
export interface GSTR2BEntry {
  /** GSTR-2B reference ID */
  readonly referenceId: string;
  /** Supplier's GSTIN */
  readonly supplierGSTIN: string;
  /** Supplier's legal/trade name */
  readonly supplierName: string;
  /** Invoice number as reported by the supplier */
  readonly invoiceNumber: string;
  /** Invoice date (ISO 8601) */
  readonly invoiceDate: string;
  /** Taxable value */
  readonly taxableValue: number;
  /** CGST amount */
  readonly cgstAmount: number;
  /** SGST amount */
  readonly sgstAmount: number;
  /** IGST amount */
  readonly igstAmount: number;
  /** Cess amount */
  readonly cessAmount: number;
  /** Total value */
  readonly totalValue: number;
  /** Place of supply */
  readonly placeOfSupply: string;
  /** Whether reverse charge applies */
  readonly reverseCharge: boolean;
  /** ITC availability status per GSTR-2B */
  readonly itcAvailability: 'AVAILABLE' | 'NOT_AVAILABLE' | 'REVERSAL_REQUIRED';
  /** Reason for non-availability, if applicable */
  readonly itcNotAvailableReason: string | null;
  /** Filing period (MMYYYY) */
  readonly filingPeriod: string;
  /** Whether the supplier has filed GSTR-1 for this period */
  readonly supplierFilingStatus: 'FILED' | 'NOT_FILED' | 'LATE_FILED';
}

// ---------------------------------------------------------------------------
// Match Result Types
// ---------------------------------------------------------------------------

/** Match category after reconciliation */
export type MatchCategory =
  | 'EXACT_MATCH'
  | 'FUZZY_MATCH'
  | 'AMOUNT_MISMATCH'
  | 'DATE_MISMATCH'
  | 'INVOICE_NUMBER_MISMATCH'
  | 'ONLY_IN_BOOKS'        // Present in purchase register but not in GSTR-2B
  | 'ONLY_IN_GSTR2B'       // Present in GSTR-2B but not in purchase register
  | 'DUPLICATE_SUSPECT';

/** Result of matching a single invoice */
export interface MatchResult {
  /** Unique match result ID */
  readonly matchId: string;
  /** Match category */
  readonly category: MatchCategory;
  /** Confidence score (0-100) */
  readonly confidence: number;
  /** The purchase register invoice, if found */
  readonly invoice: Invoice | null;
  /** The GSTR-2B entry, if found */
  readonly gstr2bEntry: GSTR2BEntry | null;
  /** Discrepancies found */
  readonly discrepancies: readonly MatchDiscrepancy[];
  /** ITC impact of this match */
  readonly itcImpact: ITCImpact;
  /** Recommended action */
  readonly action: MatchAction;
}

/** A specific discrepancy between invoice and GSTR-2B entry */
export interface MatchDiscrepancy {
  /** Field name where discrepancy exists */
  readonly field: string;
  /** Value in the purchase register */
  readonly bookValue: string | number;
  /** Value in GSTR-2B */
  readonly gstr2bValue: string | number;
  /** Deviation amount or description */
  readonly deviation: string;
  /** Whether this discrepancy is within tolerance */
  readonly withinTolerance: boolean;
}

/** ITC impact calculation */
export interface ITCImpact {
  /** CGST ITC eligible */
  readonly cgstEligible: number;
  /** SGST ITC eligible */
  readonly sgstEligible: number;
  /** IGST ITC eligible */
  readonly igstEligible: number;
  /** Cess ITC eligible */
  readonly cessEligible: number;
  /** Total ITC eligible */
  readonly totalEligible: number;
  /** ITC at risk (may not be claimable) */
  readonly atRisk: number;
  /** Reason for ITC risk */
  readonly riskReason: string | null;
}

/** Recommended action for a match result */
export interface MatchAction {
  /** Action type */
  readonly type: 'CLAIM_ITC' | 'HOLD_ITC' | 'REVERSE_ITC' | 'FOLLOW_UP_VENDOR' | 'VERIFY_INVOICE' | 'NO_ACTION';
  /** Priority: 1 (highest) to 5 (lowest) */
  readonly priority: 1 | 2 | 3 | 4 | 5;
  /** Description of the recommended action */
  readonly description: string;
  /** Deadline for the action, if applicable */
  readonly deadline: string | null;
}

// ---------------------------------------------------------------------------
// Vendor Risk Types
// ---------------------------------------------------------------------------

/** Risk level classification */
export type RiskLevel = 'GREEN' | 'AMBER' | 'RED';

/** Vendor risk assessment */
export interface VendorRisk {
  /** Vendor's GSTIN */
  readonly gstin: string;
  /** Vendor's name */
  readonly vendorName: string;
  /** Overall risk level */
  readonly riskLevel: RiskLevel;
  /** Overall risk score (0-100, lower = less risky) */
  readonly riskScore: number;
  /** Filing compliance rate (% of months filed on time) */
  readonly filingComplianceRate: number;
  /** Average filing delay in days (0 = on time) */
  readonly averageFilingDelayDays: number;
  /** GSTIN verification status */
  readonly gstinStatus: 'ACTIVE' | 'SUSPENDED' | 'CANCELLED' | 'UNVERIFIED';
  /** Return filing status for last 12 months */
  readonly filingHistory: readonly MonthlyFilingStatus[];
  /** Total transaction value with this vendor in the period */
  readonly totalTransactionValue: number;
  /** ITC at risk from this vendor */
  readonly itcAtRisk: number;
  /** Risk factors contributing to the score */
  readonly riskFactors: readonly RiskFactor[];
  /** Assessment timestamp */
  readonly assessedAt: string;
}

/** Monthly filing status for a vendor */
export interface MonthlyFilingStatus {
  /** Filing period (MMYYYY) */
  readonly period: string;
  /** Whether GSTR-1 was filed */
  readonly gstr1Filed: boolean;
  /** Whether GSTR-3B was filed */
  readonly gstr3bFiled: boolean;
  /** Days delayed from due date (0 = on time) */
  readonly daysDelayed: number;
}

/** Individual risk factor */
export interface RiskFactor {
  /** Factor name */
  readonly factor: string;
  /** Impact on risk score */
  readonly impact: number;
  /** Description */
  readonly description: string;
}

// ---------------------------------------------------------------------------
// Reconciliation Report Types
// ---------------------------------------------------------------------------

/** Complete reconciliation report */
export interface ReconciliationReport {
  /** Report ID */
  readonly reportId: string;
  /** Filing period */
  readonly filingPeriod: string;
  /** Buyer's GSTIN */
  readonly buyerGSTIN: string;
  /** Report generation timestamp */
  readonly generatedAt: string;
  /** Summary statistics */
  readonly summary: ReconciliationSummary;
  /** Matched invoices */
  readonly matched: readonly MatchResult[];
  /** Unmatched from books (only in purchase register) */
  readonly unmatchedBooks: readonly MatchResult[];
  /** Unmatched from GSTR-2B (only in GSTR-2B) */
  readonly unmatchedGSTR2B: readonly MatchResult[];
  /** Partially matched (fuzzy matches with discrepancies) */
  readonly partiallyMatched: readonly MatchResult[];
  /** ITC summary */
  readonly itcSummary: ITCSummary;
  /** Action items sorted by priority */
  readonly actionItems: readonly ActionItem[];
  /** Vendor risk overview */
  readonly vendorRiskOverview: readonly VendorRisk[];
}

/** Summary statistics for the reconciliation */
export interface ReconciliationSummary {
  /** Total invoices in purchase register */
  readonly totalBookInvoices: number;
  /** Total entries in GSTR-2B */
  readonly totalGSTR2BEntries: number;
  /** Exact matches */
  readonly exactMatches: number;
  /** Fuzzy matches */
  readonly fuzzyMatches: number;
  /** Only in books (not in GSTR-2B) */
  readonly onlyInBooks: number;
  /** Only in GSTR-2B (not in books) */
  readonly onlyInGSTR2B: number;
  /** Match rate percentage */
  readonly matchRate: number;
  /** Total value matched */
  readonly totalValueMatched: number;
  /** Total value unmatched */
  readonly totalValueUnmatched: number;
}

/** ITC (Input Tax Credit) summary */
export interface ITCSummary {
  /** Total ITC as per books */
  readonly totalITCAsPerBooks: number;
  /** Total ITC as per GSTR-2B */
  readonly totalITCAsPerGSTR2B: number;
  /** ITC claimable (confirmed matches) */
  readonly itcClaimable: number;
  /** ITC on hold (pending verification) */
  readonly itcOnHold: number;
  /** ITC to be reversed */
  readonly itcToReverse: number;
  /** Net ITC variance (books vs GSTR-2B) */
  readonly netVariance: number;
  /** Breakdown by tax component */
  readonly componentBreakdown: {
    readonly cgst: { books: number; gstr2b: number; variance: number };
    readonly sgst: { books: number; gstr2b: number; variance: number };
    readonly igst: { books: number; gstr2b: number; variance: number };
    readonly cess: { books: number; gstr2b: number; variance: number };
  };
}

/** Action item from reconciliation */
export interface ActionItem {
  /** Action item ID */
  readonly id: string;
  /** Priority: 1 (highest) to 5 (lowest) */
  readonly priority: 1 | 2 | 3 | 4 | 5;
  /** Action type */
  readonly type: string;
  /** Description */
  readonly description: string;
  /** Affected vendor GSTIN */
  readonly vendorGSTIN: string;
  /** ITC amount at stake */
  readonly itcAtStake: number;
  /** Deadline for action */
  readonly deadline: string | null;
  /** Status */
  readonly status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}
