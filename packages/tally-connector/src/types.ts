/**
 * Tally Connector — Type Definitions
 *
 * Types for Tally Prime XML-over-HTTP integration.
 * Tally exposes data at http://localhost:9000 via XML requests.
 * TallyPrime 7.0+ also supports JSON, but XML is universal across
 * all Tally ERP 9 / TallyPrime versions in India.
 */

import { z } from 'zod';

// ─── Connection Config ────────────────────────────────────────────────────────

export interface TallyConnectionConfig {
  /** Tally HTTP host (default: localhost) */
  host: string;
  /** Tally HTTP port (default: 9000) */
  port: number;
  /** Company name in Tally to connect to */
  companyName: string;
  /** Connection timeout in ms (default: 10000) */
  timeoutMs: number;
}

export const DEFAULT_TALLY_CONFIG: TallyConnectionConfig = {
  host: 'localhost',
  port: 9000,
  companyName: '',
  timeoutMs: 10000,
};

// ─── Tally Request Types ──────────────────────────────────────────────────────

export type TallyRequestType =
  | 'COMPANY_INFO'
  | 'LEDGER_LIST'
  | 'LEDGER_DETAIL'
  | 'VOUCHER_LIST'
  | 'STOCK_ITEMS'
  | 'OUTSTANDING'
  | 'GST_SUMMARY'
  | 'TRIAL_BALANCE'
  | 'DAY_BOOK'
  | 'PROFIT_AND_LOSS'
  | 'BALANCE_SHEET';

// ─── Tally Data Models ────────────────────────────────────────────────────────

export interface TallyCompanyInfo {
  name: string;
  formalName: string;
  address: string;
  state: string;
  pincode: string;
  pan: string;
  gstin: string;
  booksFrom: string;
  financialYearFrom: string;
  financialYearTo: string;
  lastVoucherDate: string;
  tallyVersion: string;
}

export interface TallyLedger {
  name: string;
  parent: string;
  group: string;
  closingBalance: number;
  openingBalance: number;
  gstin?: string;
  pan?: string;
  address?: string;
  state?: string;
  pincode?: string;
  phone?: string;
  email?: string;
  creditPeriod?: number;
  billWise: boolean;
}

export interface TallyVoucher {
  voucherNumber: string;
  date: string;
  voucherType: string;
  narration: string;
  amount: number;
  partyName: string;
  ledgerEntries: TallyLedgerEntry[];
  isInvoice: boolean;
  gstin?: string;
  placeOfSupply?: string;
  gstRate?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  cess?: number;
}

export interface TallyLedgerEntry {
  ledgerName: string;
  amount: number;
  isDebit: boolean;
}

export interface TallyStockItem {
  name: string;
  parent: string;
  unit: string;
  openingQty: number;
  closingQty: number;
  openingValue: number;
  closingValue: number;
  gstRate: number;
  hsnCode: string;
}

export interface TallyOutstanding {
  partyName: string;
  amount: number;
  billDate: string;
  billNumber: string;
  dueDays: number;
  isReceivable: boolean;
}

export interface TallyGSTSummary {
  period: string;
  b2bSales: number;
  b2cSales: number;
  totalCGST: number;
  totalSGST: number;
  totalIGST: number;
  totalCess: number;
  inputCGST: number;
  inputSGST: number;
  inputIGST: number;
  netPayable: number;
}

export interface TallyTrialBalanceEntry {
  ledgerName: string;
  group: string;
  debit: number;
  credit: number;
  closingBalance: number;
}

// ─── Sync Status ──────────────────────────────────────────────────────────────

export type TallySyncStatus =
  | 'NOT_CONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'SYNCING'
  | 'SYNCED'
  | 'ERROR';

export interface TallySyncResult {
  status: TallySyncStatus;
  lastSyncAt: string | null;
  companyInfo: TallyCompanyInfo | null;
  counts: {
    ledgers: number;
    vouchers: number;
    stockItems: number;
    outstandings: number;
  };
  errors: string[];
  durationMs: number;
}

// ─── Validation Schemas ───────────────────────────────────────────────────────

export const tallyConnectionSchema = z.object({
  host: z.string().default('localhost'),
  port: z.number().int().min(1).max(65535).default(9000),
  companyName: z.string().min(1, 'Company name is required'),
  timeoutMs: z.number().int().min(1000).max(60000).default(10000),
});

export const tallySyncRequestSchema = z.object({
  clientId: z.string().uuid(),
  connectionConfig: tallyConnectionSchema,
  syncTypes: z.array(z.enum([
    'COMPANY_INFO',
    'LEDGER_LIST',
    'VOUCHER_LIST',
    'STOCK_ITEMS',
    'OUTSTANDING',
    'GST_SUMMARY',
    'TRIAL_BALANCE',
  ])).min(1),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});
