/**
 * Tally XML Request Builder
 *
 * Constructs TDL (Tally Definition Language) XML payloads that Tally
 * understands via its HTTP endpoint (default: localhost:9000).
 *
 * Tally accepts XML POST requests and returns XML responses.
 * This module builds the standard collection requests for:
 *   - Company info, Ledgers, Vouchers, Stock Items, Outstandings
 *   - GST summaries, Trial Balance, Day Book
 *
 * Reference: Tally Developer → Integration Capabilities → XML/HTTP
 */

import type { TallyRequestType, TallyConnectionConfig } from './types.js';

/**
 * Wraps inner XML with Tally ENVELOPE + HEADER for export requests.
 */
function wrapEnvelope(body: string, companyName: string): string {
  return `<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <EXPORTDATA>
      <REQUESTDESC>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
          <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        </STATICVARIABLES>
        ${body}
      </REQUESTDESC>
    </EXPORTDATA>
  </BODY>
</ENVELOPE>`;
}

/**
 * Build XML request for fetching company information.
 */
function buildCompanyInfoRequest(companyName: string): string {
  return wrapEnvelope(
    `<REPORTNAME>List of Companies</REPORTNAME>`,
    companyName
  );
}

/**
 * Build XML request for fetching all ledgers with balances.
 */
function buildLedgerListRequest(companyName: string): string {
  return wrapEnvelope(
    `<REPORTNAME>List of Ledgers</REPORTNAME>
    <STATICVARIABLES>
      <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
    </STATICVARIABLES>`,
    companyName
  );
}

/**
 * Build XML request for fetching vouchers within a date range.
 * Voucher types include: Sales, Purchase, Receipt, Payment, Journal, Contra, Credit Note, Debit Note
 */
function buildVoucherListRequest(
  companyName: string,
  fromDate?: string,
  toDate?: string
): string {
  const dateFilter =
    fromDate && toDate
      ? `<SVFROMDATE>${formatTallyDate(fromDate)}</SVFROMDATE>
         <SVTODATE>${formatTallyDate(toDate)}</SVTODATE>`
      : '';

  return wrapEnvelope(
    `<REPORTNAME>Day Book</REPORTNAME>
    <STATICVARIABLES>
      <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
      ${dateFilter}
    </STATICVARIABLES>`,
    companyName
  );
}

/**
 * Build XML request for fetching stock items.
 */
function buildStockItemsRequest(companyName: string): string {
  return wrapEnvelope(
    `<REPORTNAME>List of Stock Items</REPORTNAME>`,
    companyName
  );
}

/**
 * Build XML request for fetching outstanding receivables/payables.
 */
function buildOutstandingRequest(companyName: string): string {
  return wrapEnvelope(
    `<REPORTNAME>Bills Receivable</REPORTNAME>`,
    companyName
  );
}

/**
 * Build XML request for GST computation summary.
 */
function buildGSTSummaryRequest(companyName: string): string {
  return wrapEnvelope(
    `<REPORTNAME>GSTR1</REPORTNAME>
    <STATICVARIABLES>
      <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
      <GSTREPORTTYPE>GSTR1</GSTREPORTTYPE>
    </STATICVARIABLES>`,
    companyName
  );
}

/**
 * Build XML request for trial balance.
 */
function buildTrialBalanceRequest(companyName: string): string {
  return wrapEnvelope(
    `<REPORTNAME>Trial Balance</REPORTNAME>`,
    companyName
  );
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Build the appropriate XML request for the given request type.
 */
export function buildTallyXmlRequest(
  type: TallyRequestType,
  config: TallyConnectionConfig,
  options?: { fromDate?: string; toDate?: string }
): string {
  switch (type) {
    case 'COMPANY_INFO':
      return buildCompanyInfoRequest(config.companyName);
    case 'LEDGER_LIST':
    case 'LEDGER_DETAIL':
      return buildLedgerListRequest(config.companyName);
    case 'VOUCHER_LIST':
    case 'DAY_BOOK':
      return buildVoucherListRequest(config.companyName, options?.fromDate, options?.toDate);
    case 'STOCK_ITEMS':
      return buildStockItemsRequest(config.companyName);
    case 'OUTSTANDING':
      return buildOutstandingRequest(config.companyName);
    case 'GST_SUMMARY':
      return buildGSTSummaryRequest(config.companyName);
    case 'TRIAL_BALANCE':
    case 'PROFIT_AND_LOSS':
    case 'BALANCE_SHEET':
      return buildTrialBalanceRequest(config.companyName);
    default:
      throw new Error(`Unsupported Tally request type: ${type}`);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Escape XML special characters.
 */
function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Format a date string (YYYY-MM-DD) to Tally's expected format (YYYYMMDD).
 */
function formatTallyDate(dateStr: string): string {
  return dateStr.replace(/-/g, '');
}

/**
 * Build a simple ping request to check if Tally is running.
 */
export function buildTallyPingRequest(): string {
  return `<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <EXPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>List of Companies</REPORTNAME>
      </REQUESTDESC>
    </EXPORTDATA>
  </BODY>
</ENVELOPE>`;
}
