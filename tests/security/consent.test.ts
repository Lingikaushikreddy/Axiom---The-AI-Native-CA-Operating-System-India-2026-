/**
 * Axiom - DPDP (Digital Personal Data Protection Act 2023) Consent Tests
 *
 * Tests the consent management module per India's DPDP Act:
 * - Consent artifact creation and validation
 * - Purpose-bound access enforcement
 * - Consent revocation cascade (delete all fetched data)
 * - Time-limited access expiry
 * - Consent status lifecycle (ACTIVE -> PAUSED -> REVOKED -> EXPIRED)
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

// ---------------------------------------------------------------------------
// Types (mirrors Prisma schema)
// ---------------------------------------------------------------------------

type ConsentStatus = 'ACTIVE' | 'PAUSED' | 'REVOKED' | 'EXPIRED';

interface ConsentArtifact {
  id: string;
  client_id: string;
  purpose: string;
  fi_types: string[];
  date_range_from: Date;
  date_range_to: Date;
  frequency: string;
  status: ConsentStatus;
  expires_at: Date;
  created_at: Date;
  updated_at: Date;
}

interface ConsentValidationResult {
  valid: boolean;
  consent_id: string;
  status: ConsentStatus;
  errors: string[];
  allowed_fi_types: string[];
  allowed_date_range: { from: Date; to: Date };
}

interface DataAccessRequest {
  consent_id: string;
  requested_fi_type: string;
  requested_date: Date;
  requester_id: string;
  purpose: string;
}

interface DataAccessResult {
  allowed: boolean;
  reason: string;
  consent_id: string;
  audit_entry_id?: string;
}

interface RevocationResult {
  consent_id: string;
  status: ConsentStatus;
  data_deleted: boolean;
  bank_statements_deleted: number;
  audit_entries_created: number;
  revoked_at: Date;
}

// ---------------------------------------------------------------------------
// Consent Management Module (Mock)
// ---------------------------------------------------------------------------

class ConsentManager {
  private consents: Map<string, ConsentArtifact> = new Map();
  private bankStatements: Map<string, { consent_id: string; data: any }[]> = new Map();
  private auditLog: { action: string; consent_id: string; timestamp: Date }[] = [];

  createConsent(params: {
    client_id: string;
    purpose: string;
    fi_types: string[];
    date_range_from: Date;
    date_range_to: Date;
    frequency: string;
    expires_at: Date;
  }): ConsentArtifact {
    // Validate purpose is a recognized DPDP purpose
    const validPurposes = [
      'TAX_COMPUTATION',
      'AUDIT_VERIFICATION',
      'GST_RECONCILIATION',
      'LOAN_ASSESSMENT',
      'FINANCIAL_PLANNING',
    ];
    if (!validPurposes.includes(params.purpose)) {
      throw new Error(
        `Invalid purpose: "${params.purpose}". Must be one of: ${validPurposes.join(', ')}`,
      );
    }

    // Validate FI types
    const validFITypes = [
      'DEPOSIT',
      'MUTUAL_FUND',
      'INSURANCE',
      'EQUITIES',
      'SIP',
      'GOVT_SECURITIES',
      'ETF',
      'NPS',
      'PPF',
    ];
    for (const fiType of params.fi_types) {
      if (!validFITypes.includes(fiType)) {
        throw new Error(`Invalid FI type: "${fiType}"`);
      }
    }

    // Validate date range
    if (params.date_range_from >= params.date_range_to) {
      throw new Error('date_range_from must be before date_range_to');
    }

    // Validate expiry
    if (params.expires_at <= new Date()) {
      throw new Error('expires_at must be in the future');
    }

    // Maximum consent duration: 1 year per DPDP guidelines
    const oneYear = 365 * 24 * 60 * 60 * 1000;
    if (params.expires_at.getTime() - Date.now() > oneYear) {
      throw new Error('Consent duration cannot exceed 1 year per DPDP Act');
    }

    const consent: ConsentArtifact = {
      id: `consent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      client_id: params.client_id,
      purpose: params.purpose,
      fi_types: params.fi_types,
      date_range_from: params.date_range_from,
      date_range_to: params.date_range_to,
      frequency: params.frequency,
      status: 'ACTIVE',
      expires_at: params.expires_at,
      created_at: new Date(),
      updated_at: new Date(),
    };

    this.consents.set(consent.id, consent);
    this.auditLog.push({
      action: 'CONSENT_CREATED',
      consent_id: consent.id,
      timestamp: new Date(),
    });

    return consent;
  }

  validateConsent(consentId: string): ConsentValidationResult {
    const consent = this.consents.get(consentId);
    if (!consent) {
      return {
        valid: false,
        consent_id: consentId,
        status: 'REVOKED',
        errors: ['Consent artifact not found'],
        allowed_fi_types: [],
        allowed_date_range: { from: new Date(), to: new Date() },
      };
    }

    const errors: string[] = [];

    // Check expiry
    if (consent.expires_at <= new Date()) {
      consent.status = 'EXPIRED';
      consent.updated_at = new Date();
      errors.push('Consent has expired');
    }

    // Check status
    if (consent.status !== 'ACTIVE') {
      errors.push(`Consent status is ${consent.status}, not ACTIVE`);
    }

    return {
      valid: errors.length === 0,
      consent_id: consent.id,
      status: consent.status,
      errors: errors,
      allowed_fi_types: consent.fi_types,
      allowed_date_range: {
        from: consent.date_range_from,
        to: consent.date_range_to,
      },
    };
  }

  checkDataAccess(request: DataAccessRequest): DataAccessResult {
    const validation = this.validateConsent(request.consent_id);

    if (!validation.valid) {
      return {
        allowed: false,
        reason: `Consent invalid: ${validation.errors.join('; ')}`,
        consent_id: request.consent_id,
      };
    }

    const consent = this.consents.get(request.consent_id)!;

    // Purpose-bound check
    if (request.purpose !== consent.purpose) {
      this.auditLog.push({
        action: 'ACCESS_DENIED_PURPOSE_MISMATCH',
        consent_id: request.consent_id,
        timestamp: new Date(),
      });
      return {
        allowed: false,
        reason: `Purpose mismatch: requested "${request.purpose}" but consent is for "${consent.purpose}"`,
        consent_id: request.consent_id,
      };
    }

    // FI type check
    if (!consent.fi_types.includes(request.requested_fi_type)) {
      this.auditLog.push({
        action: 'ACCESS_DENIED_FI_TYPE_NOT_ALLOWED',
        consent_id: request.consent_id,
        timestamp: new Date(),
      });
      return {
        allowed: false,
        reason: `FI type "${request.requested_fi_type}" not in consent scope: [${consent.fi_types.join(', ')}]`,
        consent_id: request.consent_id,
      };
    }

    // Date range check
    if (
      request.requested_date < consent.date_range_from ||
      request.requested_date > consent.date_range_to
    ) {
      this.auditLog.push({
        action: 'ACCESS_DENIED_DATE_OUT_OF_RANGE',
        consent_id: request.consent_id,
        timestamp: new Date(),
      });
      return {
        allowed: false,
        reason: `Requested date ${request.requested_date.toISOString()} outside consent range`,
        consent_id: request.consent_id,
      };
    }

    // Access granted
    const auditId = `audit-${Date.now()}`;
    this.auditLog.push({
      action: 'DATA_ACCESS_GRANTED',
      consent_id: request.consent_id,
      timestamp: new Date(),
    });

    return {
      allowed: true,
      reason: 'Access granted per valid consent artifact',
      consent_id: request.consent_id,
      audit_entry_id: auditId,
    };
  }

  addBankStatement(consentId: string, data: any): void {
    const existing = this.bankStatements.get(consentId) || [];
    existing.push({ consent_id: consentId, data });
    this.bankStatements.set(consentId, existing);
  }

  revokeConsent(consentId: string): RevocationResult {
    const consent = this.consents.get(consentId);
    if (!consent) {
      throw new Error(`Consent ${consentId} not found`);
    }

    if (consent.status === 'REVOKED') {
      throw new Error(`Consent ${consentId} is already revoked`);
    }

    // Revoke the consent
    consent.status = 'REVOKED';
    consent.updated_at = new Date();

    // Cascade delete: remove all bank statements fetched under this consent
    const statements = this.bankStatements.get(consentId) || [];
    const deletedCount = statements.length;
    this.bankStatements.delete(consentId);

    // Create audit entries
    this.auditLog.push({
      action: 'CONSENT_REVOKED',
      consent_id: consentId,
      timestamp: new Date(),
    });
    this.auditLog.push({
      action: 'DATA_DELETED_ON_REVOCATION',
      consent_id: consentId,
      timestamp: new Date(),
    });

    return {
      consent_id: consentId,
      status: 'REVOKED',
      data_deleted: true,
      bank_statements_deleted: deletedCount,
      audit_entries_created: 2,
      revoked_at: new Date(),
    };
  }

  pauseConsent(consentId: string): void {
    const consent = this.consents.get(consentId);
    if (!consent) throw new Error(`Consent ${consentId} not found`);
    if (consent.status !== 'ACTIVE') throw new Error('Only ACTIVE consents can be paused');
    consent.status = 'PAUSED';
    consent.updated_at = new Date();
    this.auditLog.push({
      action: 'CONSENT_PAUSED',
      consent_id: consentId,
      timestamp: new Date(),
    });
  }

  resumeConsent(consentId: string): void {
    const consent = this.consents.get(consentId);
    if (!consent) throw new Error(`Consent ${consentId} not found`);
    if (consent.status !== 'PAUSED') throw new Error('Only PAUSED consents can be resumed');
    consent.status = 'ACTIVE';
    consent.updated_at = new Date();
  }

  getAuditLog(consentId: string) {
    return this.auditLog.filter((e) => e.consent_id === consentId);
  }

  getConsent(consentId: string): ConsentArtifact | undefined {
    return this.consents.get(consentId);
  }
}

// ---------------------------------------------------------------------------
// Test Fixtures
// ---------------------------------------------------------------------------

const VALID_CONSENT_PARAMS = {
  client_id: 'client-ravi-sharma-001',
  purpose: 'TAX_COMPUTATION' as const,
  fi_types: ['DEPOSIT', 'MUTUAL_FUND', 'INSURANCE'],
  date_range_from: new Date('2025-04-01'),
  date_range_to: new Date('2026-03-31'),
  frequency: 'ONETIME',
  expires_at: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000), // 6 months
};

// ===========================================================================
// TEST SUITES
// ===========================================================================

describe('Axiom DPDP Consent - Creation and Validation', () => {
  let manager: ConsentManager;

  beforeEach(() => {
    manager = new ConsentManager();
  });

  it('should create a valid consent artifact', () => {
    const consent = manager.createConsent(VALID_CONSENT_PARAMS);

    expect(consent.id).toBeDefined();
    expect(consent.client_id).toBe('client-ravi-sharma-001');
    expect(consent.purpose).toBe('TAX_COMPUTATION');
    expect(consent.fi_types).toEqual(['DEPOSIT', 'MUTUAL_FUND', 'INSURANCE']);
    expect(consent.status).toBe('ACTIVE');
    expect(consent.frequency).toBe('ONETIME');
  });

  it('should validate an active consent as valid', () => {
    const consent = manager.createConsent(VALID_CONSENT_PARAMS);
    const validation = manager.validateConsent(consent.id);

    expect(validation.valid).toBe(true);
    expect(validation.status).toBe('ACTIVE');
    expect(validation.errors.length).toBe(0);
    expect(validation.allowed_fi_types).toEqual(['DEPOSIT', 'MUTUAL_FUND', 'INSURANCE']);
  });

  it('should reject invalid purpose', () => {
    expect(() => {
      manager.createConsent({
        ...VALID_CONSENT_PARAMS,
        purpose: 'MARKETING_ANALYTICS', // Not a valid DPDP purpose
      });
    }).toThrow('Invalid purpose');
  });

  it('should reject invalid FI types', () => {
    expect(() => {
      manager.createConsent({
        ...VALID_CONSENT_PARAMS,
        fi_types: ['DEPOSIT', 'CRYPTOCURRENCY'], // CRYPTOCURRENCY not valid
      });
    }).toThrow('Invalid FI type');
  });

  it('should reject invalid date range (from >= to)', () => {
    expect(() => {
      manager.createConsent({
        ...VALID_CONSENT_PARAMS,
        date_range_from: new Date('2026-04-01'),
        date_range_to: new Date('2025-03-31'),
      });
    }).toThrow('date_range_from must be before date_range_to');
  });

  it('should reject expired consent on creation', () => {
    expect(() => {
      manager.createConsent({
        ...VALID_CONSENT_PARAMS,
        expires_at: new Date('2020-01-01'),
      });
    }).toThrow('expires_at must be in the future');
  });

  it('should reject consent duration exceeding 1 year per DPDP Act', () => {
    expect(() => {
      manager.createConsent({
        ...VALID_CONSENT_PARAMS,
        expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000), // 400 days
      });
    }).toThrow('Consent duration cannot exceed 1 year');
  });

  it('should return invalid for non-existent consent', () => {
    const validation = manager.validateConsent('non-existent-id');
    expect(validation.valid).toBe(false);
    expect(validation.errors).toContain('Consent artifact not found');
  });
});

describe('Axiom DPDP Consent - Purpose-Bound Access Enforcement', () => {
  let manager: ConsentManager;
  let consent: ConsentArtifact;

  beforeEach(() => {
    manager = new ConsentManager();
    consent = manager.createConsent(VALID_CONSENT_PARAMS);
  });

  it('should allow access for matching purpose', () => {
    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(true);
    expect(result.reason).toContain('Access granted');
    expect(result.audit_entry_id).toBeDefined();
  });

  it('should deny access for mismatched purpose', () => {
    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'LOAN_ASSESSMENT', // Different purpose
    });

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('Purpose mismatch');
  });

  it('should deny access for FI type not in consent scope', () => {
    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'EQUITIES', // Not in consent scope
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('FI type "EQUITIES" not in consent scope');
  });

  it('should deny access for date outside consent range', () => {
    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2024-01-01'), // Before consent date range
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('outside consent range');
  });

  it('should deny access after consent is paused', () => {
    manager.pauseConsent(consent.id);

    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('PAUSED');
  });

  it('should allow access after consent is resumed from pause', () => {
    manager.pauseConsent(consent.id);
    manager.resumeConsent(consent.id);

    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(true);
  });

  it('should create audit trail entries for access attempts', () => {
    manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'EQUITIES',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    const auditLog = manager.getAuditLog(consent.id);
    expect(auditLog.length).toBeGreaterThanOrEqual(3); // create + 2 accesses
    expect(auditLog.some((e) => e.action === 'DATA_ACCESS_GRANTED')).toBe(true);
    expect(auditLog.some((e) => e.action === 'ACCESS_DENIED_FI_TYPE_NOT_ALLOWED')).toBe(true);
  });
});

describe('Axiom DPDP Consent - Revocation Cascade', () => {
  let manager: ConsentManager;
  let consent: ConsentArtifact;

  beforeEach(() => {
    manager = new ConsentManager();
    consent = manager.createConsent(VALID_CONSENT_PARAMS);
    // Simulate fetched bank statements
    manager.addBankStatement(consent.id, { account: 'SBI-001', transactions: [{ amount: 50000 }] });
    manager.addBankStatement(consent.id, { account: 'HDFC-002', transactions: [{ amount: 75000 }] });
    manager.addBankStatement(consent.id, { account: 'ICICI-003', transactions: [{ amount: 100000 }] });
  });

  it('should revoke consent and delete all fetched bank statements', () => {
    const result = manager.revokeConsent(consent.id);

    expect(result.status).toBe('REVOKED');
    expect(result.data_deleted).toBe(true);
    expect(result.bank_statements_deleted).toBe(3);
  });

  it('should update consent status to REVOKED', () => {
    manager.revokeConsent(consent.id);

    const updated = manager.getConsent(consent.id);
    expect(updated).toBeDefined();
    expect(updated!.status).toBe('REVOKED');
  });

  it('should create audit trail entries for revocation', () => {
    manager.revokeConsent(consent.id);

    const auditLog = manager.getAuditLog(consent.id);
    expect(auditLog.some((e) => e.action === 'CONSENT_REVOKED')).toBe(true);
    expect(auditLog.some((e) => e.action === 'DATA_DELETED_ON_REVOCATION')).toBe(true);
  });

  it('should prevent data access after revocation', () => {
    manager.revokeConsent(consent.id);

    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-ca-partner-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('REVOKED');
  });

  it('should prevent double revocation', () => {
    manager.revokeConsent(consent.id);

    expect(() => {
      manager.revokeConsent(consent.id);
    }).toThrow('already revoked');
  });

  it('should handle revocation with no bank statements gracefully', () => {
    const emptyConsent = manager.createConsent(VALID_CONSENT_PARAMS);
    const result = manager.revokeConsent(emptyConsent.id);

    expect(result.status).toBe('REVOKED');
    expect(result.bank_statements_deleted).toBe(0);
    expect(result.data_deleted).toBe(true);
  });
});

describe('Axiom DPDP Consent - Time-Limited Access Expiry', () => {
  let manager: ConsentManager;

  beforeEach(() => {
    manager = new ConsentManager();
  });

  it('should detect expired consent during validation', () => {
    // Create consent with very short expiry (already in the past by the time we validate)
    const consent = manager.createConsent({
      ...VALID_CONSENT_PARAMS,
      expires_at: new Date(Date.now() + 100), // 100ms from now
    });

    // Wait for expiry
    const startTime = Date.now();
    while (Date.now() - startTime < 200) {
      // busy wait 200ms
    }

    const validation = manager.validateConsent(consent.id);
    expect(validation.valid).toBe(false);
    expect(validation.status).toBe('EXPIRED');
    expect(validation.errors.some((e) => e.includes('expired'))).toBe(true);
  });

  it('should deny data access on expired consent', () => {
    const consent = manager.createConsent({
      ...VALID_CONSENT_PARAMS,
      expires_at: new Date(Date.now() + 100),
    });

    // Wait for expiry
    const startTime = Date.now();
    while (Date.now() - startTime < 200) {
      // busy wait 200ms
    }

    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(false);
  });

  it('should allow access before expiry', () => {
    const consent = manager.createConsent({
      ...VALID_CONSENT_PARAMS,
      expires_at: new Date(Date.now() + 60000), // 60 seconds
    });

    const result = manager.checkDataAccess({
      consent_id: consent.id,
      requested_fi_type: 'DEPOSIT',
      requested_date: new Date('2025-06-15'),
      requester_id: 'user-001',
      purpose: 'TAX_COMPUTATION',
    });

    expect(result.allowed).toBe(true);
  });
});

describe('Axiom DPDP Consent - Lifecycle State Machine', () => {
  let manager: ConsentManager;

  beforeEach(() => {
    manager = new ConsentManager();
  });

  it('should follow lifecycle: ACTIVE -> PAUSED -> ACTIVE -> REVOKED', () => {
    const consent = manager.createConsent(VALID_CONSENT_PARAMS);
    expect(manager.getConsent(consent.id)!.status).toBe('ACTIVE');

    manager.pauseConsent(consent.id);
    expect(manager.getConsent(consent.id)!.status).toBe('PAUSED');

    manager.resumeConsent(consent.id);
    expect(manager.getConsent(consent.id)!.status).toBe('ACTIVE');

    manager.revokeConsent(consent.id);
    expect(manager.getConsent(consent.id)!.status).toBe('REVOKED');
  });

  it('should not allow pausing a REVOKED consent', () => {
    const consent = manager.createConsent(VALID_CONSENT_PARAMS);
    manager.revokeConsent(consent.id);

    expect(() => {
      manager.pauseConsent(consent.id);
    }).toThrow('Only ACTIVE consents can be paused');
  });

  it('should not allow resuming an ACTIVE consent', () => {
    const consent = manager.createConsent(VALID_CONSENT_PARAMS);

    expect(() => {
      manager.resumeConsent(consent.id);
    }).toThrow('Only PAUSED consents can be resumed');
  });
});
