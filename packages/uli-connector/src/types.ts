/**
 * @module @axiom/uli-connector/types
 * Type definitions for the Unified Lending Interface integration.
 * Covers loan applications, lender responses, and financial data packages.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Loan Application Types
// ---------------------------------------------------------------------------

/** Loan product type */
export type LoanProductType =
  | 'TERM_LOAN'
  | 'WORKING_CAPITAL'
  | 'OVERDRAFT'
  | 'INVOICE_FINANCING'
  | 'MSME_LOAN'
  | 'PERSONAL_LOAN'
  | 'HOME_LOAN'
  | 'VEHICLE_LOAN'
  | 'EDUCATION_LOAN';

/** Loan application status */
export type LoanApplicationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFO_REQUIRED'
  | 'APPROVED'
  | 'CONDITIONALLY_APPROVED'
  | 'REJECTED'
  | 'DISBURSED'
  | 'CANCELLED';

/** Borrower type */
export type BorrowerType = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'PARTNERSHIP' | 'LLP' | 'COMPANY';

/** A loan application submitted through the ULI */
export interface LoanApplication {
  /** Unique application ID */
  readonly applicationId: string;
  /** Application status */
  readonly status: LoanApplicationStatus;
  /** Loan product type */
  readonly productType: LoanProductType;
  /** Requested loan amount in INR */
  readonly requestedAmount: number;
  /** Requested tenure in months */
  readonly requestedTenureMonths: number;
  /** Purpose of the loan */
  readonly loanPurpose: string;
  /** Borrower details */
  readonly borrower: BorrowerProfile;
  /** Financial data package ID (from data packager) */
  readonly financialPackageId: string;
  /** Consent ID authorizing data sharing with lenders */
  readonly consentId: string;
  /** Lender IDs to submit to (empty = broadcast to all eligible) */
  readonly targetLenderIds: readonly string[];
  /** Lender responses received */
  readonly lenderResponses: readonly LenderResponse[];
  /** Application submission timestamp */
  readonly submittedAt: string | null;
  /** Last updated timestamp */
  readonly updatedAt: string;
  /** Creation timestamp */
  readonly createdAt: string;
}

/** Borrower profile */
export interface BorrowerProfile {
  /** Borrower type */
  readonly type: BorrowerType;
  /** Legal name */
  readonly name: string;
  /** PAN */
  readonly pan: string;
  /** GSTIN (for businesses) */
  readonly gstin: string | null;
  /** Udyam registration number (for MSMEs) */
  readonly udyamNumber: string | null;
  /** CIN (for companies) */
  readonly cin: string | null;
  /** Contact email */
  readonly email: string;
  /** Contact phone */
  readonly phone: string;
  /** Business vintage in months */
  readonly businessVintageMonths: number;
  /** Annual turnover in INR */
  readonly annualTurnover: number;
  /** Industry classification (NIC code) */
  readonly industryCode: string;
}

// ---------------------------------------------------------------------------
// Lender Response Types
// ---------------------------------------------------------------------------

/** Response from a lender on a loan application */
export interface LenderResponse {
  /** Lender ID */
  readonly lenderId: string;
  /** Lender name */
  readonly lenderName: string;
  /** Response status */
  readonly status: 'PENDING' | 'INTERESTED' | 'OFFER_MADE' | 'DECLINED' | 'EXPIRED';
  /** Loan offer details (if status is OFFER_MADE) */
  readonly offer: LoanOffer | null;
  /** Reason for decline (if status is DECLINED) */
  readonly declineReason: string | null;
  /** Additional information requested (if any) */
  readonly additionalInfoRequired: readonly string[];
  /** Response timestamp */
  readonly respondedAt: string | null;
  /** Offer expiry timestamp */
  readonly offerExpiresAt: string | null;
}

/** Loan offer from a lender */
export interface LoanOffer {
  /** Offered loan amount */
  readonly offeredAmount: number;
  /** Interest rate (annual percentage) */
  readonly interestRatePercent: number;
  /** Interest type */
  readonly interestType: 'FIXED' | 'FLOATING' | 'HYBRID';
  /** Tenure in months */
  readonly tenureMonths: number;
  /** Processing fee percentage */
  readonly processingFeePercent: number;
  /** EMI amount */
  readonly emiAmount: number;
  /** Total repayment amount */
  readonly totalRepayment: number;
  /** Collateral required */
  readonly collateralRequired: boolean;
  /** Collateral description, if required */
  readonly collateralDescription: string | null;
  /** Conditions/covenants */
  readonly conditions: readonly string[];
}

// ---------------------------------------------------------------------------
// Financial Data Package Types
// ---------------------------------------------------------------------------

/** Financial data package for lender consumption */
export interface FinancialPackage {
  /** Unique package ID */
  readonly packageId: string;
  /** Borrower identifier (anonymized if needed) */
  readonly borrowerRef: string;
  /** Package creation timestamp */
  readonly createdAt: string;
  /** Consent ID authorizing this package */
  readonly consentId: string;
  /** AA session ID (if data came from Account Aggregator) */
  readonly aaSessionId: string | null;
  /** GST filing summary */
  readonly gstSummary: GSTFilingSummary | null;
  /** Bank statement analysis */
  readonly bankAnalysis: BankStatementAnalysis | null;
  /** ITR summary */
  readonly itrSummary: ITRSummary | null;
  /** Derived financial metrics */
  readonly metrics: FinancialMetrics;
  /** Data freshness indicator */
  readonly dataFreshness: {
    readonly oldestDataDate: string;
    readonly newestDataDate: string;
    readonly freshnessScore: number; // 0-100
  };
  /** PII anonymization status */
  readonly anonymizationStatus: {
    readonly isAnonymized: boolean;
    readonly fieldsAnonymized: readonly string[];
    readonly anonymizationMethod: string;
  };
}

/** GST filing summary for lender assessment */
export interface GSTFilingSummary {
  /** GSTIN (may be masked) */
  readonly gstin: string;
  /** Number of months of GST data */
  readonly periodMonths: number;
  /** Average monthly taxable turnover */
  readonly avgMonthlyTurnover: number;
  /** GST filing compliance rate (% of months filed on time) */
  readonly filingComplianceRate: number;
  /** Total tax paid in the period */
  readonly totalTaxPaid: number;
  /** Monthly turnover trend */
  readonly turnoverTrend: readonly { month: string; turnover: number }[];
  /** Any return filing gaps */
  readonly filingGaps: readonly string[];
}

/** Bank statement analysis for lender assessment */
export interface BankStatementAnalysis {
  /** Number of accounts analyzed */
  readonly accountCount: number;
  /** Analysis period in months */
  readonly periodMonths: number;
  /** Average monthly balance */
  readonly avgMonthlyBalance: number;
  /** Average monthly credits */
  readonly avgMonthlyCredits: number;
  /** Average monthly debits */
  readonly avgMonthlyDebits: number;
  /** Minimum balance observed */
  readonly minBalance: number;
  /** Maximum balance observed */
  readonly maxBalance: number;
  /** Number of cheque bounces / return transactions */
  readonly chequeBounces: number;
  /** Number of EMI debits detected */
  readonly existingEMICount: number;
  /** Total existing EMI obligations */
  readonly existingEMITotal: number;
  /** Cash flow stability score (0-100) */
  readonly cashFlowStabilityScore: number;
}

/** ITR summary for lender assessment */
export interface ITRSummary {
  /** Number of years of ITR data */
  readonly yearsAvailable: number;
  /** ITR data for each year */
  readonly yearlyData: readonly {
    readonly assessmentYear: string;
    readonly grossTotalIncome: number;
    readonly totalTaxPaid: number;
    readonly regime: 'old' | 'new';
  }[];
  /** Average annual income */
  readonly avgAnnualIncome: number;
  /** Income growth rate year-over-year */
  readonly incomeGrowthRate: number;
}

/** Derived financial metrics for quick lender assessment */
export interface FinancialMetrics {
  /** Debt Service Coverage Ratio */
  readonly dscr: number;
  /** Current ratio (current assets / current liabilities) */
  readonly currentRatio: number | null;
  /** Average bank balance to turnover ratio */
  readonly balanceToTurnoverRatio: number;
  /** GST turnover to ITR income consistency score (0-100) */
  readonly turnoverIncomeConsistency: number;
  /** Overall creditworthiness score (0-100) */
  readonly creditworthinessScore: number;
  /** Risk flags */
  readonly riskFlags: readonly string[];
}

// ---------------------------------------------------------------------------
// Input Schemas
// ---------------------------------------------------------------------------

export const CreateLoanApplicationSchema = z.object({
  productType: z.enum([
    'TERM_LOAN', 'WORKING_CAPITAL', 'OVERDRAFT', 'INVOICE_FINANCING',
    'MSME_LOAN', 'PERSONAL_LOAN', 'HOME_LOAN', 'VEHICLE_LOAN', 'EDUCATION_LOAN',
  ]),
  requestedAmount: z.number().positive(),
  requestedTenureMonths: z.number().int().positive().max(360),
  loanPurpose: z.string().min(10),
  borrowerType: z.enum(['INDIVIDUAL', 'PROPRIETORSHIP', 'PARTNERSHIP', 'LLP', 'COMPANY']),
  borrowerName: z.string().min(1),
  borrowerPAN: z.string().length(10),
  borrowerGSTIN: z.string().length(15).nullable().default(null),
  borrowerEmail: z.string().email(),
  borrowerPhone: z.string().min(10),
  annualTurnover: z.number().min(0),
  businessVintageMonths: z.number().int().min(0),
  industryCode: z.string().min(1),
  consentId: z.string().min(1),
  financialPackageId: z.string().min(1),
  targetLenderIds: z.array(z.string()).default([]),
});

export type CreateLoanApplicationInput = z.infer<typeof CreateLoanApplicationSchema>;
