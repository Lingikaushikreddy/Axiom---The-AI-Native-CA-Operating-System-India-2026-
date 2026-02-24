/**
 * Axiom Platform — Role-Based Access Control (RBAC) Middleware
 *
 * Enforces authorization based on the CA firm hierarchy:
 *   - partner:   Full platform access, firm-level settings, user management
 *   - manager:   Client management, review approvals, report generation
 *   - associate: Data entry, computation creation, limited approvals
 *   - client:    Read-only access to own data, consent management
 *   - auditor:   Read-only cross-client access for audit purposes
 *
 * Usage as a decorator:
 *   fastify.get('/route', { onRequest: [fastify.authenticate, rbac(['partner', 'manager'])] }, handler)
 */

import type { FastifyRequest, FastifyReply, HookHandlerDoneFunction } from 'fastify';
import { UserRole, type AuthenticatedUser } from '../types/index.js';

/**
 * Permission matrix — maps route categories to allowed roles.
 * Used as a reference; actual enforcement is via the `rbac()` decorator.
 */
export const PERMISSION_MATRIX: Record<string, UserRole[]> = {
  // ── Auth ────────────────────────────────────────────────
  'auth:manage_users': [UserRole.PARTNER],
  'auth:view_users': [UserRole.PARTNER, UserRole.MANAGER],

  // ── Tax ─────────────────────────────────────────────────
  'tax:create_computation': [UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE],
  'tax:review_computation': [UserRole.PARTNER, UserRole.MANAGER],
  'tax:view_computation': [UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.CLIENT, UserRole.AUDITOR],

  // ── GST ─────────────────────────────────────────────────
  'gst:trigger_reconciliation': [UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE],
  'gst:resolve_mismatch': [UserRole.PARTNER, UserRole.MANAGER],
  'gst:view_data': [UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.AUDITOR],

  // ── Account Aggregator ──────────────────────────────────
  'aa:initiate_consent': [UserRole.PARTNER, UserRole.MANAGER],
  'aa:fetch_data': [UserRole.PARTNER, UserRole.MANAGER],
  'aa:view_statements': [UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.CLIENT],
  'aa:revoke_consent': [UserRole.PARTNER, UserRole.MANAGER, UserRole.CLIENT],

  // ── vCFO ────────────────────────────────────────────────
  'vcfo:view_dashboard': [UserRole.PARTNER, UserRole.MANAGER, UserRole.CLIENT],
  'vcfo:generate_model': [UserRole.PARTNER, UserRole.MANAGER],
  'vcfo:view_fundraising': [UserRole.PARTNER, UserRole.MANAGER, UserRole.CLIENT],

  // ── BRSR ────────────────────────────────────────────────
  'brsr:upload_evidence': [UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE],
  'brsr:view_report': [UserRole.PARTNER, UserRole.MANAGER, UserRole.AUDITOR, UserRole.CLIENT],
  'brsr:view_trail': [UserRole.PARTNER, UserRole.MANAGER, UserRole.AUDITOR],

  // ── Blockchain ──────────────────────────────────────────
  'blockchain:record_hash': [UserRole.PARTNER, UserRole.MANAGER],
  'blockchain:verify': [UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE, UserRole.AUDITOR, UserRole.CLIENT],
  'blockchain:view_trail': [UserRole.PARTNER, UserRole.MANAGER, UserRole.AUDITOR],
};

/**
 * RBAC decorator factory — returns a Fastify onRequest hook
 * that checks the authenticated user's role against the allowed list.
 *
 * @param allowedRoles - Array of roles permitted to access the route
 * @returns Fastify preHandler hook function
 *
 * @example
 * fastify.post('/tax/computations', {
 *   onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE])],
 * }, handler);
 */
export function rbac(allowedRoles: UserRole[]) {
  return async function rbacHook(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const user = request.user as AuthenticatedUser | null;

    if (!user) {
      return reply.status(401).send({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required.',
        },
      });
    }

    if (!allowedRoles.includes(user.role)) {
      request.log.warn(
        { userId: user.id, role: user.role, requiredRoles: allowedRoles },
        'RBAC denied: insufficient permissions'
      );

      return reply.status(403).send({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Role "${user.role}" does not have permission for this action. Required: ${allowedRoles.join(', ')}.`,
        },
      });
    }

    // Role is authorized — proceed to handler
  };
}

/**
 * Check if a user has a specific named permission from the matrix.
 * Useful for fine-grained checks inside route handlers.
 *
 * @example
 * if (!hasPermission(request.user, 'tax:review_computation')) {
 *   return reply.status(403).send(...);
 * }
 */
export function hasPermission(
  user: AuthenticatedUser | null,
  permission: string
): boolean {
  if (!user) return false;
  const allowed = PERMISSION_MATRIX[permission];
  if (!allowed) return false;
  return allowed.includes(user.role);
}

/**
 * Ensure the requesting user belongs to the same firm as the target resource.
 * Prevents cross-firm data access in multi-tenant deployments.
 */
export function enforceFirmBoundary(
  user: AuthenticatedUser,
  resourceFirmId: string
): boolean {
  return user.firmId === resourceFirmId;
}
