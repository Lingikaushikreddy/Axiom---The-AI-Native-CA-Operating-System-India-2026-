/**
 * @module @axiom/gst-reconciler/reconciliation-report
 * Generates comprehensive GST reconciliation reports.
 * Categorizes match results, calculates ITC impact analysis,
 * and produces prioritized action items.
 */

import type {
  MatchResult,
  ReconciliationReport,
  ReconciliationSummary,
  ITCSummary,
  ActionItem,
  VendorRisk,
  Invoice,
  GSTR2BEntry,
} from './types';
import { generateId, calculatePercentage } from '@axiom/shared';

// ---------------------------------------------------------------------------
// Report Generator
// ---------------------------------------------------------------------------

/**
 * Reconciliation Report Generator.
 * Takes match results and vendor risk data to produce a complete
 * reconciliation report with ITC impact and action items.
 */
export class ReconciliationReportGenerator {
  /**
   * Generate a complete reconciliation report.
   *
   * @param filingPeriod - The GST filing period (MMYYYY)
   * @param buyerGSTIN - The buyer's GSTIN
   * @param matchResults - Results from the InvoiceMatcher
   * @param vendorRisks - Vendor risk assessments from VendorRiskScorer
   * @returns Complete ReconciliationReport
   *
   * @example
   * ```ts
   * const generator = new ReconciliationReportGenerator();
   * const report = generator.generateReport(
   *   '012026',
   *   '27AABCU9603R1ZJ',
   *   matchResults,
   *   vendorRisks,
   * );
   * ```
   */
  generateReport(
    filingPeriod: string,
    buyerGSTIN: string,
    matchResults: readonly MatchResult[],
    vendorRisks: readonly VendorRisk[],
  ): ReconciliationReport {
    // Categorize results
    const matched = matchResults.filter((r) => r.category === 'EXACT_MATCH');
    const partiallyMatched = matchResults.filter(
      (r) => r.category === 'FUZZY_MATCH' || r.category === 'AMOUNT_MISMATCH' || r.category === 'DATE_MISMATCH',
    );
    const unmatchedBooks = matchResults.filter((r) => r.category === 'ONLY_IN_BOOKS');
    const unmatchedGSTR2B = matchResults.filter((r) => r.category === 'ONLY_IN_GSTR2B');

    // Build summary
    const summary = this.buildSummary(matchResults, matched, partiallyMatched, unmatchedBooks, unmatchedGSTR2B);

    // Calculate ITC summary
    const itcSummary = this.buildITCSummary(matchResults);

    // Generate action items
    const actionItems = this.generateActionItems(matchResults, vendorRisks);

    return {
      reportId: generateId('RECON'),
      filingPeriod,
      buyerGSTIN,
      generatedAt: new Date().toISOString(),
      summary,
      matched,
      unmatchedBooks,
      unmatchedGSTR2B,
      partiallyMatched,
      itcSummary,
      actionItems,
      vendorRiskOverview: vendorRisks,
    };
  }

  /**
   * Generate a concise summary suitable for dashboard display.
   *
   * @param report - The full reconciliation report
   * @returns Dashboard-friendly summary object
   */
  generateDashboardSummary(report: ReconciliationReport): {
    period: string;
    matchRate: number;
    totalITCBooks: number;
    totalITCGSTR2B: number;
    itcVariance: number;
    itcAtRisk: number;
    criticalActions: number;
    vendorsAtRisk: number;
  } {
    return {
      period: report.filingPeriod,
      matchRate: report.summary.matchRate,
      totalITCBooks: report.itcSummary.totalITCAsPerBooks,
      totalITCGSTR2B: report.itcSummary.totalITCAsPerGSTR2B,
      itcVariance: report.itcSummary.netVariance,
      itcAtRisk: report.itcSummary.itcOnHold + report.itcSummary.itcToReverse,
      criticalActions: report.actionItems.filter((a) => a.priority <= 2).length,
      vendorsAtRisk: report.vendorRiskOverview.filter((v) => v.riskLevel === 'RED').length,
    };
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Build the reconciliation summary statistics.
   */
  private buildSummary(
    allResults: readonly MatchResult[],
    matched: readonly MatchResult[],
    partiallyMatched: readonly MatchResult[],
    unmatchedBooks: readonly MatchResult[],
    unmatchedGSTR2B: readonly MatchResult[],
  ): ReconciliationSummary {
    const totalBookInvoices = allResults.filter((r) => r.invoice !== null).length;
    const totalGSTR2BEntries = allResults.filter((r) => r.gstr2bEntry !== null).length;

    const totalValueMatched = matched.reduce(
      (sum, r) => sum + (r.invoice?.totalValue ?? 0),
      0,
    );
    const totalValuePartial = partiallyMatched.reduce(
      (sum, r) => sum + (r.invoice?.totalValue ?? 0),
      0,
    );
    const totalValueUnmatched = unmatchedBooks.reduce(
      (sum, r) => sum + (r.invoice?.totalValue ?? 0),
      0,
    ) + unmatchedGSTR2B.reduce(
      (sum, r) => sum + (r.gstr2bEntry?.totalValue ?? 0),
      0,
    );

    const matchCount = matched.length + partiallyMatched.length;
    const totalComparable = Math.max(totalBookInvoices, totalGSTR2BEntries);
    const matchRate = totalComparable > 0
      ? calculatePercentage(matchCount, totalComparable)
      : 0;

    return {
      totalBookInvoices,
      totalGSTR2BEntries,
      exactMatches: matched.length,
      fuzzyMatches: partiallyMatched.length,
      onlyInBooks: unmatchedBooks.length,
      onlyInGSTR2B: unmatchedGSTR2B.length,
      matchRate,
      totalValueMatched: totalValueMatched + totalValuePartial,
      totalValueUnmatched,
    };
  }

  /**
   * Build the ITC impact summary.
   */
  private buildITCSummary(results: readonly MatchResult[]): ITCSummary {
    let booksITC = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    let gstr2bITC = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    let itcClaimable = 0;
    let itcOnHold = 0;
    let itcToReverse = 0;

    for (const result of results) {
      // Sum books ITC
      if (result.invoice) {
        booksITC.cgst += result.invoice.cgstAmount;
        booksITC.sgst += result.invoice.sgstAmount;
        booksITC.igst += result.invoice.igstAmount;
        booksITC.cess += result.invoice.cessAmount;
      }

      // Sum GSTR-2B ITC
      if (result.gstr2bEntry) {
        gstr2bITC.cgst += result.gstr2bEntry.cgstAmount;
        gstr2bITC.sgst += result.gstr2bEntry.sgstAmount;
        gstr2bITC.igst += result.gstr2bEntry.igstAmount;
        gstr2bITC.cess += result.gstr2bEntry.cessAmount;
      }

      // Categorize ITC
      const impact = result.itcImpact;
      switch (result.action.type) {
        case 'CLAIM_ITC':
          itcClaimable += impact.totalEligible;
          break;
        case 'HOLD_ITC':
        case 'VERIFY_INVOICE':
        case 'FOLLOW_UP_VENDOR':
          itcOnHold += impact.totalEligible + impact.atRisk;
          break;
        case 'REVERSE_ITC':
          itcToReverse += impact.totalEligible;
          break;
      }
    }

    const totalBooksITC = booksITC.cgst + booksITC.sgst + booksITC.igst + booksITC.cess;
    const totalGSTR2BITC = gstr2bITC.cgst + gstr2bITC.sgst + gstr2bITC.igst + gstr2bITC.cess;

    return {
      totalITCAsPerBooks: Math.round(totalBooksITC * 100) / 100,
      totalITCAsPerGSTR2B: Math.round(totalGSTR2BITC * 100) / 100,
      itcClaimable: Math.round(itcClaimable * 100) / 100,
      itcOnHold: Math.round(itcOnHold * 100) / 100,
      itcToReverse: Math.round(itcToReverse * 100) / 100,
      netVariance: Math.round((totalBooksITC - totalGSTR2BITC) * 100) / 100,
      componentBreakdown: {
        cgst: {
          books: Math.round(booksITC.cgst * 100) / 100,
          gstr2b: Math.round(gstr2bITC.cgst * 100) / 100,
          variance: Math.round((booksITC.cgst - gstr2bITC.cgst) * 100) / 100,
        },
        sgst: {
          books: Math.round(booksITC.sgst * 100) / 100,
          gstr2b: Math.round(gstr2bITC.sgst * 100) / 100,
          variance: Math.round((booksITC.sgst - gstr2bITC.sgst) * 100) / 100,
        },
        igst: {
          books: Math.round(booksITC.igst * 100) / 100,
          gstr2b: Math.round(gstr2bITC.igst * 100) / 100,
          variance: Math.round((booksITC.igst - gstr2bITC.igst) * 100) / 100,
        },
        cess: {
          books: Math.round(booksITC.cess * 100) / 100,
          gstr2b: Math.round(gstr2bITC.cess * 100) / 100,
          variance: Math.round((booksITC.cess - gstr2bITC.cess) * 100) / 100,
        },
      },
    };
  }

  /**
   * Generate prioritized action items from match results and vendor risks.
   */
  private generateActionItems(
    results: readonly MatchResult[],
    vendorRisks: readonly VendorRisk[],
  ): ActionItem[] {
    const actionItems: ActionItem[] = [];
    const vendorRiskMap = new Map(vendorRisks.map((vr) => [vr.gstin, vr]));

    // Action items from unmatched results
    for (const result of results) {
      if (result.action.type === 'NO_ACTION' || result.action.type === 'CLAIM_ITC') continue;

      const vendorGSTIN = result.invoice?.supplierGSTIN ?? result.gstr2bEntry?.supplierGSTIN ?? '';
      const itcAtStake = result.itcImpact.totalEligible + result.itcImpact.atRisk;

      if (itcAtStake < 1) continue; // Skip trivial amounts

      actionItems.push({
        id: generateId('ACTION'),
        priority: result.action.priority,
        type: result.action.type,
        description: result.action.description,
        vendorGSTIN,
        itcAtStake: Math.round(itcAtStake * 100) / 100,
        deadline: result.action.deadline,
        status: 'PENDING',
      });
    }

    // Additional action items from high-risk vendors
    for (const vendorRisk of vendorRisks) {
      if (vendorRisk.riskLevel === 'RED') {
        actionItems.push({
          id: generateId('ACTION'),
          priority: 1,
          type: 'VENDOR_RISK_ALERT',
          description: `High-risk vendor: ${vendorRisk.vendorName} (${vendorRisk.gstin}). ` +
            `Risk score: ${vendorRisk.riskScore}. ` +
            `Filing compliance: ${vendorRisk.filingComplianceRate}%. ` +
            `Review all ITC claims from this vendor.`,
          vendorGSTIN: vendorRisk.gstin,
          itcAtStake: vendorRisk.itcAtRisk,
          deadline: null,
          status: 'PENDING',
        });
      }
    }

    // Sort by priority (ascending) then by ITC at stake (descending)
    return actionItems.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return b.itcAtStake - a.itcAtStake;
    });
  }
}
