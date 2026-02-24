/**
 * @module @axiom/uli-connector/data-packager
 * Financial Data Packager for lender consumption.
 * Packages AA-sourced data (bank statements, GST history, ITR data)
 * into a standardized format, anonymizes PII while retaining financial metrics.
 */

import * as crypto from 'crypto';
import type {
  FinancialPackage,
  GSTFilingSummary,
  BankStatementAnalysis,
  ITRSummary,
  FinancialMetrics,
} from './types';
import { generateId, calculatePercentage } from '@axiom/shared';

// ---------------------------------------------------------------------------
// Input Data Types (from other Axiom packages)
// ---------------------------------------------------------------------------

/** Raw bank statement data from the AA gateway */
interface RawBankData {
  readonly accountType: string;
  readonly transactions: readonly {
    readonly type: 'CREDIT' | 'DEBIT';
    readonly amount: number;
    readonly balance: number;
    readonly transactionDate: string;
    readonly narration: string;
  }[];
  readonly openingBalance: number;
  readonly closingBalance: number;
}

/** Raw GST filing data */
interface RawGSTData {
  readonly gstin: string;
  readonly filings: readonly {
    readonly period: string;
    readonly taxableValue: number;
    readonly totalTaxPaid: number;
    readonly filedOnTime: boolean;
    readonly daysDelayed: number;
  }[];
}

/** Raw ITR data */
interface RawITRData {
  readonly assessmentYears: readonly {
    readonly assessmentYear: string;
    readonly grossTotalIncome: number;
    readonly totalTaxPaid: number;
    readonly regime: 'old' | 'new';
  }[];
}

// ---------------------------------------------------------------------------
// Financial Data Packager
// ---------------------------------------------------------------------------

/**
 * Financial Data Packager.
 * Takes raw financial data from various sources (AA, GST portal, ITR e-filing)
 * and packages it into a standardized format suitable for lender assessment.
 */
export class FinancialDataPackager {
  /**
   * Create a complete financial data package for lender submission.
   *
   * @param borrowerRef - Anonymized borrower reference
   * @param consentId - Consent ID authorizing this packaging
   * @param bankData - Raw bank statement data (from AA gateway)
   * @param gstData - Raw GST filing data (from GST reconciler)
   * @param itrData - Raw ITR summary data (from tax engine)
   * @param aaSessionId - AA session ID, if applicable
   * @returns Standardized FinancialPackage
   *
   * @example
   * ```ts
   * const packager = new FinancialDataPackager();
   * const pkg = packager.createPackage(
   *   'BRW_anon_12345',
   *   'DPDP_consent_456',
   *   bankStatements,
   *   gstFilings,
   *   itrData,
   * );
   * ```
   */
  createPackage(
    borrowerRef: string,
    consentId: string,
    bankData: readonly RawBankData[] | null,
    gstData: RawGSTData | null,
    itrData: RawITRData | null,
    aaSessionId?: string,
  ): FinancialPackage {
    const gstSummary = gstData ? this.analyzeGSTData(gstData) : null;
    const bankAnalysis = bankData && bankData.length > 0 ? this.analyzeBankData(bankData) : null;
    const itrSummary = itrData ? this.analyzeITRData(itrData) : null;

    const metrics = this.deriveMetrics(gstSummary, bankAnalysis, itrSummary);

    // Determine data freshness
    const dates: Date[] = [];
    if (bankData) {
      for (const account of bankData) {
        for (const txn of account.transactions) {
          dates.push(new Date(txn.transactionDate));
        }
      }
    }
    if (gstData) {
      for (const filing of gstData.filings) {
        // Period format: MMYYYY -> approximate to the 1st of the month
        const month = parseInt(filing.period.substring(0, 2), 10) - 1;
        const year = parseInt(filing.period.substring(2), 10);
        dates.push(new Date(year, month, 1));
      }
    }

    dates.sort((a, b) => a.getTime() - b.getTime());
    const now = new Date();
    const freshnessScore = dates.length > 0
      ? Math.max(0, 100 - Math.floor((now.getTime() - dates[dates.length - 1]!.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    // Track anonymized fields
    const fieldsAnonymized: string[] = [];
    if (gstSummary) fieldsAnonymized.push('gstin_partial_mask');
    fieldsAnonymized.push('bank_account_numbers', 'transaction_narrations', 'counterparty_names');

    return {
      packageId: generateId('PKG'),
      borrowerRef,
      createdAt: new Date().toISOString(),
      consentId,
      aaSessionId: aaSessionId ?? null,
      gstSummary,
      bankAnalysis,
      itrSummary,
      metrics,
      dataFreshness: {
        oldestDataDate: dates.length > 0 ? dates[0]!.toISOString() : '',
        newestDataDate: dates.length > 0 ? dates[dates.length - 1]!.toISOString() : '',
        freshnessScore: Math.max(0, Math.min(100, freshnessScore)),
      },
      anonymizationStatus: {
        isAnonymized: true,
        fieldsAnonymized,
        anonymizationMethod: 'SHA-256 hash with salt + field-level masking',
      },
    };
  }

  /**
   * Anonymize PII from a financial package.
   * Replaces identifiable information with hashed/masked equivalents
   * while retaining all financial metrics.
   *
   * @param gstin - The GSTIN to anonymize
   * @returns Masked GSTIN (e.g., "27XXXX1234XXXX")
   */
  anonymizeGSTIN(gstin: string): string {
    if (gstin.length !== 15) return gstin;
    return `${gstin.substring(0, 2)}XXXX${gstin.substring(6, 10)}XXXX`;
  }

  /**
   * Generate a one-way anonymized borrower reference from PAN.
   *
   * @param pan - The borrower's PAN
   * @param salt - Salt for the hash (should be consistent per deployment)
   * @returns Anonymized reference string
   */
  anonymizePAN(pan: string, salt: string = 'axiom-uli-v1'): string {
    const hash = crypto.createHmac('sha256', salt).update(pan).digest('hex');
    return `BRW_${hash.substring(0, 12)}`;
  }

  // ---------------------------------------------------------------------------
  // Private Analysis Methods
  // ---------------------------------------------------------------------------

  /**
   * Analyze GST filing data into a lender-friendly summary.
   */
  private analyzeGSTData(gstData: RawGSTData): GSTFilingSummary {
    const filings = gstData.filings;
    const totalMonths = filings.length;
    const onTimeFilings = filings.filter((f) => f.filedOnTime).length;
    const totalTurnover = filings.reduce((sum, f) => sum + f.taxableValue, 0);
    const totalTaxPaid = filings.reduce((sum, f) => sum + f.totalTaxPaid, 0);

    const turnoverTrend = filings.map((f) => ({
      month: f.period,
      turnover: f.taxableValue,
    }));

    const filingGaps: string[] = [];
    for (const filing of filings) {
      if (!filing.filedOnTime && filing.daysDelayed > 30) {
        filingGaps.push(filing.period);
      }
    }

    return {
      gstin: this.anonymizeGSTIN(gstData.gstin),
      periodMonths: totalMonths,
      avgMonthlyTurnover: totalMonths > 0 ? Math.round(totalTurnover / totalMonths) : 0,
      filingComplianceRate: calculatePercentage(onTimeFilings, totalMonths),
      totalTaxPaid: Math.round(totalTaxPaid),
      turnoverTrend,
      filingGaps,
    };
  }

  /**
   * Analyze bank statement data into a lender-friendly summary.
   */
  private analyzeBankData(bankData: readonly RawBankData[]): BankStatementAnalysis {
    let totalCredits = 0;
    let totalDebits = 0;
    let minBalance = Infinity;
    let maxBalance = -Infinity;
    let totalBalance = 0;
    let transactionCount = 0;
    let chequeBounces = 0;
    let emiCount = 0;
    let emiTotal = 0;
    const monthlyBalances: number[] = [];

    for (const account of bankData) {
      for (const txn of account.transactions) {
        transactionCount++;
        if (txn.type === 'CREDIT') totalCredits += txn.amount;
        else totalDebits += txn.amount;

        totalBalance += txn.balance;
        minBalance = Math.min(minBalance, txn.balance);
        maxBalance = Math.max(maxBalance, txn.balance);

        // Detect EMI debits (common patterns in narrations)
        const narrationLower = txn.narration.toLowerCase();
        if (txn.type === 'DEBIT' && (
          narrationLower.includes('emi') ||
          narrationLower.includes('loan') ||
          narrationLower.includes('instalment')
        )) {
          emiCount++;
          emiTotal += txn.amount;
        }

        // Detect cheque bounces
        if (narrationLower.includes('bounce') || narrationLower.includes('dishon') || narrationLower.includes('return')) {
          chequeBounces++;
        }
      }
    }

    const avgBalance = transactionCount > 0 ? Math.round(totalBalance / transactionCount) : 0;

    // Estimate period in months from transaction dates
    const allDates = bankData.flatMap((a) => a.transactions.map((t) => new Date(t.transactionDate)));
    allDates.sort((a, b) => a.getTime() - b.getTime());
    const periodMonths = allDates.length >= 2
      ? Math.max(1, Math.round(
          (allDates[allDates.length - 1]!.getTime() - allDates[0]!.getTime()) / (30 * 24 * 60 * 60 * 1000),
        ))
      : 1;

    // Cash flow stability: lower variance = more stable
    const avgMonthlyCredits = periodMonths > 0 ? Math.round(totalCredits / periodMonths) : 0;
    const avgMonthlyDebits = periodMonths > 0 ? Math.round(totalDebits / periodMonths) : 0;

    // Simple stability score based on min/avg balance ratio
    const cashFlowStabilityScore = avgBalance > 0
      ? Math.min(100, Math.round((Math.max(0, minBalance) / avgBalance) * 100))
      : 0;

    // Deduplicate EMI count (estimate unique EMIs as monthly recurring debits)
    const estimatedUniqueEMIs = periodMonths > 0 ? Math.round(emiCount / periodMonths) : 0;

    return {
      accountCount: bankData.length,
      periodMonths,
      avgMonthlyBalance: avgBalance,
      avgMonthlyCredits,
      avgMonthlyDebits,
      minBalance: minBalance === Infinity ? 0 : Math.round(minBalance),
      maxBalance: maxBalance === -Infinity ? 0 : Math.round(maxBalance),
      chequeBounces,
      existingEMICount: estimatedUniqueEMIs,
      existingEMITotal: periodMonths > 0 ? Math.round(emiTotal / periodMonths) : 0,
      cashFlowStabilityScore,
    };
  }

  /**
   * Analyze ITR data into a lender-friendly summary.
   */
  private analyzeITRData(itrData: RawITRData): ITRSummary {
    const years = itrData.assessmentYears;
    const totalIncome = years.reduce((sum, y) => sum + y.grossTotalIncome, 0);
    const avgAnnualIncome = years.length > 0 ? Math.round(totalIncome / years.length) : 0;

    let incomeGrowthRate = 0;
    if (years.length >= 2) {
      const sorted = [...years].sort((a, b) => a.assessmentYear.localeCompare(b.assessmentYear));
      const oldest = sorted[0]!.grossTotalIncome;
      const newest = sorted[sorted.length - 1]!.grossTotalIncome;
      incomeGrowthRate = oldest > 0
        ? calculatePercentage(newest - oldest, oldest)
        : 0;
    }

    return {
      yearsAvailable: years.length,
      yearlyData: years,
      avgAnnualIncome,
      incomeGrowthRate,
    };
  }

  /**
   * Derive financial metrics from analyzed data.
   */
  private deriveMetrics(
    gstSummary: GSTFilingSummary | null,
    bankAnalysis: BankStatementAnalysis | null,
    itrSummary: ITRSummary | null,
  ): FinancialMetrics {
    const riskFlags: string[] = [];

    // DSCR (Debt Service Coverage Ratio)
    let dscr = 0;
    if (bankAnalysis && bankAnalysis.existingEMITotal > 0 && bankAnalysis.avgMonthlyCredits > 0) {
      const netCashFlow = bankAnalysis.avgMonthlyCredits - bankAnalysis.avgMonthlyDebits + bankAnalysis.existingEMITotal;
      dscr = netCashFlow / bankAnalysis.existingEMITotal;
    } else if (bankAnalysis && bankAnalysis.avgMonthlyCredits > 0) {
      dscr = 3; // No existing debt = good coverage
    }

    if (dscr < 1.25) {
      riskFlags.push('Low DSCR — debt servicing capacity may be insufficient');
    }

    // Balance to turnover ratio
    let balanceToTurnoverRatio = 0;
    if (bankAnalysis && gstSummary && gstSummary.avgMonthlyTurnover > 0) {
      balanceToTurnoverRatio = bankAnalysis.avgMonthlyBalance / gstSummary.avgMonthlyTurnover;
    }

    if (balanceToTurnoverRatio < 0.1) {
      riskFlags.push('Very low bank balance relative to turnover — liquidity risk');
    }

    // Turnover-to-income consistency
    let turnoverIncomeConsistency = 50; // default
    if (gstSummary && itrSummary && itrSummary.avgAnnualIncome > 0) {
      const annualGSTTurnover = gstSummary.avgMonthlyTurnover * 12;
      const ratio = annualGSTTurnover / itrSummary.avgAnnualIncome;
      // Ratio close to 1 for service businesses, 5-20 for trading businesses
      if (ratio >= 0.5 && ratio <= 30) {
        turnoverIncomeConsistency = 80;
      } else {
        turnoverIncomeConsistency = 30;
        riskFlags.push('GST turnover and ITR income show inconsistency');
      }
    }

    // Cheque bounce flag
    if (bankAnalysis && bankAnalysis.chequeBounces > 2) {
      riskFlags.push(`${bankAnalysis.chequeBounces} cheque bounces detected in bank statements`);
    }

    // GST filing compliance flag
    if (gstSummary && gstSummary.filingComplianceRate < 80) {
      riskFlags.push(`Low GST filing compliance: ${gstSummary.filingComplianceRate}%`);
    }

    // Overall creditworthiness score
    let creditworthinessScore = 50;
    if (dscr >= 2) creditworthinessScore += 15;
    else if (dscr >= 1.5) creditworthinessScore += 10;

    if (gstSummary && gstSummary.filingComplianceRate >= 90) creditworthinessScore += 15;
    if (bankAnalysis && bankAnalysis.cashFlowStabilityScore >= 60) creditworthinessScore += 10;
    if (itrSummary && itrSummary.incomeGrowthRate > 0) creditworthinessScore += 10;
    if (riskFlags.length === 0) creditworthinessScore += 10;

    creditworthinessScore -= riskFlags.length * 5;
    creditworthinessScore = Math.max(0, Math.min(100, creditworthinessScore));

    return {
      dscr: Math.round(dscr * 100) / 100,
      currentRatio: null, // Requires balance sheet data
      balanceToTurnoverRatio: Math.round(balanceToTurnoverRatio * 100) / 100,
      turnoverIncomeConsistency,
      creditworthinessScore,
      riskFlags,
    };
  }
}
