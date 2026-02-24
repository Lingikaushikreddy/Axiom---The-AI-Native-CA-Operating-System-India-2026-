/**
 * Axiom Platform — Redis Client Configuration
 *
 * Provides a singleton Redis connection via ioredis.
 * Used for:
 *   - Session caching and token blacklisting
 *   - BullMQ job queue backend
 *   - Rate limiting state
 *   - Distributed locking for concurrent GST reconciliation jobs
 */

import Redis from 'ioredis';
import { env } from './env.js';

/** Primary Redis client — used for caching, sessions, and general key-value ops */
export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 3,
  retryStrategy(times: number) {
    // Exponential backoff capped at 10 seconds
    const delay = Math.min(times * 200, 10_000);
    return delay;
  },
  /** Reconnect automatically on connection loss */
  reconnectOnError(err: Error) {
    const targetErrors = ['READONLY', 'ECONNRESET', 'ETIMEDOUT'];
    return targetErrors.some((e) => err.message.includes(e));
  },
  /** Key prefix to namespace Axiom data when sharing a Redis instance */
  keyPrefix: 'axiom:',
  /** Enable read-only commands on replicas for horizontal scaling */
  enableReadyCheck: true,
  lazyConnect: false,
});

redis.on('connect', () => {
  console.log('[Axiom] Redis connected');
});

redis.on('error', (err: Error) => {
  console.error('[Axiom] Redis connection error:', err.message);
});

redis.on('close', () => {
  console.warn('[Axiom] Redis connection closed');
});

/**
 * Dedicated Redis connection for BullMQ subscribers.
 * BullMQ requires a separate connection for its blocking operations
 * to avoid interfering with the main client.
 */
export const redisSubscriber = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null, // BullMQ requirement — infinite retries
  keyPrefix: 'axiom:',
  lazyConnect: false,
});

/**
 * Gracefully disconnect both Redis clients.
 * Called during server shutdown to prevent connection leaks.
 */
export async function disconnectRedis(): Promise<void> {
  await Promise.allSettled([redis.quit(), redisSubscriber.quit()]);
}
