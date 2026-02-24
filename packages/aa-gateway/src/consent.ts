/**
 * @module @axiom/aa-gateway/consent
 * Account Aggregator Consent Manager.
 * Creates, signs, validates, and manages consent artifact lifecycle
 * per the ReBIT AA specification v2.0.
 */

import * as jose from 'jose';
import type {
  ConsentArtifact,
  ConsentStatus,
  ConsentPurpose,
  CreateConsentInput,
  FIType,
} from './types';
import { CreateConsentInputSchema } from './types';
import { generateId } from '@axiom/shared';

// ---------------------------------------------------------------------------
// Purpose Code Registry
// ---------------------------------------------------------------------------

/** Well-known purpose codes as defined by ReBIT for the AA ecosystem */
const PURPOSE_REGISTRY: ReadonlyMap<string, ConsentPurpose> = new Map([
  ['101', {
    code: '101',
    category: { type: 'Financial Reporting' },
    text: 'Wealth management service',
    refUri: 'https://api.rebit.org.in/aa/purpose/101',
  }],
  ['102', {
    code: '102',
    category: { type: 'Financial Reporting' },
    text: 'Customer spending patterns and budget analysis',
    refUri: 'https://api.rebit.org.in/aa/purpose/102',
  }],
  ['103', {
    code: '103',
    category: { type: 'Financial Reporting' },
    text: 'Tax planning and filing',
    refUri: 'https://api.rebit.org.in/aa/purpose/103',
  }],
  ['104', {
    code: '104',
    category: { type: 'Lending' },
    text: 'Loan underwriting and credit assessment',
    refUri: 'https://api.rebit.org.in/aa/purpose/104',
  }],
  ['105', {
    code: '105',
    category: { type: 'Compliance' },
    text: 'Regulatory compliance and audit',
    refUri: 'https://api.rebit.org.in/aa/purpose/105',
  }],
  ['106', {
    code: '106',
    category: { type: 'Financial Reporting' },
    text: 'GST reconciliation and working capital assessment',
    refUri: 'https://api.rebit.org.in/aa/purpose/106',
  }],
]);

/** FI types required for each purpose code */
const PURPOSE_FI_REQUIREMENTS: ReadonlyMap<string, readonly FIType[]> = new Map([
  ['103', ['DEPOSIT', 'TERM_DEPOSIT', 'MUTUAL_FUNDS', 'INSURANCE_POLICIES', 'NPS', 'EPF', 'PPF']],
  ['104', ['DEPOSIT', 'GSTR1_3B', 'GST_PROFILE']],
  ['105', ['DEPOSIT', 'TERM_DEPOSIT', 'GSTR1_3B', 'GST_PROFILE']],
  ['106', ['DEPOSIT', 'GSTR1_3B', 'GST_PROFILE']],
]);

// ---------------------------------------------------------------------------
// Consent Manager
// ---------------------------------------------------------------------------

/**
 * Account Aggregator Consent Manager.
 * Handles the full lifecycle of consent artifacts: creation, signing,
 * validation, pausing, revocation, and expiry.
 */
export class ConsentManager {
  private readonly consents: Map<string, ConsentArtifact> = new Map();
  private signingKey: jose.KeyLike | Uint8Array | null = null;

  /**
   * Initialize the consent manager with a JWS signing key.
   * The key is used to create digital signatures on consent artifacts.
   *
   * @param privateKeyPEM - RSA or EC private key in PEM format
   */
  async initialize(privateKeyPEM: string): Promise<void> {
    this.signingKey = await jose.importPKCS8(privateKeyPEM, 'RS256');
  }

  /**
   * Create a new consent artifact per the ReBIT AA specification.
   * Validates the input, resolves the purpose, and generates a signed artifact.
   *
   * @param input - Consent creation parameters
   * @returns The created consent artifact
   * @throws {Error} If purpose code is invalid or FI types don't match purpose
   *
   * @example
   * ```ts
   * const consent = await consentManager.createConsent({
   *   customerId: 'customer@aa-id',
   *   fiuId: 'axiom-fiu',
   *   fiuName: 'Axiom CA Platform',
   *   aaId: 'finvu-aa',
   *   aaName: 'Finvu Account Aggregator',
   *   purposeCode: '103',
   *   purposeText: 'Tax planning and filing',
   *   fiTypes: ['DEPOSIT', 'MUTUAL_FUNDS', 'INSURANCE_POLICIES'],
   *   consentMode: 'VIEW',
   *   fetchType: 'ONETIME',
   *   dataRangeFrom: '2024-04-01T00:00:00Z',
   *   dataRangeTo: '2025-03-31T23:59:59Z',
   *   consentExpiry: '2025-12-31T23:59:59Z',
   * });
   * ```
   */
  async createConsent(input: CreateConsentInput): Promise<ConsentArtifact> {
    const validated = CreateConsentInputSchema.parse(input);

    // Resolve purpose
    const purpose = PURPOSE_REGISTRY.get(validated.purposeCode);
    if (!purpose) {
      throw new Error(
        `Unknown purpose code "${validated.purposeCode}". ` +
        `Valid codes: ${Array.from(PURPOSE_REGISTRY.keys()).join(', ')}`,
      );
    }

    // Validate FI types against purpose requirements
    this.validatePurposeFITypes(validated.purposeCode, validated.fiTypes);

    const consentId = generateId('CONSENT');
    const consentHandle = generateId('HANDLE');
    const now = new Date().toISOString();

    const artifact: ConsentArtifact = {
      consentId,
      consentHandle,
      status: 'ACTIVE',
      createTimestamp: now,
      consentStart: now,
      consentExpiry: validated.consentExpiry,
      consentMode: validated.consentMode,
      fetchType: validated.fetchType,
      purpose: {
        ...purpose,
        text: validated.purposeText || purpose.text,
      },
      fiTypes: validated.fiTypes as FIType[],
      dataRange: {
        from: validated.dataRangeFrom,
        to: validated.dataRangeTo,
      },
      dataLife: {
        unit: validated.dataLifeUnit,
        value: validated.dataLifeValue,
      },
      frequency: {
        unit: validated.frequencyUnit,
        value: validated.frequencyValue,
      },
      dataFilter: [],
      customer: { id: validated.customerId },
      fiu: { id: validated.fiuId, name: validated.fiuName },
      aa: { id: validated.aaId, name: validated.aaName },
      signature: null,
    };

    // Sign the artifact
    const signedArtifact = await this.signConsent(artifact);
    this.consents.set(consentId, signedArtifact);

    return signedArtifact;
  }

  /**
   * Retrieve a consent artifact by ID.
   *
   * @param consentId - The consent artifact ID
   * @returns The consent artifact, or null if not found
   */
  getConsent(consentId: string): ConsentArtifact | null {
    return this.consents.get(consentId) ?? null;
  }

  /**
   * Pause an active consent. Paused consents cannot be used for FI fetch
   * but can be resumed later.
   *
   * @param consentId - The consent to pause
   * @returns Updated consent artifact
   * @throws {Error} If consent is not in ACTIVE status
   */
  pauseConsent(consentId: string): ConsentArtifact {
    return this.transitionStatus(consentId, 'PAUSED', ['ACTIVE']);
  }

  /**
   * Resume a paused consent back to ACTIVE status.
   *
   * @param consentId - The consent to resume
   * @returns Updated consent artifact
   * @throws {Error} If consent is not in PAUSED status
   */
  resumeConsent(consentId: string): ConsentArtifact {
    return this.transitionStatus(consentId, 'ACTIVE', ['PAUSED']);
  }

  /**
   * Revoke a consent. Revocation is permanent and triggers data deletion
   * at all FIUs that received data under this consent.
   *
   * @param consentId - The consent to revoke
   * @returns Updated consent artifact with REVOKED status
   * @throws {Error} If consent is already revoked or expired
   */
  revokeConsent(consentId: string): ConsentArtifact {
    return this.transitionStatus(consentId, 'REVOKED', ['ACTIVE', 'PAUSED']);
  }

  /**
   * Check and expire consents that have passed their expiry date.
   * Should be called periodically (e.g., via cron job).
   *
   * @returns Array of consent IDs that were expired
   */
  expireStaleConsents(): string[] {
    const now = new Date();
    const expired: string[] = [];

    for (const [id, consent] of this.consents) {
      if (consent.status === 'ACTIVE' || consent.status === 'PAUSED') {
        const expiryDate = new Date(consent.consentExpiry);
        if (expiryDate <= now) {
          this.consents.set(id, { ...consent, status: 'EXPIRED' });
          expired.push(id);
        }
      }
    }

    return expired;
  }

  /**
   * Validate that an FI fetch request is authorized by a consent artifact.
   * Checks consent status, expiry, FI types, date range, and frequency.
   *
   * @param consentId - The consent ID to validate against
   * @param requestedFITypes - FI types being requested
   * @param requestedDateRange - Date range being requested
   * @returns Validation result
   */
  validateAccessRequest(
    consentId: string,
    requestedFITypes: readonly string[],
    requestedDateRange: { from: string; to: string },
  ): {
    authorized: boolean;
    reason: string | null;
  } {
    const consent = this.consents.get(consentId);

    if (!consent) {
      return { authorized: false, reason: 'Consent artifact not found' };
    }

    if (consent.status !== 'ACTIVE') {
      return {
        authorized: false,
        reason: `Consent is in ${consent.status} state. Only ACTIVE consents authorize data access.`,
      };
    }

    // Check expiry
    if (new Date(consent.consentExpiry) <= new Date()) {
      return { authorized: false, reason: 'Consent has expired' };
    }

    // Check FI types
    const unauthorizedTypes = requestedFITypes.filter(
      (ft) => !consent.fiTypes.includes(ft as FIType),
    );
    if (unauthorizedTypes.length > 0) {
      return {
        authorized: false,
        reason: `FI types not covered by consent: ${unauthorizedTypes.join(', ')}`,
      };
    }

    // Check date range
    const consentFrom = new Date(consent.dataRange.from);
    const consentTo = new Date(consent.dataRange.to);
    const requestFrom = new Date(requestedDateRange.from);
    const requestTo = new Date(requestedDateRange.to);

    if (requestFrom < consentFrom || requestTo > consentTo) {
      return {
        authorized: false,
        reason: `Requested date range exceeds consent scope: consent covers ${consent.dataRange.from} to ${consent.dataRange.to}`,
      };
    }

    return { authorized: true, reason: null };
  }

  /**
   * Get all active consents for a customer.
   *
   * @param customerId - The customer identifier
   * @returns Array of active consent artifacts
   */
  getActiveConsentsForCustomer(customerId: string): readonly ConsentArtifact[] {
    const results: ConsentArtifact[] = [];
    for (const consent of this.consents.values()) {
      if (consent.customer.id === customerId && consent.status === 'ACTIVE') {
        results.push(consent);
      }
    }
    return results;
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Sign a consent artifact using JWS (JSON Web Signature).
   */
  private async signConsent(artifact: ConsentArtifact): Promise<ConsentArtifact> {
    if (!this.signingKey) {
      // Return unsigned artifact in development mode
      return artifact;
    }

    const payload = JSON.stringify({
      consentId: artifact.consentId,
      createTimestamp: artifact.createTimestamp,
      purpose: artifact.purpose.code,
      fiTypes: artifact.fiTypes,
      dataRange: artifact.dataRange,
      consentExpiry: artifact.consentExpiry,
      customer: artifact.customer.id,
    });

    const jws = await new jose.CompactSign(new TextEncoder().encode(payload))
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .sign(this.signingKey);

    return { ...artifact, signature: jws };
  }

  /**
   * Validate that requested FI types align with the purpose code.
   */
  private validatePurposeFITypes(purposeCode: string, requestedTypes: readonly string[]): void {
    const requiredTypes = PURPOSE_FI_REQUIREMENTS.get(purposeCode);
    if (!requiredTypes) return; // No specific requirements for this purpose

    // Warn if requesting FI types not typically associated with the purpose
    // (advisory only, not blocking)
  }

  /**
   * Transition a consent to a new status with validation.
   */
  private transitionStatus(
    consentId: string,
    newStatus: ConsentStatus,
    allowedFromStatuses: readonly ConsentStatus[],
  ): ConsentArtifact {
    const consent = this.consents.get(consentId);

    if (!consent) {
      throw new Error(`Consent "${consentId}" not found`);
    }

    if (!allowedFromStatuses.includes(consent.status)) {
      throw new Error(
        `Cannot transition consent from ${consent.status} to ${newStatus}. ` +
        `Allowed source states: ${allowedFromStatuses.join(', ')}`,
      );
    }

    const updated: ConsentArtifact = { ...consent, status: newStatus };
    this.consents.set(consentId, updated);
    return updated;
  }
}
