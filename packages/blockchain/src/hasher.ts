/**
 * @module @axiom/blockchain/hasher
 * Document Hashing utilities.
 * Provides SHA-256 hashing, Merkle tree construction for batch document hashing,
 * and hash chain generation for sequential audit entries.
 */

import * as crypto from 'crypto';
import type {
  DocumentHash,
  DocumentType,
  MerkleNode,
  MerkleTree,
  MerkleProof,
} from './types';
import { generateId } from '@axiom/shared';

// ---------------------------------------------------------------------------
// SHA-256 Document Hashing
// ---------------------------------------------------------------------------

/**
 * Generate a SHA-256 hash for a document's content.
 *
 * @param content - The document content as a Buffer or string
 * @param documentId - Axiom document identifier
 * @param documentType - Type classification of the document
 * @param metadata - Optional metadata key-value pairs
 * @returns DocumentHash with the SHA-256 hash and metadata
 *
 * @example
 * ```ts
 * const hash = hashDocument(
 *   Buffer.from(pdfContent),
 *   'DOC-2025-001',
 *   'ITR',
 *   { pan: 'ABCDE1234F', ay: '2026-27' },
 * );
 * ```
 */
export function hashDocument(
  content: Buffer | string,
  documentId: string,
  documentType: DocumentType,
  metadata: Record<string, string> = {},
): DocumentHash {
  const buffer = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content;
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    hash,
    algorithm: 'SHA-256',
    documentId,
    documentType,
    timestamp: new Date().toISOString(),
    documentSizeBytes: buffer.length,
    mimeType: detectMimeType(buffer),
    metadata,
  };
}

/**
 * Compute a raw SHA-256 hash from a string input.
 * Useful for hashing audit entries or other non-document data.
 *
 * @param input - The string to hash
 * @returns Hexadecimal SHA-256 hash
 */
export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf-8').digest('hex');
}

/**
 * Verify that a document's content matches a known hash.
 *
 * @param content - The document content to verify
 * @param expectedHash - The expected SHA-256 hash
 * @returns Whether the content matches the expected hash
 */
export function verifyHash(content: Buffer | string, expectedHash: string): boolean {
  const buffer = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content;
  const actualHash = crypto.createHash('sha256').update(buffer).digest('hex');
  return actualHash === expectedHash;
}

// ---------------------------------------------------------------------------
// Merkle Tree for Batch Document Hashing
// ---------------------------------------------------------------------------

/**
 * Build a Merkle tree from an array of document hashes.
 * Enables efficient batch verification: a single root hash anchored on the blockchain
 * can verify any individual document in the batch via a Merkle proof.
 *
 * @param documentHashes - Array of hex-encoded SHA-256 hashes
 * @returns MerkleTree with root hash and all nodes
 * @throws {Error} If the input array is empty
 *
 * @example
 * ```ts
 * const hashes = documents.map(d => hashDocument(d.content, d.id, d.type));
 * const tree = buildMerkleTree(hashes.map(h => h.hash));
 * // tree.rootHash can be submitted to the blockchain
 * ```
 */
export function buildMerkleTree(documentHashes: readonly string[]): MerkleTree {
  if (documentHashes.length === 0) {
    throw new Error('Cannot build Merkle tree from empty hash array');
  }

  const nodes = new Map<string, MerkleNode>();

  // Create leaf nodes
  let currentLevel: string[] = documentHashes.map((hash) => {
    const node: MerkleNode = {
      hash,
      left: null,
      right: null,
      isLeaf: true,
      documentHash: hash,
    };
    nodes.set(hash, node);
    return hash;
  });

  let depth = 0;

  // Build tree bottom-up
  while (currentLevel.length > 1) {
    const nextLevel: string[] = [];

    for (let i = 0; i < currentLevel.length; i += 2) {
      const left = currentLevel[i]!;
      const right = i + 1 < currentLevel.length ? currentLevel[i + 1]! : left; // Duplicate last hash if odd count

      const parentHash = sha256(left + right);
      const parentNode: MerkleNode = {
        hash: parentHash,
        left,
        right,
        isLeaf: false,
        documentHash: null,
      };
      nodes.set(parentHash, parentNode);
      nextLevel.push(parentHash);
    }

    currentLevel = nextLevel;
    depth++;
  }

  return {
    rootHash: currentLevel[0]!,
    nodes,
    leafCount: documentHashes.length,
    depth,
    constructedAt: new Date().toISOString(),
  };
}

/**
 * Generate a Merkle proof (proof of inclusion) for a specific document hash.
 * The proof can verify that a document is part of the batch without
 * revealing any other documents.
 *
 * @param tree - The Merkle tree
 * @param documentHash - The document hash to prove
 * @returns MerkleProof with the path from leaf to root
 */
export function generateMerkleProof(tree: MerkleTree, documentHash: string): MerkleProof {
  // Find the leaf node
  const leafNode = tree.nodes.get(documentHash);
  if (!leafNode || !leafNode.isLeaf) {
    return {
      documentHash,
      rootHash: tree.rootHash,
      path: [],
      valid: false,
    };
  }

  // Traverse up the tree to build the proof path
  const path: { hash: string; direction: 'left' | 'right' }[] = [];
  let currentHash = documentHash;

  // Search through all nodes to find the parent and sibling at each level
  for (let level = 0; level < tree.depth; level++) {
    let found = false;

    for (const [, node] of tree.nodes) {
      if (node.isLeaf) continue;

      if (node.left === currentHash) {
        // Current hash is the left child, sibling is on the right
        path.push({ hash: node.right!, direction: 'right' });
        currentHash = node.hash;
        found = true;
        break;
      }

      if (node.right === currentHash) {
        // Current hash is the right child, sibling is on the left
        path.push({ hash: node.left!, direction: 'left' });
        currentHash = node.hash;
        found = true;
        break;
      }
    }

    if (!found) break;
  }

  // Verify the proof reaches the root
  const valid = currentHash === tree.rootHash;

  return {
    documentHash,
    rootHash: tree.rootHash,
    path,
    valid,
  };
}

/**
 * Verify a Merkle proof without the full tree.
 * Given a document hash and the proof path, recompute the root hash
 * and compare with the expected root.
 *
 * @param proof - The MerkleProof to verify
 * @returns Whether the proof is valid
 */
export function verifyMerkleProof(proof: MerkleProof): boolean {
  let currentHash = proof.documentHash;

  for (const step of proof.path) {
    if (step.direction === 'right') {
      currentHash = sha256(currentHash + step.hash);
    } else {
      currentHash = sha256(step.hash + currentHash);
    }
  }

  return currentHash === proof.rootHash;
}

// ---------------------------------------------------------------------------
// Hash Chain for Sequential Audit Entries
// ---------------------------------------------------------------------------

/**
 * Maintains a hash chain for sequential audit entries.
 * Each entry's hash includes the previous entry's hash, creating
 * an immutable, tamper-evident chain.
 */
export class HashChain {
  private chain: Array<{ data: string; hash: string; previousHash: string | null }> = [];

  /**
   * Get the current chain length.
   */
  get length(): number {
    return this.chain.length;
  }

  /**
   * Get the hash of the last entry in the chain.
   */
  get lastHash(): string | null {
    return this.chain.length > 0 ? this.chain[this.chain.length - 1]!.hash : null;
  }

  /**
   * Append a new entry to the hash chain.
   * The new entry's hash is computed as SHA-256(previousHash + data).
   *
   * @param data - The data string to append (typically a serialized audit entry)
   * @returns The hash of the new entry
   */
  append(data: string): string {
    const previousHash = this.lastHash;
    const hashInput = previousHash ? `${previousHash}${data}` : data;
    const hash = sha256(hashInput);

    this.chain.push({ data, hash, previousHash });
    return hash;
  }

  /**
   * Verify the integrity of the entire chain.
   * Recomputes each hash and validates the chain linkage.
   *
   * @returns Verification result with details of any breaks
   */
  verify(): {
    intact: boolean;
    totalEntries: number;
    verifiedEntries: number;
    firstBreakAtIndex: number | null;
  } {
    let verifiedEntries = 0;

    for (let i = 0; i < this.chain.length; i++) {
      const entry = this.chain[i]!;
      const previousHash = i > 0 ? this.chain[i - 1]!.hash : null;

      // Verify chain linkage
      if (entry.previousHash !== previousHash) {
        return {
          intact: false,
          totalEntries: this.chain.length,
          verifiedEntries,
          firstBreakAtIndex: i,
        };
      }

      // Verify hash computation
      const hashInput = previousHash ? `${previousHash}${entry.data}` : entry.data;
      const expectedHash = sha256(hashInput);

      if (entry.hash !== expectedHash) {
        return {
          intact: false,
          totalEntries: this.chain.length,
          verifiedEntries,
          firstBreakAtIndex: i,
        };
      }

      verifiedEntries++;
    }

    return {
      intact: true,
      totalEntries: this.chain.length,
      verifiedEntries,
      firstBreakAtIndex: null,
    };
  }

  /**
   * Get the complete chain as a readonly array.
   */
  getChain(): readonly { data: string; hash: string; previousHash: string | null }[] {
    return [...this.chain];
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Simple MIME type detection based on magic bytes.
 */
function detectMimeType(buffer: Buffer): string {
  if (buffer.length < 4) return 'application/octet-stream';

  // PDF: %PDF
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    return 'application/pdf';
  }

  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
    return 'image/jpeg';
  }

  // XML/HTML: starts with <
  if (buffer[0] === 0x3C) {
    return 'text/xml';
  }

  // JSON: starts with { or [
  if (buffer[0] === 0x7B || buffer[0] === 0x5B) {
    return 'application/json';
  }

  return 'application/octet-stream';
}
