/**
 * @module @axiom/consent-manager/purpose-registry
 * Purpose Registry for the DPDP Act consent framework.
 * Defines all data access purposes, maps them to required data types,
 * and validates access requests against registered purposes.
 */

import type { Purpose } from './types';

// ---------------------------------------------------------------------------
// Default Axiom Purposes
// ---------------------------------------------------------------------------

/** Pre-registered purposes for the Axiom CA platform */
const DEFAULT_PURPOSES: readonly Purpose[] = [
  {
    code: 'tax_filing',
    name: 'Income Tax Return Filing',
    description: 'Processing personal and financial data for preparation and filing of income tax returns under the Income Tax Act 2025.',
    legalBasis: 'CONSENT',
    requiredDataTypes: ['INCOME_DATA', 'TAX_RETURNS', 'IDENTITY_DATA'],
    optionalDataTypes: ['BANK_STATEMENTS', 'INVESTMENT_DATA', 'INSURANCE_DATA', 'EMPLOYMENT_DATA'],
    defaultRetention: { period: 8, unit: 'YEARS' },
    isActive: true,
  },
  {
    code: 'audit',
    name: 'Statutory Audit',
    description: 'Processing financial data for conducting statutory audit as required under the Companies Act, 2013.',
    legalBasis: 'COMPLIANCE',
    requiredDataTypes: ['INCOME_DATA', 'BANK_STATEMENTS', 'GST_DATA'],
    optionalDataTypes: ['INVESTMENT_DATA', 'CREDIT_DATA', 'EMPLOYMENT_DATA'],
    defaultRetention: { period: 8, unit: 'YEARS' },
    isActive: true,
  },
  {
    code: 'gst_reconciliation',
    name: 'GST Reconciliation',
    description: 'Processing GST filing data and purchase invoices for GSTR-2B reconciliation and ITC validation.',
    legalBasis: 'CONSENT',
    requiredDataTypes: ['GST_DATA'],
    optionalDataTypes: ['BANK_STATEMENTS', 'INCOME_DATA'],
    defaultRetention: { period: 6, unit: 'YEARS' },
    isActive: true,
  },
  {
    code: 'vcfo_advisory',
    name: 'Virtual CFO Advisory',
    description: 'Continuous processing of financial data for providing virtual CFO advisory services including cash flow management, financial planning, and compliance monitoring.',
    legalBasis: 'CONSENT',
    requiredDataTypes: ['INCOME_DATA', 'BANK_STATEMENTS', 'GST_DATA'],
    optionalDataTypes: ['INVESTMENT_DATA', 'CREDIT_DATA', 'INSURANCE_DATA', 'EMPLOYMENT_DATA'],
    defaultRetention: { period: 3, unit: 'YEARS' },
    isActive: true,
  },
  {
    code: 'loan_facilitation',
    name: 'Loan Facilitation via ULI',
    description: 'Packaging and sharing financial data with lenders through the Unified Lending Interface for loan application processing.',
    legalBasis: 'CONSENT',
    requiredDataTypes: ['INCOME_DATA', 'BANK_STATEMENTS', 'GST_DATA', 'CREDIT_DATA'],
    optionalDataTypes: ['TAX_RETURNS', 'INVESTMENT_DATA'],
    defaultRetention: { period: 1, unit: 'YEARS' },
    isActive: true,
  },
  {
    code: 'brsr_reporting',
    name: 'BRSR Compliance Reporting',
    description: 'Processing sustainability and ESG data for Business Responsibility and Sustainability Reporting as mandated by SEBI.',
    legalBasis: 'COMPLIANCE',
    requiredDataTypes: ['EMPLOYMENT_DATA'],
    optionalDataTypes: ['INCOME_DATA'],
    defaultRetention: { period: 5, unit: 'YEARS' },
    isActive: true,
  },
  {
    code: 'account_aggregation',
    name: 'Account Aggregation (AA Framework)',
    description: 'Fetching financial data through the Account Aggregator framework for consolidated financial view.',
    legalBasis: 'CONSENT',
    requiredDataTypes: ['BANK_STATEMENTS'],
    optionalDataTypes: ['INVESTMENT_DATA', 'INSURANCE_DATA', 'GST_DATA'],
    defaultRetention: { period: 1, unit: 'YEARS' },
    isActive: true,
  },
  {
    code: 'risk_assessment',
    name: 'Financial Risk Assessment',
    description: 'Processing financial data for vendor risk scoring, credit risk assessment, and compliance risk evaluation.',
    legalBasis: 'CONSENT',
    requiredDataTypes: ['GST_DATA', 'BANK_STATEMENTS'],
    optionalDataTypes: ['CREDIT_DATA', 'INCOME_DATA'],
    defaultRetention: { period: 2, unit: 'YEARS' },
    isActive: true,
  },
];

// ---------------------------------------------------------------------------
// Purpose Registry
// ---------------------------------------------------------------------------

/**
 * Purpose Registry manages all registered data access purposes.
 * Enforces purpose limitation as required by the DPDP Act 2023.
 */
export class PurposeRegistry {
  private readonly purposes: Map<string, Purpose> = new Map();

  /**
   * Create a new Purpose Registry with default Axiom purposes.
   * Additional custom purposes can be registered afterward.
   */
  constructor() {
    for (const purpose of DEFAULT_PURPOSES) {
      this.purposes.set(purpose.code, purpose);
    }
  }

  /**
   * Register a new purpose in the registry.
   *
   * @param purpose - The purpose to register
   * @throws {Error} If the purpose code already exists
   */
  registerPurpose(purpose: Purpose): void {
    if (this.purposes.has(purpose.code)) {
      throw new Error(`Purpose code "${purpose.code}" is already registered`);
    }
    this.purposes.set(purpose.code, purpose);
  }

  /**
   * Get a purpose by its code.
   *
   * @param code - The purpose code
   * @returns The purpose, or null if not found
   */
  getPurpose(code: string): Purpose | null {
    return this.purposes.get(code) ?? null;
  }

  /**
   * Get all active purposes.
   *
   * @returns Array of active purposes
   */
  getActivePurposes(): readonly Purpose[] {
    return Array.from(this.purposes.values()).filter((p) => p.isActive);
  }

  /**
   * Get all registered purposes.
   *
   * @returns Array of all purposes
   */
  getAllPurposes(): readonly Purpose[] {
    return Array.from(this.purposes.values());
  }

  /**
   * Get all required data types for a set of purposes.
   * Returns the union of required data types across all specified purposes.
   *
   * @param purposeCodes - Array of purpose codes
   * @returns Deduplicated array of required data type codes
   */
  getRequiredDataTypes(purposeCodes: readonly string[]): readonly string[] {
    const types = new Set<string>();

    for (const code of purposeCodes) {
      const purpose = this.purposes.get(code);
      if (purpose) {
        for (const dt of purpose.requiredDataTypes) {
          types.add(dt);
        }
      }
    }

    return Array.from(types);
  }

  /**
   * Get all data types (required + optional) for a set of purposes.
   *
   * @param purposeCodes - Array of purpose codes
   * @returns All applicable data types
   */
  getAllDataTypes(purposeCodes: readonly string[]): {
    required: readonly string[];
    optional: readonly string[];
  } {
    const required = new Set<string>();
    const optional = new Set<string>();

    for (const code of purposeCodes) {
      const purpose = this.purposes.get(code);
      if (purpose) {
        for (const dt of purpose.requiredDataTypes) required.add(dt);
        for (const dt of purpose.optionalDataTypes) optional.add(dt);
      }
    }

    // Remove from optional anything that's already required
    for (const dt of required) {
      optional.delete(dt);
    }

    return {
      required: Array.from(required),
      optional: Array.from(optional),
    };
  }

  /**
   * Validate an access request against a registered purpose.
   * Checks that the requested data types are within the purpose's scope.
   *
   * @param purposeCode - The purpose being invoked
   * @param requestedDataTypes - Data types being requested
   * @returns Validation result
   */
  validateAccessRequest(
    purposeCode: string,
    requestedDataTypes: readonly string[],
  ): {
    valid: boolean;
    purpose: Purpose | null;
    allowedTypes: readonly string[];
    deniedTypes: readonly string[];
    reason: string | null;
  } {
    const purpose = this.purposes.get(purposeCode);

    if (!purpose) {
      return {
        valid: false,
        purpose: null,
        allowedTypes: [],
        deniedTypes: requestedDataTypes,
        reason: `Purpose "${purposeCode}" not found in the registry`,
      };
    }

    if (!purpose.isActive) {
      return {
        valid: false,
        purpose,
        allowedTypes: [],
        deniedTypes: requestedDataTypes,
        reason: `Purpose "${purposeCode}" is currently inactive`,
      };
    }

    const allAllowed = new Set([...purpose.requiredDataTypes, ...purpose.optionalDataTypes]);
    const allowed: string[] = [];
    const denied: string[] = [];

    for (const dt of requestedDataTypes) {
      if (allAllowed.has(dt)) {
        allowed.push(dt);
      } else {
        denied.push(dt);
      }
    }

    return {
      valid: denied.length === 0,
      purpose,
      allowedTypes: allowed,
      deniedTypes: denied,
      reason: denied.length > 0
        ? `Data types not allowed for purpose "${purposeCode}": ${denied.join(', ')}`
        : null,
    };
  }

  /**
   * Deactivate a purpose. Existing consents using this purpose
   * remain valid but no new consents can be created.
   *
   * @param code - The purpose code to deactivate
   */
  deactivatePurpose(code: string): void {
    const purpose = this.purposes.get(code);
    if (purpose) {
      this.purposes.set(code, { ...purpose, isActive: false });
    }
  }
}
