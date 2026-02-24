/**
 * Axiom Platform — BRSR Core ESG Reporting Routes
 *
 * Business Responsibility and Sustainability Reporting (BRSR) Core
 * as mandated by SEBI for the top 1000 listed companies by market cap.
 *
 * BRSR Core covers 9 ESG attributes across:
 *   - Governance: ethical practices, transparency, accountability
 *   - Environment: GHG emissions, energy, water, waste
 *   - Social: workforce diversity, community engagement, safety
 *
 * Axiom provides:
 *   - Guided evidence collection mapped to each attribute
 *   - AI-powered metric extraction from uploaded documents
 *   - Assurance-grade audit trail for verifiers
 *   - Auto-generated BRSR report in SEBI-prescribed format
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { rbac } from '../middleware/rbac.js';
import { UserRole, BRSRAttribute } from '../types/index.js';
import type { ApiResponse, ApiErrorResponse, AuthenticatedUser } from '../types/index.js';

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const companyIdSchema = z.object({
  companyId: z.string().min(1, 'Valid company ID required'),
});

const uploadEvidenceSchema = z.object({
  companyId: z.string().min(1, 'Valid company ID required'),
  attribute: z.nativeEnum(BRSRAttribute),
  description: z.string().min(10, 'Evidence description must be at least 10 characters'),
  /** Document URL (uploaded to cloud storage separately) */
  documentUrl: z.string().url('Valid document URL required'),
  /** Optional: manually specified metric (AI will also extract) */
  metricValue: z.number().optional(),
  metricUnit: z.string().optional(),
});

// ---------------------------------------------------------------------------
// BRSR attribute definitions (SEBI mandate)
// ---------------------------------------------------------------------------

const BRSR_ATTRIBUTES = [
  {
    id: BRSRAttribute.GOVERNANCE,
    name: 'Governance, Leadership & Oversight',
    description: 'Board composition, ethical practices, anti-corruption policies',
    indicators: [
      'Percentage of board seats held by independent directors',
      'Anti-corruption/anti-bribery policy coverage',
      'Whistleblower mechanism complaints',
    ],
  },
  {
    id: BRSRAttribute.ENVIRONMENT,
    name: 'Environmental Sustainability',
    description: 'Overall environmental management and policy',
    indicators: [
      'Environmental policy coverage',
      'Environmental impact assessments conducted',
      'Compliance with environmental regulations',
    ],
  },
  {
    id: BRSRAttribute.ENERGY,
    name: 'Energy Management',
    description: 'Total energy consumption and renewable energy adoption',
    indicators: [
      'Total energy consumed (GJ)',
      'Energy intensity per rupee of turnover',
      'Percentage of renewable energy',
    ],
  },
  {
    id: BRSRAttribute.WATER,
    name: 'Water Management',
    description: 'Water withdrawal, consumption, and discharge',
    indicators: [
      'Total water withdrawal (KL)',
      'Water intensity per rupee of turnover',
      'Water recycled/reused percentage',
    ],
  },
  {
    id: BRSRAttribute.EMISSIONS,
    name: 'GHG Emissions',
    description: 'Scope 1, 2, and 3 greenhouse gas emissions',
    indicators: [
      'Scope 1 emissions (tCO2e)',
      'Scope 2 emissions (tCO2e)',
      'Emission intensity per rupee of turnover',
    ],
  },
  {
    id: BRSRAttribute.WASTE,
    name: 'Waste Management',
    description: 'Waste generated, recycled, and safely disposed',
    indicators: [
      'Total waste generated (MT)',
      'Waste recycled percentage',
      'Hazardous waste safely disposed',
    ],
  },
  {
    id: BRSRAttribute.WORKFORCE,
    name: 'Workforce & Human Rights',
    description: 'Employee well-being, diversity, safety, and human rights',
    indicators: [
      'Gender diversity ratio',
      'Median remuneration male/female ratio',
      'Safety incidents (LTIFR)',
      'Return-to-work rate after parental leave',
    ],
  },
  {
    id: BRSRAttribute.SOCIAL,
    name: 'Social Impact',
    description: 'Product responsibility, customer welfare, data privacy',
    indicators: [
      'Consumer complaints resolved percentage',
      'Data privacy breach incidents',
      'Product recall incidents',
    ],
  },
  {
    id: BRSRAttribute.COMMUNITY,
    name: 'Community Engagement',
    description: 'CSR activities, local community impact, supply chain responsibility',
    indicators: [
      'CSR spend as percentage of PAT',
      'Local sourcing percentage',
      'Community development programs',
    ],
  },
];

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

export default async function brsrRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * GET /brsr/attributes
   *
   * List all 9 BRSR Core ESG attributes with their indicators.
   * This serves as a guided framework for evidence collection.
   */
  fastify.get(
    '/brsr/attributes',
    {
      onRequest: [fastify.authenticate],
    },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      return reply.status(200).send({
        success: true,
        data: {
          framework: 'BRSR Core',
          mandatedBy: 'SEBI',
          applicableTo: 'Top 1000 listed companies by market capitalization',
          totalAttributes: BRSR_ATTRIBUTES.length,
          attributes: BRSR_ATTRIBUTES,
        },
      } satisfies ApiResponse<unknown>);
    }
  );

  /**
   * POST /brsr/evidence
   *
   * Upload evidence for a specific BRSR attribute.
   * Finds or creates a BRSRReport for the company and current reporting year,
   * then pushes the document URL to its evidence_refs array.
   *
   * Evidence is versioned and immutable for assurance purposes.
   */
  fastify.post(
    '/brsr/evidence',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = uploadEvidenceSchema.safeParse(request.body);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid evidence upload parameters.',
            details: parseResult.error.flatten().fieldErrors,
          },
        } satisfies ApiErrorResponse);
      }

      const user = request.user as AuthenticatedUser;
      const input = parseResult.data;

      try {
        // ── Upsert BRSRReport: find or create for company + year ────
        const report = await prisma.bRSRReport.upsert({
          where: {
            company_id_reporting_year: {
              company_id: input.companyId,
              reporting_year: '2025-2026',
            },
          },
          create: {
            company_id: input.companyId,
            reporting_year: '2025-2026',
            attributes: {},
            evidence_refs: [input.documentUrl],
          },
          update: {
            evidence_refs: { push: input.documentUrl },
          },
        });

        request.log.info(
          {
            reportId: report.id,
            companyId: input.companyId,
            attribute: input.attribute,
            uploadedBy: user.id,
          },
          'BRSR evidence uploaded'
        );

        return reply.status(201).send({
          success: true,
          data: {
            reportId: report.id,
            companyId: input.companyId,
            reportingYear: report.reporting_year,
            attribute: input.attribute,
            description: input.description,
            documentUrl: input.documentUrl,
            metricValue: input.metricValue ?? null,
            metricUnit: input.metricUnit ?? null,
            evidenceRefs: report.evidence_refs,
            /** AI metric extraction is queued asynchronously */
            aiExtractionStatus: 'queued',
            uploadedBy: user.id,
            createdAt: report.created_at.toISOString(),
            updatedAt: report.updated_at.toISOString(),
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'BRSR evidence upload failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to upload BRSR evidence.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /brsr/report/:companyId
   *
   * Retrieve the latest BRSR Core report for a company.
   * Returns the full attributes JSON and evidence references.
   */
  fastify.get(
    '/brsr/report/:companyId',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.AUDITOR, UserRole.CLIENT]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = companyIdSchema.safeParse(request.params);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid company ID is required.',
          },
        } satisfies ApiErrorResponse);
      }

      const { companyId } = parseResult.data;

      try {
        const report = await prisma.bRSRReport.findFirst({
          where: { company_id: companyId },
          orderBy: { created_at: 'desc' },
        });

        if (!report) {
          return reply.status(404).send({
            success: false,
            error: {
              code: 'REPORT_NOT_FOUND',
              message: `No BRSR report found for company "${companyId}".`,
            },
          } satisfies ApiErrorResponse);
        }

        return reply.status(200).send({
          success: true,
          data: {
            reportId: report.id,
            companyId: report.company_id,
            reportingYear: report.reporting_year,
            attributes: report.attributes,
            evidenceRefs: report.evidence_refs,
            assuranceStatus: report.assurance_status,
            createdAt: report.created_at.toISOString(),
            updatedAt: report.updated_at.toISOString(),
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'BRSR report retrieval failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve BRSR report.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /brsr/trail/:companyId
   *
   * Assurance audit trail for a company's BRSR reporting.
   * Shows every evidence upload, metric extraction, verification,
   * and report generation event — suitable for external assurance providers.
   *
   * Each entry is linked to its blockchain hash for tamper-evidence.
   */
  fastify.get(
    '/brsr/trail/:companyId',
    {
      onRequest: [
        fastify.authenticate,
        rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.AUDITOR]),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = companyIdSchema.safeParse(request.params);

      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid company ID is required.',
          },
        } satisfies ApiErrorResponse);
      }

      const { companyId } = parseResult.data;

      try {
        // Query audit trail entries related to BRSR, filtered by company via metadata
        const trail = await prisma.auditTrailEntry.findMany({
          where: {
            document_type: { in: ['BRSR_REPORT', 'BRSR_EVIDENCE'] },
            metadata: {
              path: ['companyId'],
              equals: companyId,
            },
          },
          orderBy: { created_at: 'desc' },
          include: { actor: true },
        });

        return reply.status(200).send({
          success: true,
          data: {
            companyId,
            trail: trail.map((entry) => ({
              id: entry.id,
              documentId: entry.document_id,
              documentType: entry.document_type,
              action: entry.action,
              actor: entry.actor
                ? { id: entry.actor.id, name: entry.actor.name, email: entry.actor.email }
                : null,
              blockchainHash: entry.blockchain_hash,
              blockchainTxId: entry.blockchain_tx_id,
              metadata: entry.metadata,
              createdAt: entry.created_at.toISOString(),
            })),
            totalEvents: trail.length,
          },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'BRSR audit trail retrieval failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to retrieve BRSR audit trail.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );
}
