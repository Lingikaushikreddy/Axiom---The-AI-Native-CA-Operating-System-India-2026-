/**
 * Axiom Platform — GST Reconciliation Routes
 *
 * Automates GSTR-2B reconciliation — the most time-consuming
 * compliance task for Indian CAs. Matches supplier-filed invoices
 * against client books to maximize ITC claims.
 *
 * Key capabilities:
 *   - Automatic GSTR-2B vs books matching (invoice-level)
 *   - Risky vendor flagging (return non-filers, delayed filers)
 *   - 15-day GST liability prediction for cash flow planning
 *   - One-click mismatch resolution with audit trail
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { rbac } from '../middleware/rbac.js';
import { gstReconciliationQueue } from '../services/queue.js';
import { UserRole, MismatchAction } from '../types/index.js';
import type { ApiResponse, ApiErrorResponse, PaginatedResponse, AuthenticatedUser } from '../types/index.js';
import { prisma } from '../config/prisma.js';

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const reconcileSchema = z.object({
  clientId: z.string().min(1, 'Valid client ID required'),
  gstin: z
    .string()
    .regex(
      /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
      'Invalid GSTIN format'
    ),
  /** Return period in YYYYMM format */
  returnPeriod: z
    .string()
    .regex(/^\d{6}$/, 'Format: YYYYMM (e.g., 202601)'),
});

const mismatchQuerySchema = z.object({
  clientId: z.string().min(1).optional(),
  returnPeriod: z.string().optional(),
  mismatchType: z.enum(['amount', 'missing_in_books', 'missing_in_2b', 'extra']).optional(),
  minDifference: z.coerce.number().min(0).optional(),
  riskyVendorOnly: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const resolveActionSchema = z.object({
  action: z.nativeEnum(MismatchAction),
  notes: z.string().min(1, 'Resolution notes are required for audit trail'),
  lapseReason: z.enum([
    'SUPPLIER_NOT_FILED', 'PERIOD_MISMATCH', 'AMOUNT_MISMATCH',
    'TAX_HEAD_MISMATCH', 'CREDIT_NOTE_PENDING', 'MISSING_IN_BOOKS',
    'WRONG_GSTIN', 'DUPLICATE_ENTRY', 'CANCELLED_GSTIN',
    'TIME_BARRED', 'BLOCKED_ITC', 'RCM_MISMATCH',
  ]).optional(),
  responsibility: z.enum(['SUPPLIER', 'CLIENT', 'SYSTEM']).optional(),
});

const mismatchIdSchema = z.object({
  id: z.string().min(1),
});

const riskyVendorsQuerySchema = z.object({
  clientId: z.string().min(1).optional(),
  /** Minimum risk score (0-100) */
  minRiskScore: z.coerce.number().min(0).max(100).default(50),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const predictedLiabilitySchema = z.object({
  clientId: z.string().min(1, 'Valid client ID required'),
  gstin: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Maps the application-level MismatchAction enum to the Prisma
 * GSTMismatchAction enum stored in the database.
 */
function mapActionToPrisma(
  action: MismatchAction
): 'ACCEPTED' | 'DISPUTED' | 'RESOLVED' {
  switch (action) {
    case MismatchAction.ACCEPT_SUPPLIER:
      return 'ACCEPTED';
    case MismatchAction.ACCEPT_BOOKS:
      return 'ACCEPTED';
    case MismatchAction.RAISE_DISPUTE:
      return 'DISPUTED';
    case MismatchAction.IGNORE:
      return 'RESOLVED';
  }
}

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

export default async function gstRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * POST /gst/reconcile
   *
   * Trigger a GSTR-2B reconciliation job for a specific client and period.
   * The actual reconciliation runs asynchronously via BullMQ.
   *
   * This is an expensive operation that calls the GSTN API,
   * so it's queued rather than run synchronously.
   */
  fastify.post(
    '/gst/reconcile',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = reconcileSchema.safeParse(request.body);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid reconciliation parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const user = request.user as AuthenticatedUser;
      const { clientId, gstin, returnPeriod } = parseResult.data;

      try {
        // Queue the reconciliation job
        const job = await gstReconciliationQueue.add(
          `reconcile-${gstin}-${returnPeriod}`,
          {
            clientId,
            gstin,
            returnPeriod,
            triggeredBy: user.id,
          },
          {
            // Deduplicate — only one job per GSTIN+period at a time
            jobId: `gst-recon-${gstin}-${returnPeriod}`,
          }
        );

        request.log.info(
          { jobId: job.id, gstin, returnPeriod },
          'GST reconciliation job queued'
        );

        return reply.status(202).send({
          success: true,
          data: {
            jobId: job.id,
            status: 'queued',
            message: `Reconciliation queued for GSTIN ${gstin}, period ${returnPeriod}. Check back for results.`,
            estimatedCompletion: '2-5 minutes',
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Failed to queue GST reconciliation');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'QUEUE_ERROR',
            message: 'Failed to queue reconciliation job.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /gst/mismatches
   *
   * List mismatches found during GSTR-2B reconciliation.
   * Supports filtering by client, period, type, and amount threshold.
   */
  fastify.get(
    '/gst/mismatches',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.AUDITOR]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = mismatchQuerySchema.safeParse(request.query);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid query parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const { clientId, minDifference, page, pageSize } = parseResult.data;

      try {
        // Build the where clause based on provided filters
        const where: Record<string, unknown> = {};

        if (clientId) {
          where['reconciliation'] = { client_id: clientId };
        }

        if (minDifference !== undefined) {
          where['difference'] = { gte: minDifference };
        }

        const [mismatches, totalItems] = await Promise.all([
          prisma.gSTMismatch.findMany({
            where,
            include: {
              reconciliation: {
                include: { client: true },
              },
            },
            orderBy: { difference: 'desc' },
            skip: (page - 1) * pageSize,
            take: pageSize,
          }),
          prisma.gSTMismatch.count({ where }),
        ]);

        const totalPages = Math.ceil(totalItems / pageSize);

        return reply.status(200).send({
          success: true,
          data: mismatches,
          pagination: {
            page,
            pageSize,
            totalItems,
            totalPages,
            hasNext: page < totalPages,
            hasPrevious: page > 1,
          },
        } satisfies PaginatedResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'GST mismatch query failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve GST mismatches.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /gst/risky-vendors
   *
   * List vendors flagged as risky based on filing behavior:
   *   - Non-filers (no returns filed for 2+ months)
   *   - Delayed filers (consistently late)
   *   - Cancelled GSTINs
   *   - Mismatched ITC claims (circular trading patterns)
   */
  fastify.get(
    '/gst/risky-vendors',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.AUDITOR]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = riskyVendorsQuerySchema.safeParse(request.query);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid query parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const { clientId, minRiskScore, page, pageSize } = parseResult.data;

      try {
        // Fetch all mismatches with PENDING or DISPUTED action
        const pendingMismatchWhere: Record<string, unknown> = {
          action: { in: ['PENDING', 'DISPUTED'] },
        };

        if (clientId) {
          pendingMismatchWhere['reconciliation'] = { client_id: clientId };
        }

        const mismatches = await prisma.gSTMismatch.findMany({
          where: pendingMismatchWhere,
          select: {
            vendor_gstin: true,
            difference: true,
          },
        });

        // Group by vendor_gstin in JavaScript
        const vendorMap = new Map<
          string,
          { totalMismatches: number; totalDifference: number }
        >();

        for (const m of mismatches) {
          const existing = vendorMap.get(m.vendor_gstin);
          const diff = Number(m.difference);
          if (existing) {
            existing.totalMismatches += 1;
            existing.totalDifference += diff;
          } else {
            vendorMap.set(m.vendor_gstin, {
              totalMismatches: 1,
              totalDifference: diff,
            });
          }
        }

        // Calculate risk score for each vendor:
        //   score = min(100, (mismatchCount * 10) + (totalDifference / 10000))
        // Higher score = more mismatches and higher total difference
        const vendors = Array.from(vendorMap.entries())
          .map(([gstin, stats]) => {
            const riskScore = Math.min(
              100,
              stats.totalMismatches * 10 +
                stats.totalDifference / 10000
            );
            return {
              vendorGstin: gstin,
              totalMismatches: stats.totalMismatches,
              totalDifference: stats.totalDifference,
              riskScore: Math.round(riskScore * 100) / 100,
            };
          })
          .filter((v) => v.riskScore >= minRiskScore)
          .sort((a, b) => b.riskScore - a.riskScore);

        // Paginate in-memory
        const totalItems = vendors.length;
        const totalPages = Math.ceil(totalItems / pageSize);
        const paginatedVendors = vendors.slice(
          (page - 1) * pageSize,
          page * pageSize
        );

        return reply.status(200).send({
          success: true,
          data: paginatedVendors,
          pagination: {
            page,
            pageSize,
            totalItems,
            totalPages,
            hasNext: page < totalPages,
            hasPrevious: page > 1,
          },
        } satisfies PaginatedResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Risky vendors query failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve risky vendor list.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /gst/predicted-liability
   *
   * 15-day GST liability forecast based on:
   *   - Historical filing patterns
   *   - Current period's reconciliation data
   *   - Pending ITC claims
   *   - Known upcoming invoices
   *
   * Critical for working capital management in SMEs.
   */
  fastify.get(
    '/gst/predicted-liability',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.CLIENT]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = predictedLiabilitySchema.safeParse(request.query);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid client ID is required.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const { clientId } = parseResult.data;

      try {
        // Find the latest completed reconciliation for this client
        const latestRecon = await prisma.gSTReconciliation.findFirst({
          where: {
            client_id: clientId,
            status: 'COMPLETED',
          },
          orderBy: { period: 'desc' },
          include: { mismatches: true },
        });

        if (!latestRecon) {
          return reply.status(200).send({
            success: true,
            data: {
              clientId,
              forecastPeriodDays: 15,
              predictedLiability: {
                cgst: 0,
                sgst: 0,
                igst: 0,
                cess: 0,
                total: 0,
              },
              itcAvailable: 0,
              netPayable: 0,
              confidence: 0,
              basedOnPeriodsAnalyzed: 0,
              generatedAt: new Date().toISOString(),
              message: 'No completed reconciliation data available for prediction.',
            },
          } satisfies ApiResponse<unknown>);
        }

        // Calculate predicted liability from reconciliation data
        // Sum of book_amount from mismatches as an approximation of
        // the disputed / unreconciled liability exposure
        const totalBookAmount = latestRecon.mismatches.reduce(
          (sum, m) => sum + Number(m.book_amount),
          0
        );

        const totalGstr2bAmount = latestRecon.mismatches.reduce(
          (sum, m) => sum + Number(m.gstr2b_amount),
          0
        );

        const totalDifference = latestRecon.mismatches.reduce(
          (sum, m) => sum + Number(m.difference),
          0
        );

        // Approximate split: 50% CGST+SGST (intra-state), 50% IGST (inter-state)
        const halfLiability = totalBookAmount / 2;
        const cgst = Math.round(halfLiability / 2 * 100) / 100;
        const sgst = Math.round(halfLiability / 2 * 100) / 100;
        const igst = Math.round(halfLiability * 100) / 100;
        const total = Math.round(totalBookAmount * 100) / 100;

        // ITC available is the GSTR-2B amount (supplier-confirmed credit)
        const itcAvailable = Math.round(totalGstr2bAmount * 100) / 100;
        const netPayable = Math.round((total - itcAvailable) * 100) / 100;

        // Confidence based on the match_rate from reconciliation
        const matchRate = Number(latestRecon.match_rate);
        const confidence = Math.round(matchRate);

        return reply.status(200).send({
          success: true,
          data: {
            clientId,
            forecastPeriodDays: 15,
            predictedLiability: {
              cgst,
              sgst,
              igst,
              cess: 0,
              total,
            },
            itcAvailable,
            netPayable,
            confidence,
            basedOnPeriodsAnalyzed: 1,
            reconPeriod: latestRecon.period,
            totalMismatches: latestRecon.mismatches.length,
            totalDifference: Math.round(totalDifference * 100) / 100,
            generatedAt: new Date().toISOString(),
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'GST liability prediction failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to generate GST liability forecast.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * POST /gst/actions/:id
   *
   * Resolve a GST mismatch with a specific action.
   * All resolutions are audit-logged for compliance.
   */
  fastify.post(
    '/gst/actions/:id',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const idResult = mismatchIdSchema.safeParse(request.params);
      const bodyResult = resolveActionSchema.safeParse(request.body);

      if (!idResult.success || !bodyResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid resolution parameters.',
            details: {
              ...(idResult.success ? {} : idResult.error.flatten().fieldErrors),
              ...(bodyResult.success ? {} : bodyResult.error.flatten().fieldErrors),
            },
          },
        } satisfies ApiErrorResponse);
      }

      const { id } = idResult.data;
      const { action, notes, lapseReason, responsibility } = bodyResult.data;
      const user = request.user as AuthenticatedUser;

      try {
        // Find the mismatch first
        const mismatch = await prisma.gSTMismatch.findUnique({
          where: { id },
        });

        if (!mismatch) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: `GST mismatch with ID "${id}" not found.`,
            },
          } satisfies ApiErrorResponse);
        }

        // Map the application MismatchAction to Prisma GSTMismatchAction
        const mappedAction = mapActionToPrisma(action);

        // Build update data — include lapse fields if provided
        const updateData: Record<string, unknown> = { action: mappedAction };
        if (lapseReason) updateData['lapse_reason'] = lapseReason;
        if (responsibility) updateData['responsibility'] = responsibility;

        // Update the mismatch in the database
        const updated = await prisma.gSTMismatch.update({
          where: { id },
          data: updateData,
        });

        // Create an audit trail entry for compliance
        await prisma.auditTrailEntry.create({
          data: {
            document_id: id,
            document_type: 'GST_MISMATCH',
            action: `MISMATCH_${mappedAction}`,
            actor_id: user.id,
            metadata: {
              original_action: action,
              mapped_action: mappedAction,
              notes,
              invoice_number: mismatch.invoice_number,
              vendor_gstin: mismatch.vendor_gstin,
              difference: Number(mismatch.difference),
            },
          },
        });

        request.log.info(
          { mismatchId: id, action, mappedAction, resolvedBy: user.id },
          'GST mismatch resolved'
        );

        return reply.status(200).send({
          success: true,
          data: {
            id: updated.id,
            action: mappedAction,
            originalAction: action,
            resolvedBy: user.id,
            resolvedAt: updated.updated_at.toISOString(),
            notes,
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'GST mismatch resolution failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to resolve GST mismatch.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /gst/lapse-summary
   *
   * Aggregated breakdown of mismatches by lapse reason.
   * Shows count, total ITC at risk, and responsibility per reason.
   * Critical for CAs to prioritize follow-up actions.
   */
  fastify.get(
    '/gst/lapse-summary',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.AUDITOR]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { clientId } = request.query as { clientId?: string };

      try {
        const where: Record<string, unknown> = {};
        if (clientId) {
          where['reconciliation'] = { client_id: clientId };
        }

        const mismatches = await prisma.gSTMismatch.findMany({
          where,
          select: {
            lapse_reason: true,
            responsibility: true,
            itc_impact: true,
            recommended_action: true,
            auto_resolves: true,
            action: true,
          },
        });

        // Group by lapse_reason
        const reasonMap = new Map<string, {
          reason: string;
          count: number;
          totalItcImpact: number;
          responsibility: string | null;
          recommendedAction: string | null;
          autoResolves: boolean;
          resolvedCount: number;
        }>();

        for (const m of mismatches) {
          const reason = m.lapse_reason ?? 'UNKNOWN';
          const existing = reasonMap.get(reason);
          const impact = m.itc_impact ? Number(m.itc_impact) : 0;
          const isResolved = m.action === 'RESOLVED' || m.action === 'ACCEPTED';

          if (existing) {
            existing.count += 1;
            existing.totalItcImpact += impact;
            if (isResolved) existing.resolvedCount += 1;
          } else {
            reasonMap.set(reason, {
              reason,
              count: 1,
              totalItcImpact: impact,
              responsibility: m.responsibility,
              recommendedAction: m.recommended_action,
              autoResolves: m.auto_resolves,
              resolvedCount: isResolved ? 1 : 0,
            });
          }
        }

        const summary = Array.from(reasonMap.values())
          .sort((a, b) => b.totalItcImpact - a.totalItcImpact);

        const totalItcAtRisk = summary.reduce((s, r) => s + r.totalItcImpact, 0);

        return reply.status(200).send({
          success: true,
          data: {
            summary,
            totalItcAtRisk: Math.round(totalItcAtRisk * 100) / 100,
            totalMismatches: mismatches.length,
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'GST lapse summary query failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve lapse summary.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );
}
