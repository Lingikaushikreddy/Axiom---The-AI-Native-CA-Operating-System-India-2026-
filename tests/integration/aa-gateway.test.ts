/**
 * Axiom - Account Aggregator (AA) Gateway Integration Tests
 *
 * Tests the RBI-licensed Account Aggregator integration:
 * - Consent flow end-to-end (request -> approve -> fetch)
 * - FI fetch with mock FIP (Financial Information Provider)
 * - Encrypted data handling (AES-256-GCM per AA spec)
 * - Consent revocation and data cleanup
 * - Error handling for AA gateway failures
 *
 * Reference: RBI Account Aggregator framework, Sahamati specifications
 */

import { describe, it, expect, beforeAll, beforeEach, jest } from '@jest/globals';

// ---------------------------------------------------------------------------
// Types (per Sahamati AA specification)
// ---------------------------------------------------------------------------

interface AAConsentRequest {
  consent_id: string;
  customer_id: string; // Virtual customer ID (VUA)
  fiu_id: string; // Financial Information User (Axiom)
  purpose: {
    code: string; // e.g., "101" for tax computation
    category: {
      type: string; // "PERSONAL_FINANCE" | "TAX_FILING"
    };
    text: string;
  };
  fi_data_range: {
    from: string; // ISO 8601
    to: string;
  };
  fi_types: string[];
  data_life: {
    unit: string;
    value: number;
  };
  frequency: {
    unit: string;
    value: number;
  };
  data_filter: Array<{
    type: string;
    operator: string;
    value: string;
  }>;
}

interface AAConsentResponse {
  consent_id: string;
  status: 'PENDING' | 'ACTIVE' | 'REJECTED' | 'REVOKED' | 'EXPIRED' | 'PAUSED';
  consent_handle: string;
  redirect_url?: string;
  timestamp: string;
}

interface AAConsentStatusUpdate {
  consent_id: string;
  consent_handle: string;
  status: AAConsentResponse['status'];
  signed_consent?: string; // JWS signed consent artifact
}

interface FIFetchRequest {
  consent_id: string;
  session_id: string;
  fi_data_range: {
    from: string;
    to: string;
  };
  key_material: {
    cryptoAlg: string; // "ECDH"
    curve: string; // "Curve25519"
    params: {
      nonce: string;
    };
    dh_public_key: {
      expiry: string;
      parameters: string;
      key_value: string;
    };
  };
}

interface FIFetchResponse {
  session_id: string;
  status: 'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'FAILED';
  fi_data: FIDataBlock[];
  timestamp: string;
}

interface FIDataBlock {
  fip_id: string;
  fi_type: string;
  account_ref: string;
  masked_account_number: string;
  encrypted_data: string; // Base64 encoded AES-256-GCM encrypted JSON
  encryption_key_info: {
    nonce: string;
    tag: string; // GCM auth tag
    remote_key_material: string;
  };
}

interface DecryptedBankData {
  account: {
    account_number: string;
    type: string; // SAVINGS, CURRENT, FD
    branch: string;
    ifsc: string;
    holder_name: string;
  };
  transactions: Array<{
    txn_id: string;
    date: string;
    narration: string;
    amount: number;
    type: 'CREDIT' | 'DEBIT';
    balance: number;
    reference: string;
  }>;
  summary: {
    total_credits: number;
    total_debits: number;
    opening_balance: number;
    closing_balance: number;
    period_from: string;
    period_to: string;
  };
}

// ---------------------------------------------------------------------------
// Mock AA Gateway
// ---------------------------------------------------------------------------

class MockAAGateway {
  private consents: Map<string, AAConsentResponse> = new Map();
  private sessions: Map<string, FIFetchResponse> = new Map();
  private requestLog: Array<{ action: string; timestamp: Date; details: any }> = [];
  private failureMode: string | null = null;

  setFailureMode(mode: string | null): void {
    this.failureMode = mode;
  }

  async createConsentRequest(request: AAConsentRequest): Promise<AAConsentResponse> {
    this.requestLog.push({
      action: 'CONSENT_REQUEST',
      timestamp: new Date(),
      details: request,
    });

    if (this.failureMode === 'AA_GATEWAY_DOWN') {
      throw new Error('AA Gateway is unavailable (503 Service Unavailable)');
    }

    if (this.failureMode === 'INVALID_FIU') {
      throw new Error('FIU not registered with AA ecosystem (401 Unauthorized)');
    }

    // Validate request
    if (!request.customer_id) {
      throw new Error('Customer VUA is required');
    }
    if (!request.fi_types || request.fi_types.length === 0) {
      throw new Error('At least one FI type is required');
    }
    if (!request.purpose || !request.purpose.code) {
      throw new Error('Purpose code is required');
    }

    const response: AAConsentResponse = {
      consent_id: request.consent_id,
      status: 'PENDING',
      consent_handle: `handle-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      redirect_url: `https://aa.sahamati.org.in/consent/${request.consent_id}/approve`,
      timestamp: new Date().toISOString(),
    };

    this.consents.set(request.consent_id, response);
    return response;
  }

  async approveConsent(consentId: string): Promise<AAConsentStatusUpdate> {
    const consent = this.consents.get(consentId);
    if (!consent) {
      throw new Error(`Consent ${consentId} not found`);
    }

    if (this.failureMode === 'CUSTOMER_REJECTED') {
      consent.status = 'REJECTED';
      return {
        consent_id: consentId,
        consent_handle: consent.consent_handle,
        status: 'REJECTED',
      };
    }

    consent.status = 'ACTIVE';

    // Generate a mock JWS signed consent
    const signedConsent = Buffer.from(
      JSON.stringify({
        consent_id: consentId,
        status: 'ACTIVE',
        signed_at: new Date().toISOString(),
        signature: 'mock-rsa-signature',
      }),
    ).toString('base64');

    this.requestLog.push({
      action: 'CONSENT_APPROVED',
      timestamp: new Date(),
      details: { consent_id: consentId },
    });

    return {
      consent_id: consentId,
      consent_handle: consent.consent_handle,
      status: 'ACTIVE',
      signed_consent: signedConsent,
    };
  }

  async fetchFIData(request: FIFetchRequest): Promise<FIFetchResponse> {
    this.requestLog.push({
      action: 'FI_FETCH',
      timestamp: new Date(),
      details: request,
    });

    if (this.failureMode === 'FIP_TIMEOUT') {
      throw new Error('FIP did not respond within timeout (Gateway Timeout)');
    }

    if (this.failureMode === 'CONSENT_EXPIRED') {
      throw new Error('Consent has expired or been revoked');
    }

    const consent = this.consents.get(request.consent_id);
    if (!consent || consent.status !== 'ACTIVE') {
      throw new Error(
        `Consent ${request.consent_id} is not in ACTIVE state (current: ${consent?.status || 'NOT_FOUND'})`,
      );
    }

    // Validate key material
    if (!request.key_material || !request.key_material.dh_public_key) {
      throw new Error('Key material with DH public key is required for encrypted FI fetch');
    }

    // Generate mock encrypted FI data (simulating bank statement)
    const mockBankData: DecryptedBankData = {
      account: {
        account_number: '50100123456789',
        type: 'SAVINGS',
        branch: 'Koramangala, Bangalore',
        ifsc: 'HDFC0001234',
        holder_name: 'Ravi Kumar Sharma',
      },
      transactions: [
        {
          txn_id: 'TXN001',
          date: '2026-01-05',
          narration: 'SALARY JAN 2026 - TECHCO INDIA PVT LTD',
          amount: 150000,
          type: 'CREDIT',
          balance: 350000,
          reference: 'NEFT/2026010500001',
        },
        {
          txn_id: 'TXN002',
          date: '2026-01-07',
          narration: 'RENT PAYMENT - FLAT 4B PRESTIGE',
          amount: 35000,
          type: 'DEBIT',
          balance: 315000,
          reference: 'UPI/2026010700002',
        },
        {
          txn_id: 'TXN003',
          date: '2026-01-10',
          narration: 'SIP - AXIS BLUECHIP FUND',
          amount: 10000,
          type: 'DEBIT',
          balance: 305000,
          reference: 'NACH/2026011000003',
        },
        {
          txn_id: 'TXN004',
          date: '2026-01-15',
          narration: 'FD INTEREST - HDFC BANK',
          amount: 12500,
          type: 'CREDIT',
          balance: 317500,
          reference: 'INT/2026011500004',
        },
        {
          txn_id: 'TXN005',
          date: '2026-01-20',
          narration: 'ELECTRICITY BILL - BESCOM',
          amount: 2800,
          type: 'DEBIT',
          balance: 314700,
          reference: 'UPI/2026012000005',
        },
      ],
      summary: {
        total_credits: 162500,
        total_debits: 47800,
        opening_balance: 200000,
        closing_balance: 314700,
        period_from: '2026-01-01',
        period_to: '2026-01-31',
      },
    };

    // Simulate encryption (in production: AES-256-GCM with shared secret from ECDH)
    const encryptedData = Buffer.from(JSON.stringify(mockBankData)).toString('base64');
    const mockNonce = Buffer.from('mock-nonce-12345').toString('base64');
    const mockTag = Buffer.from('mock-gcm-auth-tag').toString('base64');

    const fiData: FIDataBlock = {
      fip_id: 'HDFC-FIP-001',
      fi_type: 'DEPOSIT',
      account_ref: 'acc-ref-hdfc-001',
      masked_account_number: 'XXXX XXXX XXXX 6789',
      encrypted_data: encryptedData,
      encryption_key_info: {
        nonce: mockNonce,
        tag: mockTag,
        remote_key_material: request.key_material.dh_public_key.key_value,
      },
    };

    const sessionId = request.session_id || `session-${Date.now()}`;
    const response: FIFetchResponse = {
      session_id: sessionId,
      status: 'COMPLETED',
      fi_data: [fiData],
      timestamp: new Date().toISOString(),
    };

    this.sessions.set(sessionId, response);
    return response;
  }

  async revokeConsent(consentId: string): Promise<AAConsentStatusUpdate> {
    const consent = this.consents.get(consentId);
    if (!consent) {
      throw new Error(`Consent ${consentId} not found`);
    }

    consent.status = 'REVOKED';

    this.requestLog.push({
      action: 'CONSENT_REVOKED',
      timestamp: new Date(),
      details: { consent_id: consentId },
    });

    return {
      consent_id: consentId,
      consent_handle: consent.consent_handle,
      status: 'REVOKED',
    };
  }

  getConsentStatus(consentId: string): AAConsentResponse | undefined {
    return this.consents.get(consentId);
  }

  getRequestLog() {
    return this.requestLog;
  }
}

// Mock decryption function (in production: use ECDH + AES-256-GCM)
function decryptFIData(encryptedData: string, _nonce: string, _tag: string): DecryptedBankData {
  const decoded = Buffer.from(encryptedData, 'base64').toString();
  return JSON.parse(decoded);
}

// ---------------------------------------------------------------------------
// Test Fixtures
// ---------------------------------------------------------------------------

const CONSENT_REQUEST: AAConsentRequest = {
  consent_id: `axiom-consent-${Date.now()}`,
  customer_id: 'ravi.sharma@onemoney', // Virtual User Address (VUA)
  fiu_id: 'axiom-fiu-001',
  purpose: {
    code: '101',
    category: { type: 'TAX_FILING' },
    text: 'Income tax computation for AY 2026-27',
  },
  fi_data_range: {
    from: '2025-04-01T00:00:00Z',
    to: '2026-03-31T23:59:59Z',
  },
  fi_types: ['DEPOSIT', 'MUTUAL_FUND', 'INSURANCE'],
  data_life: { unit: 'MONTH', value: 6 },
  frequency: { unit: 'MONTH', value: 0 }, // One-time fetch
  data_filter: [
    { type: 'TRANSACTIONTYPE', operator: '=', value: 'CREDIT,DEBIT' },
  ],
};

const KEY_MATERIAL: FIFetchRequest['key_material'] = {
  cryptoAlg: 'ECDH',
  curve: 'Curve25519',
  params: { nonce: 'random-nonce-value' },
  dh_public_key: {
    expiry: new Date(Date.now() + 3600000).toISOString(),
    parameters: 'Curve25519',
    key_value: 'mock-public-key-base64-encoded',
  },
};

// ===========================================================================
// TEST SUITES
// ===========================================================================

describe('Axiom AA Gateway - Consent Flow End-to-End', () => {
  let gateway: MockAAGateway;

  beforeEach(() => {
    gateway = new MockAAGateway();
  });

  it('should complete full consent lifecycle: request -> approve -> active', async () => {
    // Step 1: Create consent request
    const consentResponse = await gateway.createConsentRequest(CONSENT_REQUEST);
    expect(consentResponse.consent_id).toBe(CONSENT_REQUEST.consent_id);
    expect(consentResponse.status).toBe('PENDING');
    expect(consentResponse.consent_handle).toBeDefined();
    expect(consentResponse.redirect_url).toContain('approve');

    // Step 2: Customer approves consent (simulated)
    const approval = await gateway.approveConsent(CONSENT_REQUEST.consent_id);
    expect(approval.status).toBe('ACTIVE');
    expect(approval.signed_consent).toBeDefined();

    // Step 3: Verify consent is now ACTIVE
    const status = gateway.getConsentStatus(CONSENT_REQUEST.consent_id);
    expect(status).toBeDefined();
    expect(status!.status).toBe('ACTIVE');
  });

  it('should handle customer rejection of consent', async () => {
    gateway.setFailureMode('CUSTOMER_REJECTED');

    await gateway.createConsentRequest(CONSENT_REQUEST);
    const rejection = await gateway.approveConsent(CONSENT_REQUEST.consent_id);

    expect(rejection.status).toBe('REJECTED');
  });

  it('should validate required fields in consent request', async () => {
    const invalidRequest = { ...CONSENT_REQUEST, customer_id: '' };

    await expect(
      gateway.createConsentRequest(invalidRequest),
    ).rejects.toThrow('Customer VUA is required');
  });

  it('should validate FI types are provided', async () => {
    const invalidRequest = { ...CONSENT_REQUEST, fi_types: [] };

    await expect(
      gateway.createConsentRequest(invalidRequest),
    ).rejects.toThrow('At least one FI type is required');
  });

  it('should validate purpose code is provided', async () => {
    const invalidRequest = {
      ...CONSENT_REQUEST,
      purpose: { ...CONSENT_REQUEST.purpose, code: '' },
    };

    await expect(
      gateway.createConsentRequest(invalidRequest),
    ).rejects.toThrow('Purpose code is required');
  });

  it('should log all consent operations for audit trail', async () => {
    await gateway.createConsentRequest(CONSENT_REQUEST);
    await gateway.approveConsent(CONSENT_REQUEST.consent_id);

    const log = gateway.getRequestLog();
    expect(log.length).toBeGreaterThanOrEqual(2);
    expect(log[0].action).toBe('CONSENT_REQUEST');
    expect(log[1].action).toBe('CONSENT_APPROVED');
  });
});

describe('Axiom AA Gateway - FI Fetch with Mock FIP', () => {
  let gateway: MockAAGateway;
  let consentId: string;

  beforeEach(async () => {
    gateway = new MockAAGateway();
    consentId = `consent-${Date.now()}`;

    // Set up active consent
    await gateway.createConsentRequest({
      ...CONSENT_REQUEST,
      consent_id: consentId,
    });
    await gateway.approveConsent(consentId);
  });

  it('should fetch FI data with valid consent and key material', async () => {
    const fetchResponse = await gateway.fetchFIData({
      consent_id: consentId,
      session_id: `session-${Date.now()}`,
      fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
      key_material: KEY_MATERIAL,
    });

    expect(fetchResponse.status).toBe('COMPLETED');
    expect(fetchResponse.fi_data.length).toBeGreaterThan(0);
    expect(fetchResponse.session_id).toBeDefined();
  });

  it('should return encrypted FI data blocks from FIP', async () => {
    const fetchResponse = await gateway.fetchFIData({
      consent_id: consentId,
      session_id: `session-${Date.now()}`,
      fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
      key_material: KEY_MATERIAL,
    });

    const fiData = fetchResponse.fi_data[0];
    expect(fiData.fip_id).toBe('HDFC-FIP-001');
    expect(fiData.fi_type).toBe('DEPOSIT');
    expect(fiData.encrypted_data).toBeDefined();
    expect(fiData.masked_account_number).toMatch(/^XXXX/);
    expect(fiData.encryption_key_info.nonce).toBeDefined();
    expect(fiData.encryption_key_info.tag).toBeDefined();
  });

  it('should require key material for encrypted FI fetch', async () => {
    await expect(
      gateway.fetchFIData({
        consent_id: consentId,
        session_id: `session-${Date.now()}`,
        fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
        key_material: null as any,
      }),
    ).rejects.toThrow('Key material with DH public key is required');
  });

  it('should reject FI fetch with inactive consent', async () => {
    // Revoke the consent first
    await gateway.revokeConsent(consentId);

    await expect(
      gateway.fetchFIData({
        consent_id: consentId,
        session_id: `session-${Date.now()}`,
        fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
        key_material: KEY_MATERIAL,
      }),
    ).rejects.toThrow('not in ACTIVE state');
  });

  it('should reject FI fetch with non-existent consent', async () => {
    await expect(
      gateway.fetchFIData({
        consent_id: 'non-existent-consent',
        session_id: `session-${Date.now()}`,
        fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
        key_material: KEY_MATERIAL,
      }),
    ).rejects.toThrow('not in ACTIVE state');
  });
});

describe('Axiom AA Gateway - Encrypted Data Handling', () => {
  let gateway: MockAAGateway;
  let consentId: string;

  beforeEach(async () => {
    gateway = new MockAAGateway();
    consentId = `consent-${Date.now()}`;
    await gateway.createConsentRequest({ ...CONSENT_REQUEST, consent_id: consentId });
    await gateway.approveConsent(consentId);
  });

  it('should decrypt FI data to reveal bank transactions', async () => {
    const fetchResponse = await gateway.fetchFIData({
      consent_id: consentId,
      session_id: `session-${Date.now()}`,
      fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
      key_material: KEY_MATERIAL,
    });

    const fiData = fetchResponse.fi_data[0];
    const decrypted = decryptFIData(
      fiData.encrypted_data,
      fiData.encryption_key_info.nonce,
      fiData.encryption_key_info.tag,
    );

    expect(decrypted.account).toBeDefined();
    expect(decrypted.account.account_number).toBe('50100123456789');
    expect(decrypted.account.type).toBe('SAVINGS');
    expect(decrypted.account.ifsc).toMatch(/^[A-Z]{4}0[A-Z0-9]{6}$/);
  });

  it('should contain transaction details in decrypted data', async () => {
    const fetchResponse = await gateway.fetchFIData({
      consent_id: consentId,
      session_id: `session-${Date.now()}`,
      fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
      key_material: KEY_MATERIAL,
    });

    const decrypted = decryptFIData(
      fetchResponse.fi_data[0].encrypted_data,
      fetchResponse.fi_data[0].encryption_key_info.nonce,
      fetchResponse.fi_data[0].encryption_key_info.tag,
    );

    expect(decrypted.transactions.length).toBeGreaterThan(0);

    // Verify salary credit
    const salaryTxn = decrypted.transactions.find((t) =>
      t.narration.includes('SALARY'),
    );
    expect(salaryTxn).toBeDefined();
    expect(salaryTxn!.type).toBe('CREDIT');
    expect(salaryTxn!.amount).toBe(150000);

    // Verify transaction types
    for (const txn of decrypted.transactions) {
      expect(['CREDIT', 'DEBIT']).toContain(txn.type);
      expect(txn.amount).toBeGreaterThan(0);
      expect(txn.txn_id).toBeDefined();
    }
  });

  it('should contain accurate summary in decrypted data', async () => {
    const fetchResponse = await gateway.fetchFIData({
      consent_id: consentId,
      session_id: `session-${Date.now()}`,
      fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
      key_material: KEY_MATERIAL,
    });

    const decrypted = decryptFIData(
      fetchResponse.fi_data[0].encrypted_data,
      fetchResponse.fi_data[0].encryption_key_info.nonce,
      fetchResponse.fi_data[0].encryption_key_info.tag,
    );

    expect(decrypted.summary).toBeDefined();
    expect(decrypted.summary.total_credits).toBe(162500);
    expect(decrypted.summary.total_debits).toBe(47800);
    expect(decrypted.summary.closing_balance).toBe(314700);
    expect(decrypted.summary.closing_balance).toBe(
      decrypted.summary.opening_balance +
        decrypted.summary.total_credits -
        decrypted.summary.total_debits,
    );
  });

  it('should mask account number in FI data block metadata', async () => {
    const fetchResponse = await gateway.fetchFIData({
      consent_id: consentId,
      session_id: `session-${Date.now()}`,
      fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
      key_material: KEY_MATERIAL,
    });

    const fiData = fetchResponse.fi_data[0];
    // Masked account should not reveal full number
    expect(fiData.masked_account_number).toContain('XXXX');
    expect(fiData.masked_account_number).not.toContain('50100123456789');
  });
});

describe('Axiom AA Gateway - Consent Revocation', () => {
  let gateway: MockAAGateway;
  let consentId: string;

  beforeEach(async () => {
    gateway = new MockAAGateway();
    consentId = `consent-${Date.now()}`;
    await gateway.createConsentRequest({ ...CONSENT_REQUEST, consent_id: consentId });
    await gateway.approveConsent(consentId);
  });

  it('should revoke an active consent', async () => {
    const result = await gateway.revokeConsent(consentId);

    expect(result.status).toBe('REVOKED');
    expect(result.consent_id).toBe(consentId);
  });

  it('should update consent status to REVOKED', async () => {
    await gateway.revokeConsent(consentId);

    const status = gateway.getConsentStatus(consentId);
    expect(status).toBeDefined();
    expect(status!.status).toBe('REVOKED');
  });

  it('should prevent FI fetch after consent revocation', async () => {
    await gateway.revokeConsent(consentId);

    await expect(
      gateway.fetchFIData({
        consent_id: consentId,
        session_id: `session-${Date.now()}`,
        fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
        key_material: KEY_MATERIAL,
      }),
    ).rejects.toThrow('not in ACTIVE state');
  });

  it('should log revocation in audit trail', async () => {
    await gateway.revokeConsent(consentId);

    const log = gateway.getRequestLog();
    const revocationLog = log.find((e) => e.action === 'CONSENT_REVOKED');
    expect(revocationLog).toBeDefined();
    expect(revocationLog!.details.consent_id).toBe(consentId);
  });

  it('should throw error when revoking non-existent consent', async () => {
    await expect(
      gateway.revokeConsent('non-existent-consent'),
    ).rejects.toThrow('not found');
  });
});

describe('Axiom AA Gateway - Error Handling', () => {
  let gateway: MockAAGateway;

  beforeEach(() => {
    gateway = new MockAAGateway();
  });

  it('should handle AA gateway being down (503)', async () => {
    gateway.setFailureMode('AA_GATEWAY_DOWN');

    await expect(
      gateway.createConsentRequest(CONSENT_REQUEST),
    ).rejects.toThrow('AA Gateway is unavailable');
  });

  it('should handle invalid FIU credentials (401)', async () => {
    gateway.setFailureMode('INVALID_FIU');

    await expect(
      gateway.createConsentRequest(CONSENT_REQUEST),
    ).rejects.toThrow('FIU not registered');
  });

  it('should handle FIP timeout during data fetch', async () => {
    // First, create and approve consent successfully
    gateway.setFailureMode(null);
    const consentId = `consent-${Date.now()}`;
    await gateway.createConsentRequest({ ...CONSENT_REQUEST, consent_id: consentId });
    await gateway.approveConsent(consentId);

    // Then simulate FIP timeout
    gateway.setFailureMode('FIP_TIMEOUT');

    await expect(
      gateway.fetchFIData({
        consent_id: consentId,
        session_id: `session-${Date.now()}`,
        fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
        key_material: KEY_MATERIAL,
      }),
    ).rejects.toThrow('FIP did not respond within timeout');
  });

  it('should handle consent expired during fetch', async () => {
    gateway.setFailureMode(null);
    const consentId = `consent-${Date.now()}`;
    await gateway.createConsentRequest({ ...CONSENT_REQUEST, consent_id: consentId });
    await gateway.approveConsent(consentId);

    gateway.setFailureMode('CONSENT_EXPIRED');

    await expect(
      gateway.fetchFIData({
        consent_id: consentId,
        session_id: `session-${Date.now()}`,
        fi_data_range: { from: '2025-04-01', to: '2026-03-31' },
        key_material: KEY_MATERIAL,
      }),
    ).rejects.toThrow('Consent has expired or been revoked');
  });
});
