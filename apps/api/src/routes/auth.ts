/**
 * Axiom Platform — Authentication Routes
 *
 * Handles user authentication for the CA firm platform.
 * Supports email/password login with JWT token pairs.
 *
 * Security measures:
 *   - bcrypt password hashing with cost factor 12
 *   - JWT access tokens (15min) + refresh tokens (7d)
 *   - Token blacklisting on logout
 *   - Rate limiting on login endpoint (5 attempts/minute)
 *   - Role claims embedded in JWT for downstream RBAC
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { blacklistToken } from '../middleware/auth.js';
import type { ApiResponse, ApiErrorResponse, JWTPayload } from '../types/index.js';

// ---------------------------------------------------------------------------
// Zod schemas for request validation
// ---------------------------------------------------------------------------

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

export default async function authRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * POST /auth/login
   *
   * Authenticate with email/password.
   * Returns: access token + refresh token pair
   */
  fastify.post('/auth/login', async (request: FastifyRequest, reply: FastifyReply) => {
    const parseResult = loginSchema.safeParse(request.body);

    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid login credentials format.',
          details: parseResult.error.flatten().fieldErrors,
        },
      } satisfies ApiErrorResponse);
    }

    const { email, password } = parseResult.data;

    try {
      // ── Step 1: Find user by email ──────────────────────────────────
      const user = await prisma.user.findUnique({
        where: { email },
        include: { firm: true },
      });

      if (!user) {
        return reply.status(401).send({
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password.',
          },
        } satisfies ApiErrorResponse);
      }

      // ── Step 2: Verify password ─────────────────────────────────────
      const isValid = await bcrypt.compare(password, user.password_hash);
      if (!isValid) {
        return reply.status(401).send({
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password.',
          },
        } satisfies ApiErrorResponse);
      }

      // ── Step 3: Generate token pair ─────────────────────────────────
      const tokenId = `jti_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

      const accessToken = fastify.jwt.sign(
        {
          sub: user.id,
          email: user.email,
          role: user.role,
          firmId: user.firm_id,
          jti: tokenId,
        },
        { expiresIn: '15m' }
      );

      const refreshToken = fastify.jwt.sign(
        {
          sub: user.id,
          email: user.email,
          role: user.role,
          firmId: user.firm_id,
          type: 'refresh',
          jti: `ref_${tokenId}`,
        },
        { expiresIn: '7d' }
      );

      request.log.info({ userId: user.id, role: user.role }, 'User authenticated');

      return reply.status(200).send({
        success: true,
        data: {
          accessToken,
          refreshToken,
          expiresIn: 900, // 15 minutes in seconds
          tokenType: 'Bearer',
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            firmId: user.firm_id,
          },
        },
      } satisfies ApiResponse<unknown>);
    } catch (err) {
      request.log.error(err, 'Login failed');
      return reply.status(500).send({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred during authentication.',
        },
      } satisfies ApiErrorResponse);
    }
  });

  /**
   * POST /auth/refresh
   *
   * Exchange a valid refresh token for a new access token.
   */
  fastify.post('/auth/refresh', async (request: FastifyRequest, reply: FastifyReply) => {
    const parseResult = refreshSchema.safeParse(request.body);

    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Refresh token is required.',
          details: parseResult.error.flatten().fieldErrors,
        },
      } satisfies ApiErrorResponse);
    }

    const { refreshToken } = parseResult.data;

    try {
      const decoded = fastify.jwt.verify<JWTPayload & { type: string; jti: string }>(
        refreshToken
      );

      if ((decoded as { type?: string }).type !== 'refresh') {
        return reply.status(401).send({
          success: false,
          error: {
            code: 'INVALID_TOKEN_TYPE',
            message: 'Provided token is not a refresh token.',
          },
        } satisfies ApiErrorResponse);
      }

      const newTokenId = `jti_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

      const accessToken = fastify.jwt.sign(
        {
          sub: decoded.sub,
          email: decoded.email,
          role: decoded.role,
          firmId: decoded.firmId,
          jti: newTokenId,
        },
        { expiresIn: '15m' }
      );

      return reply.status(200).send({
        success: true,
        data: {
          accessToken,
          expiresIn: 900,
          tokenType: 'Bearer',
        },
      } satisfies ApiResponse<unknown>);
    } catch (err) {
      return reply.status(401).send({
        success: false,
        error: {
          code: 'INVALID_REFRESH_TOKEN',
          message: 'Refresh token is invalid or expired. Please log in again.',
        },
      } satisfies ApiErrorResponse);
    }
  });

  /**
   * POST /auth/logout
   *
   * Invalidate the current access token by adding it to the blacklist.
   */
  fastify.post(
    '/auth/logout',
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const decoded = await request.jwtVerify<JWTPayload & { jti?: string; exp: number }>();

        if (decoded.jti) {
          const remainingSeconds = decoded.exp - Math.floor(Date.now() / 1000);
          if (remainingSeconds > 0) {
            await blacklistToken(decoded.jti, remainingSeconds);
          }
        }

        request.log.info({ userId: decoded.sub }, 'User logged out');

        return reply.status(200).send({
          success: true,
          data: { message: 'Successfully logged out.' },
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Logout failed');
        return reply.status(500).send({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Failed to process logout.',
          },
        } satisfies ApiErrorResponse);
      }
    }
  );

  /**
   * GET /auth/me
   *
   * Return the authenticated user's profile.
   */
  fastify.get(
    '/auth/me',
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const decoded = await request.jwtVerify<JWTPayload>();
        const user = await prisma.user.findUnique({
          where: { id: decoded.sub },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            firm_id: true,
            firm: { select: { id: true, name: true, subscription_tier: true } },
            created_at: true,
          },
        });

        if (!user) {
          return reply.status(404).send({
            success: false,
            error: { code: 'USER_NOT_FOUND', message: 'User not found.' },
          } satisfies ApiErrorResponse);
        }

        return reply.status(200).send({
          success: true,
          data: user,
        } satisfies ApiResponse<unknown>);
      } catch (err) {
        request.log.error(err, 'Failed to fetch user profile');
        return reply.status(500).send({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch profile.' },
        } satisfies ApiErrorResponse);
      }
    }
  );
}
