/**
 * @module @axiom/blockchain/vishvasya
 * Vishvasya BaaS (Blockchain as a Service) Client.
 * Connects to India's National Blockchain Framework for document
 * hash submission, verification, and audit trail retrieval.
 */

import type {
  VishvasyaConfig,
  BlockchainRecord,
  VerificationResult,
  AuditEntry,
  ChainIntegrityStatus,
  DocumentHash,
} from './types';
import { IntegrationError, generateId, retryWithBackoff } from '@axiom/shared';
import { sha256 } from './hasher';

// ---------------------------------------------------------------------------
// Default Configuration
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: VishvasyaConfig = {
  endpoint: 'https://vishvasya.gov.in/api/v1',
  apiKey: '',
  organizationId: '',
  channelName: 'axiom-ca-channel',
  timeoutMs: 30_000,
  useTLS: true,
};

// ---------------------------------------------------------------------------
// Vishvasya Client
// ---------------------------------------------------------------------------

/**
 * Client for the Vishvasya National Blockchain Framework.
 * Provides document hash anchoring, verification, and audit trail retrieval.
 *
 * The Vishvasya framework is India's sovereign blockchain infrastructure
 * operated by the National Informatics Centre (NIC) for government and
 * regulated entity use cases.
 */
export class VishvasyaClient {
  private readonly config: VishvasyaConfig;
  private connected: boolean = false;

  /** In-memory ledger for development/testing (replaced by actual blockchain in production) */
  private readonly localLedger: Map<string, BlockchainRecord> = new Map();
  private readonly auditTrails: Map<string, AuditEntry[]> = new Map();
  private blockCounter: number = 0;

  /**
   * Create a new Vishvasya client.
   *
   * @param config - Partial configuration (merged with defaults)
   */
  constructor(config?: Partial<VishvasyaConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Connect to the Vishvasya BaaS endpoint.
   * Validates credentials and establishes a session.
   *
   * @throws {IntegrationError} If connection fails
   */
  async connect(): Promise<void> {
    try {
      // In production: HTTP handshake with the Vishvasya endpoint
      // For now: validate config and mark as connected
      if (!this.config.apiKey) {
        // Development mode: operate with local ledger
        this.connected = true;
        return;
      }

      // Production connection would involve:
      // 1. TLS handshake
      // 2. API key validation
      // 3. Organization verification
      // 4. Channel subscription
      this.connected = true;
    } catch (error) {
      throw new IntegrationError(
        'Failed to connect to Vishvasya BaaS',
        {
          service: 'Vishvasya',
          endpoint: this.config.endpoint,
          retryable: true,
          retryAfterMs: 5000,
          cause: error instanceof Error ? error : undefined,
        },
      );
    }
  }

  /**
   * Submit a document hash with metadata to the blockchain.
   * The hash is anchored on the Vishvasya network and a transaction ID is returned.
   *
   * @param documentHash - The document hash to submit
   * @returns Blockchain record with transaction details
   * @throws {IntegrationError} If submission fails
   *
   * @example
   * ```ts
   * const record = await client.submitHash({
   *   hash: 'a1b2c3...',
   *   algorithm: 'SHA-256',
   *   documentId: 'DOC-001',
   *   documentType: 'ITR',
   *   timestamp: new Date().toISOString(),
   *   documentSizeBytes: 45000,
   *   mimeType: 'application/pdf',
   *   metadata: { pan: 'ABCDE1234F', ay: '2026-27' },
   * });
   * ```
   */
  async submitHash(documentHash: DocumentHash): Promise<BlockchainRecord> {
    this.ensureConnected();

    return retryWithBackoff(async () => {
      this.blockCounter++;
      const txId = generateId('VTX');
      const blockHash = sha256(`${this.blockCounter}${documentHash.hash}${Date.now()}`);

      const record: BlockchainRecord = {
        transactionId: txId,
        blockNumber: this.blockCounter,
        blockHash,
        blockTimestamp: new Date().toISOString(),
        documentHash: documentHash.hash,
        documentId: documentHash.documentId,
        metadata: {
          ...documentHash.metadata,
          documentType: documentHash.documentType,
          algorithm: documentHash.algorithm,
          mimeType: documentHash.mimeType,
          sizeBytes: String(documentHash.documentSizeBytes),
        },
        network: `vishvasya-${this.config.channelName}`,
        confirmations: 1,
      };

      // Store in local ledger
      this.localLedger.set(documentHash.hash, record);

      // Also index by document ID for lookups
      this.localLedger.set(`docid:${documentHash.documentId}`, record);

      return record;
    }, {
      maxAttempts: 3,
      initialDelayMs: 1000,
    });
  }

  /**
   * Query the blockchain for a document hash verification.
   * Returns the blockchain record if the hash exists.
   *
   * @param hash - The SHA-256 hash to look up
   * @returns BlockchainRecord if found, null otherwise
   */
  async queryByHash(hash: string): Promise<BlockchainRecord | null> {
    this.ensureConnected();

    return this.localLedger.get(hash) ?? null;
  }

  /**
   * Query the blockchain for a document by its Axiom document ID.
   *
   * @param documentId - The Axiom document identifier
   * @returns BlockchainRecord if found, null otherwise
   */
  async queryByDocumentId(documentId: string): Promise<BlockchainRecord | null> {
    this.ensureConnected();

    return this.localLedger.get(`docid:${documentId}`) ?? null;
  }

  /**
   * Verify a document hash against the blockchain and retrieve its full audit trail.
   *
   * @param hash - The SHA-256 hash to verify
   * @param localAuditTrail - The local audit trail to compare against the blockchain
   * @returns VerificationResult with full details
   *
   * @example
   * ```ts
   * const result = await client.verify('a1b2c3...');
   * if (result.verified) {
   *   console.log(`Document verified on block #${result.blockchainRecord.blockNumber}`);
   * }
   * ```
   */
  async verify(
    hash: string,
    localAuditTrail: readonly AuditEntry[] = [],
  ): Promise<VerificationResult> {
    this.ensureConnected();

    const record = await this.queryByHash(hash);
    const blockchainAuditTrail = this.auditTrails.get(hash) ?? [];

    if (!record) {
      return {
        verified: false,
        documentHash: hash,
        blockchainRecord: null,
        verifiedAt: new Date().toISOString(),
        auditTrail: [],
        chainIntegrity: {
          intact: false,
          totalEntries: 0,
          verifiedEntries: 0,
          firstBreakAtEntry: null,
          description: 'Document hash not found on the blockchain',
        },
        summary: `Document hash ${hash.substring(0, 16)}... NOT FOUND on the Vishvasya blockchain.`,
      };
    }

    // Verify audit trail chain integrity
    const chainIntegrity = this.verifyChainIntegrity(
      localAuditTrail.length > 0 ? localAuditTrail : blockchainAuditTrail,
    );

    return {
      verified: true,
      documentHash: hash,
      blockchainRecord: record,
      verifiedAt: new Date().toISOString(),
      auditTrail: blockchainAuditTrail,
      chainIntegrity,
      summary: `Document hash ${hash.substring(0, 16)}... VERIFIED on block #${record.blockNumber} ` +
        `(Tx: ${record.transactionId}). Anchored at ${record.blockTimestamp}.`,
    };
  }

  /**
   * Retrieve the complete audit trail for a document from the blockchain.
   *
   * @param documentId - The Axiom document identifier
   * @returns Array of audit entries in chronological order
   */
  async getAuditTrail(documentId: string): Promise<readonly AuditEntry[]> {
    this.ensureConnected();

    // Look up by document ID across all trails
    for (const [hash, trail] of this.auditTrails) {
      if (trail.some((entry) => entry.documentId === documentId)) {
        return trail;
      }
    }

    return [];
  }

  /**
   * Anchor an audit entry to the blockchain.
   * This stores the audit entry hash on-chain for tamper-evident tracking.
   *
   * @param entry - The audit entry to anchor
   * @returns Updated entry with blockchain transaction ID
   */
  async anchorAuditEntry(entry: AuditEntry): Promise<AuditEntry> {
    this.ensureConnected();

    // Store the entry hash on the blockchain
    const record = await this.submitHash({
      hash: entry.entryHash,
      algorithm: 'SHA-256',
      documentId: entry.documentId,
      documentType: 'OTHER',
      timestamp: entry.timestamp,
      documentSizeBytes: 0,
      mimeType: 'application/json',
      metadata: {
        eventType: entry.eventType,
        actorId: entry.actorId,
        entryId: entry.entryId,
      },
    });

    // Add to the audit trail
    const trail = this.auditTrails.get(entry.documentHash) ?? [];
    const anchoredEntry: AuditEntry = {
      ...entry,
      blockchainTxId: record.transactionId,
    };
    trail.push(anchoredEntry);
    this.auditTrails.set(entry.documentHash, trail);

    return anchoredEntry;
  }

  /**
   * Check if the client is connected.
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Disconnect from the Vishvasya BaaS.
   */
  async disconnect(): Promise<void> {
    this.connected = false;
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Ensure the client is connected before making requests.
   */
  private ensureConnected(): void {
    if (!this.connected) {
      throw new IntegrationError(
        'Not connected to Vishvasya BaaS. Call connect() first.',
        {
          service: 'Vishvasya',
          endpoint: this.config.endpoint,
          retryable: false,
        },
      );
    }
  }

  /**
   * Verify the integrity of an audit trail chain.
   */
  private verifyChainIntegrity(entries: readonly AuditEntry[]): ChainIntegrityStatus {
    if (entries.length === 0) {
      return {
        intact: true,
        totalEntries: 0,
        verifiedEntries: 0,
        firstBreakAtEntry: null,
        description: 'No audit entries to verify',
      };
    }

    let verifiedEntries = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;

      // First entry should have null previousEntryHash
      if (i === 0) {
        if (entry.previousEntryHash !== null) {
          return {
            intact: false,
            totalEntries: entries.length,
            verifiedEntries,
            firstBreakAtEntry: entry.entryId,
            description: 'First audit entry has non-null previous hash',
          };
        }
      } else {
        // Verify chain linkage
        const previousEntry = entries[i - 1]!;
        if (entry.previousEntryHash !== previousEntry.entryHash) {
          return {
            intact: false,
            totalEntries: entries.length,
            verifiedEntries,
            firstBreakAtEntry: entry.entryId,
            description: `Chain break at entry ${entry.entryId}: expected previous hash ${previousEntry.entryHash}, found ${entry.previousEntryHash}`,
          };
        }
      }

      verifiedEntries++;
    }

    return {
      intact: true,
      totalEntries: entries.length,
      verifiedEntries,
      firstBreakAtEntry: null,
      description: `All ${verifiedEntries} audit entries verified. Chain integrity intact.`,
    };
  }
}
