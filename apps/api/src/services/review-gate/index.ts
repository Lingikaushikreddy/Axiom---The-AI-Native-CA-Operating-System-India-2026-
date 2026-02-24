/**
 * Axiom Platform — Human-in-the-Loop Review Gate Service
 *
 * Core principle: AI augments, CAs decide.
 *
 * Every AI-generated output (tax computations, GST reconciliation suggestions,
 * BRSR reports) must pass through a human review gate before being finalized.
 *
 * Flow:
 *   1. AI generates output with a confidence score (0-100)
 *   2. Review gate evaluates confidence against thresholds
 *   3. Below threshold -> queued for human review
 *   4. Above threshold -> auto-queued but marked for spot-check
 *   5. All decisions (human or auto) are recorded on Vishvasya blockchain
 *
 * Escalation rules:
 *   - confidence < 60  -> mandatory partner review
 *   - confidence 60-80 -> manager review sufficient
 *   - confidence > 80  -> associate can approve, spot-checked by manager
 *   - Any amount > 10Cr -> mandatory partner review regardless of confidence
 */

import { redis } from '../../config/redis.js';
import { ReviewStatus, UserRole, type ReviewDecision, type AuthenticatedUser } from '../../types/index.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Confidence thresholds for review escalation */
const CONFIDENCE_THRESHOLDS = {
  /** Below this: mandatory partner review */
  PARTNER_REQUIRED: 60,
  /** Below this: manager review sufficient */
  MANAGER_REQUIRED: 80,
  /** Above this: associate can approve (spot-checked) */
  AUTO_APPROVABLE: 80,
} as const;

/** Amount threshold (in INR) that triggers mandatory partner review */
const HIGH_VALUE_THRESHOLD = 10_00_00_000; // 10 Crore INR

/** Redis key prefixes */
const REVIEW_QUEUE_PREFIX = 'review:queue:';
const REVIEW_ITEM_PREFIX = 'review:item:';
const REVIEW_AUDIT_PREFIX = 'review:audit:';

// ---------------------------------------------------------------------------
// Review Gate Service
// ---------------------------------------------------------------------------

export interface CreateReviewInput {
  entityType: ReviewDecision['entityType'];
  entityId: string;
  aiConfidence: number;
  /** Optional: monetary amount involved (triggers high-value rules) */
  amountInvolved?: number;
  /** Firm ID for assignment routing */
  firmId: string;
  /** User who triggered the AI computation */
  requestedBy: string;
}

export interface ReviewResult {
  reviewId: string;
  status: ReviewStatus;
  assignedTo: string | null;
  escalationLevel: 'partner' | 'manager' | 'associate';
  requiresReview: boolean;
}

/**
 * Submit an AI output for human review.
 * Determines the appropriate escalation level based on confidence
 * and amount thresholds, then queues the review item.
 */
export async function submitForReview(
  input: CreateReviewInput
): Promise<ReviewResult> {
  const reviewId = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  // ── Determine escalation level ──────────────────────────────────
  let escalationLevel: 'partner' | 'manager' | 'associate';
  let requiresReview = true;

  if (
    input.amountInvolved &&
    input.amountInvolved >= HIGH_VALUE_THRESHOLD
  ) {
    // High-value transactions always require partner review
    escalationLevel = 'partner';
  } else if (input.aiConfidence < CONFIDENCE_THRESHOLDS.PARTNER_REQUIRED) {
    escalationLevel = 'partner';
  } else if (input.aiConfidence < CONFIDENCE_THRESHOLDS.MANAGER_REQUIRED) {
    escalationLevel = 'manager';
  } else {
    escalationLevel = 'associate';
    // High-confidence items still go to queue but flagged for spot-check
    requiresReview = true;
  }

  // ── Create review decision record ───────────────────────────────
  const decision: ReviewDecision = {
    id: reviewId,
    entityType: input.entityType,
    entityId: input.entityId,
    status: ReviewStatus.PENDING,
    assignedTo: '', // Will be assigned by the routing logic below
    decidedBy: null,
    decision: null,
    notes: null,
    aiConfidence: input.aiConfidence,
    createdAt: new Date(),
    decidedAt: null,
  };

  // ── Store review item ───────────────────────────────────────────
  await redis.setex(
    `${REVIEW_ITEM_PREFIX}${reviewId}`,
    86400 * 30, // 30-day TTL for review items
    JSON.stringify(decision)
  );

  // ── Add to the appropriate queue ────────────────────────────────
  const queueKey = `${REVIEW_QUEUE_PREFIX}${input.firmId}:${escalationLevel}`;
  await redis.zadd(queueKey, Date.now(), reviewId);

  return {
    reviewId,
    status: ReviewStatus.PENDING,
    assignedTo: null,
    escalationLevel,
    requiresReview,
  };
}

/**
 * Process a review decision (approve, reject, or escalate).
 * Only users with the appropriate role can make decisions at each level.
 */
export async function processReviewDecision(
  reviewId: string,
  reviewer: AuthenticatedUser,
  decision: 'approved' | 'rejected' | 'escalated',
  notes: string
): Promise<ReviewDecision> {
  const itemKey = `${REVIEW_ITEM_PREFIX}${reviewId}`;
  const raw = await redis.get(itemKey);

  if (!raw) {
    throw new Error(`Review item ${reviewId} not found`);
  }

  const item = JSON.parse(raw) as ReviewDecision;

  if (item.status !== ReviewStatus.PENDING) {
    throw new Error(
      `Review item ${reviewId} is already in "${item.status}" state`
    );
  }

  // ── Validate reviewer has authority ─────────────────────────────
  validateReviewerAuthority(item, reviewer);

  // ── Update the review decision ──────────────────────────────────
  const updatedItem: ReviewDecision = {
    ...item,
    status:
      decision === 'approved'
        ? ReviewStatus.APPROVED
        : decision === 'rejected'
          ? ReviewStatus.REJECTED
          : ReviewStatus.ESCALATED,
    decidedBy: reviewer.id,
    decision,
    notes,
    decidedAt: new Date(),
  };

  // ── Persist updated decision ────────────────────────────────────
  await redis.setex(itemKey, 86400 * 30, JSON.stringify(updatedItem));

  // ── Record in audit trail ───────────────────────────────────────
  const auditEntry = {
    reviewId,
    entityType: item.entityType,
    entityId: item.entityId,
    decision,
    decidedBy: reviewer.id,
    decidedByRole: reviewer.role,
    notes,
    aiConfidence: item.aiConfidence,
    timestamp: new Date().toISOString(),
  };

  await redis.zadd(
    `${REVIEW_AUDIT_PREFIX}${item.entityId}`,
    Date.now(),
    JSON.stringify(auditEntry)
  );

  // ── Handle escalation ───────────────────────────────────────────
  if (decision === 'escalated') {
    await escalateReview(updatedItem, reviewer.firmId);
  }

  return updatedItem;
}

/**
 * Get pending review items for a specific firm and role level.
 */
export async function getPendingReviews(
  firmId: string,
  role: UserRole,
  limit: number = 50
): Promise<ReviewDecision[]> {
  // Determine which queue levels this role can review
  const queueLevels = getReviewableLevels(role);
  const results: ReviewDecision[] = [];

  for (const level of queueLevels) {
    const queueKey = `${REVIEW_QUEUE_PREFIX}${firmId}:${level}`;
    const reviewIds = await redis.zrevrange(queueKey, 0, limit - 1);

    for (const id of reviewIds) {
      const raw = await redis.get(`${REVIEW_ITEM_PREFIX}${id}`);
      if (raw) {
        const item = JSON.parse(raw) as ReviewDecision;
        if (item.status === ReviewStatus.PENDING) {
          results.push(item);
        }
      }
    }
  }

  return results.slice(0, limit);
}

/**
 * Get the full review audit trail for a specific entity.
 */
export async function getReviewAuditTrail(
  entityId: string,
  limit: number = 100
): Promise<Record<string, unknown>[]> {
  const entries = await redis.zrevrange(
    `${REVIEW_AUDIT_PREFIX}${entityId}`,
    0,
    limit - 1
  );
  return entries.map((e) => JSON.parse(e) as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Validate that the reviewer has the authority to make a decision
 * on this review item based on the escalation level.
 */
function validateReviewerAuthority(
  item: ReviewDecision,
  reviewer: AuthenticatedUser
): void {
  // Partners can review anything
  if (reviewer.role === UserRole.PARTNER) return;

  // Managers can review manager-level and associate-level items
  if (reviewer.role === UserRole.MANAGER) {
    if (item.aiConfidence < CONFIDENCE_THRESHOLDS.PARTNER_REQUIRED) {
      throw new Error(
        'This review requires partner-level authority (AI confidence below 60%)'
      );
    }
    return;
  }

  // Associates can only approve high-confidence items (spot-check)
  if (reviewer.role === UserRole.ASSOCIATE) {
    if (item.aiConfidence < CONFIDENCE_THRESHOLDS.AUTO_APPROVABLE) {
      throw new Error(
        'This review requires manager or partner authority'
      );
    }
    return;
  }

  throw new Error('Only partners, managers, and associates can review items');
}

/**
 * Determine which queue levels a role can pull reviews from.
 */
function getReviewableLevels(role: UserRole): string[] {
  switch (role) {
    case UserRole.PARTNER:
      return ['partner', 'manager', 'associate'];
    case UserRole.MANAGER:
      return ['manager', 'associate'];
    case UserRole.ASSOCIATE:
      return ['associate'];
    default:
      return [];
  }
}

/**
 * Escalate a review item to the next level up.
 * Associate -> Manager -> Partner
 */
async function escalateReview(
  item: ReviewDecision,
  firmId: string
): Promise<void> {
  let nextLevel: string;

  if (item.aiConfidence >= CONFIDENCE_THRESHOLDS.AUTO_APPROVABLE) {
    nextLevel = 'manager';
  } else if (item.aiConfidence >= CONFIDENCE_THRESHOLDS.PARTNER_REQUIRED) {
    nextLevel = 'partner';
  } else {
    // Already at partner level — flag for external review
    nextLevel = 'partner';
  }

  const queueKey = `${REVIEW_QUEUE_PREFIX}${firmId}:${nextLevel}`;
  await redis.zadd(queueKey, Date.now(), item.id);
}
