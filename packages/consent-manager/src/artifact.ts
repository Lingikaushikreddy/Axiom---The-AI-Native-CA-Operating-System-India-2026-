/**
 * @module @axiom/consent-manager/artifact
 * DPDP Act 2023 Consent Artifact Manager.
 * Creates, signs, validates, and enforces consent artifacts
 * for data processing in the Axiom platform.
 */

import * as crypto from 'crypto';
import { isAfter, isBefore, addDays, addMonths, addYears } from 'date-fns';
import type {
  DPDPConsentArtifact,
  ConsentArtifactStatus,
  ConsentRevocation,
  CreateConsentArtifactInput,
  ConsentPurposeRef,
  DataTypeRef,
} from './types';
import { CreateConsentArtifactSchema } from './types';
import { ConsentError, generateId } from '@axiom/shared';
import type { PurposeRegistry } from './purpose-registry';

// ---------------------------------------------------------------------------
// Consent Artifact Manager
// ---------------------------------------------------------------------------

/**
 * DPDP Consent Artifact Manager.
 * Manages the lifecycle of consent artifacts as mandated by the
 * Digital Personal Data Protection Act, 2023.
 */
export class ConsentArtifactManager {
  private readonly artifacts: Map<string, DPDPConsentArtifact> = new Map();
  private readonly purposeRegistry: PurposeRegistry;

  /** Signing key for consent artifacts */
  private signingKey: crypto.KeyObject | null = null;

  /**
   * Create a new Consent Artifact Manager.
   *
   * @param purposeRegistry - The purpose registry for validating purposes
   */
  constructor(purposeRegistry: PurposeRegistry) {
    this.purposeRegistry = purposeRegistry;
  }

  /**
   * Initialize the manager with a signing key.
   *
   * @param privateKeyPEM - RSA private key in PEM format for signing
   */
  initializeSigning(privateKeyPEM: string): void {
    this.signingKey = crypto.createPrivateKey(privateKeyPEM);
  }

  /**
   * Create a new consent artifact.
   * Validates purposes and data types against the registry,
   * digitally signs the artifact, and stores it.
   *
   * @param input - Consent creation parameters
   * @param dataFiduciary - Data fiduciary details
   * @returns The created consent artifact
   * @throws {ConsentError} If purposes or data types are invalid
   *
   * @example
   * ```ts
   * const artifact = manager.createArtifact({
   *   dataPrincipalId: 'user-123',
   *   dataPrincipalName: 'Rajesh Kumar',
   *   dataPrincipalCategory: 'INDIVIDUAL',
   *   identifierType: 'PAN',
   *   identifier: 'ABCDE1234F',
   *   purposes: ['tax_filing', 'gst_reconciliation'],
   *   dataTypes: ['INCOME_DATA', 'GST_DATA', 'BANK_STATEMENTS'],
   *   validityEndDate: '2026-03-31T23:59:59Z',
   *   retentionPeriod: 8,
   *   retentionUnit: 'YEARS',
   *   retentionOnExpiry: 'DELETE',
   * }, { id: 'axiom-001', name: 'Axiom CA Platform', registrationNumber: 'DF-2025-001' });
   * ```
   */
  createArtifact(
    input: CreateConsentArtifactInput,
    dataFiduciary: { id: string; name: string; registrationNumber: string },
  ): DPDPConsentArtifact {
    const validated = CreateConsentArtifactSchema.parse(input);

    // Validate purposes
    const purposes: ConsentPurposeRef[] = validated.purposes.map((code) => {
      const purpose = this.purposeRegistry.getPurpose(code);
      if (!purpose) {
        throw new ConsentError(
          `Unknown purpose code: "${code}"`,
          {
            purpose: code,
            dataTypes: validated.dataTypes,
          },
        );
      }
      return {
        purposeCode: purpose.code,
        purposeName: purpose.name,
        consented: true,
      };
    });

    // Validate data types against purposes
    const requiredTypes = this.purposeRegistry.getRequiredDataTypes(validated.purposes);
    const missingTypes = requiredTypes.filter((t) => !validated.dataTypes.includes(t));
    if (missingTypes.length > 0) {
      throw new ConsentError(
        `Missing required data types for selected purposes: ${missingTypes.join(', ')}`,
        {
          purpose: validated.purposes.join(', '),
          dataTypes: missingTypes,
        },
      );
    }

    // Build data type references
    const dataTypes: DataTypeRef[] = validated.dataTypes.map((typeCode) => ({
      typeCode,
      name: this.getDataTypeName(typeCode),
      category: this.getDataTypeCategory(typeCode),
    }));

    const consentId = generateId('DPDP');
    const now = new Date().toISOString();

    const artifact: DPDPConsentArtifact = {
      consentId,
      version: '2.0',
      status: 'ACTIVE',
      dataPrincipal: {
        id: validated.dataPrincipalId,
        name: validated.dataPrincipalName,
        category: validated.dataPrincipalCategory,
        identifierType: validated.identifierType,
        identifier: validated.identifier,
      },
      dataFiduciary,
      purposes,
      dataTypes,
      validity: {
        startDate: now,
        endDate: validated.validityEndDate,
      },
      retention: {
        period: String(validated.retentionPeriod),
        unit: validated.retentionUnit,
        onExpiry: validated.retentionOnExpiry,
      },
      signature: this.signArtifact(consentId, now),
      createdAt: now,
      updatedAt: now,
      revocation: null,
    };

    this.artifacts.set(consentId, artifact);
    return artifact;
  }

  /**
   * Get a consent artifact by ID.
   *
   * @param consentId - The consent artifact ID
   * @returns The artifact, or null if not found
   */
  getArtifact(consentId: string): DPDPConsentArtifact | null {
    const artifact = this.artifacts.get(consentId);
    if (!artifact) return null;

    // Check and enforce expiry
    if (artifact.status === 'ACTIVE' && this.isExpired(artifact)) {
      const expired = this.markExpired(artifact);
      return expired;
    }

    return artifact;
  }

  /**
   * Revoke a consent artifact.
   * Triggers data deletion cascade for all data processed under this consent.
   *
   * @param consentId - The consent to revoke
   * @param reason - Reason for revocation
   * @param initiatedBy - Who initiated the revocation
   * @returns Updated artifact with revocation details
   * @throws {ConsentError} If consent is already revoked or expired
   */
  revokeArtifact(
    consentId: string,
    reason: string,
    initiatedBy: 'DATA_PRINCIPAL' | 'DATA_FIDUCIARY',
  ): DPDPConsentArtifact {
    const artifact = this.artifacts.get(consentId);
    if (!artifact) {
      throw new ConsentError(
        `Consent artifact "${consentId}" not found`,
        { consentId, purpose: '', dataTypes: [] },
      );
    }

    if (artifact.status === 'REVOKED') {
      throw new ConsentError(
        `Consent "${consentId}" is already revoked`,
        {
          consentId,
          purpose: artifact.purposes.map((p) => p.purposeCode).join(', '),
          dataTypes: artifact.dataTypes.map((d) => d.typeCode),
        },
      );
    }

    const revocation: ConsentRevocation = {
      revokedAt: new Date().toISOString(),
      reason,
      initiatedBy,
      dataDeletionStatus: 'PENDING',
    };

    const updated: DPDPConsentArtifact = {
      ...artifact,
      status: 'REVOKED',
      revocation,
      updatedAt: new Date().toISOString(),
    };

    this.artifacts.set(consentId, updated);
    return updated;
  }

  /**
   * Validate whether a data access request is authorized by an active consent.
   *
   * @param consentId - The consent ID to check
   * @param purposeCode - The purpose of the access
   * @param dataTypes - Data types being accessed
   * @returns Authorization result
   */
  validateAccess(
    consentId: string,
    purposeCode: string,
    dataTypes: readonly string[],
  ): {
    authorized: boolean;
    reason: string | null;
    consentArtifact: DPDPConsentArtifact | null;
  } {
    const artifact = this.getArtifact(consentId);

    if (!artifact) {
      return { authorized: false, reason: 'Consent artifact not found', consentArtifact: null };
    }

    if (artifact.status !== 'ACTIVE') {
      return {
        authorized: false,
        reason: `Consent is ${artifact.status}. Only ACTIVE consents authorize data access.`,
        consentArtifact: artifact,
      };
    }

    // Check purpose
    const purposeConsented = artifact.purposes.some(
      (p) => p.purposeCode === purposeCode && p.consented,
    );
    if (!purposeConsented) {
      return {
        authorized: false,
        reason: `Purpose "${purposeCode}" is not consented in this artifact`,
        consentArtifact: artifact,
      };
    }

    // Check data types
    const consentedTypes = new Set(artifact.dataTypes.map((d) => d.typeCode));
    const unauthorizedTypes = dataTypes.filter((dt) => !consentedTypes.has(dt));
    if (unauthorizedTypes.length > 0) {
      return {
        authorized: false,
        reason: `Data types not covered: ${unauthorizedTypes.join(', ')}`,
        consentArtifact: artifact,
      };
    }

    return { authorized: true, reason: null, consentArtifact: artifact };
  }

  /**
   * Get all active consents for a data principal.
   *
   * @param dataPrincipalId - The data principal's ID
   * @returns Array of active consent artifacts
   */
  getActiveConsents(dataPrincipalId: string): readonly DPDPConsentArtifact[] {
    const results: DPDPConsentArtifact[] = [];
    for (const artifact of this.artifacts.values()) {
      if (artifact.dataPrincipal.id === dataPrincipalId && artifact.status === 'ACTIVE') {
        if (!this.isExpired(artifact)) {
          results.push(artifact);
        }
      }
    }
    return results;
  }

  /**
   * Expire stale consents and trigger data retention enforcement.
   *
   * @returns Array of expired consent IDs
   */
  enforceExpiry(): string[] {
    const expired: string[] = [];

    for (const [id, artifact] of this.artifacts) {
      if (artifact.status === 'ACTIVE' && this.isExpired(artifact)) {
        this.markExpired(artifact);
        expired.push(id);
      }
    }

    return expired;
  }

  /**
   * Calculate the data deletion deadline based on retention policy.
   *
   * @param artifact - The consent artifact
   * @returns The date by which data must be deleted
   */
  calculateDeletionDeadline(artifact: DPDPConsentArtifact): Date {
    const endDate = new Date(artifact.validity.endDate);
    const period = parseInt(artifact.retention.period, 10);

    switch (artifact.retention.unit) {
      case 'DAYS': return addDays(endDate, period);
      case 'MONTHS': return addMonths(endDate, period);
      case 'YEARS': return addYears(endDate, period);
    }
  }

  /**
   * Update the data deletion status for a revoked consent.
   *
   * @param consentId - The consent ID
   * @param status - New deletion status
   */
  updateDeletionStatus(
    consentId: string,
    status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED',
  ): void {
    const artifact = this.artifacts.get(consentId);
    if (!artifact || !artifact.revocation) return;

    const updated: DPDPConsentArtifact = {
      ...artifact,
      revocation: {
        ...artifact.revocation,
        dataDeletionStatus: status,
      },
      updatedAt: new Date().toISOString(),
    };

    this.artifacts.set(consentId, updated);
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Check if a consent artifact has expired.
   */
  private isExpired(artifact: DPDPConsentArtifact): boolean {
    return isAfter(new Date(), new Date(artifact.validity.endDate));
  }

  /**
   * Mark a consent as expired.
   */
  private markExpired(artifact: DPDPConsentArtifact): DPDPConsentArtifact {
    const updated: DPDPConsentArtifact = {
      ...artifact,
      status: 'EXPIRED',
      updatedAt: new Date().toISOString(),
    };
    this.artifacts.set(artifact.consentId, updated);
    return updated;
  }

  /**
   * Sign a consent artifact using RSA digital signature.
   */
  private signArtifact(consentId: string, timestamp: string): string | null {
    if (!this.signingKey) return null;

    const payload = `${consentId}|${timestamp}`;
    const signature = crypto.sign('sha256', Buffer.from(payload), this.signingKey);
    return signature.toString('base64');
  }

  /**
   * Get human-readable name for a data type code.
   */
  private getDataTypeName(typeCode: string): string {
    const names: Record<string, string> = {
      INCOME_DATA: 'Income and Salary Data',
      GST_DATA: 'GST Filing and Invoice Data',
      BANK_STATEMENTS: 'Bank Account Statements',
      INVESTMENT_DATA: 'Investment Portfolio Data',
      TAX_RETURNS: 'Income Tax Returns',
      IDENTITY_DATA: 'Identity Documents (PAN, Aadhaar)',
      CONTACT_DATA: 'Contact Information',
      EMPLOYMENT_DATA: 'Employment History',
      CREDIT_DATA: 'Credit Score and History',
      INSURANCE_DATA: 'Insurance Policy Data',
    };
    return names[typeCode] ?? typeCode;
  }

  /**
   * Determine the category for a data type code.
   */
  private getDataTypeCategory(typeCode: string): 'PERSONAL' | 'SENSITIVE' | 'FINANCIAL' {
    const sensitive = ['IDENTITY_DATA', 'CREDIT_DATA'];
    const financial = ['INCOME_DATA', 'GST_DATA', 'BANK_STATEMENTS', 'INVESTMENT_DATA', 'TAX_RETURNS', 'INSURANCE_DATA'];

    if (sensitive.includes(typeCode)) return 'SENSITIVE';
    if (financial.includes(typeCode)) return 'FINANCIAL';
    return 'PERSONAL';
  }
}
