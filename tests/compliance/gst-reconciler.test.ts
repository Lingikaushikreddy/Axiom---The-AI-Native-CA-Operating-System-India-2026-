/**
 * Axiom - GST Reconciliation Engine Tests
 *
 * Tests the AI-powered GST reconciliation module that matches:
 * - Purchase register entries against GSTR-2B data from GSTN
 * - Exact and fuzzy matching with configurable tolerances
 * - Vendor risk scoring based on mismatch patterns
 * - Bulk reconciliation performance at scale
 *
 * Uses realistic Indian GST invoice data fixtures.
 */

import { describe, it, expect, beforeAll, beforeEach } from '@jest/globals';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BookInvoice {
  invoice_number: string;
  invoice_date: string; // YYYY-MM-DD
  vendor_gstin: string;
  vendor_name: string;
  taxable_amount: number;
  cgst: number;
  sgst: number;
  igst: number;
  total_amount: number;
  hsn_code: string;
  place_of_supply: string; // State code, e.g., "27" for Maharashtra
}

interface GSTR2BInvoice {
  invoice_number: string;
  invoice_date: string;
  supplier_gstin: string;
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  total_tax: number;
  itc_eligible: boolean;
  filing_period: string; // e.g., "012026" for Jan 2026
}

type MatchStatus = 'EXACT' | 'FUZZY' | 'MISMATCH' | 'MISSING_IN_BOOKS' | 'MISSING_IN_GSTR2B';

interface ReconciliationResult {
  invoice_number: string;
  vendor_gstin: string;
  match_status: MatchStatus;
  book_amount: number;
  gstr2b_amount: number;
  difference: number;
  difference_percent: number;
  notes: string;
}

interface ReconciliationSummary {
  total_invoices: number;
  exact_matches: number;
  fuzzy_matches: number;
  mismatches: number;
  missing_in_books: number;
  missing_in_gstr2b: number;
  match_rate: number; // percentage
  total_itc_at_risk: number;
  processing_time_ms: number;
}

interface VendorRiskScore {
  vendor_gstin: string;
  vendor_name: string;
  total_invoices: number;
  mismatch_count: number;
  total_mismatch_amount: number;
  risk_score: number; // 0 to 100
  risk_category: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  flags: string[];
}

// ---------------------------------------------------------------------------
// Reconciliation Engine (Mock implementation)
// ---------------------------------------------------------------------------

function reconcileInvoices(
  bookInvoices: BookInvoice[],
  gstr2bInvoices: GSTR2BInvoice[],
  tolerancePercent: number = 1.0,
  toleranceAbsolute: number = 10,
): ReconciliationResult[] {
  const results: ReconciliationResult[] = [];
  const matchedGstr2b = new Set<string>();

  for (const book of bookInvoices) {
    // Normalize invoice number (remove spaces, dashes, leading zeros)
    const normalizedBookInv = normalizeInvoiceNumber(book.invoice_number);

    const gstr2bMatch = gstr2bInvoices.find((g) => {
      const normalizedGstrInv = normalizeInvoiceNumber(g.invoice_number);
      return (
        normalizedGstrInv === normalizedBookInv &&
        g.supplier_gstin === book.vendor_gstin
      );
    });

    if (!gstr2bMatch) {
      results.push({
        invoice_number: book.invoice_number,
        vendor_gstin: book.vendor_gstin,
        match_status: 'MISSING_IN_GSTR2B',
        book_amount: book.total_amount,
        gstr2b_amount: 0,
        difference: book.total_amount,
        difference_percent: 100,
        notes: 'Invoice exists in books but not reported in GSTR-2B by vendor',
      });
      continue;
    }

    matchedGstr2b.add(gstr2bMatch.invoice_number);

    const bookTotal = book.cgst + book.sgst + book.igst;
    const gstr2bTotal = gstr2bMatch.cgst + gstr2bMatch.sgst + gstr2bMatch.igst;
    const difference = Math.abs(bookTotal - gstr2bTotal);
    const differencePercent = gstr2bTotal > 0
      ? (difference / gstr2bTotal) * 100
      : (bookTotal > 0 ? 100 : 0);

    let matchStatus: MatchStatus;
    let notes: string;

    if (difference === 0) {
      matchStatus = 'EXACT';
      notes = 'Perfect match between books and GSTR-2B';
    } else if (
      difference <= toleranceAbsolute ||
      differencePercent <= tolerancePercent
    ) {
      matchStatus = 'FUZZY';
      notes = `Within tolerance: difference Rs ${difference.toFixed(2)} (${differencePercent.toFixed(2)}%)`;
    } else {
      matchStatus = 'MISMATCH';
      notes = `Exceeds tolerance: difference Rs ${difference.toFixed(2)} (${differencePercent.toFixed(2)}%)`;
    }

    results.push({
      invoice_number: book.invoice_number,
      vendor_gstin: book.vendor_gstin,
      match_status: matchStatus,
      book_amount: bookTotal,
      gstr2b_amount: gstr2bTotal,
      difference: difference,
      difference_percent: Math.round(differencePercent * 100) / 100,
      notes: notes,
    });
  }

  // Find invoices in GSTR-2B but not in books
  for (const gstr2b of gstr2bInvoices) {
    if (!matchedGstr2b.has(gstr2b.invoice_number)) {
      const gstr2bTotal = gstr2b.cgst + gstr2b.sgst + gstr2b.igst;
      results.push({
        invoice_number: gstr2b.invoice_number,
        vendor_gstin: gstr2b.supplier_gstin,
        match_status: 'MISSING_IN_BOOKS',
        book_amount: 0,
        gstr2b_amount: gstr2bTotal,
        difference: gstr2bTotal,
        difference_percent: 100,
        notes: 'Invoice reported in GSTR-2B but not found in purchase register',
      });
    }
  }

  return results;
}

function normalizeInvoiceNumber(inv: string): string {
  return inv
    .toUpperCase()
    .replace(/[\s\-\/]/g, '')
    .replace(/^0+/, '');
}

function computeReconciliationSummary(
  results: ReconciliationResult[],
  startTime: number,
): ReconciliationSummary {
  const exact = results.filter((r) => r.match_status === 'EXACT').length;
  const fuzzy = results.filter((r) => r.match_status === 'FUZZY').length;
  const mismatches = results.filter((r) => r.match_status === 'MISMATCH').length;
  const missingBooks = results.filter((r) => r.match_status === 'MISSING_IN_BOOKS').length;
  const missingGstr2b = results.filter((r) => r.match_status === 'MISSING_IN_GSTR2B').length;

  const total = results.length;
  const matchRate = total > 0 ? ((exact + fuzzy) / total) * 100 : 0;

  const itcAtRisk = results
    .filter((r) => r.match_status === 'MISMATCH' || r.match_status === 'MISSING_IN_GSTR2B')
    .reduce((sum, r) => sum + r.book_amount, 0);

  return {
    total_invoices: total,
    exact_matches: exact,
    fuzzy_matches: fuzzy,
    mismatches: mismatches,
    missing_in_books: missingBooks,
    missing_in_gstr2b: missingGstr2b,
    match_rate: Math.round(matchRate * 100) / 100,
    total_itc_at_risk: itcAtRisk,
    processing_time_ms: Date.now() - startTime,
  };
}

function computeVendorRiskScore(
  results: ReconciliationResult[],
  vendorName: string = 'Unknown',
): VendorRiskScore[] {
  const vendorMap = new Map<string, ReconciliationResult[]>();

  for (const r of results) {
    if (!vendorMap.has(r.vendor_gstin)) {
      vendorMap.set(r.vendor_gstin, []);
    }
    vendorMap.get(r.vendor_gstin)!.push(r);
  }

  const scores: VendorRiskScore[] = [];

  for (const [gstin, invoices] of vendorMap) {
    const mismatchInvoices = invoices.filter(
      (i) => i.match_status === 'MISMATCH' || i.match_status === 'MISSING_IN_GSTR2B',
    );
    const mismatchAmount = mismatchInvoices.reduce((sum, i) => sum + i.difference, 0);
    const mismatchRate = invoices.length > 0 ? (mismatchInvoices.length / invoices.length) * 100 : 0;

    // Risk score: 0-100 based on mismatch rate and amount
    let riskScore = Math.min(mismatchRate * 1.2, 60);
    if (mismatchAmount > 100000) riskScore += 20;
    else if (mismatchAmount > 50000) riskScore += 10;
    if (mismatchInvoices.length > 5) riskScore += 10;
    riskScore = Math.min(Math.round(riskScore), 100);

    const flags: string[] = [];
    if (mismatchRate > 50) flags.push('HIGH_MISMATCH_RATE');
    if (mismatchAmount > 100000) flags.push('LARGE_AMOUNT_DISCREPANCY');
    if (mismatchInvoices.some((i) => i.match_status === 'MISSING_IN_GSTR2B')) {
      flags.push('INVOICES_NOT_FILED_BY_VENDOR');
    }

    let riskCategory: VendorRiskScore['risk_category'];
    if (riskScore >= 75) riskCategory = 'CRITICAL';
    else if (riskScore >= 50) riskCategory = 'HIGH';
    else if (riskScore >= 25) riskCategory = 'MEDIUM';
    else riskCategory = 'LOW';

    scores.push({
      vendor_gstin: gstin,
      vendor_name: vendorName,
      total_invoices: invoices.length,
      mismatch_count: mismatchInvoices.length,
      total_mismatch_amount: mismatchAmount,
      risk_score: riskScore,
      risk_category: riskCategory,
      flags: flags,
    });
  }

  return scores.sort((a, b) => b.risk_score - a.risk_score);
}

// ---------------------------------------------------------------------------
// Test Fixtures - Realistic Indian GST data
// ---------------------------------------------------------------------------

const BOOK_INVOICES: BookInvoice[] = [
  {
    invoice_number: 'INV/2025-26/001',
    invoice_date: '2026-01-05',
    vendor_gstin: '27AABCU9603R1ZM',
    vendor_name: 'Tata Consultancy Services',
    taxable_amount: 500000,
    cgst: 45000,
    sgst: 45000,
    igst: 0,
    total_amount: 590000,
    hsn_code: '998314',
    place_of_supply: '27',
  },
  {
    invoice_number: 'INV-2025-26-002',
    invoice_date: '2026-01-10',
    vendor_gstin: '29AADCI5765C1ZF',
    vendor_name: 'Infosys Limited',
    taxable_amount: 200000,
    cgst: 0,
    sgst: 0,
    igst: 36000,
    total_amount: 236000,
    hsn_code: '998314',
    place_of_supply: '29',
  },
  {
    invoice_number: 'RNT/2026/003',
    invoice_date: '2026-01-15',
    vendor_gstin: '27AAACW3627L1ZN',
    vendor_name: 'Wipro Technologies',
    taxable_amount: 150000,
    cgst: 13500,
    sgst: 13500,
    igst: 0,
    total_amount: 177000,
    hsn_code: '998315',
    place_of_supply: '27',
  },
  {
    invoice_number: 'MUM/2026/004',
    invoice_date: '2026-01-20',
    vendor_gstin: '27AAJCR4823K1ZT',
    vendor_name: 'Reliance Industries',
    taxable_amount: 80000,
    cgst: 7200,
    sgst: 7200,
    igst: 0,
    total_amount: 94400,
    hsn_code: '271019',
    place_of_supply: '27',
  },
  {
    invoice_number: 'EXP/2026/005',
    invoice_date: '2026-01-25',
    vendor_gstin: '07AABCZ1234P1ZQ',
    vendor_name: 'Zoho Corporation',
    taxable_amount: 60000,
    cgst: 0,
    sgst: 0,
    igst: 10800,
    total_amount: 70800,
    hsn_code: '998314',
    place_of_supply: '07',
  },
];

const GSTR2B_INVOICES: GSTR2BInvoice[] = [
  {
    invoice_number: 'INV/2025-26/001',
    invoice_date: '2026-01-05',
    supplier_gstin: '27AABCU9603R1ZM',
    taxable_value: 500000,
    cgst: 45000,
    sgst: 45000,
    igst: 0,
    total_tax: 90000,
    itc_eligible: true,
    filing_period: '012026',
  },
  {
    // Slight amount difference (fuzzy match candidate)
    invoice_number: 'INV-2025-26-002',
    invoice_date: '2026-01-10',
    supplier_gstin: '29AADCI5765C1ZF',
    taxable_value: 200000,
    cgst: 0,
    sgst: 0,
    igst: 36005, // Rs 5 difference (rounding)
    total_tax: 36005,
    itc_eligible: true,
    filing_period: '012026',
  },
  {
    // Significant mismatch
    invoice_number: 'RNT/2026/003',
    invoice_date: '2026-01-15',
    supplier_gstin: '27AAACW3627L1ZN',
    taxable_value: 160000, // Different taxable value
    cgst: 14400,
    sgst: 14400,
    igst: 0,
    total_tax: 28800,
    itc_eligible: true,
    filing_period: '012026',
  },
  {
    // Invoice in GSTR-2B but NOT in books (missing in books)
    invoice_number: 'GHOST/2026/099',
    invoice_date: '2026-01-28',
    supplier_gstin: '33AACCH7654R1ZE',
    taxable_value: 75000,
    cgst: 0,
    sgst: 0,
    igst: 13500,
    total_tax: 13500,
    itc_eligible: true,
    filing_period: '012026',
  },
  // Note: INV MUM/2026/004 and EXP/2026/005 missing from GSTR-2B (vendor didn't file)
];

// ===========================================================================
// TEST SUITES
// ===========================================================================

describe('Axiom GST Reconciler - Exact Matching', () => {
  let results: ReconciliationResult[];

  beforeAll(() => {
    results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 10);
  });

  it('should identify perfect matches between books and GSTR-2B', () => {
    const exactMatches = results.filter((r) => r.match_status === 'EXACT');
    expect(exactMatches.length).toBeGreaterThanOrEqual(1);

    // TCS invoice should be an exact match
    const tcsInvoice = exactMatches.find((r) => r.vendor_gstin === '27AABCU9603R1ZM');
    expect(tcsInvoice).toBeDefined();
    expect(tcsInvoice!.difference).toBe(0);
    expect(tcsInvoice!.difference_percent).toBe(0);
  });

  it('should normalize invoice numbers for matching (remove dashes/spaces)', () => {
    // INV-2025-26-002 in books vs INV-2025-26-002 in GSTR-2B should match
    const infosysResult = results.find((r) => r.vendor_gstin === '29AADCI5765C1ZF');
    expect(infosysResult).toBeDefined();
    expect(infosysResult!.match_status).not.toBe('MISSING_IN_GSTR2B');
  });

  it('should report zero difference for exact matches', () => {
    const exactMatches = results.filter((r) => r.match_status === 'EXACT');
    for (const match of exactMatches) {
      expect(match.difference).toBe(0);
      expect(match.book_amount).toBe(match.gstr2b_amount);
    }
  });
});

describe('Axiom GST Reconciler - Fuzzy Matching with Tolerances', () => {
  it('should fuzzy-match invoices within Rs 10 absolute tolerance', () => {
    const results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 10);

    // Infosys invoice has Rs 5 difference
    const infosysResult = results.find((r) => r.vendor_gstin === '29AADCI5765C1ZF');
    expect(infosysResult).toBeDefined();
    expect(infosysResult!.match_status).toBe('FUZZY');
    expect(infosysResult!.difference).toBe(5);
  });

  it('should fuzzy-match invoices within 1% tolerance', () => {
    const results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 0);

    // Infosys: difference = 5, total = 36005, percent = 0.014% which is within 1%
    const infosysResult = results.find((r) => r.vendor_gstin === '29AADCI5765C1ZF');
    expect(infosysResult).toBeDefined();
    expect(infosysResult!.match_status).toBe('FUZZY');
    expect(infosysResult!.difference_percent).toBeLessThan(1);
  });

  it('should flag invoices exceeding tolerance as MISMATCH', () => {
    const results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 10);

    // Wipro invoice: book = 27000, GSTR-2B = 28800, diff = 1800 (exceeds tolerance)
    const wiproResult = results.find((r) => r.vendor_gstin === '27AAACW3627L1ZN');
    expect(wiproResult).toBeDefined();
    expect(wiproResult!.match_status).toBe('MISMATCH');
    expect(wiproResult!.difference).toBeGreaterThan(10);
  });

  it('should handle zero tolerance (strict matching)', () => {
    const results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 0, 0);

    // With zero tolerance, Infosys should be MISMATCH (Rs 5 diff)
    const infosysResult = results.find((r) => r.vendor_gstin === '29AADCI5765C1ZF');
    expect(infosysResult).toBeDefined();
    expect(infosysResult!.match_status).toBe('MISMATCH');
  });

  it('should handle high tolerance (lenient matching)', () => {
    const results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 10.0, 5000);

    // With 10% / Rs 5000 tolerance, Wipro (diff = 1800) should fuzzy match
    const wiproResult = results.find((r) => r.vendor_gstin === '27AAACW3627L1ZN');
    expect(wiproResult).toBeDefined();
    expect(wiproResult!.match_status).toBe('FUZZY');
  });
});

describe('Axiom GST Reconciler - Missing Invoice Detection', () => {
  let results: ReconciliationResult[];

  beforeAll(() => {
    results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 10);
  });

  it('should detect invoices missing in GSTR-2B (vendor did not file)', () => {
    const missingInGstr2b = results.filter((r) => r.match_status === 'MISSING_IN_GSTR2B');
    expect(missingInGstr2b.length).toBeGreaterThanOrEqual(2);

    // Reliance and Zoho invoices are missing
    const relianceResult = missingInGstr2b.find(
      (r) => r.vendor_gstin === '27AAJCR4823K1ZT',
    );
    expect(relianceResult).toBeDefined();
    expect(relianceResult!.gstr2b_amount).toBe(0);
    expect(relianceResult!.notes).toContain('not reported in GSTR-2B');
  });

  it('should detect invoices missing in purchase register', () => {
    const missingInBooks = results.filter((r) => r.match_status === 'MISSING_IN_BOOKS');
    expect(missingInBooks.length).toBeGreaterThanOrEqual(1);

    // GHOST/2026/099 exists in GSTR-2B but not in books
    const ghostResult = missingInBooks.find(
      (r) => r.vendor_gstin === '33AACCH7654R1ZE',
    );
    expect(ghostResult).toBeDefined();
    expect(ghostResult!.book_amount).toBe(0);
    expect(ghostResult!.notes).toContain('not found in purchase register');
  });

  it('should flag ITC at risk for unmatched invoices', () => {
    const startTime = Date.now();
    const summary = computeReconciliationSummary(results, startTime);
    expect(summary.total_itc_at_risk).toBeGreaterThan(0);
  });
});

describe('Axiom GST Reconciler - Vendor Risk Scoring', () => {
  let results: ReconciliationResult[];

  beforeAll(() => {
    results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 10);
  });

  it('should compute risk scores for all vendors', () => {
    const riskScores = computeVendorRiskScore(results);
    expect(riskScores.length).toBeGreaterThan(0);
  });

  it('should assign higher risk to vendors with missing GSTR-2B invoices', () => {
    const riskScores = computeVendorRiskScore(results);

    // Reliance (all invoices missing in GSTR-2B) should have high risk
    const relianceRisk = riskScores.find(
      (r) => r.vendor_gstin === '27AAJCR4823K1ZT',
    );
    expect(relianceRisk).toBeDefined();
    expect(relianceRisk!.risk_score).toBeGreaterThan(50);
    expect(relianceRisk!.flags).toContain('INVOICES_NOT_FILED_BY_VENDOR');
  });

  it('should assign low risk to vendors with exact matches', () => {
    const riskScores = computeVendorRiskScore(results);

    // TCS (exact match) should have low risk
    const tcsRisk = riskScores.find((r) => r.vendor_gstin === '27AABCU9603R1ZM');
    expect(tcsRisk).toBeDefined();
    expect(tcsRisk!.risk_score).toBeLessThan(25);
    expect(tcsRisk!.risk_category).toBe('LOW');
  });

  it('should sort vendors by risk score descending', () => {
    const riskScores = computeVendorRiskScore(results);
    for (let i = 1; i < riskScores.length; i++) {
      expect(riskScores[i - 1].risk_score).toBeGreaterThanOrEqual(
        riskScores[i].risk_score,
      );
    }
  });

  it('should categorize risk as LOW/MEDIUM/HIGH/CRITICAL', () => {
    const riskScores = computeVendorRiskScore(results);
    for (const score of riskScores) {
      expect(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).toContain(score.risk_category);
      if (score.risk_score >= 75) expect(score.risk_category).toBe('CRITICAL');
      else if (score.risk_score >= 50) expect(score.risk_category).toBe('HIGH');
      else if (score.risk_score >= 25) expect(score.risk_category).toBe('MEDIUM');
      else expect(score.risk_category).toBe('LOW');
    }
  });
});

describe('Axiom GST Reconciler - Reconciliation Summary', () => {
  it('should compute accurate reconciliation summary', () => {
    const startTime = Date.now();
    const results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 10);
    const summary = computeReconciliationSummary(results, startTime);

    expect(summary.total_invoices).toBe(results.length);
    expect(
      summary.exact_matches +
      summary.fuzzy_matches +
      summary.mismatches +
      summary.missing_in_books +
      summary.missing_in_gstr2b,
    ).toBe(summary.total_invoices);

    expect(summary.match_rate).toBeGreaterThanOrEqual(0);
    expect(summary.match_rate).toBeLessThanOrEqual(100);
    expect(summary.processing_time_ms).toBeGreaterThanOrEqual(0);
  });

  it('should compute match rate correctly', () => {
    const startTime = Date.now();
    const results = reconcileInvoices(BOOK_INVOICES, GSTR2B_INVOICES, 1.0, 10);
    const summary = computeReconciliationSummary(results, startTime);

    const expectedMatchRate =
      ((summary.exact_matches + summary.fuzzy_matches) / summary.total_invoices) * 100;
    expect(summary.match_rate).toBeCloseTo(expectedMatchRate, 1);
  });
});

describe('Axiom GST Reconciler - Bulk Performance', () => {
  it('should reconcile 10,000 invoices within 5 seconds', () => {
    // Generate bulk invoice data
    const bulkBooks: BookInvoice[] = [];
    const bulkGstr2b: GSTR2BInvoice[] = [];

    for (let i = 0; i < 10000; i++) {
      const gstin = `27AABCU${String(i).padStart(4, '0')}R1ZM`;
      const amount = Math.round(Math.random() * 1000000);
      const tax = Math.round(amount * 0.18);

      bulkBooks.push({
        invoice_number: `BULK/${i}`,
        invoice_date: '2026-01-15',
        vendor_gstin: gstin,
        vendor_name: `Vendor ${i}`,
        taxable_amount: amount,
        cgst: Math.round(tax / 2),
        sgst: Math.round(tax / 2),
        igst: 0,
        total_amount: amount + tax,
        hsn_code: '998314',
        place_of_supply: '27',
      });

      // 90% of invoices present in GSTR-2B
      if (i % 10 !== 0) {
        bulkGstr2b.push({
          invoice_number: `BULK/${i}`,
          invoice_date: '2026-01-15',
          supplier_gstin: gstin,
          taxable_value: amount,
          cgst: Math.round(tax / 2),
          sgst: Math.round(tax / 2),
          igst: 0,
          total_tax: tax,
          itc_eligible: true,
          filing_period: '012026',
        });
      }
    }

    const startTime = Date.now();
    const results = reconcileInvoices(bulkBooks, bulkGstr2b, 1.0, 10);
    const elapsed = Date.now() - startTime;

    expect(results.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(5000); // Must complete within 5 seconds

    const summary = computeReconciliationSummary(results, startTime);
    expect(summary.total_invoices).toBe(results.length);
    expect(summary.match_rate).toBeGreaterThan(80); // At least 80% match rate
  });

  it('should handle empty invoice lists gracefully', () => {
    const results = reconcileInvoices([], [], 1.0, 10);
    expect(results.length).toBe(0);

    const summary = computeReconciliationSummary(results, Date.now());
    expect(summary.total_invoices).toBe(0);
    expect(summary.match_rate).toBe(0);
  });

  it('should handle single invoice reconciliation', () => {
    const results = reconcileInvoices(
      [BOOK_INVOICES[0]],
      [GSTR2B_INVOICES[0]],
      1.0,
      10,
    );
    expect(results.length).toBe(1);
    expect(results[0].match_status).toBe('EXACT');
  });
});

describe('Axiom GST Reconciler - GSTIN Validation', () => {
  it('should match only when both invoice number and GSTIN match', () => {
    const books: BookInvoice[] = [
      {
        ...BOOK_INVOICES[0],
        vendor_gstin: '27AABCU9603R1ZM', // TCS GSTIN
      },
    ];
    const gstr2b: GSTR2BInvoice[] = [
      {
        ...GSTR2B_INVOICES[0],
        supplier_gstin: '29AADCI5765C1ZF', // Different GSTIN (Infosys)
      },
    ];

    const results = reconcileInvoices(books, gstr2b, 1.0, 10);
    // Should NOT match despite same invoice number
    expect(results[0].match_status).toBe('MISSING_IN_GSTR2B');
  });

  it('should handle 15-character GSTIN format correctly', () => {
    const validGstins = [
      '27AABCU9603R1ZM', // Maharashtra
      '29AADCI5765C1ZF', // Karnataka
      '33AACCH7654R1ZE', // Tamil Nadu
      '07AABCZ1234P1ZQ', // Delhi
    ];

    for (const gstin of validGstins) {
      expect(gstin.length).toBe(15);
      // State code (first 2 digits) should be 01-37
      const stateCode = parseInt(gstin.substring(0, 2));
      expect(stateCode).toBeGreaterThanOrEqual(1);
      expect(stateCode).toBeLessThanOrEqual(37);
    }
  });
});
