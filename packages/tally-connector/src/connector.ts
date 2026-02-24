/**
 * Tally Connector — Main Connection Class
 *
 * Manages the HTTP connection to Tally Prime running on localhost:9000.
 * Sends XML requests and parses responses into typed objects.
 *
 * Usage:
 *   const connector = new TallyConnector({ host: 'localhost', port: 9000, companyName: 'My Co' });
 *   const isAlive = await connector.ping();
 *   const ledgers = await connector.fetchLedgers();
 *
 * Architecture Note:
 *   Tally runs on the CA's local machine. The Axiom web app calls our API,
 *   which then relays to localhost:9000 via this connector. In the desktop
 *   agent model, this connector runs directly on the CA's machine.
 */

import type {
  TallyConnectionConfig,
  TallyCompanyInfo,
  TallyLedger,
  TallyVoucher,
  TallyStockItem,
  TallyOutstanding,
  TallyGSTSummary,
  TallyTrialBalanceEntry,
  TallySyncResult,
  TallyRequestType,
} from './types.js';
import { DEFAULT_TALLY_CONFIG } from './types.js';
import { buildTallyXmlRequest, buildTallyPingRequest } from './xml-builder.js';
import {
  parseCompanyInfo,
  parseLedgers,
  parseVouchers,
  parseStockItems,
  parseOutstandings,
  parseGSTSummary,
  parseTrialBalance,
  parseTallyError,
} from './data-parser.js';

export class TallyConnector {
  private config: TallyConnectionConfig;

  constructor(config: Partial<TallyConnectionConfig> = {}) {
    this.config = { ...DEFAULT_TALLY_CONFIG, ...config };
  }

  /**
   * Get the Tally HTTP endpoint URL.
   */
  private get url(): string {
    return `http://${this.config.host}:${this.config.port}`;
  }

  /**
   * Send an XML request to Tally and return the raw XML response.
   */
  private async sendRequest(xmlPayload: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/xml',
          'Accept': 'application/xml',
        },
        body: xmlPayload,
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Tally HTTP error: ${response.status} ${response.statusText}`);
      }

      return await response.text();
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(
          `Tally connection timed out after ${this.config.timeoutMs}ms. ` +
          `Ensure Tally is running at ${this.url}`
        );
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Check if Tally is running and accessible.
   */
  async ping(): Promise<boolean> {
    try {
      const xml = buildTallyPingRequest();
      const response = await this.sendRequest(xml);
      return response.includes('ENVELOPE') || response.includes('COMPANY');
    } catch {
      return false;
    }
  }

  /**
   * Fetch company information from Tally.
   */
  async fetchCompanyInfo(): Promise<TallyCompanyInfo | null> {
    const xml = buildTallyXmlRequest('COMPANY_INFO', this.config);
    const response = await this.sendRequest(xml);

    const error = parseTallyError(response);
    if (error) throw new Error(`Tally error: ${error}`);

    return parseCompanyInfo(response);
  }

  /**
   * Fetch all ledgers with balances.
   */
  async fetchLedgers(): Promise<TallyLedger[]> {
    const xml = buildTallyXmlRequest('LEDGER_LIST', this.config);
    const response = await this.sendRequest(xml);

    const error = parseTallyError(response);
    if (error) throw new Error(`Tally error: ${error}`);

    return parseLedgers(response);
  }

  /**
   * Fetch vouchers (invoices, payments, etc.) optionally filtered by date.
   */
  async fetchVouchers(fromDate?: string, toDate?: string): Promise<TallyVoucher[]> {
    const xml = buildTallyXmlRequest('VOUCHER_LIST', this.config, { fromDate, toDate });
    const response = await this.sendRequest(xml);

    const error = parseTallyError(response);
    if (error) throw new Error(`Tally error: ${error}`);

    return parseVouchers(response);
  }

  /**
   * Fetch stock items with quantities and HSN codes.
   */
  async fetchStockItems(): Promise<TallyStockItem[]> {
    const xml = buildTallyXmlRequest('STOCK_ITEMS', this.config);
    const response = await this.sendRequest(xml);

    const error = parseTallyError(response);
    if (error) throw new Error(`Tally error: ${error}`);

    return parseStockItems(response);
  }

  /**
   * Fetch outstanding receivables and payables.
   */
  async fetchOutstandings(): Promise<TallyOutstanding[]> {
    const xml = buildTallyXmlRequest('OUTSTANDING', this.config);
    const response = await this.sendRequest(xml);

    const error = parseTallyError(response);
    if (error) throw new Error(`Tally error: ${error}`);

    return parseOutstandings(response);
  }

  /**
   * Fetch GST computation summary.
   */
  async fetchGSTSummary(): Promise<TallyGSTSummary | null> {
    const xml = buildTallyXmlRequest('GST_SUMMARY', this.config);
    const response = await this.sendRequest(xml);

    const error = parseTallyError(response);
    if (error) throw new Error(`Tally error: ${error}`);

    return parseGSTSummary(response);
  }

  /**
   * Fetch trial balance.
   */
  async fetchTrialBalance(): Promise<TallyTrialBalanceEntry[]> {
    const xml = buildTallyXmlRequest('TRIAL_BALANCE', this.config);
    const response = await this.sendRequest(xml);

    const error = parseTallyError(response);
    if (error) throw new Error(`Tally error: ${error}`);

    return parseTrialBalance(response);
  }

  /**
   * Run a full sync — fetches all requested data types from Tally.
   * Returns a comprehensive sync result with counts and timing.
   */
  async fullSync(
    syncTypes: TallyRequestType[] = ['COMPANY_INFO', 'LEDGER_LIST', 'VOUCHER_LIST', 'STOCK_ITEMS', 'OUTSTANDING']
  ): Promise<TallySyncResult> {
    const startTime = Date.now();
    const errors: string[] = [];
    let companyInfo: TallyCompanyInfo | null = null;
    let ledgerCount = 0;
    let voucherCount = 0;
    let stockCount = 0;
    let outstandingCount = 0;

    try {
      // Verify connection first
      const isAlive = await this.ping();
      if (!isAlive) {
        return {
          status: 'ERROR',
          lastSyncAt: new Date().toISOString(),
          companyInfo: null,
          counts: { ledgers: 0, vouchers: 0, stockItems: 0, outstandings: 0 },
          errors: [`Cannot connect to Tally at ${this.url}. Ensure Tally is running with ODBC/HTTP enabled.`],
          durationMs: Date.now() - startTime,
        };
      }

      // Fetch each requested data type
      for (const type of syncTypes) {
        try {
          switch (type) {
            case 'COMPANY_INFO':
              companyInfo = await this.fetchCompanyInfo();
              break;
            case 'LEDGER_LIST':
              ledgerCount = (await this.fetchLedgers()).length;
              break;
            case 'VOUCHER_LIST':
              voucherCount = (await this.fetchVouchers()).length;
              break;
            case 'STOCK_ITEMS':
              stockCount = (await this.fetchStockItems()).length;
              break;
            case 'OUTSTANDING':
              outstandingCount = (await this.fetchOutstandings()).length;
              break;
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${type}: ${msg}`);
        }
      }

      return {
        status: errors.length === 0 ? 'SYNCED' : 'ERROR',
        lastSyncAt: new Date().toISOString(),
        companyInfo,
        counts: {
          ledgers: ledgerCount,
          vouchers: voucherCount,
          stockItems: stockCount,
          outstandings: outstandingCount,
        },
        errors,
        durationMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: 'ERROR',
        lastSyncAt: new Date().toISOString(),
        companyInfo: null,
        counts: { ledgers: 0, vouchers: 0, stockItems: 0, outstandings: 0 },
        errors: [msg],
        durationMs: Date.now() - startTime,
      };
    }
  }

  /**
   * Update connection configuration.
   */
  updateConfig(config: Partial<TallyConnectionConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Get current connection configuration.
   */
  getConfig(): TallyConnectionConfig {
    return { ...this.config };
  }
}
