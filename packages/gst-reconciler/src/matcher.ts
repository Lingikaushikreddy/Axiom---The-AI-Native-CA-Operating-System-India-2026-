/**
 * @module @axiom/gst-reconciler/matcher
 * GST Invoice Matcher: reconciles purchase register invoices against GSTR-2B entries.
 * Supports exact match, fuzzy match with configurable tolerances,
 * bulk matching with O(n log n) performance, and confidence scoring.
 */

import Fuse from 'fuse.js';
import type {
  Invoice,
  GSTR2BEntry,
  MatchResult,
  MatchCategory,
  MatchDiscrepancy,
  ITCImpact,
  MatchAction,
} from './types';
import { generateId } from '@axiom/shared';

// ---------------------------------------------------------------------------
// Matching Configuration
// ---------------------------------------------------------------------------

/** Configurable tolerances for fuzzy matching */
export interface MatchingConfig {
  /** Maximum date difference in days for fuzzy match (default: 3) */
  readonly dateTolerance: number;
  /** Maximum amount difference as a fraction (default: 0.01 = 1%) */
  readonly amountTolerance: number;
  /** Minimum confidence score to consider a fuzzy match (default: 70) */
  readonly minFuzzyConfidence: number;
  /** Fuse.js threshold for invoice number fuzzy matching (default: 0.3) */
  readonly invoiceNumberFuzzyThreshold: number;
}

const DEFAULT_CONFIG: MatchingConfig = {
  dateTolerance: 3,
  amountTolerance: 0.01,
  minFuzzyConfidence: 70,
  invoiceNumberFuzzyThreshold: 0.3,
};

// ---------------------------------------------------------------------------
// Invoice Matcher
// ---------------------------------------------------------------------------

/**
 * GST Invoice Matcher.
 * Reconciles purchase register invoices against GSTR-2B entries
 * using a multi-pass matching algorithm.
 */
export class InvoiceMatcher {
  private readonly config: MatchingConfig;

  constructor(config?: Partial<MatchingConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Perform bulk reconciliation of invoices against GSTR-2B entries.
   * Uses a multi-pass approach for O(n log n) performance:
   *   Pass 1: Exact match using composite key index
   *   Pass 2: Fuzzy match on unmatched entries
   *   Pass 3: Classify remaining as only-in-books or only-in-GSTR-2B
   *
   * @param invoices - Purchase register invoices
   * @param gstr2bEntries - GSTR-2B entries from the GST portal
   * @returns Array of MatchResult covering all invoices and entries
   *
   * @example
   * ```ts
   * const matcher = new InvoiceMatcher({ dateTolerance: 5 });
   * const results = matcher.reconcile(purchaseInvoices, gstr2bData);
   * const matched = results.filter(r => r.category === 'EXACT_MATCH');
   * ```
   */
  reconcile(
    invoices: readonly Invoice[],
    gstr2bEntries: readonly GSTR2BEntry[],
  ): MatchResult[] {
    const results: MatchResult[] = [];
    const unmatchedInvoices = new Map<string, Invoice>();
    const unmatchedGSTR2B = new Map<string, GSTR2BEntry>();

    // Index all entries
    for (const inv of invoices) {
      unmatchedInvoices.set(inv.invoiceId, inv);
    }
    for (const entry of gstr2bEntries) {
      unmatchedGSTR2B.set(entry.referenceId, entry);
    }

    // Pass 1: Exact match using composite key (GSTIN + InvoiceNo + Amount + Date)
    const gstr2bIndex = this.buildExactMatchIndex(gstr2bEntries);

    for (const invoice of invoices) {
      const key = this.buildCompositeKey(
        invoice.supplierGSTIN,
        invoice.invoiceNumber,
        invoice.totalValue,
        invoice.invoiceDate,
      );

      const match = gstr2bIndex.get(key);
      if (match) {
        results.push(this.createExactMatchResult(invoice, match));
        unmatchedInvoices.delete(invoice.invoiceId);
        unmatchedGSTR2B.delete(match.referenceId);
        gstr2bIndex.delete(key);
      }
    }

    // Pass 2: Fuzzy match on remaining entries
    if (unmatchedInvoices.size > 0 && unmatchedGSTR2B.size > 0) {
      const fuzzyResults = this.fuzzyMatch(
        Array.from(unmatchedInvoices.values()),
        Array.from(unmatchedGSTR2B.values()),
      );

      for (const result of fuzzyResults) {
        if (result.confidence >= this.config.minFuzzyConfidence) {
          results.push(result);
          if (result.invoice) unmatchedInvoices.delete(result.invoice.invoiceId);
          if (result.gstr2bEntry) unmatchedGSTR2B.delete(result.gstr2bEntry.referenceId);
        }
      }
    }

    // Pass 3: Classify remaining unmatched
    for (const invoice of unmatchedInvoices.values()) {
      results.push(this.createUnmatchedBookResult(invoice));
    }

    for (const entry of unmatchedGSTR2B.values()) {
      results.push(this.createUnmatchedGSTR2BResult(entry));
    }

    return results;
  }

  /**
   * Perform exact match check between a single invoice and GSTR-2B entry.
   *
   * @param invoice - The purchase invoice
   * @param entry - The GSTR-2B entry
   * @returns Whether they are an exact match
   */
  isExactMatch(invoice: Invoice, entry: GSTR2BEntry): boolean {
    return (
      invoice.supplierGSTIN === entry.supplierGSTIN &&
      this.normalizeInvoiceNumber(invoice.invoiceNumber) ===
        this.normalizeInvoiceNumber(entry.invoiceNumber) &&
      Math.abs(invoice.totalValue - entry.totalValue) < 0.01 &&
      invoice.invoiceDate === entry.invoiceDate
    );
  }

  /**
   * Calculate the confidence score for a potential match.
   * Evaluates GSTIN match, invoice number similarity, amount proximity, and date proximity.
   *
   * @param invoice - The purchase invoice
   * @param entry - The GSTR-2B entry
   * @returns Confidence score (0-100)
   */
  calculateConfidence(invoice: Invoice, entry: GSTR2BEntry): number {
    let score = 0;

    // GSTIN match (mandatory — must match)
    if (invoice.supplierGSTIN !== entry.supplierGSTIN) {
      return 0;
    }
    score += 30;

    // Invoice number similarity
    const invNumSimilarity = this.calculateStringSimilarity(
      this.normalizeInvoiceNumber(invoice.invoiceNumber),
      this.normalizeInvoiceNumber(entry.invoiceNumber),
    );
    score += invNumSimilarity * 30;

    // Amount proximity
    const amountDiff = Math.abs(invoice.totalValue - entry.totalValue);
    const amountThreshold = invoice.totalValue * this.config.amountTolerance;
    if (amountDiff < 0.01) {
      score += 25;
    } else if (amountDiff <= amountThreshold) {
      score += 25 * (1 - amountDiff / amountThreshold);
    }

    // Date proximity
    const dateDiffDays = this.dateDifferenceInDays(invoice.invoiceDate, entry.invoiceDate);
    if (dateDiffDays === 0) {
      score += 15;
    } else if (dateDiffDays <= this.config.dateTolerance) {
      score += 15 * (1 - dateDiffDays / this.config.dateTolerance);
    }

    return Math.round(score);
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Build a hash index for O(1) exact match lookups.
   */
  private buildExactMatchIndex(entries: readonly GSTR2BEntry[]): Map<string, GSTR2BEntry> {
    const index = new Map<string, GSTR2BEntry>();
    for (const entry of entries) {
      const key = this.buildCompositeKey(
        entry.supplierGSTIN,
        entry.invoiceNumber,
        entry.totalValue,
        entry.invoiceDate,
      );
      index.set(key, entry);
    }
    return index;
  }

  /**
   * Build a composite key for exact match indexing.
   */
  private buildCompositeKey(
    gstin: string,
    invoiceNumber: string,
    totalValue: number,
    date: string,
  ): string {
    const normalizedInvNum = this.normalizeInvoiceNumber(invoiceNumber);
    const roundedValue = Math.round(totalValue * 100); // Round to paisa
    return `${gstin}|${normalizedInvNum}|${roundedValue}|${date}`;
  }

  /**
   * Normalize invoice numbers for comparison.
   * Removes common prefixes, leading zeros, and special characters.
   */
  private normalizeInvoiceNumber(invNum: string): string {
    return invNum
      .toUpperCase()
      .replace(/^(INV|INVOICE|BILL|TAX)[-/\s]*/i, '')
      .replace(/[^A-Z0-9]/g, '')
      .replace(/^0+/, '');
  }

  /**
   * Perform fuzzy matching using Fuse.js on unmatched entries.
   */
  private fuzzyMatch(
    invoices: readonly Invoice[],
    gstr2bEntries: readonly GSTR2BEntry[],
  ): MatchResult[] {
    const results: MatchResult[] = [];
    const matchedGSTR2BIds = new Set<string>();

    // Group GSTR-2B entries by GSTIN for faster lookup
    const gstr2bByGSTIN = new Map<string, GSTR2BEntry[]>();
    for (const entry of gstr2bEntries) {
      const existing = gstr2bByGSTIN.get(entry.supplierGSTIN) ?? [];
      existing.push(entry);
      gstr2bByGSTIN.set(entry.supplierGSTIN, existing);
    }

    for (const invoice of invoices) {
      const candidates = gstr2bByGSTIN.get(invoice.supplierGSTIN) ?? [];
      const unmatched = candidates.filter((c) => !matchedGSTR2BIds.has(c.referenceId));

      if (unmatched.length === 0) continue;

      // Use Fuse.js for invoice number fuzzy search
      const fuse = new Fuse(unmatched, {
        keys: ['invoiceNumber'],
        threshold: this.config.invoiceNumberFuzzyThreshold,
        includeScore: true,
      });

      const fuseResults = fuse.search(invoice.invoiceNumber);

      // Evaluate each candidate
      let bestMatch: { entry: GSTR2BEntry; confidence: number } | null = null;

      for (const fuseResult of fuseResults) {
        const entry = fuseResult.item;
        const confidence = this.calculateConfidence(invoice, entry);

        if (confidence >= this.config.minFuzzyConfidence) {
          if (!bestMatch || confidence > bestMatch.confidence) {
            bestMatch = { entry, confidence };
          }
        }
      }

      // Also check by amount proximity even if invoice numbers don't fuzzy match
      for (const entry of unmatched) {
        if (matchedGSTR2BIds.has(entry.referenceId)) continue;
        const confidence = this.calculateConfidence(invoice, entry);
        if (confidence >= this.config.minFuzzyConfidence) {
          if (!bestMatch || confidence > bestMatch.confidence) {
            bestMatch = { entry, confidence };
          }
        }
      }

      if (bestMatch) {
        results.push(this.createFuzzyMatchResult(invoice, bestMatch.entry, bestMatch.confidence));
        matchedGSTR2BIds.add(bestMatch.entry.referenceId);
      }
    }

    return results;
  }

  /**
   * Calculate string similarity using Levenshtein distance ratio.
   */
  private calculateStringSimilarity(s1: string, s2: string): number {
    if (s1 === s2) return 1;
    if (s1.length === 0 || s2.length === 0) return 0;

    const maxLen = Math.max(s1.length, s2.length);
    const distance = this.levenshteinDistance(s1, s2);
    return 1 - distance / maxLen;
  }

  /**
   * Compute Levenshtein distance between two strings.
   */
  private levenshteinDistance(s1: string, s2: string): number {
    const m = s1.length;
    const n = s2.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0) as number[]);

    for (let i = 0; i <= m; i++) dp[i]![0] = i;
    for (let j = 0; j <= n; j++) dp[0]![j] = j;

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
        dp[i]![j] = Math.min(
          dp[i - 1]![j]! + 1,
          dp[i]![j - 1]! + 1,
          dp[i - 1]![j - 1]! + cost,
        );
      }
    }

    return dp[m]![n]!;
  }

  /**
   * Calculate the absolute difference in days between two ISO date strings.
   */
  private dateDifferenceInDays(date1: string, date2: string): number {
    const d1 = new Date(date1);
    const d2 = new Date(date2);
    const diffMs = Math.abs(d1.getTime() - d2.getTime());
    return Math.round(diffMs / (1000 * 60 * 60 * 24));
  }

  /**
   * Identify discrepancies between an invoice and a GSTR-2B entry.
   */
  private findDiscrepancies(invoice: Invoice, entry: GSTR2BEntry): MatchDiscrepancy[] {
    const discrepancies: MatchDiscrepancy[] = [];

    if (invoice.invoiceDate !== entry.invoiceDate) {
      const daysDiff = this.dateDifferenceInDays(invoice.invoiceDate, entry.invoiceDate);
      discrepancies.push({
        field: 'invoiceDate',
        bookValue: invoice.invoiceDate,
        gstr2bValue: entry.invoiceDate,
        deviation: `${daysDiff} day(s) difference`,
        withinTolerance: daysDiff <= this.config.dateTolerance,
      });
    }

    if (this.normalizeInvoiceNumber(invoice.invoiceNumber) !== this.normalizeInvoiceNumber(entry.invoiceNumber)) {
      discrepancies.push({
        field: 'invoiceNumber',
        bookValue: invoice.invoiceNumber,
        gstr2bValue: entry.invoiceNumber,
        deviation: 'Invoice number mismatch',
        withinTolerance: false,
      });
    }

    const amountDiff = Math.abs(invoice.totalValue - entry.totalValue);
    if (amountDiff >= 0.01) {
      const tolerance = invoice.totalValue * this.config.amountTolerance;
      discrepancies.push({
        field: 'totalValue',
        bookValue: invoice.totalValue,
        gstr2bValue: entry.totalValue,
        deviation: `₹${amountDiff.toFixed(2)} difference`,
        withinTolerance: amountDiff <= tolerance,
      });
    }

    // Check individual tax component differences
    const taxFields: Array<{ field: string; invKey: keyof Invoice; entryKey: keyof GSTR2BEntry }> = [
      { field: 'cgstAmount', invKey: 'cgstAmount', entryKey: 'cgstAmount' },
      { field: 'sgstAmount', invKey: 'sgstAmount', entryKey: 'sgstAmount' },
      { field: 'igstAmount', invKey: 'igstAmount', entryKey: 'igstAmount' },
      { field: 'cessAmount', invKey: 'cessAmount', entryKey: 'cessAmount' },
    ];

    for (const { field, invKey, entryKey } of taxFields) {
      const invVal = invoice[invKey] as number;
      const entryVal = entry[entryKey] as number;
      if (Math.abs(invVal - entryVal) >= 0.01) {
        discrepancies.push({
          field,
          bookValue: invVal,
          gstr2bValue: entryVal,
          deviation: `₹${Math.abs(invVal - entryVal).toFixed(2)} difference`,
          withinTolerance: Math.abs(invVal - entryVal) <= invVal * this.config.amountTolerance,
        });
      }
    }

    return discrepancies;
  }

  /**
   * Calculate ITC impact for a match result.
   */
  private calculateITCImpact(
    category: MatchCategory,
    invoice: Invoice | null,
    entry: GSTR2BEntry | null,
  ): ITCImpact {
    if (category === 'EXACT_MATCH' || category === 'FUZZY_MATCH') {
      const src = entry ?? invoice;
      if (!src) return this.zeroITC();

      return {
        cgstEligible: src.cgstAmount,
        sgstEligible: src.sgstAmount,
        igstEligible: src.igstAmount,
        cessEligible: src.cessAmount,
        totalEligible: src.cgstAmount + src.sgstAmount + src.igstAmount + src.cessAmount,
        atRisk: 0,
        riskReason: null,
      };
    }

    if (category === 'ONLY_IN_BOOKS' && invoice) {
      const totalITC = invoice.cgstAmount + invoice.sgstAmount + invoice.igstAmount + invoice.cessAmount;
      return {
        cgstEligible: 0,
        sgstEligible: 0,
        igstEligible: 0,
        cessEligible: 0,
        totalEligible: 0,
        atRisk: totalITC,
        riskReason: 'Invoice not reflected in GSTR-2B. Supplier may not have filed GSTR-1.',
      };
    }

    return this.zeroITC();
  }

  private zeroITC(): ITCImpact {
    return {
      cgstEligible: 0, sgstEligible: 0, igstEligible: 0, cessEligible: 0,
      totalEligible: 0, atRisk: 0, riskReason: null,
    };
  }

  /**
   * Determine the recommended action for a match result.
   */
  private determineAction(category: MatchCategory, entry: GSTR2BEntry | null): MatchAction {
    switch (category) {
      case 'EXACT_MATCH':
        return {
          type: entry?.itcAvailability === 'AVAILABLE' ? 'CLAIM_ITC' : 'HOLD_ITC',
          priority: 5,
          description: 'Exact match confirmed. Claim ITC in GSTR-3B.',
          deadline: null,
        };
      case 'FUZZY_MATCH':
        return {
          type: 'VERIFY_INVOICE',
          priority: 3,
          description: 'Minor discrepancies found. Verify with supplier and update records before claiming ITC.',
          deadline: null,
        };
      case 'AMOUNT_MISMATCH':
        return {
          type: 'FOLLOW_UP_VENDOR',
          priority: 2,
          description: 'Amount mismatch detected. Request credit/debit note from supplier.',
          deadline: null,
        };
      case 'ONLY_IN_BOOKS':
        return {
          type: 'FOLLOW_UP_VENDOR',
          priority: 1,
          description: 'Invoice not in GSTR-2B. Request supplier to file/amend GSTR-1. Do not claim ITC until reflected.',
          deadline: null,
        };
      case 'ONLY_IN_GSTR2B':
        return {
          type: 'VERIFY_INVOICE',
          priority: 2,
          description: 'Entry in GSTR-2B but not in purchase register. Verify if purchase was recorded.',
          deadline: null,
        };
      default:
        return {
          type: 'NO_ACTION',
          priority: 5,
          description: 'No action required.',
          deadline: null,
        };
    }
  }

  private createExactMatchResult(invoice: Invoice, entry: GSTR2BEntry): MatchResult {
    return {
      matchId: generateId('MATCH'),
      category: 'EXACT_MATCH',
      confidence: 100,
      invoice,
      gstr2bEntry: entry,
      discrepancies: [],
      itcImpact: this.calculateITCImpact('EXACT_MATCH', invoice, entry),
      action: this.determineAction('EXACT_MATCH', entry),
    };
  }

  private createFuzzyMatchResult(invoice: Invoice, entry: GSTR2BEntry, confidence: number): MatchResult {
    const discrepancies = this.findDiscrepancies(invoice, entry);
    const category: MatchCategory = discrepancies.some((d) => d.field === 'totalValue' && !d.withinTolerance)
      ? 'AMOUNT_MISMATCH'
      : 'FUZZY_MATCH';

    return {
      matchId: generateId('MATCH'),
      category,
      confidence,
      invoice,
      gstr2bEntry: entry,
      discrepancies,
      itcImpact: this.calculateITCImpact(category, invoice, entry),
      action: this.determineAction(category, entry),
    };
  }

  private createUnmatchedBookResult(invoice: Invoice): MatchResult {
    return {
      matchId: generateId('MATCH'),
      category: 'ONLY_IN_BOOKS',
      confidence: 0,
      invoice,
      gstr2bEntry: null,
      discrepancies: [],
      itcImpact: this.calculateITCImpact('ONLY_IN_BOOKS', invoice, null),
      action: this.determineAction('ONLY_IN_BOOKS', null),
    };
  }

  private createUnmatchedGSTR2BResult(entry: GSTR2BEntry): MatchResult {
    return {
      matchId: generateId('MATCH'),
      category: 'ONLY_IN_GSTR2B',
      confidence: 0,
      invoice: null,
      gstr2bEntry: entry,
      discrepancies: [],
      itcImpact: this.calculateITCImpact('ONLY_IN_GSTR2B', null, entry),
      action: this.determineAction('ONLY_IN_GSTR2B', entry),
    };
  }
}
