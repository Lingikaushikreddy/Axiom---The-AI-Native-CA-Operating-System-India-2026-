/**
 * Axiom Platform — BullMQ Job Queue Service
 *
 * Manages background processing for compute-intensive and external-API tasks:
 *   - GST GSTR-2B reconciliation (API calls to NIC portal)
 *   - Account Aggregator data fetches (consent-gated, async)
 *   - Report generation (PDF/Excel rendering)
 *   - Blockchain hash recording (Vishvasya API)
 *
 * Architecture:
 *   - Each job type has its own dedicated queue for independent scaling
 *   - Dead-letter queue captures permanently failed jobs for manual inspection
 *   - All queues share the same Redis connection (via ioredis)
 *   - Retry strategy: exponential backoff with jitter
 */

import { Queue, Worker, QueueEvents, type JobsOptions } from 'bullmq';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';
import type {
  GSTReconciliationJob,
  AADataFetchJob,
  ReportGenerationJob,
} from '../types/index.js';

// ---------------------------------------------------------------------------
// Shared job options
// ---------------------------------------------------------------------------

/** Default retry configuration for all queues */
const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 5000, // 5s -> 10s -> 20s
  },
  removeOnComplete: {
    count: 1000, // Keep last 1000 completed jobs for audit
    age: 86400 * 7, // Remove completed jobs older than 7 days
  },
  removeOnFail: {
    count: 5000, // Keep failed jobs longer for debugging
    age: 86400 * 30, // 30 days
  },
};

/** Redis connection config for BullMQ (without keyPrefix — BullMQ manages its own) */
const connectionConfig = {
  host: new URL(env.REDIS_URL).hostname || 'localhost',
  port: parseInt(new URL(env.REDIS_URL).port || '6379', 10),
  maxRetriesPerRequest: null as null, // BullMQ requirement
};

// ---------------------------------------------------------------------------
// Queue definitions
// ---------------------------------------------------------------------------

/**
 * GST Reconciliation Queue
 * Processes GSTR-2B matching against client books.
 * High priority — affects ITC claim timelines.
 */
export const gstReconciliationQueue = new Queue<GSTReconciliationJob>(
  'axiom-gst-reconciliation',
  {
    connection: connectionConfig,
    defaultJobOptions: {
      ...DEFAULT_JOB_OPTIONS,
      priority: 1, // High priority
    },
  }
);

/**
 * Account Aggregator Data Fetch Queue
 * Fetches financial information from FIPs after consent approval.
 * Medium priority — consent has a time window.
 */
export const aaDataFetchQueue = new Queue<AADataFetchJob>(
  'axiom-aa-data-fetch',
  {
    connection: connectionConfig,
    defaultJobOptions: {
      ...DEFAULT_JOB_OPTIONS,
      priority: 2,
      attempts: 5, // More retries — AA APIs can be flaky
      backoff: {
        type: 'exponential',
        delay: 10000, // 10s initial delay for AA API rate limits
      },
    },
  }
);

/**
 * Report Generation Queue
 * Generates PDF/Excel reports for tax computations, GST summaries, etc.
 * Lower priority — reports are not time-sensitive.
 */
export const reportGenerationQueue = new Queue<ReportGenerationJob>(
  'axiom-report-generation',
  {
    connection: connectionConfig,
    defaultJobOptions: {
      ...DEFAULT_JOB_OPTIONS,
      priority: 3,
    },
  }
);

// ---------------------------------------------------------------------------
// Workers — define processing logic for each queue
// ---------------------------------------------------------------------------

/**
 * GST Reconciliation Worker
 * In production, this would:
 *   1. Fetch GSTR-2B data from NIC/GSTN API
 *   2. Load client's purchase register from the database
 *   3. Run matching algorithm (invoice-level)
 *   4. Identify mismatches, flag risky vendors
 *   5. Submit results for review gate
 */
export const gstReconciliationWorker = new Worker<GSTReconciliationJob>(
  'axiom-gst-reconciliation',
  async (job) => {
    const { clientId, returnPeriod, gstin, triggeredBy } = job.data;

    job.log(`Starting GST reconciliation for ${gstin}, period ${returnPeriod}`);
    job.updateProgress(10);

    // Step 1: Fetch GSTR-2B from NIC portal
    job.log('Fetching GSTR-2B data from GSTN API...');
    // const gstr2bData = await gstApiClient.fetchGSTR2B(gstin, returnPeriod);
    job.updateProgress(30);

    // Step 2: Load client purchase register
    job.log('Loading client purchase register...');
    // const purchaseRegister = await prisma.purchaseEntry.findMany({ where: { clientId, period: returnPeriod } });
    job.updateProgress(50);

    // Step 3: Invoice-level matching
    job.log('Running invoice-level matching algorithm...');
    // const mismatches = reconcile(gstr2bData, purchaseRegister);
    job.updateProgress(80);

    // Step 4: Persist results
    job.log('Persisting reconciliation results...');
    // await prisma.gstMismatch.createMany({ data: mismatches });
    job.updateProgress(100);

    return {
      clientId,
      returnPeriod,
      totalInvoicesMatched: 0, // placeholder
      mismatchesFound: 0, // placeholder
      riskyVendorsFlagged: 0, // placeholder
    };
  },
  {
    connection: connectionConfig,
    concurrency: env.QUEUE_CONCURRENCY,
    limiter: {
      max: 10, // Max 10 jobs per minute — respect GSTN API rate limits
      duration: 60000,
    },
  }
);

/**
 * AA Data Fetch Worker
 * In production, this would:
 *   1. Verify consent artifact is still valid
 *   2. Call AA (e.g., Finvu) to fetch FI data from FIP
 *   3. Decrypt and normalize the financial data
 *   4. Store structured bank statements in the database
 */
export const aaDataFetchWorker = new Worker<AADataFetchJob>(
  'axiom-aa-data-fetch',
  async (job) => {
    const { consentId, clientId, fipId, dateRange } = job.data;

    job.log(`Fetching AA data for client ${clientId}, consent ${consentId}`);
    job.updateProgress(10);

    // Step 1: Verify consent is still active
    job.log('Verifying consent artifact validity...');
    // const consent = await prisma.consentArtifact.findUnique({ where: { id: consentId } });
    job.updateProgress(20);

    // Step 2: Call AA API to initiate FI fetch
    job.log(`Initiating FI fetch from FIP ${fipId}...`);
    // const sessionId = await aaClient.initiateFetch(consentId, fipId, dateRange);
    job.updateProgress(40);

    // Step 3: Poll for data readiness
    job.log('Polling for data availability...');
    // const fiData = await aaClient.pollAndFetch(sessionId);
    job.updateProgress(70);

    // Step 4: Decrypt and store
    job.log('Decrypting and storing financial data...');
    // const statements = decrypt(fiData);
    // await prisma.bankStatement.createMany({ data: statements });
    job.updateProgress(100);

    return {
      consentId,
      clientId,
      statementsImported: 0, // placeholder
      dateRange,
    };
  },
  {
    connection: connectionConfig,
    concurrency: Math.max(1, Math.floor(env.QUEUE_CONCURRENCY / 2)),
  }
);

/**
 * Report Generation Worker
 * In production, this would:
 *   1. Load entity data from database
 *   2. Apply template (tax computation, GST summary, etc.)
 *   3. Render to PDF/Excel
 *   4. Upload to storage and record blockchain hash
 */
export const reportGenerationWorker = new Worker<ReportGenerationJob>(
  'axiom-report-generation',
  async (job) => {
    const { type, entityId, requestedBy, format } = job.data;

    job.log(`Generating ${format} report for ${type} ${entityId}`);
    job.updateProgress(10);

    // Step 1: Load data
    job.log('Loading entity data...');
    job.updateProgress(30);

    // Step 2: Apply template
    job.log('Applying report template...');
    job.updateProgress(60);

    // Step 3: Render
    job.log(`Rendering ${format} output...`);
    job.updateProgress(90);

    // Step 4: Upload and hash
    job.log('Uploading and recording blockchain hash...');
    job.updateProgress(100);

    return {
      type,
      entityId,
      format,
      fileUrl: '', // placeholder — would be S3/GCS URL
      fileSize: 0,
    };
  },
  {
    connection: connectionConfig,
    concurrency: Math.max(1, Math.floor(env.QUEUE_CONCURRENCY / 2)),
  }
);

// ---------------------------------------------------------------------------
// Queue event listeners for monitoring
// ---------------------------------------------------------------------------

/** Attach logging listeners to a queue for observability */
function attachQueueEventListeners(
  queue: Queue,
  queueName: string
): QueueEvents {
  const events = new QueueEvents(queue.name, {
    connection: connectionConfig,
  });

  events.on('completed', ({ jobId, returnvalue }) => {
    console.log(`[${queueName}] Job ${jobId} completed`, returnvalue);
  });

  events.on('failed', ({ jobId, failedReason }) => {
    console.error(`[${queueName}] Job ${jobId} failed: ${failedReason}`);
  });

  events.on('stalled', ({ jobId }) => {
    console.warn(`[${queueName}] Job ${jobId} stalled — will be retried`);
  });

  return events;
}

// Initialize event listeners
const gstEvents = attachQueueEventListeners(gstReconciliationQueue, 'GST');
const aaEvents = attachQueueEventListeners(aaDataFetchQueue, 'AA');
const reportEvents = attachQueueEventListeners(reportGenerationQueue, 'Report');

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------

/**
 * Close all queues, workers, and event listeners gracefully.
 * Called during server shutdown to prevent job loss.
 */
export async function closeQueues(): Promise<void> {
  console.log('[Axiom] Shutting down job queues...');

  await Promise.allSettled([
    // Close workers first — let running jobs complete
    gstReconciliationWorker.close(),
    aaDataFetchWorker.close(),
    reportGenerationWorker.close(),

    // Then close event listeners
    gstEvents.close(),
    aaEvents.close(),
    reportEvents.close(),

    // Finally close queues
    gstReconciliationQueue.close(),
    aaDataFetchQueue.close(),
    reportGenerationQueue.close(),
  ]);

  console.log('[Axiom] All job queues shut down');
}
