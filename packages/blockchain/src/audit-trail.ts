/**
 * @module @axiom/blockchain/audit-trail
 * Audit Trail Manager for document lifecycle events.
 * Records all document events, maintains an immutable event log
 * with blockchain anchoring, and verifies trail integrity.
 */

import type {
  AuditEntry,
  AuditEventType,
  ChainIntegrityStatus,
} from './types';
import { generateId } from '@axiom/shared';
import { sha256, HashChain } from './hasher';
import type { VishvasyaClient } from './vishvasya';

// ---------------------------------------------------------------------------
// Audit Trail Manager
// ---------------------------------------------------------------------------

/**
 * Manages immutable audit trails for document lifecycle events.
 * Each event is recorded with a hash-chain linkage and optionally
 * anchored to the Vishvasya blockchain.
 */
export class AuditTrailManager {
  /** Per-document audit trails */
  private readonly trails: Map<string, AuditEntry[]> = new Map();
  /** Per-document hash chains for integrity */
  private readonly chains: Map<string, HashChain> = new Map();
  /** Optional blockchain client for anchoring */
  private readonly blockchainClient: VishvasyaClient | null;
  /** Whether to automatically anchor entries to the blockchain */
  private readonly autoAnchor: boolean;

  /**
   * Create a new Audit Trail Manager.
   *
   * @param options - Configuration options
   */
  constructor(options?: {
    /** Vishvasya client for blockchain anchoring */
    blockchainClient?: VishvasyaClient;
    /** Whether to auto-anchor every entry (default: false) */
    autoAnchor?: boolean;
  }) {
    this.blockchainClient = options?.blockchainClient ?? null;
    this.autoAnchor = options?.autoAnchor ?? false;
  }

  /**
   * Record a document lifecycle event in the audit trail.
   * The entry is hash-chained to the previous entry for tamper evidence.
   *
   * @param documentId - The document this event relates to
   * @param documentHash - SHA-256 hash of the document at the time of this event
   * @param eventType - Type of lifecycle event
   * @param actorId - ID of the user or system performing the event
   * @param actorName - Display name of the actor
   * @param details - Additional event details
   * @param ipAddress - Optional IP address for security audit
   * @returns The created AuditEntry
   *
   * @example
   * ```ts
   * const entry = await trailManager.recordEvent(
   *   'DOC-001',
   *   'abc123hash...',
   *   'APPROVED',
   *   'user-42',
   *   'Rajesh Kumar, CA',
   *   'Approved ITR for AY 2026-27 after review',
   * );
   * ```
   */
  async recordEvent(
    documentId: string,
    documentHash: string,
    eventType: AuditEventType,
    actorId: string,
    actorName: string,
    details: string,
    ipAddress?: string,
  ): Promise<AuditEntry> {
    // Get or create the trail and chain for this document
    const trail = this.trails.get(documentId) ?? [];
    const chain = this.chains.get(documentId) ?? new HashChain();

    if (!this.trails.has(documentId)) {
      this.trails.set(documentId, trail);
      this.chains.set(documentId, chain);
    }

    // Get previous entry hash for chain linkage
    const previousEntryHash = trail.length > 0
      ? trail[trail.length - 1]!.entryHash
      : null;

    // Compute entry hash (includes all entry data + previous hash for chaining)
    const entryId = generateId('AUDIT');
    const timestamp = new Date().toISOString();
    const hashInput = [
      entryId,
      documentId,
      documentHash,
      eventType,
      actorId,
      timestamp,
      details,
      previousEntryHash ?? 'GENESIS',
    ].join('|');

    const entryHash = sha256(hashInput);

    // Also append to the hash chain
    chain.append(hashInput);

    const entry: AuditEntry = {
      entryId,
      documentId,
      documentHash,
      eventType,
      actorId,
      actorName,
      timestamp,
      details,
      previousEntryHash,
      entryHash,
      blockchainTxId: null,
      ipAddress: ipAddress ?? null,
    };

    trail.push(entry);

    // Auto-anchor to blockchain if configured
    if (this.autoAnchor && this.blockchainClient?.isConnected()) {
      const anchored = await this.blockchainClient.anchorAuditEntry(entry);
      trail[trail.length - 1] = anchored;
      return anchored;
    }

    return entry;
  }

  /**
   * Retrieve the complete audit trail for a document.
   *
   * @param documentId - The document ID
   * @returns Array of audit entries in chronological order
   */
  getTrail(documentId: string): readonly AuditEntry[] {
    return this.trails.get(documentId) ?? [];
  }

  /**
   * Get the latest event for a document.
   *
   * @param documentId - The document ID
   * @returns The most recent AuditEntry, or null if no trail exists
   */
  getLatestEvent(documentId: string): AuditEntry | null {
    const trail = this.trails.get(documentId);
    if (!trail || trail.length === 0) return null;
    return trail[trail.length - 1]!;
  }

  /**
   * Get all events of a specific type for a document.
   *
   * @param documentId - The document ID
   * @param eventType - The event type to filter by
   * @returns Matching audit entries
   */
  getEventsByType(documentId: string, eventType: AuditEventType): readonly AuditEntry[] {
    const trail = this.trails.get(documentId) ?? [];
    return trail.filter((entry) => entry.eventType === eventType);
  }

  /**
   * Verify the integrity of a document's audit trail.
   * Checks hash-chain linkage and optionally compares against blockchain records.
   *
   * @param documentId - The document ID
   * @returns Chain integrity status
   *
   * @example
   * ```ts
   * const integrity = trailManager.verifyTrail('DOC-001');
   * if (!integrity.intact) {
   *   console.error(`Trail tampered at entry: ${integrity.firstBreakAtEntry}`);
   * }
   * ```
   */
  verifyTrail(documentId: string): ChainIntegrityStatus {
    const trail = this.trails.get(documentId);

    if (!trail || trail.length === 0) {
      return {
        intact: true,
        totalEntries: 0,
        verifiedEntries: 0,
        firstBreakAtEntry: null,
        description: 'No audit trail exists for this document',
      };
    }

    let verifiedEntries = 0;

    for (let i = 0; i < trail.length; i++) {
      const entry = trail[i]!;

      // Verify chain linkage
      if (i === 0) {
        if (entry.previousEntryHash !== null) {
          return {
            intact: false,
            totalEntries: trail.length,
            verifiedEntries,
            firstBreakAtEntry: entry.entryId,
            description: 'Genesis entry has non-null previous hash — possible insertion attack',
          };
        }
      } else {
        const previousEntry = trail[i - 1]!;
        if (entry.previousEntryHash !== previousEntry.entryHash) {
          return {
            intact: false,
            totalEntries: trail.length,
            verifiedEntries,
            firstBreakAtEntry: entry.entryId,
            description: `Chain linkage broken at entry ${entry.entryId}: ` +
              `expected previous hash ${previousEntry.entryHash.substring(0, 16)}..., ` +
              `found ${entry.previousEntryHash?.substring(0, 16) ?? 'null'}...`,
          };
        }
      }

      // Verify entry hash integrity
      const hashInput = [
        entry.entryId,
        entry.documentId,
        entry.documentHash,
        entry.eventType,
        entry.actorId,
        entry.timestamp,
        entry.details,
        entry.previousEntryHash ?? 'GENESIS',
      ].join('|');

      const expectedHash = sha256(hashInput);
      if (entry.entryHash !== expectedHash) {
        return {
          intact: false,
          totalEntries: trail.length,
          verifiedEntries,
          firstBreakAtEntry: entry.entryId,
          description: `Entry hash mismatch at ${entry.entryId}: content may have been tampered with`,
        };
      }

      verifiedEntries++;
    }

    return {
      intact: true,
      totalEntries: trail.length,
      verifiedEntries,
      firstBreakAtEntry: null,
      description: `All ${verifiedEntries} entries verified. Audit trail integrity intact.`,
    };
  }

  /**
   * Compare local audit trail against the blockchain record.
   * Detects entries that exist locally but are not anchored, and vice versa.
   *
   * @param documentId - The document ID
   * @returns Comparison result
   */
  async compareWithBlockchain(documentId: string): Promise<{
    localEntries: number;
    anchoredEntries: number;
    unanchoredEntries: readonly AuditEntry[];
    missingLocally: number;
    consistent: boolean;
  }> {
    const localTrail = this.trails.get(documentId) ?? [];
    const anchoredEntries = localTrail.filter((e) => e.blockchainTxId !== null);
    const unanchoredEntries = localTrail.filter((e) => e.blockchainTxId === null);

    // If blockchain client available, also check for entries on-chain not in local
    let missingLocally = 0;
    if (this.blockchainClient?.isConnected()) {
      const blockchainTrail = await this.blockchainClient.getAuditTrail(documentId);
      const localEntryIds = new Set(localTrail.map((e) => e.entryId));
      missingLocally = blockchainTrail.filter((e) => !localEntryIds.has(e.entryId)).length;
    }

    return {
      localEntries: localTrail.length,
      anchoredEntries: anchoredEntries.length,
      unanchoredEntries,
      missingLocally,
      consistent: unanchoredEntries.length === 0 && missingLocally === 0,
    };
  }

  /**
   * Anchor all un-anchored entries for a document to the blockchain.
   *
   * @param documentId - The document ID
   * @returns Number of entries anchored
   * @throws {Error} If blockchain client is not available or not connected
   */
  async anchorPendingEntries(documentId: string): Promise<number> {
    if (!this.blockchainClient?.isConnected()) {
      throw new Error('Blockchain client not available or not connected');
    }

    const trail = this.trails.get(documentId);
    if (!trail) return 0;

    let anchored = 0;

    for (let i = 0; i < trail.length; i++) {
      const entry = trail[i]!;
      if (entry.blockchainTxId === null) {
        const anchoredEntry = await this.blockchainClient.anchorAuditEntry(entry);
        trail[i] = anchoredEntry;
        anchored++;
      }
    }

    return anchored;
  }

  /**
   * Get a summary of all tracked documents and their audit trail status.
   */
  getSummary(): {
    totalDocuments: number;
    totalEntries: number;
    totalAnchored: number;
    documentSummaries: readonly {
      documentId: string;
      entryCount: number;
      latestEvent: AuditEventType;
      latestTimestamp: string;
      fullyAnchored: boolean;
    }[];
  } {
    const documentSummaries: Array<{
      documentId: string;
      entryCount: number;
      latestEvent: AuditEventType;
      latestTimestamp: string;
      fullyAnchored: boolean;
    }> = [];

    let totalEntries = 0;
    let totalAnchored = 0;

    for (const [documentId, trail] of this.trails) {
      totalEntries += trail.length;
      const anchoredCount = trail.filter((e) => e.blockchainTxId !== null).length;
      totalAnchored += anchoredCount;

      const latest = trail[trail.length - 1];
      if (latest) {
        documentSummaries.push({
          documentId,
          entryCount: trail.length,
          latestEvent: latest.eventType,
          latestTimestamp: latest.timestamp,
          fullyAnchored: anchoredCount === trail.length,
        });
      }
    }

    return {
      totalDocuments: this.trails.size,
      totalEntries,
      totalAnchored,
      documentSummaries,
    };
  }
}
