/**
 * Axiom Platform — Prisma Client Singleton
 *
 * Ensures a single PrismaClient instance is reused across the application.
 * In development, the instance is stored on `globalThis` to survive
 * hot-reloads without exhausting database connections.
 */

import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      env.NODE_ENV === 'development'
        ? ['query', 'warn', 'error']
        : ['warn', 'error'],
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
