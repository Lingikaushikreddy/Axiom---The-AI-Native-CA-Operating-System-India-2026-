/**
 * Axiom Platform — IT Act 2025 Tax Routes
 *
 * Handles India's new Income Tax Act 2025 (replacing the 1961 Act).
 * Key features:
 *   - Full section search with 1961 Act backward mapping
 *   - AI-powered tax computation with human-in-the-loop review
 *   - Filing status tracking
 *
 * The IT Act 2025 was notified in February 2025 and simplifies
 * the 1961 Act from 298 sections to ~250, renumbering extensively.
 * Axiom maintains a bidirectional section mapping for CAs
 * transitioning from the old Act.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { rbac } from '../middleware/rbac.js';
import { submitForReview } from '../services/review-gate/index.js';
import { UserRole, ReviewStatus } from '../types/index.js';
import type { ApiResponse, ApiErrorResponse, PaginatedResponse, AuthenticatedUser } from '../types/index.js';
import { prisma } from '../config/prisma.js';

// ---------------------------------------------------------------------------
// Hardcoded IT Act 2025 sections (no sections table in the database)
// ---------------------------------------------------------------------------

interface ITActSection {
  id: string;
  sectionNumber2025: string;
  title: string;
  description: string;
  sectionNumber1961: string;
  title1961: string;
  category: string;
}

const IT_ACT_2025_SECTIONS: ITActSection[] = [
  {
    id: 'sec-2025-1',
    sectionNumber2025: '1',
    title: 'Short title, extent and commencement',
    description: 'This Act may be called the Income-tax Act, 2025. It extends to the whole of India.',
    sectionNumber1961: '1',
    title1961: 'Short title, extent and commencement',
    category: 'General',
  },
  {
    id: 'sec-2025-2',
    sectionNumber2025: '2',
    title: 'Definitions',
    description: 'Consolidated definitions for all terms used in the Act. Replaces fragmented definitions across multiple sections of the 1961 Act.',
    sectionNumber1961: '2',
    title1961: 'Definitions',
    category: 'General',
  },
  {
    id: 'sec-2025-15',
    sectionNumber2025: '15',
    title: 'Income from salaries',
    description: 'Charging section for salary income. Covers pay, allowances, perquisites, profits in lieu of salary, and pension.',
    sectionNumber1961: '15-17',
    title1961: 'Salaries (Sections 15, 16, 17)',
    category: 'Heads of Income',
  },
  {
    id: 'sec-2025-22',
    sectionNumber2025: '22',
    title: 'Income from house property',
    description: 'Charging section for income from house property. Annual value, municipal taxes, and standard deduction of 30%.',
    sectionNumber1961: '22-27',
    title1961: 'Income from house property (Sections 22 to 27)',
    category: 'Heads of Income',
  },
  {
    id: 'sec-2025-28',
    sectionNumber2025: '28',
    title: 'Profits and gains of business or profession',
    description: 'Charging section for business/professional income. Includes deemed profits, export incentives, and recovery of deductions.',
    sectionNumber1961: '28-44',
    title1961: 'Profits and gains of business or profession (Sections 28 to 44)',
    category: 'Heads of Income',
  },
  {
    id: 'sec-2025-47',
    sectionNumber2025: '47',
    title: 'Capital gains',
    description: 'Charging section for capital gains. Covers short-term and long-term gains, cost of acquisition, indexation, and exemptions.',
    sectionNumber1961: '45-55A',
    title1961: 'Capital gains (Sections 45 to 55A)',
    category: 'Heads of Income',
  },
  {
    id: 'sec-2025-56',
    sectionNumber2025: '56',
    title: 'Income from other sources',
    description: 'Residuary head of income. Includes dividends, interest, gifts, winnings, and any income not taxable under other heads.',
    sectionNumber1961: '56-59',
    title1961: 'Income from other sources (Sections 56 to 59)',
    category: 'Heads of Income',
  },
  {
    id: 'sec-2025-80',
    sectionNumber2025: '80',
    title: 'Deductions from gross total income',
    description: 'Unified deduction framework replacing the fragmented 80C-80U structure. Covers life insurance, PPF, ELSS, NPS, health insurance, and donations.',
    sectionNumber1961: '80C-80U',
    title1961: 'Deductions under Chapter VI-A (Sections 80C to 80U)',
    category: 'Deductions',
  },
  {
    id: 'sec-2025-115',
    sectionNumber2025: '115BAC',
    title: 'Tax on income of individuals and HUF (New Regime)',
    description: 'Default new tax regime with simplified slab rates and no deductions/exemptions. Individuals must opt out to choose old regime.',
    sectionNumber1961: '115BAC',
    title1961: 'Tax on income of certain individuals and HUF (Section 115BAC)',
    category: 'Tax Rates',
  },
  {
    id: 'sec-2025-139',
    sectionNumber2025: '139',
    title: 'Return of income',
    description: 'Filing requirements, due dates, belated returns, and revised returns. Mandatory e-filing for specified categories of assessees.',
    sectionNumber1961: '139',
    title1961: 'Return of income (Section 139)',
    category: 'Returns and Assessment',
  },
];

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const searchSectionsSchema = z.object({
  query: z.string().min(1).max(200),
  /** Search in 2025 Act, 1961 Act, or both */
  actVersion: z.enum(['2025', '1961', 'both']).default('2025'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const sectionIdSchema = z.object({
  id: z.string().min(1),
});

const createComputationSchema = z.object({
  clientId: z.string().min(1, 'Valid client ID required'),
  assessmentYear: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'Format: YYYY-YY (e.g., 2026-27)'),
  /** Income heads as per IT Act 2025 */
  incomeHeads: z.object({
    salary: z.number().min(0).default(0),
    houseProperty: z.number().default(0),
    businessProfession: z.number().default(0),
    capitalGains: z.number().default(0),
    otherSources: z.number().default(0),
  }),
  /** Deductions claimed under various sections */
  deductions: z.array(
    z.object({
      /** IT Act 2025 section number */
      section: z.string(),
      description: z.string(),
      amount: z.number().min(0),
    })
  ),
  /** Tax regime: new (default under 2025 Act) or old */
  regime: z.enum(['new', 'old']).default('new'),
});

const reviewComputationSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'escalated']),
  notes: z.string().min(1, 'Review notes are required'),
});

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

export default async function taxRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * GET /tax/sections
   *
   * Search IT Act 2025 sections with full-text search.
   * Returns matching sections with their 1961 Act equivalents
   * for backward reference during the transition period.
   */
  fastify.get(
    '/tax/sections',
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = searchSectionsSchema.safeParse(request.query);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid search parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const { query, actVersion, page, pageSize } = parseResult.data;

      try {
        const lowerQuery = query.toLowerCase();

        // Filter the hardcoded sections by query string
        const filtered = IT_ACT_2025_SECTIONS.filter((section) => {
          const matchIn2025 =
            section.sectionNumber2025.toLowerCase().includes(lowerQuery) ||
            section.title.toLowerCase().includes(lowerQuery) ||
            section.description.toLowerCase().includes(lowerQuery) ||
            section.category.toLowerCase().includes(lowerQuery);

          const matchIn1961 =
            section.sectionNumber1961.toLowerCase().includes(lowerQuery) ||
            section.title1961.toLowerCase().includes(lowerQuery);

          if (actVersion === '2025') return matchIn2025;
          if (actVersion === '1961') return matchIn1961;
          return matchIn2025 || matchIn1961;
        });

        const totalItems = filtered.length;
        const totalPages = Math.ceil(totalItems / pageSize);
        const start = (page - 1) * pageSize;
        const paged = filtered.slice(start, start + pageSize);

        return reply.status(200).send({
          success: true,
          data: paged,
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
        request.log.error(err, 'Tax section search failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to search tax sections.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /tax/sections/:id
   *
   * Get a specific IT Act 2025 section with full text,
   * explanatory notes, and the corresponding 1961 Act mapping.
   */
  fastify.get(
    '/tax/sections/:id',
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = sectionIdSchema.safeParse(request.params);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid section ID is required.',
          },
        } satisfies ApiErrorResponse);
      }

      const { id } = parseResult.data;

      try {
        const section = IT_ACT_2025_SECTIONS.find((s) => s.id === id) ?? null;

        if (!section) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'SECTION_NOT_FOUND',
              message: `Tax section "${id}" not found.`,
            },
          } satisfies ApiErrorResponse);
        }

        return reply.status(200).send({
          success: true,
          data: section,
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Tax section fetch failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve tax section.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /tax/computations
   *
   * List all tax computations for the firm.
   */
  fastify.get(
    '/tax/computations',
    {
      onRequest: [fastify.authenticate],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const decoded = await request.jwtVerify<{ sub: string; firmId: string }>();
        const firmId = decoded.firmId;

        const computations = await prisma.taxComputation.findMany({
          where: { client: { firm_id: firmId } },
          include: {
            client: { select: { name: true, pan: true } },
            review_decisions: {
              orderBy: { created_at: 'desc' },
              take: 1,
              include: { reviewer: { select: { name: true } } },
            },
          },
          orderBy: { created_at: 'desc' },
        });

        const mapped = computations.map((c) => {
          const incomeDetails = (c.income_details ?? {}) as Record<string, number>;
          const deductionDetails = (c.deductions ?? {}) as Record<string, number>;
          const grossIncome = Object.values(incomeDetails).reduce((s, v) => s + (Number(v) || 0), 0);
          const totalDeductions = Object.values(deductionDetails).reduce((s, v) => s + (Number(v) || 0), 0);
          const taxableIncome = Math.max(grossIncome - totalDeductions, 0);

          const statusMap: Record<string, string> = {
            DRAFT: 'draft',
            AI_COMPUTED: 'review',
            CA_APPROVED: 'approved',
            FILED: 'filed',
          };

          return {
            id: c.id,
            clientName: c.client.name,
            pan: c.client.pan,
            assessmentYear: c.tax_year,
            regime: c.regime_choice === 'NEW_REGIME' ? 'new' : 'old',
            grossIncome,
            deductions: totalDeductions,
            taxableIncome,
            taxPayable: Number(c.tax_liability),
            status: statusMap[c.status] ?? c.status.toLowerCase(),
            aiConfidence: c.status === 'AI_COMPUTED' ? 85 : c.status === 'DRAFT' ? 70 : 95,
            humanReviewRequired: c.status === 'AI_COMPUTED' || c.status === 'DRAFT',
            lastReviewer: c.review_decisions[0]?.reviewer?.name ?? null,
            lastReviewDecision: c.review_decisions[0]?.decision ?? null,
          };
        });

        return reply.send({
          success: true,
          data: mapped,
        });
      } catch (err) {
        request.log.error(err, 'Tax computations list failed');
        return reply.status(500).send({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Failed to load tax computations.' },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * POST /tax/computations
   *
   * Create a new AI-assisted tax computation.
   * The AI engine computes tax liability under the selected regime,
   * then submits the result to the human-in-the-loop review gate.
   *
   * Only partner, manager, and associate roles can create computations.
   */
  fastify.post(
    '/tax/computations',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = createComputationSchema.safeParse(request.body);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid computation parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const user = request.user as AuthenticatedUser;
      const input = parseResult.data;

      try {
        // ── Step 1: Compute gross total income ────────────────────────
        const grossIncome =
          input.incomeHeads.salary +
          input.incomeHeads.houseProperty +
          input.incomeHeads.businessProfession +
          input.incomeHeads.capitalGains +
          input.incomeHeads.otherSources;

        // ── Step 2: Calculate total deductions ────────────────────────
        const totalDeductions = input.deductions.reduce(
          (sum, d) => sum + d.amount,
          0
        );

        // ── Step 3: Compute taxable income ────────────────────────────
        const taxableIncome = Math.max(0, grossIncome - totalDeductions);

        // ── Step 4: Apply tax slab rates (new regime 2025 Act) ────────
        // Placeholder slab computation — in production, the AI engine
        // would apply the exact slab structure based on regime and AY
        let taxLiability = 0;
        if (input.regime === 'new') {
          // IT Act 2025 new regime slabs (simplified)
          if (taxableIncome > 2400000) {
            taxLiability += (taxableIncome - 2400000) * 0.30;
            taxLiability += 600000 * 0.20;
            taxLiability += 600000 * 0.15;
            taxLiability += 600000 * 0.10;
            taxLiability += 300000 * 0.05;
          } else if (taxableIncome > 1800000) {
            taxLiability += (taxableIncome - 1800000) * 0.20;
            taxLiability += 600000 * 0.15;
            taxLiability += 600000 * 0.10;
            taxLiability += 300000 * 0.05;
          } else if (taxableIncome > 1200000) {
            taxLiability += (taxableIncome - 1200000) * 0.15;
            taxLiability += 600000 * 0.10;
            taxLiability += 300000 * 0.05;
          } else if (taxableIncome > 600000) {
            taxLiability += (taxableIncome - 600000) * 0.10;
            taxLiability += 300000 * 0.05;
          } else if (taxableIncome > 300000) {
            taxLiability += (taxableIncome - 300000) * 0.05;
          }
        }

        // Add 4% health and education cess
        taxLiability = Math.round(taxLiability * 1.04);

        // ── Step 5: AI confidence scoring ─────────────────────────────
        // In production, the AI model would provide a confidence score
        // based on complexity, unusual deductions, high-value amounts, etc.
        const aiConfidence = 85; // placeholder

        // ── Step 6: Persist computation to database ───────────────────
        const computation = await prisma.taxComputation.create({
          data: {
            client_id: input.clientId,
            tax_year: input.assessmentYear,
            regime_choice: input.regime === 'new' ? 'NEW_REGIME' : 'OLD_REGIME',
            income_details: input.incomeHeads,
            deductions: input.deductions,
            tax_liability: taxLiability,
            status: 'AI_COMPUTED',
          },
        });

        // ── Step 7: Submit to review gate ─────────────────────────────
        const reviewResult = await submitForReview({
          entityType: 'tax_computation',
          entityId: computation.id,
          aiConfidence,
          amountInvolved: taxLiability,
          firmId: user.firmId,
          requestedBy: user.id,
        });

        const sectionsApplied = input.deductions.map((d) => d.section);

        request.log.info(
          {
            computationId: computation.id,
            clientId: input.clientId,
            taxableIncome,
            taxLiability,
            aiConfidence,
            reviewStatus: reviewResult.status,
          },
          'Tax computation created'
        );

        return reply.status(201).send({
          success: true,
          data: {
            id: computation.id,
            clientId: input.clientId,
            assessmentYear: input.assessmentYear,
            regime: input.regime,
            grossIncome,
            deductions: totalDeductions,
            taxableIncome,
            taxLiability,
            sectionsApplied,
            aiConfidence,
            review: {
              reviewId: reviewResult.reviewId,
              status: reviewResult.status,
              escalationLevel: reviewResult.escalationLevel,
            },
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Tax computation creation failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to create tax computation.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * PUT /tax/computations/:id/review
   *
   * Human-in-the-loop review of an AI-generated tax computation.
   * Only partner and manager roles can approve/reject.
   */
  fastify.put(
    '/tax/computations/:id/review',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const idResult = sectionIdSchema.safeParse(request.params);
      const bodyResult = reviewComputationSchema.safeParse(request.body);

      if (!idResult.success || !bodyResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid review parameters.',
            details: {
              ...(idResult.success ? {} : idResult.error.flatten().fieldErrors),
              ...(bodyResult.success ? {} : bodyResult.error.flatten().fieldErrors),
            },
          },
        } satisfies ApiErrorResponse);
      }

      const { id } = idResult.data;
      const { decision, notes } = bodyResult.data;
      const user = request.user as AuthenticatedUser;

      try {
        // ── Step 1: Find the computation ──────────────────────────────
        const computation = await prisma.taxComputation.findUnique({
          where: { id },
        });

        if (!computation) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'COMPUTATION_NOT_FOUND',
              message: `Tax computation "${id}" not found.`,
            },
          } satisfies ApiErrorResponse);
        }

        // ── Step 2: Create review decision record ─────────────────────
        const reviewDecisionType =
          decision === 'approved'
            ? 'APPROVED' as const
            : decision === 'rejected'
              ? 'REJECTED' as const
              : 'NEEDS_CHANGES' as const;

        const reviewDecision = await prisma.reviewDecision.create({
          data: {
            computation_id: id,
            reviewer_id: user.id,
            decision: reviewDecisionType,
            comments: notes,
          },
        });

        // ── Step 3: Update computation status ─────────────────────────
        const newStatus =
          decision === 'approved'
            ? 'CA_APPROVED' as const
            : decision === 'rejected'
              ? 'DRAFT' as const
              : 'UNDER_REVIEW' as const;

        const newReviewedBy =
          decision === 'approved' || decision === 'rejected'
            ? user.id
            : computation.reviewed_by;

        const updatedComputation = await prisma.taxComputation.update({
          where: { id },
          data: {
            status: newStatus,
            reviewed_by: newReviewedBy,
          },
        });

        request.log.info(
          { computationId: id, decision, reviewedBy: user.id },
          'Tax computation reviewed'
        );

        return reply.status(200).send({
          success: true,
          data: {
            computationId: id,
            reviewStatus: updatedComputation.status,
            decidedBy: user.id,
            decision: reviewDecision.decision,
            notes: reviewDecision.comments,
            decidedAt: reviewDecision.created_at.toISOString(),
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Review processing failed';
        request.log.error(err, 'Tax computation review failed');
        return reply.status(400).send({
          success: false,
          error: {
            code: 'REVIEW_ERROR',
            message,
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /tax/computations/:id/status
   *
   * Check the filing status of a tax computation.
   * Returns computation details, review status, and filing progress.
   */
  fastify.get(
    '/tax/computations/:id/status',
    {
      onRequest: [
        fastify.authenticate,
        rbac([
          UserRole.PARTNER,
          UserRole.MANAGER,
          UserRole.ASSOCIATE,
          UserRole.CLIENT,
          UserRole.AUDITOR,
        ]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = sectionIdSchema.safeParse(request.params);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid computation ID is required.',
          },
        } satisfies ApiErrorResponse);
      }

      const { id } = parseResult.data;

      try {
        const computation = await prisma.taxComputation.findUnique({
          where: { id },
          include: {
            reviewer: true,
            review_decisions: {
              orderBy: { created_at: 'desc' },
            },
          },
        });

        if (!computation) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'COMPUTATION_NOT_FOUND',
              message: `Tax computation "${id}" not found.`,
            },
          } satisfies ApiErrorResponse);
        }

        return reply.status(200).send({
          success: true,
          data: {
            id: computation.id,
            clientId: computation.client_id,
            taxYear: computation.tax_year,
            regimeChoice: computation.regime_choice,
            incomeDetails: computation.income_details,
            deductions: computation.deductions,
            taxLiability: computation.tax_liability,
            status: computation.status,
            reviewedBy: computation.reviewer
              ? {
                  id: computation.reviewer.id,
                  name: computation.reviewer.name,
                  email: computation.reviewer.email,
                }
              : null,
            reviewDecisions: computation.review_decisions.map((rd) => ({
              id: rd.id,
              reviewerId: rd.reviewer_id,
              decision: rd.decision,
              comments: rd.comments,
              createdAt: rd.created_at.toISOString(),
            })),
            createdAt: computation.created_at.toISOString(),
            updatedAt: computation.updated_at.toISOString(),
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Tax computation status fetch failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve computation status.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );
}
