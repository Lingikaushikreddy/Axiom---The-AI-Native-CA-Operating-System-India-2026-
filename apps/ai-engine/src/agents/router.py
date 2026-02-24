"""
Axiom AI Engine - Agentic Workflow API Router.

Endpoints for autonomous audit readiness planning, progress tracking,
and human-in-the-loop checkpoint review for Indian CA compliance.
"""

from __future__ import annotations

from uuid import UUID

import structlog
from fastapi import APIRouter, HTTPException, status

from agents.audit_agent import get_audit_agent, _plan_store
from agents.models import (
    AuditPlan,
    AuditPlanRequest,
    CheckpointApproval,
    PlanStatusResponse,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

router = APIRouter()


# ── Audit Readiness Plan ────────────────────────────────────────────────────

@router.post(
    "/audit-readiness",
    response_model=AuditPlan,
    status_code=status.HTTP_201_CREATED,
    summary="Start a 30-day audit readiness plan",
    description=(
        "Create and start an autonomous audit readiness plan for a client. "
        "The agent generates a phased plan with tasks, milestones, and "
        "checkpoint review gates. Auto-executable tasks begin immediately; "
        "the plan pauses at checkpoints for human review."
    ),
)
async def create_audit_readiness_plan(
    request: AuditPlanRequest,
) -> AuditPlan:
    """Create a comprehensive audit readiness plan and start autonomous execution.

    The plan is structured in three phases:
      1. Data Collection & Reconciliation (bank recs, invoice matching)
      2. Compliance Verification (GST, TDS, statutory filings)
      3. Final Review & Documentation (tax computation, working papers)

    Each phase ends with a mandatory checkpoint requiring partner review.
    """
    logger.info(
        "audit_readiness_plan_requested",
        client_id=request.client_id,
        audit_type=request.audit_type,
        target_days=request.target_completion_days,
    )

    agent = get_audit_agent()

    try:
        plan = await agent.create_plan(
            client_id=request.client_id,
            client_name=request.client_name,
            financial_year=request.financial_year,
            audit_type=request.audit_type,
            target_days=request.target_completion_days,
            special_instructions=request.special_instructions,
        )

        logger.info(
            "audit_readiness_plan_created",
            plan_id=str(plan.id),
            client_id=request.client_id,
            tasks=plan.total_tasks,
        )

        return plan

    except Exception as exc:
        logger.error(
            "audit_readiness_plan_failed",
            client_id=request.client_id,
            error=str(exc),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create audit readiness plan: {exc}",
        ) from exc


# ── Plan Status ─────────────────────────────────────────────────────────────

@router.get(
    "/audit-readiness/{plan_id}/status",
    response_model=PlanStatusResponse,
    summary="Check audit readiness plan progress",
    description=(
        "Retrieve the current status of an audit readiness plan including "
        "completion percentage, current phase, blocked tasks, escalations, "
        "and the next required action."
    ),
)
async def get_plan_status(plan_id: UUID) -> PlanStatusResponse:
    """Get progress status of an audit readiness plan.

    Returns a summary view with completion %, blockers, and next steps.
    Useful for dashboard widgets and progress monitoring.
    """
    agent = get_audit_agent()

    try:
        plan_status = await agent.get_plan_status(plan_id)
        return plan_status
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.get(
    "/audit-readiness/{plan_id}",
    response_model=AuditPlan,
    summary="Get full audit readiness plan details",
    description="Retrieve the complete plan with all tasks, milestones, and checkpoints.",
)
async def get_plan_details(plan_id: UUID) -> AuditPlan:
    """Get the full audit readiness plan with all tasks and checkpoints."""
    plan = _plan_store.get(plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Plan '{plan_id}' not found.",
        )
    return plan


# ── Checkpoint Review ───────────────────────────────────────────────────────

@router.post(
    "/audit-readiness/{plan_id}/checkpoint/{checkpoint_id}",
    response_model=AuditPlan,
    summary="Submit checkpoint review decision",
    description=(
        "Approve or reject a checkpoint in the audit readiness plan. "
        "Approval resumes autonomous execution; rejection pauses the plan "
        "and records reviewer feedback for resolution."
    ),
)
async def review_checkpoint(
    plan_id: UUID,
    checkpoint_id: UUID,
    approval: CheckpointApproval,
) -> AuditPlan:
    """Submit a checkpoint review decision (approve or reject).

    When approved:
      - The plan resumes autonomous execution from where it paused
      - Evidence from completed tasks is marked as reviewed

    When rejected:
      - The plan is paused for remediation
      - Reviewer feedback is recorded for the team
      - An escalation is created if the checkpoint is critical
    """
    agent = get_audit_agent()

    try:
        plan = await agent.approve_checkpoint(plan_id, checkpoint_id, approval)

        logger.info(
            "checkpoint_reviewed",
            plan_id=str(plan_id),
            checkpoint_id=str(checkpoint_id),
            approved=approval.approved,
            reviewer=approval.reviewer,
        )

        return plan

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


# ── Escalation Check ───────────────────────────────────────────────────────

@router.get(
    "/audit-readiness/{plan_id}/escalations",
    response_model=list[str],
    summary="Get escalated items for a plan",
    description=(
        "Check for items that have been escalated to partner attention, "
        "including tasks blocked beyond timeout, overdue checkpoints, "
        "and critical findings."
    ),
)
async def get_escalations(plan_id: UUID) -> list[str]:
    """Get all escalation items for a plan, triggering new escalation checks."""
    plan = _plan_store.get(plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Plan '{plan_id}' not found.",
        )

    agent = get_audit_agent()
    new_escalations = await agent.check_escalations(plan_id)

    return plan.escalations
