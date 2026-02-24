/**
 * @module @axiom/blockchain/types
 * Type definitions for blockchain-based document integrity,
 * audit trails, and Vishvasya BaaS integration.
 */

// ---------------------------------------------------------------------------
// Document Hash Types
// ---------------------------------------------------------------------------

/** A document hash with associated metadata */
export interface DocumentHash {
  /** SHA-256 hash of the document content */
  readonly hash: string;
  /** Algorithm used for hashing */
  readonly algorithm: 'SHA-256';
  /** Document identifier in the Axiom system */
  readonly documentId: string;
  /** Document type classification */
  readonly documentType: DocumentType;
  /** Timestamp of hash generation (ISO 8601) */
  readonly timestamp: string;
  /** Size of the original document in bytes */
  readonly documentSizeBytes: number;
  /** MIME type of the document */
  readonly mimeType: string;
  /** Metadata key-value pairs for the document */
  readonly metadata: Record<string, string>;
}

/** Document type classification for audit and compliance */
export type DocumentType =
  | 'ITR'             // Income Tax Return
  | 'FORM_16'         // Form 16 / TDS Certificate
  | 'GSTR'            // GST Return
  | 'INVOICE'         // Tax Invoice
  | 'BALANCE_SHEET'   // Financial Statement
  | 'AUDIT_REPORT'    // Audit Report
  | 'BANK_STATEMENT'  // Bank Statement
  | 'PAN_CARD'        // Identity Document
  | 'CONSENT_ARTIFACT'// DPDP Consent
  | 'BOARD_RESOLUTION'// Corporate Governance
  | 'OTHER';

// ---------------------------------------------------------------------------
// Audit Trail Types
// ---------------------------------------------------------------------------

/** Lifecycle event type for documents */
export type AuditEventType =
  | 'CREATED'
  | 'UPLOADED'
  | 'REVIEWED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SIGNED'
  | 'FILED'
  | 'AMENDED'
  | 'ARCHIVED'
  | 'DELETED'
  | 'ACCESSED'
  | 'SHARED';

/** A single audit trail entry */
export interface AuditEntry {
  /** Unique entry ID */
  readonly entryId: string;
  /** Document ID this entry relates to */
  readonly documentId: string;
  /** Hash of the document at the time of this event */
  readonly documentHash: string;
  /** Type of event */
  readonly eventType: AuditEventType;
  /** Actor who performed the event (user ID, system ID) */
  readonly actorId: string;
  /** Actor name for display */
  readonly actorName: string;
  /** Timestamp of the event (ISO 8601) */
  readonly timestamp: string;
  /** Additional event details */
  readonly details: string;
  /** Hash of the previous audit entry (chain linkage) */
  readonly previousEntryHash: string | null;
  /** Hash of this entry (for chain integrity) */
  readonly entryHash: string;
  /** Blockchain transaction ID, if anchored */
  readonly blockchainTxId: string | null;
  /** IP address of the actor (for security audit) */
  readonly ipAddress: string | null;
}

// ---------------------------------------------------------------------------
// Blockchain Record Types
// ---------------------------------------------------------------------------

/** A record stored on the blockchain */
export interface BlockchainRecord {
  /** Transaction ID on the blockchain */
  readonly transactionId: string;
  /** Block number where the record is stored */
  readonly blockNumber: number;
  /** Block hash */
  readonly blockHash: string;
  /** Timestamp of the block */
  readonly blockTimestamp: string;
  /** Document hash that was stored */
  readonly documentHash: string;
  /** Document ID */
  readonly documentId: string;
  /** Metadata submitted with the hash */
  readonly metadata: Record<string, string>;
  /** Network identifier (e.g., "vishvasya-mainnet") */
  readonly network: string;
  /** Confirmation count */
  readonly confirmations: number;
}

/** Result of verifying a document hash against the blockchain */
export interface VerificationResult {
  /** Whether the document hash matches the blockchain record */
  readonly verified: boolean;
  /** The document hash that was checked */
  readonly documentHash: string;
  /** Matching blockchain record, if found */
  readonly blockchainRecord: BlockchainRecord | null;
  /** Verification timestamp */
  readonly verifiedAt: string;
  /** Complete audit trail from the blockchain */
  readonly auditTrail: readonly AuditEntry[];
  /** Integrity status of the audit chain */
  readonly chainIntegrity: ChainIntegrityStatus;
  /** Human-readable verification summary */
  readonly summary: string;
}

/** Integrity status of the audit chain */
export interface ChainIntegrityStatus {
  /** Whether the entire chain is intact */
  readonly intact: boolean;
  /** Total entries in the chain */
  readonly totalEntries: number;
  /** Number of verified entries */
  readonly verifiedEntries: number;
  /** First break in the chain, if any */
  readonly firstBreakAtEntry: string | null;
  /** Description of integrity status */
  readonly description: string;
}

// ---------------------------------------------------------------------------
// Merkle Tree Types
// ---------------------------------------------------------------------------

/** A node in a Merkle tree */
export interface MerkleNode {
  /** Hash value of this node */
  readonly hash: string;
  /** Left child hash (null for leaf nodes) */
  readonly left: string | null;
  /** Right child hash (null for leaf nodes) */
  readonly right: string | null;
  /** Whether this is a leaf node */
  readonly isLeaf: boolean;
  /** Original document hash (only for leaf nodes) */
  readonly documentHash: string | null;
}

/** Complete Merkle tree for batch hashing */
export interface MerkleTree {
  /** Root hash of the tree */
  readonly rootHash: string;
  /** All nodes in the tree, keyed by hash */
  readonly nodes: ReadonlyMap<string, MerkleNode>;
  /** Leaf count (number of documents) */
  readonly leafCount: number;
  /** Tree depth */
  readonly depth: number;
  /** Timestamp of tree construction */
  readonly constructedAt: string;
}

/** Proof of inclusion for a document in a Merkle tree */
export interface MerkleProof {
  /** Document hash being proved */
  readonly documentHash: string;
  /** Root hash of the tree */
  readonly rootHash: string;
  /** Proof path: sequence of sibling hashes with direction */
  readonly path: readonly {
    readonly hash: string;
    readonly direction: 'left' | 'right';
  }[];
  /** Whether the proof is valid */
  readonly valid: boolean;
}

// ---------------------------------------------------------------------------
// Vishvasya BaaS Types
// ---------------------------------------------------------------------------

/** Configuration for connecting to the Vishvasya BaaS */
export interface VishvasyaConfig {
  /** API endpoint URL */
  readonly endpoint: string;
  /** API key for authentication */
  readonly apiKey: string;
  /** Organization ID on the Vishvasya network */
  readonly organizationId: string;
  /** Channel/network name */
  readonly channelName: string;
  /** Request timeout in milliseconds */
  readonly timeoutMs: number;
  /** Whether to use TLS */
  readonly useTLS: boolean;
}
