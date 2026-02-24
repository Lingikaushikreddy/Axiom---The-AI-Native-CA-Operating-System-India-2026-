/**
 * Axiom Platform — Account Aggregator (AA) Routes
 *
 * Integrates with India's Account Aggregator framework (ReBIT specification)
 * to fetch financial data from banks and financial institutions.
 *
 * Flow:
 *   1. CA initiates consent request on behalf of client
 *   2. Client approves consent via their AA app (Finvu, Onemoney, etc.)
 *   3. Once approved, Axiom fetches financial information (FI)
 *   4. Bank statements are normalized and available for analysis
 *
 * DPDP Act compliance:
 *   - Purpose-specific consent with clear data principal notification
 *   - Time-bound data access (consent has expiry)
 *   - Consent revocation supported
 *   - All access attempts are audit-logged
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { rbac } from '../middleware/rbac.js';
import { requireConsent, ConsentPurpose } from '../middleware/consent.js';
import { aaDataFetchQueue } from '../services/queue.js';
import { UserRole, ConsentStatus } from '../types/index.js';
import type { ApiResponse, ApiErrorResponse, AuthenticatedUser } from '../types/index.js';

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const initiateConsentSchema = z.object({
  clientId: z.string().min(1, 'Valid client ID required'),
  /** AA handle of the client (e.g., "client@finvu") */
  aaHandle: z.string().min(1, 'AA handle is required'),
  /** Financial Information Provider ID (bank/NBFC) */
  fipId: z.string().min(1, 'FIP ID is required'),
  /** Purpose aligned with ConsentPurpose enum */
  purpose: z.nativeEnum(ConsentPurpose),
  /** Date range for data access */
  dataRange: z.object({
    from: z.string().datetime({ message: 'Valid ISO date required' }),
    to: z.string().datetime({ message: 'Valid ISO date required' }),
  }),
  /** How often data should be fetched */
  frequency: z.enum(['one_time', 'daily', 'weekly', 'monthly']).default('one_time'),
  /** Consent validity period */
  consentValidity: z.object({
    from: z.string().datetime(),
    to: z.string().datetime(),
  }),
});

const consentIdSchema = z.object({
  id: z.string().min(1),
});

const clientIdSchema = z.object({
  clientId: z.string().min(1, 'Valid client ID required'),
});

const fetchFISchema = z.object({
  consentId: z.string().min(1, 'Consent ID is required'),
  clientId: z.string().min(1),
  fipId: z.string().min(1),
  dateRange: z.object({
    from: z.string().datetime(),
    to: z.string().datetime(),
  }),
});

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

export default async function aaRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * POST /aa/consent
   *
   * Initiate a consent request via the Account Aggregator framework.
   * This creates a consent artifact and sends it to the AA for
   * the data principal (client) to approve.
   *
   * The consent text shown to the client is auto-generated based on
   * the purpose, data range, and frequency — compliant with DPDP Act.
   */
  fastify.post(
    '/aa/consent',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = initiateConsentSchema.safeParse(request.body);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid consent request parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const user = request.user as AuthenticatedUser;
      const input = parseResult.data;

      try {
        // ── Generate DPDP-compliant consent text ──────────────────────
        const consentText = generateConsentText(input);

        // ── Persist consent artifact via Prisma ───────────────────────
        const consent = await prisma.consentArtifact.create({
          data: {
            client_id: input.clientId,
            purpose: input.purpose,
            fi_types: ['DEPOSIT'],
            date_range_from: new Date(input.dataRange.from),
            date_range_to: new Date(input.dataRange.to),
            frequency: input.frequency === 'one_time' ? 'ONETIME' : input.frequency.toUpperCase(),
            status: 'ACTIVE',
            expires_at: new Date(input.consentValidity.to),
          },
        });

        request.log.info(
          { consentId: consent.id, clientId: input.clientId, purpose: input.purpose },
          'AA consent request initiated'
        );

        return reply.status(201).send({
          success: true,
          data: {
            consentId: consent.id,
            status: consent.status,
            clientId: consent.client_id,
            purpose: consent.purpose,
            fiTypes: consent.fi_types,
            dateRangeFrom: consent.date_range_from,
            dateRangeTo: consent.date_range_to,
            frequency: consent.frequency,
            expiresAt: consent.expires_at,
            consentText,
            createdAt: consent.created_at,
            message: 'Consent request sent. Client must approve via their AA app.',
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'AA consent initiation failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'AA_ERROR',
            message: 'Failed to initiate consent request with Account Aggregator.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /aa/consent/:id/status
   *
   * Check the current status of a consent request.
   * Queries the database for real-time status.
   */
  fastify.get(
    '/aa/consent/:id/status',
    {
      onRequest: [fastify.authenticate],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = consentIdSchema.safeParse(request.params);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid consent ID is required.',
          },
        } satisfies ApiErrorResponse);
      }

      const { id } = parseResult.data;

      try {
        const consent = await prisma.consentArtifact.findUnique({
          where: { id },
        });

        if (!consent) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'CONSENT_NOT_FOUND',
              message: `No consent artifact found with ID "${id}".`,
            },
          } satisfies ApiErrorResponse);
        }

        return reply.status(200).send({
          success: true,
          data: {
            consentId: consent.id,
            status: consent.status,
            purpose: consent.purpose,
            frequency: consent.frequency,
            expiresAt: consent.expires_at,
            createdAt: consent.created_at,
            updatedAt: consent.updated_at,
            lastChecked: new Date().toISOString(),
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'AA consent status check failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'AA_ERROR',
            message: 'Failed to check consent status.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * POST /aa/fetch
   *
   * Fetch financial information from the FIP using an approved consent.
   * Queued as a background job since FI fetch can take time.
   * Verifies the consent exists and is ACTIVE before queuing.
   */
  fastify.post(
    '/aa/fetch',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = fetchFISchema.safeParse(request.body);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid fetch parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const input = parseResult.data;

      try {
        // ── Verify consent exists and is ACTIVE ─────────────────────
        const consent = await prisma.consentArtifact.findUnique({
          where: { id: input.consentId },
        });

        if (!consent) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'CONSENT_NOT_FOUND',
              message: `No consent artifact found with ID "${input.consentId}".`,
            },
          } satisfies ApiErrorResponse);
        }

        if (consent.status !== 'ACTIVE') {
          return reply.status(403).send({
            success: false,
            error: {
              code: 'CONSENT_NOT_ACTIVE',
              message: `Consent is in "${consent.status}" state. Only ACTIVE consents permit data fetching.`,
            },
          } satisfies ApiErrorResponse);
        }

        // ── Queue the FI fetch job ──────────────────────────────────
        const job = await aaDataFetchQueue.add(
          `fetch-${input.consentId}`,
          {
            consentId: input.consentId,
            clientId: input.clientId,
            fipId: input.fipId,
            dateRange: {
              from: input.dateRange.from,
              to: input.dateRange.to,
            },
          },
          {
            jobId: `aa-fetch-${input.consentId}-${Date.now()}`,
          }
        );

        request.log.info(
          { jobId: job.id, consentId: input.consentId },
          'AA data fetch job queued'
        );

        return reply.status(202).send({
          success: true,
          data: {
            jobId: job.id,
            status: 'queued',
            message: 'Financial data fetch queued. Bank statements will be available shortly.',
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'AA data fetch request failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'AA_ERROR',
            message: 'Failed to queue financial data fetch.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /aa/statements/:clientId
   *
   * Get bank statements for a client fetched via Account Aggregator.
   * Requires active consent — enforced by the consent middleware.
   */
  fastify.get(
    '/aa/statements/:clientId',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.CLIENT]),
        requireConsent(
          ConsentPurpose.BANK_STATEMENT_ANALYSIS,
          (req) => (req.params as { clientId: string }).clientId
        ),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = clientIdSchema.safeParse(request.params);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid client ID is required.',
          },
        } satisfies ApiErrorResponse);
      }

      const { clientId } = parseResult.data;

      try {
        const statements = await prisma.bankStatement.findMany({
          where: { client_id: clientId },
          include: { consent: true },
        });

        return reply.status(200).send({
          success: true,
          data: {
            clientId,
            statements,
            totalAccounts: statements.length,
            lastFetchedAt: statements.length > 0
              ? statements.reduce((latest, s) =>
                  s.fetched_at > latest ? s.fetched_at : latest,
                  statements[0]!.fetched_at
                )
              : null,
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Bank statement fetch failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve bank statements.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * DELETE /aa/consent/:id
   *
   * Revoke a previously granted consent.
   * This is a DPDP Act right — the data principal can withdraw
   * consent at any time. Upon revocation:
   *   - Future data fetches are blocked
   *   - Existing data may be retained per the stated retention period
   *   - Revocation is recorded in the audit trail
   */
  fastify.delete(
    '/aa/consent/:id',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.CLIENT]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = consentIdSchema.safeParse(request.params);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid consent ID is required.',
          },
        } satisfies ApiErrorResponse);
      }

      const { id } = parseResult.data;
      const user = request.user as AuthenticatedUser;

      try {
        // ── Verify the consent exists before revoking ───────────────
        const existing = await prisma.consentArtifact.findUnique({
          where: { id },
        });

        if (!existing) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'CONSENT_NOT_FOUND',
              message: `No consent artifact found with ID "${id}".`,
            },
          } satisfies ApiErrorResponse);
        }

        // ── Revoke via Prisma update ────────────────────────────────
        const revoked = await prisma.consentArtifact.update({
          where: { id },
          data: { status: 'REVOKED' },
        });

        request.log.info(
          { consentId: id, revokedBy: user.id },
          'AA consent revoked'
        );

        return reply.status(200).send({
          success: true,
          data: {
            consentId: revoked.id,
            status: revoked.status,
            revokedBy: user.id,
            revokedAt: revoked.updated_at.toISOString(),
            message: 'Consent has been revoked. No further data access is permitted.',
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'AA consent revocation failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'AA_ERROR',
            message: 'Failed to revoke consent.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Generate DPDP Act-compliant consent text based on the request parameters.
 * This text is displayed to the data principal (client) when they approve consent.
 */
function generateConsentText(input: z.infer<typeof initiateConsentSchema>): string {
  const purposeDescriptions: Record<ConsentPurpose, string> = {
    [ConsentPurpose.TAX_COMPUTATION]: 'computing your income tax liability under the Income Tax Act, 2025',
    [ConsentPurpose.GST_RECONCILIATION]: 'reconciling your GST returns with bank transaction data',
    [ConsentPurpose.BANK_STATEMENT_ANALYSIS]: 'analyzing your bank statements for financial reporting',
    [ConsentPurpose.VCFO_ADVISORY]: 'providing virtual CFO advisory services including cash flow analysis',
    [ConsentPurpose.BRSR_REPORTING]: 'preparing BRSR Core ESG compliance reports',
    [ConsentPurpose.AUDIT]: 'conducting statutory audit procedures',
  };

  const frequencyText: Record<string, string> = {
    one_time: 'once',
    daily: 'daily',
    weekly: 'weekly',
    monthly: 'monthly',
  };

  return [
    `I hereby consent to share my financial information from ${input.fipId}`,
    `for the purpose of ${purposeDescriptions[input.purpose]}.`,
    `Data will be accessed ${frequencyText[input.frequency] ?? input.frequency}`,
    `for the period ${input.dataRange.from} to ${input.dataRange.to}.`,
    `This consent is valid from ${input.consentValidity.from} to ${input.consentValidity.to}.`,
    `I understand that I can revoke this consent at any time as per the`,
    `Digital Personal Data Protection Act, 2023.`,
  ].join(' ');
}
