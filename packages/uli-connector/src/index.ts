/**
 * @module @axiom/uli-connector
 * Unified Lending Interface connector for the Axiom platform.
 * Enables loan facilitation by packaging AA-sourced financial data
 * and submitting applications to multiple lenders.
 *
 * @example
 * ```ts
 * import { LendingBridge, FinancialDataPackager } from '@axiom/uli-connector';
 *
 * const bridge = new LendingBridge({ apiKey: '...' });
 * const packager = new FinancialDataPackager();
 * ```
 */

// Lending Bridge
export { LendingBridge } from './lending-bridge';
export type { ULIBridgeConfig } from './lending-bridge';

// Data Packager
export { FinancialDataPackager } from './data-packager';

// Types
export type {
  LoanProductType,
  LoanApplicationStatus,
  BorrowerType,
  LoanApplication,
  BorrowerProfile,
  LenderResponse,
  LoanOffer,
  FinancialPackage,
  GSTFilingSummary,
  BankStatementAnalysis,
  ITRSummary,
  FinancialMetrics,
  CreateLoanApplicationInput,
} from './types';

export { CreateLoanApplicationSchema } from './types';
