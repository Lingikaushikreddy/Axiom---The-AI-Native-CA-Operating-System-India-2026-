/**
 * Axiom Platform — JWT Authentication Middleware
 *
 * Verifies Bearer tokens on protected routes, extracts user context,
 * and decorates the Fastify request with the authenticated user object.
 *
 * Token flow:
 *   1. Client sends `Authorization: Bearer <accessToken>`
 *   2. Middleware verifies signature + expiry via @fastify/jwt
 *   3. Checks token is not blacklisted (logout / revocation)
 *   4. Decorates `request.user` with typed AuthenticatedUser
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { redis } from '../config/redis.js';
import type { AuthenticatedUser, JWTPayload } from '../types/index.js';

/**
 * Token blacklist key prefix.
 * When a user logs out, their token JTI is stored here
 * until the token's natural expiry time.
 */
const BLACKLIST_PREFIX = 'token:blacklist:';

/**
 * Check whether a token has been revoked (user logged out).
 */
async function isTokenBlacklisted(tokenId: string): Promise<boolean> {
  const result = await redis.get(`${BLACKLIST_PREFIX}${tokenId}`);
  return result !== null;
}

/**
 * Blacklist a token (on logout). TTL matches the token's remaining lifetime
 * so the blacklist entry auto-expires when the token would have anyway.
 */
export async function blacklistToken(
  tokenId: string,
  expiresInSeconds: number
): Promise<void> {
  await redis.setex(
    `${BLACKLIST_PREFIX}${tokenId}`,
    expiresInSeconds,
    'revoked'
  );
}

/**
 * Register the authentication decorator and hook on the Fastify instance.
 * After registration, any route can use `{ onRequest: [fastify.authenticate] }`.
 */
export async function registerAuthMiddleware(
  fastify: FastifyInstance
): Promise<void> {
  /**
   * Decorate the request object with `user` so TypeScript knows it exists.
   * The actual value is set in the authenticate hook below.
   * Skip if @fastify/jwt already decorated it.
   */
  if (!fastify.hasRequestDecorator('user')) {
    fastify.decorateRequest('user', null);
  }

  /**
   * Named authenticate function — attach to route-level `onRequest` hooks.
   */
  fastify.decorate(
    'authenticate',
    async function (request: FastifyRequest, reply: FastifyReply) {
      try {
        // @fastify/jwt verifies signature, expiry, and decodes the payload
        const decoded = await request.jwtVerify<JWTPayload>();

        // Check if the token has been explicitly revoked
        const jti = (decoded as JWTPayload & { jti?: string }).jti;
        if (jti && (await isTokenBlacklisted(jti))) {
          return reply.status(401).send({
            success: false,
            error: {
              code: 'TOKEN_REVOKED',
              message: 'Token has been revoked. Please log in again.',
            },
          });
        }

        // Decorate request with typed user context
        const user: AuthenticatedUser = {
          id: decoded.sub,
          email: decoded.email,
          role: decoded.role,
          firmId: decoded.firmId,
        };

        (request as FastifyRequest & { user: AuthenticatedUser }).user = user;
      } catch (err) {
        return reply.status(401).send({
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Invalid or expired authentication token.',
          },
        });
      }
    }
  );
}

/**
 * Fastify type augmentation so `request.user` is recognized by TypeScript.
 */
declare module 'fastify' {
  interface FastifyRequest {
    user: AuthenticatedUser | null;
  }
  interface FastifyInstance {
    authenticate: (
      request: FastifyRequest,
      reply: FastifyReply
    ) => Promise<void>;
  }
}
