/**
 * @module @axiom/tax-engine/types
 * TypeScript type definitions for all tax computation entities.
 * Covers the new Income Tax Act 2025, section mappings, tax years,
 * computation structures, and regulatory monitoring.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Tax Regime
// ---------------------------------------------------------------------------

/** Tax regime choice for a given tax year */
export type TaxRegime = 'old' | 'new';

// ---------------------------------------------------------------------------
// Section Mapping Types (1961 Act → 2025 Act)
// ---------------------------------------------------------------------------

/** Status of a section mapping from old Act to new Act */
export type SectionMappingStatus =
  | 'mapped'        // Direct equivalent exists in new Act
  | 'merged'        // Old section merged into a broader new section
  | 'split'         // Old section split across multiple new sections
  | 'deprecated'    // Section removed without replacement
  | 'unchanged'     // Section retained with same reference
  | 'renamed';      // Same content, new section number only

/** A single mapping entry from 1961 Act to 2025 Act */
export interface SectionMapping {
  /** Section reference in the 1961 Act (e.g., "80C", "10(10D)") */
  readonly oldSection: string;
  /** Title/description of the old section */
  readonly oldTitle: string;
  /** Corresponding section(s) in the 2025 Act */
  readonly newSections: readonly string[];
  /** Title/description in the new Act */
  readonly newTitle: string;
  /** Mapping status */
  readonly status: SectionMappingStatus;
  /** Notes about changes, conditions, or transitional provisions */
  readonly notes: string;
  /** Effective date of the new section */
  readonly effectiveFrom: string;
  /** Schedule/chapter in the new Act, if applicable */
  readonly newSchedule: string | null;
  /** Whether this section applies only in old regime */
  readonly oldRegimeOnly: boolean;
}

/** Result of a crosswalk lookup */
export interface CrosswalkResult {
  /** Whether a mapping was found */
  readonly found: boolean;
  /** The mapping entry, if found */
  readonly mapping: SectionMapping | null;
  /** Warnings about the mapping (e.g., partial match, conditions apply) */
  readonly warnings: readonly string[];
  /** Suggestions for related sections */
  readonly relatedSections: readonly string[];
}

// ---------------------------------------------------------------------------
// Tax Year Types
// ---------------------------------------------------------------------------

/** Representation of the unified Tax Year concept (replacing FY/AY duality) */
export interface TaxYear {
  /** Tax Year identifier (e.g., "TY 2025-26") */
  readonly label: string;
  /** The start year (e.g., 2025) */
  readonly startYear: number;
  /** Start date of the tax year (April 1) */
  readonly startDate: Date;
  /** End date of the tax year (March 31) */
  readonly endDate: Date;
  /** Equivalent Financial Year string (e.g., "2025-26") */
  readonly financialYear: string;
  /** Equivalent Assessment Year string (e.g., "2026-27") */
  readonly assessmentYear: string;
  /** Filing due date for non-audit cases */
  readonly filingDueDate: Date;
  /** Filing due date for audit cases */
  readonly auditFilingDueDate: Date;
}

/** Input for creating a tax year reference */
export const TaxYearInputSchema = z.object({
  /** The start year of the tax year (e.g., 2025 for TY 2025-26) */
  startYear: z.number().int().min(2020).max(2100),
});

export type TaxYearInput = z.infer<typeof TaxYearInputSchema>;

/** Period overlap detection result */
export interface PeriodOverlap {
  /** Whether the two periods overlap */
  readonly overlaps: boolean;
  /** Number of overlapping days */
  readonly overlapDays: number;
  /** Start of the overlapping period, if any */
  readonly overlapStart: Date | null;
  /** End of the overlapping period, if any */
  readonly overlapEnd: Date | null;
}

// ---------------------------------------------------------------------------
// Income Classification
// ---------------------------------------------------------------------------

/** Income head as per the Income Tax Act */
export type IncomeHead =
  | 'salary'
  | 'house_property'
  | 'business_profession'
  | 'capital_gains'
  | 'other_sources';

/** Sub-classification for capital gains */
export type CapitalGainType = 'short_term' | 'long_term';

/** Capital gain asset category for special tax rates */
export type CapitalGainAssetCategory =
  | 'listed_equity'
  | 'equity_mutual_fund'
  | 'unlisted_shares'
  | 'debt_mutual_fund'
  | 'immovable_property'
  | 'other';

/** A single income entry */
export interface IncomeEntry {
  /** Income head classification */
  readonly head: IncomeHead;
  /** Description of the income source */
  readonly description: string;
  /** Gross income amount in INR */
  readonly grossAmount: number;
  /** Allowable exemptions under this head */
  readonly exemptions: number;
  /** Net taxable amount (gross - exemptions) */
  readonly netAmount: number;
  /** New Act section reference for the exemption, if applicable */
  readonly exemptionSection: string | null;
  /** Capital gain specific details */
  readonly capitalGainDetails: CapitalGainDetails | null;
}

/** Capital gain specific details */
export interface CapitalGainDetails {
  /** Short-term or long-term */
  readonly gainType: CapitalGainType;
  /** Asset category for rate determination */
  readonly assetCategory: CapitalGainAssetCategory;
  /** Applicable special tax rate (e.g., 0.125 for 12.5% LTCG on listed equity) */
  readonly specialRate: number | null;
  /** Sale consideration */
  readonly saleConsideration: number;
  /** Cost of acquisition (indexed if applicable) */
  readonly costOfAcquisition: number;
  /** Whether indexation benefit was applied */
  readonly indexationApplied: boolean;
}

// ---------------------------------------------------------------------------
// Deductions
// ---------------------------------------------------------------------------

/** A deduction claim under the Income Tax Act */
export interface DeductionClaim {
  /** Section reference in the 2025 Act */
  readonly section: string;
  /** Description of the deduction */
  readonly description: string;
  /** Claimed amount */
  readonly claimedAmount: number;
  /** Maximum allowable amount under this section */
  readonly maxAllowable: number;
  /** Allowed amount (min of claimed and max allowable) */
  readonly allowedAmount: number;
  /** Whether this deduction is available under the new regime */
  readonly availableInNewRegime: boolean;
  /** Proof/document references required */
  readonly proofRequired: readonly string[];
}

// ---------------------------------------------------------------------------
// Tax Computation
// ---------------------------------------------------------------------------

/** Complete tax computation result */
export interface TaxComputation {
  /** The tax year this computation applies to */
  readonly taxYear: TaxYear;
  /** The regime used for computation */
  readonly regime: TaxRegime;
  /** Assessee PAN */
  readonly pan: string;
  /** Income entries by head */
  readonly incomeEntries: readonly IncomeEntry[];
  /** Gross total income */
  readonly grossTotalIncome: number;
  /** Deductions claimed */
  readonly deductions: readonly DeductionClaim[];
  /** Total deductions allowed */
  readonly totalDeductions: number;
  /** Total taxable income after deductions */
  readonly totalTaxableIncome: number;
  /** Tax on normal income (slab rates) */
  readonly taxOnNormalIncome: number;
  /** Tax on special rate income (capital gains) */
  readonly taxOnSpecialRateIncome: number;
  /** Gross tax liability */
  readonly grossTaxLiability: number;
  /** Rebate under section 87A */
  readonly rebate87A: number;
  /** Tax after rebate */
  readonly taxAfterRebate: number;
  /** Surcharge amount */
  readonly surcharge: number;
  /** Health and education cess */
  readonly cess: number;
  /** Total tax liability */
  readonly totalTaxLiability: number;
  /** AMT (Alternate Minimum Tax) computation, if applicable */
  readonly amtComputation: AMTComputation | null;
  /** Final tax payable (higher of regular tax or AMT) */
  readonly finalTaxPayable: number;
  /** TDS already deducted */
  readonly tdsCredit: number;
  /** Advance tax paid */
  readonly advanceTaxPaid: number;
  /** Self-assessment tax paid */
  readonly selfAssessmentTax: number;
  /** Net tax payable or refund */
  readonly netPayableOrRefund: number;
  /** Computation timestamp */
  readonly computedAt: string;
}

/** Alternate Minimum Tax computation */
export interface AMTComputation {
  /** Adjusted total income for AMT purposes */
  readonly adjustedTotalIncome: number;
  /** AMT rate (18.5% typically) */
  readonly amtRate: number;
  /** AMT liability */
  readonly amtLiability: number;
  /** AMT credit available from prior years */
  readonly amtCreditAvailable: number;
  /** Whether AMT applies (AMT > regular tax) */
  readonly amtApplicable: boolean;
}

// ---------------------------------------------------------------------------
// Regulatory Monitor Types
// ---------------------------------------------------------------------------

/** CBDT notification type */
export type NotificationType =
  | 'circular'
  | 'notification'
  | 'order'
  | 'press_release'
  | 'amendment';

/** A parsed CBDT notification */
export interface CBDTNotification {
  /** Unique notification identifier */
  readonly notificationId: string;
  /** Type of notification */
  readonly type: NotificationType;
  /** Notification number (e.g., "12/2025") */
  readonly number: string;
  /** Date of issue */
  readonly dateIssued: string;
  /** Subject/title of the notification */
  readonly subject: string;
  /** Sections affected by this notification */
  readonly affectedSections: readonly string[];
  /** Summary of changes */
  readonly summary: string;
  /** Effective date of the change */
  readonly effectiveDate: string;
  /** URL to the official notification document */
  readonly sourceUrl: string;
  /** Whether this notification supersedes a previous one */
  readonly supersedes: string | null;
}

/** Rule version tracking entry */
export interface RuleVersion {
  /** The section this rule applies to */
  readonly section: string;
  /** Version number (incremented on each change) */
  readonly version: number;
  /** Notification that introduced this version */
  readonly notificationId: string;
  /** The rule content/interpretation */
  readonly ruleContent: string;
  /** Effective from date */
  readonly effectiveFrom: string;
  /** Effective until date (null if currently active) */
  readonly effectiveUntil: string | null;
  /** Whether this is the currently active version */
  readonly isActive: boolean;
}

/** Rule cascade result when a notification modifies a section */
export interface RuleCascade {
  /** The primary section that was modified */
  readonly primarySection: string;
  /** Sections that are indirectly affected */
  readonly cascadedSections: readonly string[];
  /** Computations that need to be recalculated */
  readonly affectedComputations: readonly string[];
  /** Advisory notes for CAs */
  readonly advisoryNotes: readonly string[];
}
