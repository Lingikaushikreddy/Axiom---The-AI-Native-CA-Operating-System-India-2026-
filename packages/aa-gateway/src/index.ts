/**
 * @module @axiom/aa-gateway
 * Account Aggregator gateway for the Axiom platform.
 * Provides ReBIT-compliant consent management, encrypted FI data fetch,
 * and FIP registry integration.
 *
 * @example
 * ```ts
 * import { ConsentManager, FIFetcher, FIPRegistry } from '@axiom/aa-gateway';
 *
 * const consentMgr = new ConsentManager();
 * const fiFetcher = new FIFetcher();
 * const fipRegistry = new FIPRegistry();
 * ```
 */

// Consent Manager
export { ConsentManager } from './consent';

// FI Fetcher
export { FIFetcher } from './fi-fetch';

// FIP Registry
export { FIPRegistry } from './fip-registry';
export type {
  FIPInstitutionType,
  FIPHealthStatus,
  FIPEntry,
  FIPHealthCheckResult,
} from './fip-registry';

// Types
export type {
  ConsentStatus,
  ConsentMode,
  FetchType,
  FIType,
  ConsentPurpose,
  DataFilter,
  FIDataRange,
  ConsentFrequency,
  DataLife,
  ConsentArtifact,
  CreateConsentInput,
  FIRequest,
  FIResponse,
  FIAccount,
  BankStatement,
  Transaction,
  DepositAccount,
  InvestmentAccount,
} from './types';

export { CreateConsentInputSchema } from './types';
