/**
 * @module @axiom/consent-manager
 * DPDP Act 2023 consent management for the Axiom platform.
 * Provides consent artifact creation, purpose-bound validation,
 * and compliance audit logging.
 *
 * @example
 * ```ts
 * import {
 *   ConsentArtifactManager,
 *   PurposeRegistry,
 *   ConsentAuditLogger,
 * } from '@axiom/consent-manager';
 *
 * const registry = new PurposeRegistry();
 * const manager = new ConsentArtifactManager(registry);
 * const logger = new ConsentAuditLogger(manager);
 * ```
 */

// Artifact Manager
export { ConsentArtifactManager } from './artifact';

// Purpose Registry
export { PurposeRegistry } from './purpose-registry';

// Audit Logger
export { ConsentAuditLogger } from './audit-log';

// Types
export type {
  ConsentArtifactStatus,
  DataPrincipalCategory,
  DPDPConsentArtifact,
  ConsentPurposeRef,
  DataTypeRef,
  ConsentRevocation,
  Purpose,
  DataAccessLog,
  DPDPComplianceReport,
  ComplianceIncident,
  CreateConsentArtifactInput,
} from './types';

export { CreateConsentArtifactSchema } from './types';
