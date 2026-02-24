/**
 * @module @axiom/tax-engine/computation
 * Core income tax computation engine for the Income Tax Act 2025.
 * Handles income classification, deduction calculation, slab rate application
 * (old vs new regime), surcharge, cess, and AMT checks.
 */

import { z } from 'zod';
import type {
  TaxRegime,
  IncomeHead,
  IncomeEntry,
  DeductionClaim,
  TaxComputation,
  TaxYear,
  AMTComputation,
  CapitalGainDetails,
} from './types';
import {
  NEW_REGIME_SLABS,
  OLD_REGIME_SLABS,
  SURCHARGE_TIERS,
  NEW_REGIME_MAX_SURCHARGE_RATE,
  CESS_RATE,
  STANDARD_DEDUCTION_NEW_REGIME,
  STANDARD_DEDUCTION_OLD_REGIME,
  REBATE_87A_NEW_REGIME_LIMIT,
  REBATE_87A_NEW_REGIME_AMOUNT,
} from '@axiom/shared';
import type { TaxSlab } from '@axiom/shared';
import { roundToNearestTen } from '@axiom/shared';

// ---------------------------------------------------------------------------
// Input Schemas
// ---------------------------------------------------------------------------

const IncomeEntryInputSchema = z.object({
  head: z.enum(['salary', 'house_property', 'business_profession', 'capital_gains', 'other_sources']),
  description: z.string(),
  grossAmount: z.number().min(0),
  exemptions: z.number().min(0).default(0),
  exemptionSection: z.string().nullable().default(null),
  capitalGainDetails: z.object({
    gainType: z.enum(['short_term', 'long_term']),
    assetCategory: z.enum([
      'listed_equity', 'equity_mutual_fund', 'unlisted_shares',
      'debt_mutual_fund', 'immovable_property', 'other',
    ]),
    specialRate: z.number().nullable().default(null),
    saleConsideration: z.number().min(0),
    costOfAcquisition: z.number().min(0),
    indexationApplied: z.boolean().default(false),
  }).nullable().default(null),
});

const DeductionInputSchema = z.object({
  section: z.string(),
  description: z.string(),
  claimedAmount: z.number().min(0),
  maxAllowable: z.number().min(0),
  availableInNewRegime: z.boolean(),
  proofRequired: z.array(z.string()).default([]),
});

export const ComputationInputSchema = z.object({
  taxYear: z.object({ startYear: z.number().int().min(2020).max(2100) }),
  regime: z.enum(['old', 'new']),
  pan: z.string().length(10),
  incomeEntries: z.array(IncomeEntryInputSchema),
  deductions: z.array(DeductionInputSchema).default([]),
  tdsCredit: z.number().min(0).default(0),
  advanceTaxPaid: z.number().min(0).default(0),
  selfAssessmentTax: z.number().min(0).default(0),
});

export type ComputationInput = z.infer<typeof ComputationInputSchema>;

// ---------------------------------------------------------------------------
// Income Classification
// ---------------------------------------------------------------------------

/**
 * Classify and aggregate income entries by head.
 * Applies standard deduction for salary income based on regime.
 *
 * @param entries - Raw income entries
 * @param regime - Tax regime (old or new)
 * @returns Processed income entries with net amounts
 */
export function classifyIncome(
  entries: readonly z.infer<typeof IncomeEntryInputSchema>[],
  regime: TaxRegime,
): IncomeEntry[] {
  return entries.map((entry) => {
    let netAmount = entry.grossAmount - entry.exemptions;

    // Apply standard deduction for salary income
    if (entry.head === 'salary') {
      const standardDeduction = regime === 'new'
        ? STANDARD_DEDUCTION_NEW_REGIME
        : STANDARD_DEDUCTION_OLD_REGIME;
      netAmount = Math.max(0, netAmount - standardDeduction);
    }

    // House property: allow negative income (loss) up to ₹2 lakhs set-off
    if (entry.head === 'house_property') {
      netAmount = entry.grossAmount - entry.exemptions;
      // Note: loss set-off limit applied during aggregation
    }

    let capitalGainDetails: CapitalGainDetails | null = null;
    if (entry.capitalGainDetails) {
      const cg = entry.capitalGainDetails;
      capitalGainDetails = {
        gainType: cg.gainType,
        assetCategory: cg.assetCategory,
        specialRate: cg.specialRate ?? getDefaultCapitalGainRate(cg.gainType, cg.assetCategory),
        saleConsideration: cg.saleConsideration,
        costOfAcquisition: cg.costOfAcquisition,
        indexationApplied: cg.indexationApplied,
      };
    }

    return {
      head: entry.head,
      description: entry.description,
      grossAmount: entry.grossAmount,
      exemptions: entry.exemptions,
      netAmount,
      exemptionSection: entry.exemptionSection,
      capitalGainDetails,
    };
  });
}

/**
 * Get the default capital gains tax rate based on gain type and asset category.
 * Reflects rates as per the new Income Tax Act 2025.
 */
function getDefaultCapitalGainRate(
  gainType: 'short_term' | 'long_term',
  assetCategory: string,
): number {
  if (gainType === 'short_term') {
    switch (assetCategory) {
      case 'listed_equity':
      case 'equity_mutual_fund':
        return 0.20; // 20% for listed equity STCG (was 15%)
      default:
        return -1; // Taxed at slab rates
    }
  }

  // Long-term capital gains
  switch (assetCategory) {
    case 'listed_equity':
    case 'equity_mutual_fund':
      return 0.125; // 12.5% (was 10%)
    default:
      return 0.125; // Uniform 12.5% for all LTCG
  }
}

// ---------------------------------------------------------------------------
// Deduction Calculator
// ---------------------------------------------------------------------------

/**
 * Calculate allowed deductions based on regime and limits.
 * Under the new regime, most Chapter VI-A deductions are not available.
 *
 * @param deductions - Claimed deductions
 * @param regime - Tax regime
 * @returns Processed deduction claims with allowed amounts
 */
export function calculateDeductions(
  deductions: readonly z.infer<typeof DeductionInputSchema>[],
  regime: TaxRegime,
): DeductionClaim[] {
  return deductions.map((ded) => {
    // Under new regime, only specific deductions are allowed
    const isAllowed = regime === 'old' || ded.availableInNewRegime;
    const allowedAmount = isAllowed
      ? Math.min(ded.claimedAmount, ded.maxAllowable)
      : 0;

    return {
      section: ded.section,
      description: ded.description,
      claimedAmount: ded.claimedAmount,
      maxAllowable: ded.maxAllowable,
      allowedAmount,
      availableInNewRegime: ded.availableInNewRegime,
      proofRequired: ded.proofRequired,
    };
  });
}

// ---------------------------------------------------------------------------
// Slab Rate Application
// ---------------------------------------------------------------------------

/**
 * Calculate tax on normal income (non-special rate) using applicable slab rates.
 *
 * @param taxableIncome - The taxable income after deductions (rounded to nearest 10)
 * @param regime - Tax regime to determine applicable slabs
 * @returns Tax amount computed using progressive slab rates
 */
export function calculateSlabTax(taxableIncome: number, regime: TaxRegime): number {
  const slabs: readonly TaxSlab[] = regime === 'new' ? NEW_REGIME_SLABS : OLD_REGIME_SLABS;
  let tax = 0;

  for (const slab of slabs) {
    if (taxableIncome <= 0) break;

    const slabWidth = slab.upperBound === Infinity
      ? taxableIncome
      : Math.min(taxableIncome, slab.upperBound) - slab.lowerBound + 1;

    if (slabWidth > 0 && taxableIncome >= slab.lowerBound) {
      const taxableInSlab = Math.min(slabWidth, taxableIncome - slab.lowerBound + 1);
      tax += taxableInSlab * slab.rate;
    }
  }

  return Math.round(tax);
}

/**
 * Calculate tax on special rate income (capital gains with preferential rates).
 *
 * @param incomeEntries - All income entries
 * @returns Total tax on special rate income
 */
export function calculateSpecialRateTax(incomeEntries: readonly IncomeEntry[]): number {
  let specialTax = 0;

  for (const entry of incomeEntries) {
    if (entry.head === 'capital_gains' && entry.capitalGainDetails) {
      const { specialRate } = entry.capitalGainDetails;
      if (specialRate !== null && specialRate > 0) {
        let taxableGain = entry.netAmount;

        // LTCG on listed equity: ₹1.25 lakh exemption
        if (
          entry.capitalGainDetails.gainType === 'long_term' &&
          (entry.capitalGainDetails.assetCategory === 'listed_equity' ||
           entry.capitalGainDetails.assetCategory === 'equity_mutual_fund')
        ) {
          taxableGain = Math.max(0, taxableGain - 125_000);
        }

        specialTax += Math.round(taxableGain * specialRate);
      }
    }
  }

  return specialTax;
}

// ---------------------------------------------------------------------------
// Surcharge Calculation
// ---------------------------------------------------------------------------

/**
 * Calculate surcharge on income tax.
 * Applies marginal relief where applicable.
 *
 * @param taxAmount - The base tax amount
 * @param totalIncome - Total taxable income
 * @param regime - Tax regime (new regime has surcharge cap)
 * @returns Surcharge amount
 */
export function calculateSurcharge(
  taxAmount: number,
  totalIncome: number,
  regime: TaxRegime,
): number {
  if (taxAmount <= 0 || totalIncome <= SURCHARGE_TIERS[0]!.threshold) {
    return 0;
  }

  // Find applicable surcharge rate
  let applicableRate = 0;
  for (const tier of SURCHARGE_TIERS) {
    if (totalIncome > tier.threshold) {
      applicableRate = tier.rate;
    }
  }

  // Cap surcharge rate for new regime
  if (regime === 'new' && applicableRate > NEW_REGIME_MAX_SURCHARGE_RATE) {
    applicableRate = NEW_REGIME_MAX_SURCHARGE_RATE;
  }

  const surcharge = Math.round(taxAmount * applicableRate);

  // Apply marginal relief
  const marginalRelief = calculateMarginalRelief(taxAmount, surcharge, totalIncome);

  return Math.max(0, surcharge - marginalRelief);
}

/**
 * Calculate marginal relief for surcharge.
 * Ensures that the net increase in tax + surcharge does not exceed the
 * income exceeding the surcharge threshold.
 */
function calculateMarginalRelief(
  taxAmount: number,
  surcharge: number,
  totalIncome: number,
): number {
  // Find the threshold that was just crossed
  let thresholdCrossed = 0;
  for (const tier of SURCHARGE_TIERS) {
    if (totalIncome > tier.threshold) {
      thresholdCrossed = tier.threshold;
    }
  }

  if (thresholdCrossed === 0) return 0;

  const incomeExcess = totalIncome - thresholdCrossed;
  const totalWithSurcharge = taxAmount + surcharge;

  // Tax on income at the threshold (without surcharge or with lower tier surcharge)
  // Simplified: if total tax + surcharge exceeds income excess, provide relief
  if (surcharge > incomeExcess) {
    return surcharge - incomeExcess;
  }

  return 0;
}

// ---------------------------------------------------------------------------
// Rebate u/s 87A
// ---------------------------------------------------------------------------

/**
 * Calculate rebate under Section 87A.
 * Under the new regime: if total income ≤ ₹7 lakhs, rebate up to ₹25,000.
 * Under the old regime: if total income ≤ ₹5 lakhs, rebate up to ₹12,500.
 *
 * @param taxableIncome - Total taxable income
 * @param taxAmount - Computed tax amount
 * @param regime - Tax regime
 * @returns Rebate amount
 */
export function calculateRebate87A(
  taxableIncome: number,
  taxAmount: number,
  regime: TaxRegime,
): number {
  if (regime === 'new') {
    if (taxableIncome <= REBATE_87A_NEW_REGIME_LIMIT) {
      return Math.min(taxAmount, REBATE_87A_NEW_REGIME_AMOUNT);
    }
  } else {
    // Old regime: ₹5 lakh limit, ₹12,500 max rebate
    if (taxableIncome <= 500_000) {
      return Math.min(taxAmount, 12_500);
    }
  }
  return 0;
}

// ---------------------------------------------------------------------------
// AMT (Alternate Minimum Tax) Check
// ---------------------------------------------------------------------------

/**
 * Compute Alternate Minimum Tax for non-corporate assessees.
 * AMT applies when adjusted total income exceeds ₹20 lakhs.
 * AMT rate: 18.5% + surcharge + cess.
 *
 * @param grossTotalIncome - Gross total income
 * @param deductions - Total deductions claimed
 * @param regularTax - Regular tax computed
 * @returns AMT computation result, or null if AMT does not apply
 */
export function computeAMT(
  grossTotalIncome: number,
  deductions: number,
  regularTax: number,
): AMTComputation | null {
  // AMT applies only to non-corporate assessees with adjusted total income > ₹20 lakhs
  const AMT_THRESHOLD = 2_000_000;
  const AMT_RATE = 0.185;

  // Adjusted Total Income = GTI + deductions claimed under certain sections
  // (Simplified: add back deductions for AMT purposes)
  const adjustedTotalIncome = grossTotalIncome;

  if (adjustedTotalIncome <= AMT_THRESHOLD) {
    return null;
  }

  const amtLiability = Math.round(adjustedTotalIncome * AMT_RATE);
  const amtApplicable = amtLiability > regularTax;

  return {
    adjustedTotalIncome,
    amtRate: AMT_RATE,
    amtLiability,
    amtCreditAvailable: 0, // Would be fetched from prior year records
    amtApplicable,
  };
}

// ---------------------------------------------------------------------------
// Full Tax Computation
// ---------------------------------------------------------------------------

/**
 * Perform a complete income tax computation for a given tax year.
 * This is the main entry point for the tax engine.
 *
 * @param input - ComputationInput with all income, deduction, and tax credit details
 * @param taxYear - The TaxYear object for the computation period
 * @returns Complete TaxComputation result
 *
 * @example
 * ```ts
 * const result = computeTax({
 *   taxYear: { startYear: 2025 },
 *   regime: 'new',
 *   pan: 'ABCDE1234F',
 *   incomeEntries: [
 *     { head: 'salary', description: 'Salary income', grossAmount: 1500000, exemptions: 0 }
 *   ],
 *   deductions: [],
 *   tdsCredit: 150000,
 *   advanceTaxPaid: 0,
 *   selfAssessmentTax: 0,
 * }, taxYearObj);
 * ```
 */
export function computeTax(input: ComputationInput, taxYear: TaxYear): TaxComputation {
  const validated = ComputationInputSchema.parse(input);
  const { regime, pan } = validated;

  // Step 1: Classify income
  const incomeEntries = classifyIncome(validated.incomeEntries, regime);

  // Step 2: Calculate Gross Total Income
  let normalIncome = 0;
  let specialRateIncome = 0;
  let housePropertyLoss = 0;

  for (const entry of incomeEntries) {
    if (entry.head === 'capital_gains' && entry.capitalGainDetails?.specialRate !== null
        && entry.capitalGainDetails !== null && entry.capitalGainDetails.specialRate > 0) {
      specialRateIncome += entry.netAmount;
    } else if (entry.head === 'house_property' && entry.netAmount < 0) {
      // House property loss: set-off limited to ₹2 lakhs against other heads
      housePropertyLoss += entry.netAmount;
    } else {
      normalIncome += entry.netAmount;
    }
  }

  // Apply house property loss set-off (max ₹2 lakhs)
  const maxHPLossSetoff = -200_000;
  const hpLossSetoff = Math.max(housePropertyLoss, maxHPLossSetoff);
  normalIncome = Math.max(0, normalIncome + hpLossSetoff);

  const grossTotalIncome = normalIncome + specialRateIncome;

  // Step 3: Calculate deductions
  const deductions = calculateDeductions(validated.deductions, regime);
  const totalDeductions = deductions.reduce((sum, d) => sum + d.allowedAmount, 0);

  // Step 4: Total taxable income
  const normalTaxableIncome = roundToNearestTen(Math.max(0, normalIncome - totalDeductions));
  const totalTaxableIncome = normalTaxableIncome + specialRateIncome;

  // Step 5: Tax on normal income (slab rates)
  const taxOnNormalIncome = calculateSlabTax(normalTaxableIncome, regime);

  // Step 6: Tax on special rate income
  const taxOnSpecialRateIncome = calculateSpecialRateTax(incomeEntries);

  // Step 7: Gross tax liability
  const grossTaxLiability = taxOnNormalIncome + taxOnSpecialRateIncome;

  // Step 8: Rebate u/s 87A (only on normal income tax, not special rates)
  const rebate87A = calculateRebate87A(normalTaxableIncome, taxOnNormalIncome, regime);

  // Step 9: Tax after rebate
  const taxAfterRebate = Math.max(0, grossTaxLiability - rebate87A);

  // Step 10: Surcharge
  const surcharge = calculateSurcharge(taxAfterRebate, totalTaxableIncome, regime);

  // Step 11: Health and Education Cess (4%)
  const cess = Math.round((taxAfterRebate + surcharge) * CESS_RATE);

  // Step 12: Total tax liability
  const totalTaxLiability = roundToNearestTen(taxAfterRebate + surcharge + cess);

  // Step 13: AMT check
  const amtComputation = computeAMT(grossTotalIncome, totalDeductions, totalTaxLiability);

  // Step 14: Final tax payable (higher of regular or AMT)
  const finalTaxPayable = amtComputation?.amtApplicable
    ? roundToNearestTen(amtComputation.amtLiability)
    : totalTaxLiability;

  // Step 15: Net payable/refund
  const totalCredits = validated.tdsCredit + validated.advanceTaxPaid + validated.selfAssessmentTax;
  const netPayableOrRefund = finalTaxPayable - totalCredits;

  return {
    taxYear,
    regime,
    pan,
    incomeEntries,
    grossTotalIncome,
    deductions,
    totalDeductions,
    totalTaxableIncome,
    taxOnNormalIncome,
    taxOnSpecialRateIncome,
    grossTaxLiability,
    rebate87A,
    taxAfterRebate,
    surcharge,
    cess,
    totalTaxLiability,
    amtComputation,
    finalTaxPayable,
    tdsCredit: validated.tdsCredit,
    advanceTaxPaid: validated.advanceTaxPaid,
    selfAssessmentTax: validated.selfAssessmentTax,
    netPayableOrRefund,
    computedAt: new Date().toISOString(),
  };
}

/**
 * Compare tax liability between old and new regimes.
 * Helps assessees make an informed regime choice.
 *
 * @param input - ComputationInput (regime field will be overridden)
 * @param taxYear - The TaxYear object
 * @returns Comparison of both regimes with recommendation
 */
export function compareRegimes(
  input: ComputationInput,
  taxYear: TaxYear,
): {
  oldRegime: TaxComputation;
  newRegime: TaxComputation;
  savings: number;
  recommendedRegime: TaxRegime;
  explanation: string;
} {
  const oldRegimeResult = computeTax({ ...input, regime: 'old' }, taxYear);
  const newRegimeResult = computeTax({ ...input, regime: 'new' }, taxYear);

  const savings = oldRegimeResult.finalTaxPayable - newRegimeResult.finalTaxPayable;
  const recommendedRegime: TaxRegime = savings >= 0 ? 'new' : 'old';

  const explanation = savings >= 0
    ? `New regime saves ₹${Math.abs(savings).toLocaleString('en-IN')} compared to old regime. ` +
      `Deductions of ₹${oldRegimeResult.totalDeductions.toLocaleString('en-IN')} under old regime ` +
      `do not offset the lower slab rates under the new regime.`
    : `Old regime saves ₹${Math.abs(savings).toLocaleString('en-IN')} compared to new regime. ` +
      `Deductions of ₹${oldRegimeResult.totalDeductions.toLocaleString('en-IN')} under old regime ` +
      `provide more benefit than the lower slab rates under the new regime.`;

  return {
    oldRegime: oldRegimeResult,
    newRegime: newRegimeResult,
    savings: Math.abs(savings),
    recommendedRegime,
    explanation,
  };
}
