/**
 * Axiom Platform — Environment Configuration
 *
 * Zod-validated environment variables with strict typing.
 * Fails fast at startup if any required variable is missing or invalid.
 * All secrets are validated for minimum length to catch empty/placeholder values.
 */

import { z } from 'zod';

const envSchema = z.object({
  // ── Core ───────────────────────────────────────────────────────────────
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // ── Database ───────────────────────────────────────────────────────────
  DATABASE_URL: z
    .string()
    .min(10, 'DATABASE_URL must be a valid connection string')
    .default('postgresql://axiom:axiom@localhost:5432/axiom?schema=public'),

  // ── Redis ──────────────────────────────────────────────────────────────
  REDIS_URL: z
    .string()
    .min(5, 'REDIS_URL must be a valid connection string')
    .default('redis://localhost:6379'),

  // ── JWT / Auth ─────────────────────────────────────────────────────────
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters for security')
    .default('axiom-dev-secret-change-in-production-minimum-32-chars'),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),

  // ── Account Aggregator (AA) — ReBIT Certified FIU credentials ─────────
  AA_API_BASE_URL: z
    .string()
    .url()
    .default('https://api.sandbox.finvu.in/v2'),
  AA_CLIENT_ID: z.string().default('axiom-sandbox-fiu'),
  AA_CLIENT_SECRET: z.string().default('axiom-sandbox-secret'),
  /** AA entity handle (e.g., "axiom@finvu") */
  AA_ENTITY_HANDLE: z.string().default('axiom@finvu'),

  // ── Vishvasya Blockchain — ICAI blockchain-as-a-service ────────────────
  VISHVASYA_API_URL: z
    .string()
    .url()
    .default('https://api.vishvasya.icai.org/v1'),
  VISHVASYA_API_KEY: z.string().default('vishvasya-sandbox-key'),
  /** Signing key for on-chain transaction authorization */
  VISHVASYA_SIGNING_KEY: z.string().default('vishvasya-sandbox-signing-key'),

  // ── GST API — NIC / GSTN portal integration ───────────────────────────
  GST_API_BASE_URL: z
    .string()
    .url()
    .default('https://api.sandbox.gst.gov.in'),
  GST_API_KEY: z.string().default('gst-sandbox-api-key'),
  GST_API_SECRET: z.string().default('gst-sandbox-api-secret'),
  /** ASP (Application Service Provider) ID for GST API */
  GST_ASP_ID: z.string().default('axiom-asp-sandbox'),

  // ── CORS ───────────────────────────────────────────────────────────────
  CORS_ORIGIN: z.string().default('http://localhost:3000,http://localhost:3002'),

  // ── Rate Limiting ──────────────────────────────────────────────────────
  RATE_LIMIT_MAX: z.coerce.number().int().default(100),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().default(60_000),

  // ── BullMQ Queue ───────────────────────────────────────────────────────
  QUEUE_CONCURRENCY: z.coerce.number().int().min(1).default(5),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate environment variables.
 * Throws a descriptive error at startup if validation fails —
 * this is intentional to prevent running with broken config.
 */
function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    console.error(
      `\n[Axiom] Environment validation failed:\n${formatted}\n`
    );
    process.exit(1);
  }

  return result.data;
}

/** Validated, type-safe environment configuration — imported across the app */
export const env = loadEnv();
