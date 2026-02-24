/**
 * Axiom Platform — DPDP Act 2023 Consent Middleware
 *
 * Enforces the Digital Personal Data Protection (DPDP) Act requirements:
 *   1. Verify a valid consent artifact exists before any personal data access
 *   2. Purpose-bound validation — data can only be used for the stated purpose
 *   3. Time-limit enforcement — consent must not be expired
 *   4. Audit logging — every data access attempt is recorded for compliance
 *
 * This middleware is applied to routes that access client financial data
 * (AA bank statements, tax details, GST filings, etc.).
 *
 * Reference: DPDP Act 2023, Sections 6-8 (Consent requirements)
 */

import type { FastifyRequest, FastifyReply } from 'fastify';
import { redis } from '../config/redis.js';
import { prisma } from '../config/prisma.js';
import { ConsentStatus, type AuthenticatedUser } from '../types/index.js';

// ---------------------------------------------------------------------------
// Consent artifact cache key structure
// ---------------------------------------------------------------------------
const CONSENT_CACHE_PREFIX = 'consent:';
const CONSENT_AUDIT_PREFIX = 'consent:audit:';

/** Purpose codes aligned with ReBIT AA framework + DPDP Act */
export enum ConsentPurpose {
  TAX_COMPUTATION = 'tax_computation',
  GST_RECONCILIATION = 'gst_reconciliation',
  BANK_STATEMENT_ANALYSIS = 'bank_statement_analysis',
  VCFO_ADVISORY = 'vcfo_advisory',
  BRSR_REPORTING = 'brsr_reporting',
  AUDIT = 'audit',
}

interface ConsentRecord {
  id: string;
  clientId: string;
  purpose: string;
  status: ConsentStatus;
  validFrom: string; // ISO date
  validUntil: string; // ISO date
  firmId: string;
}

interface ConsentAuditEntry {
  timestamp: string;
  consentId: string;
  clientId: string;
  purpose: string;
  accessedBy: string;
  accessedByRole: string;
  route: string;
  allowed: boolean;
  denialReason?: string;
}

// ---------------------------------------------------------------------------
// Consent verification logic
// ---------------------------------------------------------------------------

/**
 * Look up a consent artifact for the given client and purpose.
 * First checks Redis cache, then would fall back to database in production.
 */
async function findConsent(
  clientId: string,
  purpose: string
): Promise<ConsentRecord | null> {
  const cacheKey = `${CONSENT_CACHE_PREFIX}${clientId}:${purpose}`;
  const cached = await redis.get(cacheKey);

  if (cached) {
    return JSON.parse(cached) as ConsentRecord;
  }

  // Fall back to database lookup
  const dbConsent = await prisma.consentArtifact.findFirst({
    where: { client_id: clientId, purpose, status: 'ACTIVE' },
    orderBy: { created_at: 'desc' },
  });

  if (dbConsent) {
    const record: ConsentRecord = {
      id: dbConsent.id,
      clientId: dbConsent.client_id,
      purpose: dbConsent.purpose,
      status: ConsentStatus.APPROVED, // ACTIVE in DB maps to APPROVED for consent flow
      validFrom: dbConsent.date_range_from.toISOString(),
      validUntil: dbConsent.expires_at.toISOString(),
      firmId: '',
    };
    // Cache for future lookups (5 min TTL)
    await redis.setex(cacheKey, 300, JSON.stringify(record));
    return record;
  }

  return null;
}

/**
 * Record a consent access attempt in the audit log.
 * Stored in Redis sorted set (by timestamp) and would be
 * persisted to the database via a background job in production.
 */
async function logConsentAccess(entry: ConsentAuditEntry): Promise<void> {
  const auditKey = `${CONSENT_AUDIT_PREFIX}${entry.clientId}`;

  await redis.zadd(
    auditKey,
    Date.now(),
    JSON.stringify(entry)
  );

  // Keep only last 10,000 audit entries per client
  await redis.zremrangebyrank(auditKey, 0, -10001);
}

// ---------------------------------------------------------------------------
// Middleware factory
// ---------------------------------------------------------------------------

/**
 * DPDP consent verification middleware factory.
 *
 * @param purpose - The ConsentPurpose this route requires
 * @param extractClientId - Function to extract the client ID from the request
 *                          (from params, body, or query)
 *
 * @example
 * fastify.get('/aa/statements/:clientId', {
 *   onRequest: [
 *     fastify.authenticate,
 *     requireConsent(ConsentPurpose.BANK_STATEMENT_ANALYSIS, (req) => req.params.clientId),
 *   ],
 * }, handler);
 */
export function requireConsent(
  purpose: ConsentPurpose,
  extractClientId: (request: FastifyRequest) => string
) {
  return async function consentHook(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const user = request.user as AuthenticatedUser | null;
    const clientId = extractClientId(request);

    if (!clientId) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'MISSING_CLIENT_ID',
          message: 'Client ID is required for consent verification.',
        },
      });
    }

    // ── Step 1: Find consent artifact ────────────────────────────────
    const consent = await findConsent(clientId, purpose);

    const auditBase = {
      timestamp: new Date().toISOString(),
      clientId,
      purpose,
      accessedBy: user?.id ?? 'anonymous',
      accessedByRole: user?.role ?? 'unknown',
      route: `${request.method} ${request.url}`,
    };

    if (!consent) {
      await logConsentAccess({
        ...auditBase,
        consentId: 'none',
        allowed: false,
        denialReason: 'No consent artifact found',
      });

      return reply.status(403).send({
        success: false,
        error: {
          code: 'CONSENT_REQUIRED',
          message: `No active consent found for purpose "${purpose}". A valid DPDP consent artifact is required to access this data.`,
          details: {
            clientId,
            requiredPurpose: purpose,
            action: 'Initiate consent via POST /aa/consent',
          },
        },
      });
    }

    // ── Step 2: Verify consent status ────────────────────────────────
    if (consent.status !== ConsentStatus.APPROVED) {
      await logConsentAccess({
        ...auditBase,
        consentId: consent.id,
        allowed: false,
        denialReason: `Consent status is "${consent.status}", expected "approved"`,
      });

      return reply.status(403).send({
        success: false,
        error: {
          code: 'CONSENT_NOT_ACTIVE',
          message: `Consent artifact exists but is in "${consent.status}" state. Only approved consents permit data access.`,
        },
      });
    }

    // ── Step 3: Time-limit enforcement ───────────────────────────────
    const now = new Date();
    const validFrom = new Date(consent.validFrom);
    const validUntil = new Date(consent.validUntil);

    if (now < validFrom) {
      await logConsentAccess({
        ...auditBase,
        consentId: consent.id,
        allowed: false,
        denialReason: `Consent not yet active (starts ${consent.validFrom})`,
      });

      return reply.status(403).send({
        success: false,
        error: {
          code: 'CONSENT_NOT_YET_ACTIVE',
          message: `Consent is valid from ${consent.validFrom}. Access is not permitted before that date.`,
        },
      });
    }

    if (now > validUntil) {
      await logConsentAccess({
        ...auditBase,
        consentId: consent.id,
        allowed: false,
        denialReason: `Consent expired on ${consent.validUntil}`,
      });

      return reply.status(403).send({
        success: false,
        error: {
          code: 'CONSENT_EXPIRED',
          message: `Consent expired on ${consent.validUntil}. A new consent must be obtained to continue accessing this data.`,
        },
      });
    }

    // ── Step 4: Purpose-bound validation ─────────────────────────────
    if (consent.purpose !== purpose) {
      await logConsentAccess({
        ...auditBase,
        consentId: consent.id,
        allowed: false,
        denialReason: `Purpose mismatch: consent="${consent.purpose}", required="${purpose}"`,
      });

      return reply.status(403).send({
        success: false,
        error: {
          code: 'CONSENT_PURPOSE_MISMATCH',
          message: `Consent was granted for "${consent.purpose}" but this endpoint requires "${purpose}". Data cannot be repurposed under DPDP Act.`,
        },
      });
    }

    // ── Step 5: Log successful access ────────────────────────────────
    await logConsentAccess({
      ...auditBase,
      consentId: consent.id,
      allowed: true,
    });

    // Consent verified — proceed to handler
  };
}

/**
 * Retrieve the consent audit trail for a specific client.
 * Used by the compliance dashboard and auditors.
 */
export async function getConsentAuditTrail(
  clientId: string,
  limit: number = 100
): Promise<ConsentAuditEntry[]> {
  const auditKey = `${CONSENT_AUDIT_PREFIX}${clientId}`;
  const entries = await redis.zrevrange(auditKey, 0, limit - 1);
  return entries.map((entry) => JSON.parse(entry) as ConsentAuditEntry);
}
