/**
 * @module @axiom/aa-gateway/fip-registry
 * FIP (Financial Information Provider) Registry Integration.
 * Provides lookup, caching, and health monitoring for FIPs
 * registered in the Account Aggregator ecosystem.
 */

import type { FIType } from './types';

// ---------------------------------------------------------------------------
// FIP Types
// ---------------------------------------------------------------------------

/** Institution type classification for FIPs */
export type FIPInstitutionType =
  | 'BANK'
  | 'NBFC'
  | 'MUTUAL_FUND'
  | 'INSURANCE'
  | 'PENSION'
  | 'GST_SYSTEM'
  | 'DEPOSITORY'
  | 'OTHER';

/** Health status of a FIP */
export type FIPHealthStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';

/** FIP metadata entry in the registry */
export interface FIPEntry {
  /** Unique FIP identifier (assigned by ReBIT) */
  readonly fipId: string;
  /** Display name of the FIP */
  readonly name: string;
  /** Institution type */
  readonly institutionType: FIPInstitutionType;
  /** Financial information types supported by this FIP */
  readonly supportedFITypes: readonly FIType[];
  /** Base URL for the FIP's AA-compliant API */
  readonly baseUrl: string;
  /** Whether the FIP is currently active */
  readonly isActive: boolean;
  /** FIP's certificate for signature verification */
  readonly certificateAlias: string;
  /** Last known health status */
  healthStatus: FIPHealthStatus;
  /** Last health check timestamp */
  lastHealthCheck: string | null;
  /** Average response time in milliseconds (rolling 24h) */
  averageResponseTimeMs: number;
}

/** Health check result */
export interface FIPHealthCheckResult {
  readonly fipId: string;
  readonly status: FIPHealthStatus;
  readonly responseTimeMs: number;
  readonly checkedAt: string;
  readonly errorMessage: string | null;
}

// ---------------------------------------------------------------------------
// FIP Registry
// ---------------------------------------------------------------------------

/**
 * FIP Registry manages the catalog of Financial Information Providers.
 * Provides lookup by institution type, FI type support, health monitoring,
 * and metadata caching.
 */
export class FIPRegistry {
  private readonly registry: Map<string, FIPEntry> = new Map();
  private readonly cacheExpiryMs: number;
  private lastCacheRefresh: Date | null = null;

  /**
   * Create a new FIP Registry instance.
   * @param cacheExpiryMs - Cache expiry duration in milliseconds (default: 1 hour)
   */
  constructor(cacheExpiryMs: number = 3_600_000) {
    this.cacheExpiryMs = cacheExpiryMs;
    this.seedDefaultFIPs();
  }

  /**
   * Register or update a FIP in the registry.
   *
   * @param entry - FIP metadata to register
   */
  registerFIP(entry: FIPEntry): void {
    this.registry.set(entry.fipId, entry);
  }

  /**
   * Look up a FIP by its unique identifier.
   *
   * @param fipId - The FIP identifier
   * @returns FIP entry, or null if not found
   */
  getFIP(fipId: string): FIPEntry | null {
    return this.registry.get(fipId) ?? null;
  }

  /**
   * Look up FIPs by institution type.
   * Returns only active FIPs of the specified type.
   *
   * @param institutionType - The type of financial institution
   * @returns Array of matching FIP entries
   *
   * @example
   * ```ts
   * const banks = registry.getFIPsByInstitutionType('BANK');
   * const mfHouses = registry.getFIPsByInstitutionType('MUTUAL_FUND');
   * ```
   */
  getFIPsByInstitutionType(institutionType: FIPInstitutionType): readonly FIPEntry[] {
    const results: FIPEntry[] = [];
    for (const entry of this.registry.values()) {
      if (entry.institutionType === institutionType && entry.isActive) {
        results.push(entry);
      }
    }
    return results.sort((a, b) => a.averageResponseTimeMs - b.averageResponseTimeMs);
  }

  /**
   * Find FIPs that support a specific FI type.
   * Useful for determining which FIPs to query for a particular data type.
   *
   * @param fiType - The financial information type
   * @returns Array of FIPs supporting the specified FI type
   */
  getFIPsByFIType(fiType: FIType): readonly FIPEntry[] {
    const results: FIPEntry[] = [];
    for (const entry of this.registry.values()) {
      if (entry.isActive && entry.supportedFITypes.includes(fiType)) {
        results.push(entry);
      }
    }
    return results;
  }

  /**
   * Find the best FIPs for a set of FI types.
   * Returns the minimum set of FIPs that collectively cover all requested types,
   * preferring FIPs with better health status and response times.
   *
   * @param fiTypes - The FI types needed
   * @returns Map of FI type to recommended FIP
   */
  findOptimalFIPs(fiTypes: readonly FIType[]): Map<FIType, FIPEntry> {
    const assignments = new Map<FIType, FIPEntry>();

    for (const fiType of fiTypes) {
      const candidates = this.getFIPsByFIType(fiType)
        .filter((fip) => fip.healthStatus !== 'DOWN');

      if (candidates.length === 0) continue;

      // Score candidates: prefer HEALTHY > DEGRADED > UNKNOWN, then by response time
      const scored = candidates.map((fip) => ({
        fip,
        score: this.calculateFIPScore(fip),
      }));

      scored.sort((a, b) => b.score - a.score);
      const best = scored[0];
      if (best) {
        assignments.set(fiType, best.fip);
      }
    }

    return assignments;
  }

  /**
   * Perform a health check on a specific FIP.
   * Updates the registry with the latest health status.
   *
   * @param fipId - The FIP to check
   * @param checkFn - Async function that performs the actual health check
   * @returns Health check result
   */
  async checkFIPHealth(
    fipId: string,
    checkFn: (baseUrl: string) => Promise<{ healthy: boolean; responseTimeMs: number }>,
  ): Promise<FIPHealthCheckResult> {
    const entry = this.registry.get(fipId);
    if (!entry) {
      return {
        fipId,
        status: 'UNKNOWN',
        responseTimeMs: 0,
        checkedAt: new Date().toISOString(),
        errorMessage: `FIP "${fipId}" not found in registry`,
      };
    }

    try {
      const result = await checkFn(entry.baseUrl);
      const status: FIPHealthStatus = result.healthy
        ? (result.responseTimeMs < 2000 ? 'HEALTHY' : 'DEGRADED')
        : 'DOWN';

      // Update registry entry
      const updated: FIPEntry = {
        ...entry,
        healthStatus: status,
        lastHealthCheck: new Date().toISOString(),
        averageResponseTimeMs: Math.round(
          (entry.averageResponseTimeMs * 0.7) + (result.responseTimeMs * 0.3),
        ),
      };
      this.registry.set(fipId, updated);

      return {
        fipId,
        status,
        responseTimeMs: result.responseTimeMs,
        checkedAt: updated.lastHealthCheck!,
        errorMessage: null,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Health check failed';

      const updated: FIPEntry = {
        ...entry,
        healthStatus: 'DOWN',
        lastHealthCheck: new Date().toISOString(),
      };
      this.registry.set(fipId, updated);

      return {
        fipId,
        status: 'DOWN',
        responseTimeMs: 0,
        checkedAt: updated.lastHealthCheck!,
        errorMessage,
      };
    }
  }

  /**
   * Run health checks on all registered FIPs.
   *
   * @param checkFn - Async function that performs the actual health check
   * @returns Array of health check results
   */
  async checkAllFIPHealth(
    checkFn: (baseUrl: string) => Promise<{ healthy: boolean; responseTimeMs: number }>,
  ): Promise<readonly FIPHealthCheckResult[]> {
    const results: FIPHealthCheckResult[] = [];

    for (const fipId of this.registry.keys()) {
      const result = await this.checkFIPHealth(fipId, checkFn);
      results.push(result);
    }

    return results;
  }

  /**
   * Get the current cache status.
   */
  getCacheStatus(): {
    totalFIPs: number;
    activeFIPs: number;
    healthyFIPs: number;
    lastRefresh: string | null;
    isCacheStale: boolean;
  } {
    let activeFIPs = 0;
    let healthyFIPs = 0;

    for (const entry of this.registry.values()) {
      if (entry.isActive) activeFIPs++;
      if (entry.healthStatus === 'HEALTHY') healthyFIPs++;
    }

    const isCacheStale = this.lastCacheRefresh
      ? Date.now() - this.lastCacheRefresh.getTime() > this.cacheExpiryMs
      : true;

    return {
      totalFIPs: this.registry.size,
      activeFIPs,
      healthyFIPs,
      lastRefresh: this.lastCacheRefresh?.toISOString() ?? null,
      isCacheStale,
    };
  }

  /**
   * Get all registered FIPs.
   */
  getAllFIPs(): readonly FIPEntry[] {
    return Array.from(this.registry.values());
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Calculate a quality score for FIP selection.
   * Higher score = better candidate.
   */
  private calculateFIPScore(fip: FIPEntry): number {
    let score = 0;

    // Health status scoring
    switch (fip.healthStatus) {
      case 'HEALTHY': score += 100; break;
      case 'DEGRADED': score += 50; break;
      case 'UNKNOWN': score += 25; break;
      case 'DOWN': score += 0; break;
    }

    // Response time scoring (lower is better)
    if (fip.averageResponseTimeMs < 500) score += 50;
    else if (fip.averageResponseTimeMs < 1000) score += 30;
    else if (fip.averageResponseTimeMs < 2000) score += 10;

    return score;
  }

  /**
   * Seed the registry with well-known FIPs in the Indian AA ecosystem.
   */
  private seedDefaultFIPs(): void {
    const defaultFIPs: FIPEntry[] = [
      {
        fipId: 'SBI-FIP',
        name: 'State Bank of India',
        institutionType: 'BANK',
        supportedFITypes: ['DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT'],
        baseUrl: 'https://aa.sbi.co.in/fip/v2',
        isActive: true,
        certificateAlias: 'sbi-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 1000,
      },
      {
        fipId: 'HDFC-FIP',
        name: 'HDFC Bank',
        institutionType: 'BANK',
        supportedFITypes: ['DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT'],
        baseUrl: 'https://aa.hdfcbank.com/fip/v2',
        isActive: true,
        certificateAlias: 'hdfc-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 800,
      },
      {
        fipId: 'ICICI-FIP',
        name: 'ICICI Bank',
        institutionType: 'BANK',
        supportedFITypes: ['DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT'],
        baseUrl: 'https://aa.icicibank.com/fip/v2',
        isActive: true,
        certificateAlias: 'icici-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 900,
      },
      {
        fipId: 'CAMS-FIP',
        name: 'CAMS (Computer Age Management Services)',
        institutionType: 'MUTUAL_FUND',
        supportedFITypes: ['MUTUAL_FUNDS', 'SIP'],
        baseUrl: 'https://aa.camsonline.com/fip/v2',
        isActive: true,
        certificateAlias: 'cams-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 1200,
      },
      {
        fipId: 'KFINTECH-FIP',
        name: 'KFintech (formerly Karvy)',
        institutionType: 'MUTUAL_FUND',
        supportedFITypes: ['MUTUAL_FUNDS', 'SIP'],
        baseUrl: 'https://aa.kfintech.com/fip/v2',
        isActive: true,
        certificateAlias: 'kfintech-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 1100,
      },
      {
        fipId: 'NSDL-FIP',
        name: 'NSDL (National Securities Depository)',
        institutionType: 'DEPOSITORY',
        supportedFITypes: ['EQUITIES', 'BONDS', 'DEBENTURES', 'ETF'],
        baseUrl: 'https://aa.nsdl.co.in/fip/v2',
        isActive: true,
        certificateAlias: 'nsdl-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 1500,
      },
      {
        fipId: 'GSTN-FIP',
        name: 'GST Network',
        institutionType: 'GST_SYSTEM',
        supportedFITypes: ['GSTR1_3B', 'GST_PROFILE'],
        baseUrl: 'https://aa.gstn.org.in/fip/v2',
        isActive: true,
        certificateAlias: 'gstn-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 2000,
      },
      {
        fipId: 'NPS-FIP',
        name: 'NPS Trust / CRA',
        institutionType: 'PENSION',
        supportedFITypes: ['NPS'],
        baseUrl: 'https://aa.npstrust.org.in/fip/v2',
        isActive: true,
        certificateAlias: 'nps-fip-cert',
        healthStatus: 'UNKNOWN',
        lastHealthCheck: null,
        averageResponseTimeMs: 1800,
      },
    ];

    for (const fip of defaultFIPs) {
      this.registry.set(fip.fipId, fip);
    }

    this.lastCacheRefresh = new Date();
  }
}
