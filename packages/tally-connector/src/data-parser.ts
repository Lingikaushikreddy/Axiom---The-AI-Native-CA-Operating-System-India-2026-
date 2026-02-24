/**
 * Tally XML Response Parser
 *
 * Parses XML responses from Tally's HTTP endpoint into typed objects.
 * Uses a lightweight regex-based parser (no external XML library needed)
 * since Tally's XML is predictable and well-structured.
 *
 * For production deployments, consider using fast-xml-parser for
 * more robust handling of edge cases.
 */

import type {
  TallyCompanyInfo,
  TallyLedger,
  TallyVoucher,
  TallyLedgerEntry,
  TallyStockItem,
  TallyOutstanding,
  TallyGSTSummary,
  TallyTrialBalanceEntry,
} from './types.js';

// ─── Generic XML Helpers ──────────────────────────────────────────────────────

/**
 * Extract the text content of the first XML element with the given tag.
 */
function extractTag(xml: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const match = xml.match(regex);
  return match ? (match[1] ?? '').trim() : '';
}

/**
 * Extract all occurrences of a repeating element.
 */
function extractAllTags(xml: string, tag: string): string[] {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    results.push((match[1] ?? '').trim());
  }
  return results;
}

/**
 * Parse a Tally amount string (may have negative sign or Dr/Cr suffix).
 */
function parseAmount(str: string): number {
  if (!str) return 0;
  const cleaned = str.replace(/,/g, '').replace(/\s/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

// ─── Company Info Parser ──────────────────────────────────────────────────────

export function parseCompanyInfo(xml: string): TallyCompanyInfo | null {
  const company = extractTag(xml, 'COMPANY') || extractTag(xml, 'TALLYMESSAGE');
  if (!company) return null;

  return {
    name: extractTag(company, 'NAME') || extractTag(xml, 'SVCURRENTCOMPANY'),
    formalName: extractTag(company, 'FORMALNAME') || extractTag(company, 'NAME'),
    address: extractTag(company, 'ADDRESS'),
    state: extractTag(company, 'STATENAME'),
    pincode: extractTag(company, 'PINCODE'),
    pan: extractTag(company, 'INCOMETAXNUMBER'),
    gstin: extractTag(company, 'GSTIN') || extractTag(company, 'PARTYGSTIN'),
    booksFrom: extractTag(company, 'BOOKSFROM'),
    financialYearFrom: extractTag(company, 'STARTINGFROM'),
    financialYearTo: extractTag(company, 'ENDINGAT'),
    lastVoucherDate: extractTag(company, 'LASTVOUCHERDATE'),
    tallyVersion: extractTag(xml, 'TALLYVERSION') || 'Unknown',
  };
}

// ─── Ledger Parser ────────────────────────────────────────────────────────────

export function parseLedgers(xml: string): TallyLedger[] {
  const ledgerBlocks = extractAllTags(xml, 'LEDGER');
  return ledgerBlocks.map((block) => ({
    name: extractTag(block, 'NAME') || extractTag(block, 'LEDGERNAME'),
    parent: extractTag(block, 'PARENT'),
    group: extractTag(block, 'PARENT'), // In Tally, parent = group
    closingBalance: parseAmount(extractTag(block, 'CLOSINGBALANCE')),
    openingBalance: parseAmount(extractTag(block, 'OPENINGBALANCE')),
    gstin: extractTag(block, 'PARTYGSTIN') || undefined,
    pan: extractTag(block, 'INCOMETAXNUMBER') || undefined,
    address: extractTag(block, 'ADDRESS') || undefined,
    state: extractTag(block, 'STATENAME') || undefined,
    pincode: extractTag(block, 'PINCODE') || undefined,
    phone: extractTag(block, 'PHONE') || undefined,
    email: extractTag(block, 'EMAIL') || undefined,
    creditPeriod: parseInt(extractTag(block, 'CREDITPERIOD')) || undefined,
    billWise: extractTag(block, 'BILLWISE') === 'Yes',
  }));
}

// ─── Voucher Parser ───────────────────────────────────────────────────────────

export function parseVouchers(xml: string): TallyVoucher[] {
  const voucherBlocks = extractAllTags(xml, 'VOUCHER');
  return voucherBlocks.map((block) => {
    const entryBlocks = extractAllTags(block, 'LEDGERENTRIES.LIST') ||
                        extractAllTags(block, 'ALLLEDGERENTRIES.LIST');

    const ledgerEntries: TallyLedgerEntry[] = entryBlocks.map((entry) => {
      const amount = parseAmount(extractTag(entry, 'AMOUNT'));
      return {
        ledgerName: extractTag(entry, 'LEDGERNAME'),
        amount: Math.abs(amount),
        isDebit: amount > 0,
      };
    });

    const amount = parseAmount(extractTag(block, 'AMOUNT'));
    const cgst = parseAmount(extractTag(block, 'CGSTAMOUNT'));
    const sgst = parseAmount(extractTag(block, 'SGSTAMOUNT'));
    const igst = parseAmount(extractTag(block, 'IGSTAMOUNT'));

    return {
      voucherNumber: extractTag(block, 'VOUCHERNUMBER'),
      date: extractTag(block, 'DATE'),
      voucherType: extractTag(block, 'VOUCHERTYPENAME'),
      narration: extractTag(block, 'NARRATION'),
      amount: Math.abs(amount),
      partyName: extractTag(block, 'PARTYLEDGERNAME') || extractTag(block, 'PARTYNAME'),
      ledgerEntries,
      isInvoice: ['Sales', 'Purchase', 'Credit Note', 'Debit Note'].includes(
        extractTag(block, 'VOUCHERTYPENAME')
      ),
      gstin: extractTag(block, 'PARTYGSTIN') || undefined,
      placeOfSupply: extractTag(block, 'PLACEOFSUPPLY') || undefined,
      gstRate: parseAmount(extractTag(block, 'GSTRATE')) || undefined,
      cgst: cgst || undefined,
      sgst: sgst || undefined,
      igst: igst || undefined,
      cess: parseAmount(extractTag(block, 'CESSAMOUNT')) || undefined,
    };
  });
}

// ─── Stock Items Parser ───────────────────────────────────────────────────────

export function parseStockItems(xml: string): TallyStockItem[] {
  const itemBlocks = extractAllTags(xml, 'STOCKITEM');
  return itemBlocks.map((block) => ({
    name: extractTag(block, 'NAME'),
    parent: extractTag(block, 'PARENT'),
    unit: extractTag(block, 'BASEUNITS'),
    openingQty: parseAmount(extractTag(block, 'OPENINGBALANCE')),
    closingQty: parseAmount(extractTag(block, 'CLOSINGBALANCE')),
    openingValue: parseAmount(extractTag(block, 'OPENINGVALUE')),
    closingValue: parseAmount(extractTag(block, 'CLOSINGVALUE')),
    gstRate: parseAmount(extractTag(block, 'GSTRATE')),
    hsnCode: extractTag(block, 'HSNCODE'),
  }));
}

// ─── Outstanding Parser ───────────────────────────────────────────────────────

export function parseOutstandings(xml: string): TallyOutstanding[] {
  const billBlocks = extractAllTags(xml, 'BILL');
  return billBlocks.map((block) => {
    const amount = parseAmount(extractTag(block, 'CLOSINGBALANCE') || extractTag(block, 'AMOUNT'));
    return {
      partyName: extractTag(block, 'LEDGERNAME') || extractTag(block, 'PARTYNAME'),
      amount: Math.abs(amount),
      billDate: extractTag(block, 'BILLDATE'),
      billNumber: extractTag(block, 'NAME') || extractTag(block, 'BILLNUMBER'),
      dueDays: parseInt(extractTag(block, 'DUEDAYS')) || 0,
      isReceivable: amount > 0,
    };
  });
}

// ─── GST Summary Parser ──────────────────────────────────────────────────────

export function parseGSTSummary(xml: string): TallyGSTSummary | null {
  const gst = extractTag(xml, 'GSTRSUMMARY') || extractTag(xml, 'GSTR1SUMMARY') || xml;

  return {
    period: extractTag(gst, 'PERIOD') || 'Current',
    b2bSales: parseAmount(extractTag(gst, 'B2BSALES')),
    b2cSales: parseAmount(extractTag(gst, 'B2CSALES')),
    totalCGST: parseAmount(extractTag(gst, 'TOTALCGST')),
    totalSGST: parseAmount(extractTag(gst, 'TOTALSGST')),
    totalIGST: parseAmount(extractTag(gst, 'TOTALIGST')),
    totalCess: parseAmount(extractTag(gst, 'TOTALCESS')),
    inputCGST: parseAmount(extractTag(gst, 'INPUTCGST')),
    inputSGST: parseAmount(extractTag(gst, 'INPUTSGST')),
    inputIGST: parseAmount(extractTag(gst, 'INPUTIGST')),
    netPayable: parseAmount(extractTag(gst, 'NETPAYABLE')),
  };
}

// ─── Trial Balance Parser ─────────────────────────────────────────────────────

export function parseTrialBalance(xml: string): TallyTrialBalanceEntry[] {
  const entryBlocks = extractAllTags(xml, 'TRIALBALANCEENTRY') || extractAllTags(xml, 'LEDGER');
  return entryBlocks.map((block) => {
    const debit = parseAmount(extractTag(block, 'DEBIT') || extractTag(block, 'DRAMT'));
    const credit = parseAmount(extractTag(block, 'CREDIT') || extractTag(block, 'CRAMT'));
    return {
      ledgerName: extractTag(block, 'NAME') || extractTag(block, 'LEDGERNAME'),
      group: extractTag(block, 'GROUP') || extractTag(block, 'PARENT'),
      debit,
      credit,
      closingBalance: debit - credit,
    };
  });
}

// ─── Error Parser ─────────────────────────────────────────────────────────────

/**
 * Check if Tally response contains an error.
 */
export function parseTallyError(xml: string): string | null {
  const error = extractTag(xml, 'LINEERROR') || extractTag(xml, 'ERROR');
  return error || null;
}
