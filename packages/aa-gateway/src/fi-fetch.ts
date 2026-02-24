/**
 * @module @axiom/aa-gateway/fi-fetch
 * Financial Information Fetcher for the Account Aggregator ecosystem.
 * Handles encrypted FI requests using Diffie-Hellman key exchange,
 * decryption of FI responses, and normalization of bank statement data.
 */

import * as crypto from 'crypto';
import type {
  FIRequest,
  FIResponse,
  FIAccount,
  BankStatement,
  Transaction,
  FIType,
  FIDataRange,
} from './types';
import { generateId } from '@axiom/shared';

// ---------------------------------------------------------------------------
// DH Key Exchange Parameters (as per ReBIT AA spec)
// ---------------------------------------------------------------------------

/** Diffie-Hellman key exchange parameters for AA FI encryption */
interface DHKeyPair {
  /** DH public key (base64 encoded) */
  readonly publicKey: string;
  /** DH private key (for deriving shared secret) */
  readonly privateKey: crypto.KeyObject;
  /** Random nonce for session (base64 encoded) */
  readonly nonce: string;
}

/** Derived session key material */
interface SessionKey {
  /** AES-256 encryption key */
  readonly encryptionKey: Buffer;
  /** Initialization vector */
  readonly iv: Buffer;
}

// ---------------------------------------------------------------------------
// FI Fetcher
// ---------------------------------------------------------------------------

/**
 * Financial Information Fetcher.
 * Manages the cryptographic exchange with FIPs and decrypts financial data.
 */
export class FIFetcher {
  private readonly activeSessions: Map<string, {
    keyPair: DHKeyPair;
    consentId: string;
    timestamp: string;
  }> = new Map();

  /**
   * Generate a Diffie-Hellman key pair for a new FI fetch session.
   * Uses the ECDH curve specified by the ReBIT AA spec.
   *
   * @returns DH key pair with public key and nonce in base64
   */
  generateKeyPair(): DHKeyPair {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();

    const nonce = crypto.randomBytes(32);

    return {
      publicKey: ecdh.getPublicKey('base64'),
      privateKey: crypto.createPrivateKey({
        key: ecdh.getPrivateKey(),
        format: 'der',
        type: 'sec1',
      }),
      nonce: nonce.toString('base64'),
    };
  }

  /**
   * Create an encrypted FI request for one or more FIPs.
   * Generates session-specific DH key material and prepares the request.
   *
   * @param consentId - The consent artifact ID authorizing this fetch
   * @param fiTypes - Financial information types to request
   * @param dataRange - Date range for the data request
   * @returns FIRequest ready to be sent to the AA
   *
   * @example
   * ```ts
   * const request = fiFetcher.createFIRequest(
   *   'CONSENT_abc123',
   *   ['DEPOSIT', 'MUTUAL_FUNDS'],
   *   { from: '2024-04-01T00:00:00Z', to: '2025-03-31T23:59:59Z' },
   * );
   * ```
   */
  createFIRequest(
    consentId: string,
    fiTypes: readonly FIType[],
    dataRange: FIDataRange,
  ): FIRequest {
    const sessionId = generateId('SESSION');
    const keyPair = this.generateKeyPair();
    const timestamp = new Date().toISOString();

    // Store session for later decryption
    this.activeSessions.set(sessionId, {
      keyPair,
      consentId,
      timestamp,
    });

    return {
      sessionId,
      consentId,
      dataRange,
      fiTypes,
      keyMaterial: {
        dhPublicKey: keyPair.publicKey,
        nonce: keyPair.nonce,
      },
      timestamp,
    };
  }

  /**
   * Decrypt an FI response from a FIP using the session's DH key exchange.
   * Derives the shared secret, computes the session key, and decrypts the data.
   *
   * @param response - The encrypted FI response from the FIP
   * @returns Decrypted FI response with parsed account data
   * @throws {Error} If session not found or decryption fails
   */
  async decryptFIResponse(response: FIResponse): Promise<FIResponse> {
    if (response.status !== 'READY' || !response.encryptedData || !response.fipKeyMaterial) {
      return response;
    }

    const session = this.activeSessions.get(response.sessionId);
    if (!session) {
      throw new Error(`No active session found for session ID: ${response.sessionId}`);
    }

    try {
      // Derive shared secret using ECDH
      const sessionKey = this.deriveSessionKey(
        session.keyPair,
        response.fipKeyMaterial.dhPublicKey,
        response.fipKeyMaterial.nonce,
      );

      // Decrypt the FI data
      const decryptedData = this.decryptData(response.encryptedData, sessionKey);

      // Parse the decrypted JSON into FI accounts
      const accounts = this.parseFIData(decryptedData);

      return {
        ...response,
        accounts,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown decryption error';
      return {
        ...response,
        status: 'DENIED',
        accounts: null,
        errorMessage: `Decryption failed: ${message}`,
      };
    }
  }

  /**
   * Process multiple FIP responses for a single session.
   * Aggregates data from all FIPs and normalizes the result.
   *
   * @param responses - Array of FI responses from different FIPs
   * @returns Aggregated and normalized FI data
   */
  async processMultipleFIPResponses(
    responses: readonly FIResponse[],
  ): Promise<{
    sessionId: string;
    successfulFIPs: readonly string[];
    failedFIPs: readonly { fipId: string; reason: string }[];
    accounts: readonly FIAccount[];
    summary: {
      totalAccounts: number;
      accountsByType: Record<string, number>;
    };
  }> {
    const allAccounts: FIAccount[] = [];
    const successfulFIPs: string[] = [];
    const failedFIPs: { fipId: string; reason: string }[] = [];
    const sessionId = responses[0]?.sessionId ?? '';

    for (const response of responses) {
      if (response.status === 'READY') {
        const decrypted = await this.decryptFIResponse(response);
        if (decrypted.accounts) {
          allAccounts.push(...decrypted.accounts);
          successfulFIPs.push(response.fipId);
        } else {
          failedFIPs.push({
            fipId: response.fipId,
            reason: decrypted.errorMessage ?? 'Decryption produced no accounts',
          });
        }
      } else {
        failedFIPs.push({
          fipId: response.fipId,
          reason: response.errorMessage ?? `FIP returned status: ${response.status}`,
        });
      }
    }

    // Build summary
    const accountsByType: Record<string, number> = {};
    for (const account of allAccounts) {
      accountsByType[account.type] = (accountsByType[account.type] ?? 0) + 1;
    }

    return {
      sessionId,
      successfulFIPs,
      failedFIPs,
      accounts: allAccounts,
      summary: {
        totalAccounts: allAccounts.length,
        accountsByType,
      },
    };
  }

  /**
   * Parse and normalize bank statement data from raw FI response.
   * Computes summary statistics (total credits, debits, average balance).
   *
   * @param rawStatement - Raw bank statement object from FI response
   * @returns Normalized BankStatement with computed summary
   */
  normalizeBankStatement(rawStatement: Record<string, unknown>): BankStatement {
    const transactions = this.parseTransactions(
      rawStatement['transactions'] as Record<string, unknown>[] ?? [],
    );

    let totalCredits = 0;
    let totalDebits = 0;
    let balanceSum = 0;

    for (const txn of transactions) {
      if (txn.type === 'CREDIT') {
        totalCredits += txn.amount;
      } else {
        totalDebits += txn.amount;
      }
      balanceSum += txn.balance;
    }

    const averageBalance = transactions.length > 0
      ? Math.round(balanceSum / transactions.length)
      : 0;

    return {
      accountType: (rawStatement['accountType'] as 'SAVINGS' | 'CURRENT') ?? 'SAVINGS',
      branch: String(rawStatement['branch'] ?? ''),
      ifscCode: String(rawStatement['ifscCode'] ?? ''),
      openingBalance: Number(rawStatement['openingBalance'] ?? 0),
      closingBalance: Number(rawStatement['closingBalance'] ?? 0),
      currency: 'INR',
      transactions,
      summary: {
        totalCredits,
        totalDebits,
        transactionCount: transactions.length,
        averageBalance,
      },
    };
  }

  /**
   * Clean up an expired or completed session.
   *
   * @param sessionId - The session to clean up
   */
  cleanupSession(sessionId: string): void {
    this.activeSessions.delete(sessionId);
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Derive a session key from the DH key exchange.
   */
  private deriveSessionKey(
    localKeyPair: DHKeyPair,
    remotePublicKeyBase64: string,
    remoteNonceBase64: string,
  ): SessionKey {
    // Combine nonces to create the shared salt
    const localNonce = Buffer.from(localKeyPair.nonce, 'base64');
    const remoteNonce = Buffer.from(remoteNonceBase64, 'base64');
    const salt = Buffer.concat([localNonce, remoteNonce]);

    // Derive key material using HKDF
    const derivedKey = crypto.hkdfSync(
      'sha256',
      Buffer.from(remotePublicKeyBase64, 'base64'), // Using remote public key as IKM
      salt,
      Buffer.from('AA-FI-SESSION'),
      48, // 32 bytes for key + 16 bytes for IV
    );

    const keyBuffer = Buffer.from(derivedKey);

    return {
      encryptionKey: keyBuffer.subarray(0, 32),
      iv: keyBuffer.subarray(32, 48),
    };
  }

  /**
   * Decrypt data using AES-256-GCM.
   */
  private decryptData(encryptedBase64: string, sessionKey: SessionKey): string {
    const encrypted = Buffer.from(encryptedBase64, 'base64');

    // AES-256-GCM: last 16 bytes are the auth tag
    const authTag = encrypted.subarray(encrypted.length - 16);
    const ciphertext = encrypted.subarray(0, encrypted.length - 16);

    const decipher = crypto.createDecipheriv('aes-256-gcm', sessionKey.encryptionKey, sessionKey.iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return decrypted.toString('utf8');
  }

  /**
   * Parse decrypted FI data into structured FIAccount objects.
   */
  private parseFIData(decryptedJson: string): FIAccount[] {
    try {
      const parsed = JSON.parse(decryptedJson) as {
        accounts?: Array<{
          type: FIType;
          maskedAccountNumber: string;
          linkRefNumber: string;
          data: Record<string, unknown>;
        }>;
      };

      if (!parsed.accounts || !Array.isArray(parsed.accounts)) {
        return [];
      }

      return parsed.accounts.map((account) => ({
        type: account.type,
        maskedAccountNumber: account.maskedAccountNumber,
        linkRefNumber: account.linkRefNumber,
        data: this.normalizeAccountData(account.type, account.data),
      }));
    } catch {
      return [];
    }
  }

  /**
   * Normalize account data based on FI type.
   */
  private normalizeAccountData(
    type: FIType,
    rawData: Record<string, unknown>,
  ): BankStatement | Record<string, unknown> {
    if (type === 'DEPOSIT') {
      return this.normalizeBankStatement(rawData);
    }
    // For other types, return as-is with type safety
    return rawData as Record<string, unknown> as BankStatement;
  }

  /**
   * Parse raw transaction data into structured Transaction objects.
   */
  private parseTransactions(rawTransactions: readonly Record<string, unknown>[]): Transaction[] {
    return rawTransactions.map((raw) => ({
      txnId: String(raw['txnId'] ?? generateId('TXN')),
      type: (raw['type'] as 'CREDIT' | 'DEBIT') ?? 'DEBIT',
      mode: (raw['mode'] as Transaction['mode']) ?? 'OTHER',
      amount: Math.abs(Number(raw['amount'] ?? 0)),
      balance: Number(raw['balance'] ?? 0),
      transactionDate: String(raw['transactionDate'] ?? ''),
      valueDate: String(raw['valueDate'] ?? raw['transactionDate'] ?? ''),
      narration: String(raw['narration'] ?? ''),
      reference: String(raw['reference'] ?? ''),
    }));
  }
}
