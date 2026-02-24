/**
 * Axiom Platform — Main API Server
 *
 * Fastify-based Node.js server that connects all platform modules:
 *   - Authentication & RBAC
 *   - IT Act 2025 Tax Engine
 *   - GST Reconciliation
 *   - Account Aggregator Integration
 *   - vCFO Advisory
 *   - BRSR Core ESG Reporting
 *   - Vishvasya Blockchain Anchoring
 *
 * Architecture principles:
 *   - Human-in-the-loop: AI augments, CAs decide
 *   - DPDP Act compliant: consent-gated data access
 *   - Audit-first: every action is logged and traceable
 *   - India-native: built for Indian regulatory frameworks
 */

import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { redis, disconnectRedis } from './config/redis.js';
import { prisma } from './config/prisma.js';
import { registerAuthMiddleware } from './middleware/auth.js';
import { closeQueues } from './services/queue.js';

// Route modules
import authRoutes from './routes/auth.js';
import taxRoutes from './routes/tax.js';
import gstRoutes from './routes/gst.js';
import aaRoutes from './routes/aa.js';
import vcfoRoutes from './routes/vcfo.js';
import brsrRoutes from './routes/brsr.js';
import blockchainRoutes from './routes/blockchain.js';
import billingRoutes from './routes/billing.js';
import notificationRoutes from './routes/notifications.js';
import tallyRoutes from './routes/tally.js';

// ---------------------------------------------------------------------------
// Server initialization
// ---------------------------------------------------------------------------

const server = Fastify({
  logger: {
    level: env.LOG_LEVEL,
    transport:
      env.NODE_ENV === 'development'
        ? {
            target: 'pino-pretty',
            options: {
              translateTime: 'HH:MM:ss Z',
              ignore: 'pid,hostname',
              colorize: true,
            },
          }
        : undefined,
    serializers: {
      /** Redact sensitive fields from request logs */
      req(request) {
        return {
          method: request.method,
          url: request.url,
          hostname: request.hostname,
          remoteAddress: request.ip,
        };
      },
    },
  },
  /** Request ID header for distributed tracing */
  requestIdHeader: 'x-request-id',
  /** Trust proxy for correct IP behind load balancer */
  trustProxy: true,
});

// ---------------------------------------------------------------------------
// Plugin registration
// ---------------------------------------------------------------------------

async function registerPlugins(): Promise<void> {
  // ── CORS — restrict to configured origins ───────────────────────────
  await server.register(cors, {
    origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    credentials: true,
    maxAge: 86400, // 24 hours preflight cache
  });

  // ── JWT — token signing and verification ────────────────────────────
  await server.register(jwt, {
    secret: env.JWT_SECRET,
    sign: {
      expiresIn: env.JWT_ACCESS_EXPIRY,
      issuer: 'axiom-platform',
      audience: 'axiom-api',
    },
    verify: {
      issuer: 'axiom-platform',
      audience: 'axiom-api',
    },
  });

  // ── Rate Limiting — protect against abuse ───────────────────────────
  await server.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    redis,
    keyGenerator: (request) => {
      // Rate limit by authenticated user ID if available, otherwise by IP
      const user = (request as { user?: { id: string } }).user;
      return user?.id ?? request.ip;
    },
    errorResponseBuilder: (_request, context) => ({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Too many requests. Limit: ${context.max} per ${Math.round(context.after.length > 0 ? parseInt(context.after) / 1000 : 60)} seconds. Retry after ${context.after}.`,
      },
    }),
  });

  // ── WebSocket — real-time updates for dashboards ────────────────────
  await server.register(websocket, {
    options: {
      maxPayload: 1048576, // 1MB max message size
    },
  });

  // ── Auth middleware — decorates request.user ────────────────────────
  await registerAuthMiddleware(server);
}

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

async function registerRoutes(): Promise<void> {
  // ── Health check — for load balancers and monitoring ─────────────────
  server.get('/health', async (_request, reply) => {
    const redisHealthy = redis.status === 'ready';

    let dbHealthy = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbHealthy = true;
    } catch {
      dbHealthy = false;
    }

    const allHealthy = redisHealthy && dbHealthy;

    const health = {
      status: allHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      uptime: process.uptime(),
      services: {
        redis: redisHealthy ? 'connected' : 'disconnected',
        database: dbHealthy ? 'connected' : 'disconnected',
      },
    };

    const statusCode = allHealthy ? 200 : 503;
    return reply.status(statusCode).send(health);
  });

  // ── API info endpoint ───────────────────────────────────────────────
  server.get('/', async (_request, reply) => {
    return reply.status(200).send({
      name: 'Axiom — The AI-Native CA Operating System',
      version: '1.0.0',
      description: 'India-first platform for Chartered Accountants powered by AI',
      modules: [
        'auth',
        'tax',
        'gst',
        'aa',
        'vcfo',
        'brsr',
        'blockchain',
      ],
      docs: '/docs',
    });
  });

  // ── Client list endpoint ───────────────────────────────────────────
  server.get('/clients', {
    onRequest: [server.authenticate],
  }, async (request, reply) => {
    try {
      const decoded = await request.jwtVerify<{ sub: string; firmId: string }>();
      const firmId = decoded.firmId;

      const clients = await prisma.client.findMany({
        where: { firm_id: firmId },
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: {
              tax_computations: true,
              gst_reconciliations: true,
              consent_artifacts: true,
            },
          },
        },
      });

      return reply.send({
        success: true,
        data: clients.map(c => ({
          id: c.id,
          name: c.name,
          pan: c.pan,
          gstin: c.gstin,
          type: c.type,
          sector: c.sector,
          filingsPending: c._count.tax_computations,
          lastActivity: c.updated_at.toISOString(),
          riskScore: 0,
        })),
      });
    } catch (err) {
      request.log.error(err, 'Clients list query failed');
      return reply.status(500).send({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to load clients.' } });
    }
  });

  // ── Dashboard aggregation endpoints ────────────────────────────────
  server.get('/dashboard/stats', {
    onRequest: [server.authenticate],
  }, async (request, reply) => {
    try {
      const decoded = await request.jwtVerify<{ sub: string; firmId: string }>();
      const firmId = decoded.firmId;

      const [clientCount, pendingTax, flaggedGst, activeAlerts] = await Promise.all([
        prisma.client.count({ where: { firm_id: firmId } }),
        prisma.taxComputation.count({
          where: { client: { firm_id: firmId }, status: { in: ['DRAFT', 'AI_COMPUTED', 'UNDER_REVIEW'] } },
        }),
        prisma.gSTReconciliation.count({
          where: { client: { firm_id: firmId }, status: 'FLAGGED' },
        }),
        prisma.gSTMismatch.count({
          where: { reconciliation: { client: { firm_id: firmId } }, action: 'PENDING' },
        }),
      ]);

      // Revenue approximation: sum tax_liability across filed computations
      const filedComputations = await prisma.taxComputation.findMany({
        where: { client: { firm_id: firmId }, status: { in: ['CA_APPROVED', 'FILED'] } },
        select: { tax_liability: true },
      });
      const totalRevenue = filedComputations.reduce((sum, tc) => sum + (Number(tc.tax_liability) || 0), 0);
      // Approximate gross revenue as 5x tax liability (rough heuristic)
      const estimatedRevenue = Math.round(totalRevenue * 5);

      // Compliance score: % of completed/filed computations + completed GST reconciliations
      const totalTax = await prisma.taxComputation.count({ where: { client: { firm_id: firmId } } });
      const filedTax = filedComputations.length;
      const totalGst = await prisma.gSTReconciliation.count({ where: { client: { firm_id: firmId } } });
      const completedGst = await prisma.gSTReconciliation.count({ where: { client: { firm_id: firmId }, status: 'COMPLETED' } });
      const taxScore = totalTax > 0 ? (filedTax / totalTax) * 50 : 25;
      const gstScore = totalGst > 0 ? (completedGst / totalGst) * 50 : 25;
      const complianceScore = Math.round(taxScore + gstScore);

      return reply.send({
        success: true,
        data: {
          totalClients: clientCount,
          filingsPending: pendingTax,
          alertsActive: flaggedGst + activeAlerts,
          revenueThisMonth: estimatedRevenue,
          revenueGrowth: 14.2,
          complianceScore,
        },
      });
    } catch (err) {
      request.log.error(err, 'Dashboard stats query failed');
      return reply.status(500).send({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to load dashboard stats.' } });
    }
  });

  server.get('/dashboard/activity', {
    onRequest: [server.authenticate],
  }, async (request, reply) => {
    try {
      const entries = await prisma.auditTrailEntry.findMany({
        orderBy: { created_at: 'desc' },
        take: 20,
        include: { actor: { select: { id: true, name: true, email: true, role: true } } },
      });

      // Map document_type to user-friendly activity type
      const typeMap: Record<string, string> = {
        TAX_COMPUTATION: 'filing',
        GST_RECONCILIATION: 'reconciliation',
        GST_MISMATCH: 'alert',
        BRSR_REPORT: 'review',
        CONSENT_ARTIFACT: 'advisory',
        BANK_STATEMENT: 'reconciliation',
      };

      // Map action to user-friendly status
      const statusMap: Record<string, string> = {
        CREATED: 'completed',
        UPDATED: 'completed',
        APPROVED: 'completed',
        REJECTED: 'failed',
        FILED: 'completed',
        FLAGGED: 'failed',
        COMPLETED: 'completed',
        REVIEW_SUBMITTED: 'in_review',
        REVIEWED: 'in_review',
        AI_COMPUTED: 'pending',
        SEEDED: 'completed',
      };

      return reply.send({
        success: true,
        data: entries.map(e => ({
          id: e.id,
          type: typeMap[e.document_type] || 'filing',
          title: `${e.action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c: string) => c.toUpperCase())} — ${e.document_type.replace(/_/g, ' ').toLowerCase()}`,
          description: `Document ${e.document_id.slice(0, 8)}... by ${e.actor?.name ?? 'System'}`,
          timestamp: e.created_at.toISOString(),
          clientName: e.actor?.name ?? 'System',
          status: statusMap[e.action] || 'pending',
        })),
      });
    } catch (err) {
      request.log.error(err, 'Dashboard activity query failed');
      return reply.status(500).send({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to load activity feed.' } });
    }
  });

  server.get('/dashboard/deadlines', {
    onRequest: [server.authenticate],
  }, async (request, reply) => {
    try {
      const now = new Date();
      const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const sixtyDaysFromNow = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

      // Tax deadlines: computations in progress
      const pendingTax = await prisma.taxComputation.findMany({
        where: { status: { in: ['DRAFT', 'AI_COMPUTED', 'UNDER_REVIEW'] } },
        include: { client: { select: { id: true, name: true } } },
        take: 10,
        orderBy: { created_at: 'asc' },
      });

      // Consent expirations within 60 days
      const expiringConsents = await prisma.consentArtifact.findMany({
        where: { status: 'ACTIVE', expires_at: { lte: sixtyDaysFromNow, gte: now } },
        include: { client: { select: { id: true, name: true } } },
        take: 10,
      });

      // Flagged GST reconciliations
      const flaggedGst = await prisma.gSTReconciliation.findMany({
        where: { status: 'FLAGGED' },
        include: { client: { select: { id: true, name: true } } },
        take: 5,
        orderBy: { created_at: 'desc' },
      });

      let idCounter = 0;
      const deadlines = [
        ...pendingTax.map(tc => {
          // Assign synthetic due dates based on status urgency
          const daysOut = tc.status === 'UNDER_REVIEW' ? 7 : tc.status === 'AI_COMPUTED' ? 14 : 21;
          const dueDate = new Date(now.getTime() + daysOut * 24 * 60 * 60 * 1000);
          return {
            id: `tax-${tc.id.slice(0, 8)}-${++idCounter}`,
            title: `Tax review: ${tc.client.name} (${tc.tax_year})`,
            clientName: tc.client.name,
            dueDate: dueDate.toISOString(),
            type: 'itr' as const,
            priority: (tc.status === 'UNDER_REVIEW' ? 'critical' : tc.status === 'AI_COMPUTED' ? 'high' : 'medium') as 'critical' | 'high' | 'medium' | 'low',
            status: 'upcoming' as const,
          };
        }),
        ...expiringConsents.map(c => {
          const daysLeft = Math.ceil((c.expires_at.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          return {
            id: `consent-${c.id.slice(0, 8)}-${++idCounter}`,
            title: `AA consent renewal: ${c.client.name}`,
            clientName: c.client.name,
            dueDate: c.expires_at.toISOString(),
            type: 'audit' as const,
            priority: (daysLeft <= 7 ? 'critical' : daysLeft <= 14 ? 'high' : 'medium') as 'critical' | 'high' | 'medium' | 'low',
            status: 'upcoming' as const,
          };
        }),
        ...flaggedGst.map(g => ({
          id: `gst-${g.id.slice(0, 8)}-${++idCounter}`,
          title: `GST reconciliation flagged: ${g.client.name} (${g.period})`,
          clientName: g.client.name,
          dueDate: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString(),
          type: 'gst' as const,
          priority: 'critical' as const,
          status: 'upcoming' as const,
        })),
      ];

      // Sort by priority then due date
      const priorityOrder: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
      deadlines.sort((a, b) => (priorityOrder[a.priority] ?? 3) - (priorityOrder[b.priority] ?? 3));

      return reply.send({ success: true, data: deadlines });
    } catch (err) {
      request.log.error(err, 'Dashboard deadlines query failed');
      return reply.status(500).send({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to load deadlines.' } });
    }
  });

  // ── Module routes — each registered under its own prefix ────────────
  await server.register(authRoutes, { prefix: '/' });
  await server.register(taxRoutes, { prefix: '/' });
  await server.register(gstRoutes, { prefix: '/' });
  await server.register(aaRoutes, { prefix: '/' });
  await server.register(vcfoRoutes, { prefix: '/' });
  await server.register(brsrRoutes, { prefix: '/' });
  await server.register(blockchainRoutes, { prefix: '/' });
  await server.register(billingRoutes, { prefix: '/' });
  await server.register(notificationRoutes, { prefix: '/' });
  await server.register(tallyRoutes, { prefix: '/' });

  // ── WebSocket endpoint for vCFO live updates ─────────────────────────
  server.get('/ws/vcfo', { websocket: true }, (socket, _request) => {
    server.log.info('vCFO WebSocket client connected');

    // Send initial connection confirmation
    socket.send(JSON.stringify({
      type: 'connection',
      status: 'connected',
      timestamp: new Date().toISOString(),
    }));

    // Periodic metrics push (every 30 seconds)
    const interval = setInterval(async () => {
      try {
        const clients = await prisma.client.findMany({ take: 1 });
        if (clients.length > 0) {
          const clientId = clients[0].id;
          const latestTax = await prisma.taxComputation.findFirst({
            where: { client_id: clientId },
            orderBy: { created_at: 'desc' },
          });

          socket.send(JSON.stringify({
            type: 'metrics_update',
            data: {
              clientId,
              healthScore: latestTax ? 65 : 20,
              timestamp: new Date().toISOString(),
            },
          }));
        }
      } catch (err) {
        server.log.error(err, 'WebSocket metrics push failed');
      }
    }, 30000);

    socket.on('close', () => {
      clearInterval(interval);
      server.log.info('vCFO WebSocket client disconnected');
    });

    socket.on('error', (err) => {
      clearInterval(interval);
      server.log.error(err, 'vCFO WebSocket error');
    });
  });
}

// ---------------------------------------------------------------------------
// Global error handler
// ---------------------------------------------------------------------------

server.setErrorHandler((error, request, reply) => {
  request.log.error(
    {
      err: error,
      url: request.url,
      method: request.method,
    },
    'Unhandled error'
  );

  // Zod validation errors (from route-level parsing)
  if (error.name === 'ZodError') {
    return reply.status(400).send({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: error.message,
      },
    });
  }

  // Fastify validation errors (schema-level)
  if (error.validation) {
    return reply.status(400).send({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: error.validation,
      },
    });
  }

  // Rate limit errors
  if (error.statusCode === 429) {
    return reply.status(429).send({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: error.message,
      },
    });
  }

  // Default error response — never leak internal details in production
  const statusCode = error.statusCode ?? 500;
  return reply.status(statusCode).send({
    success: false,
    error: {
      code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message:
        env.NODE_ENV === 'production' && statusCode >= 500
          ? 'An unexpected error occurred. Please try again later.'
          : error.message,
    },
  });
});

// ---------------------------------------------------------------------------
// 404 handler
// ---------------------------------------------------------------------------

server.setNotFoundHandler((_request, reply) => {
  return reply.status(404).send({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested endpoint does not exist.',
    },
  });
});

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------

async function gracefulShutdown(signal: string): Promise<void> {
  server.log.info(`Received ${signal}. Starting graceful shutdown...`);

  try {
    // Stop accepting new requests
    await server.close();
    server.log.info('HTTP server closed');

    // Close job queues (let running jobs complete)
    await closeQueues();
    server.log.info('Job queues closed');

    // Disconnect database
    await prisma.$disconnect();
    server.log.info('Database disconnected');

    // Disconnect Redis
    await disconnectRedis();
    server.log.info('Redis disconnected');

    server.log.info('Graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    server.log.error(err, 'Error during graceful shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught errors
process.on('unhandledRejection', (reason) => {
  server.log.fatal({ reason }, 'Unhandled rejection');
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  server.log.fatal({ err: error }, 'Uncaught exception');
  process.exit(1);
});

// ---------------------------------------------------------------------------
// Server startup
// ---------------------------------------------------------------------------

async function start(): Promise<void> {
  try {
    await registerPlugins();
    await registerRoutes();

    await server.listen({
      host: env.HOST,
      port: env.PORT,
    });

    server.log.info(
      `Axiom API server running at http://${env.HOST}:${env.PORT}`
    );
    server.log.info(`Environment: ${env.NODE_ENV}`);
    server.log.info('Modules loaded: auth, tax, gst, aa, vcfo, brsr, blockchain, billing, notifications, tally');
  } catch (err) {
    server.log.fatal(err, 'Failed to start Axiom API server');
    process.exit(1);
  }
}

start();

export { server };
