/**
 * @module @axiom/blockchain
 * Blockchain integration for the Axiom platform.
 * Provides document hashing, Merkle tree batch verification,
 * audit trail management, and Vishvasya BaaS connectivity.
 *
 * @example
 * ```ts
 * import {
 *   hashDocument,
 *   buildMerkleTree,
 *   VishvasyaClient,
 *   AuditTrailManager,
 * } from '@axiom/blockchain';
 * ```
 */

// Hasher
export {
  hashDocument,
  sha256,
  verifyHash,
  buildMerkleTree,
  generateMerkleProof,
  verifyMerkleProof,
  HashChain,
} from './hasher';

// Vishvasya Client
export { VishvasyaClient } from './vishvasya';

// Audit Trail
export { AuditTrailManager } from './audit-trail';

// Types
export type {
  DocumentHash,
  DocumentType,
  AuditEventType,
  AuditEntry,
  BlockchainRecord,
  VerificationResult,
  ChainIntegrityStatus,
  MerkleNode,
  MerkleTree,
  MerkleProof,
  VishvasyaConfig,
} from './types';
