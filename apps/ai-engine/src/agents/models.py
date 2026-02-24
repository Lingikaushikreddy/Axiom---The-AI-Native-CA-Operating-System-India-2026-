"""
Axiom AI Engine - Agentic Workflow Pydantic Models.

Data models for autonomous audit readiness planning, task execution,
checkpoint-based human review gates, and progress tracking.
"""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from pydantic import BaseModel, Field


class PlanStatus(StrEnum):
    """Status of an audit readiness plan."""

    DRAFT = "draft"
    ACTIVE = "active"
    PAUSED = "paused"
    AWAITING_REVIEW = "awaiting_review"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class TaskStatus(StrEnum):
    """Status of an individual audit task."""

    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    AWAITING_REVIEW = "awaiting_review"
    COMPLETED = "completed"
    BLOCKED = "blocked"
    SKIPPED = "skipped"
    FAILED = "failed"


class TaskPriority(StrEnum):
    """Priority levels for audit tasks."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class TaskCategory(StrEnum):
    """Category of audit readiness task."""

    BANK_RECONCILIATION = "bank_reconciliation"
    INVOICE_VERIFICATION = "invoice_verification"
    GST_FILING_REVIEW = "gst_filing_review"
    TDS_COMPLIANCE = "tds_compliance"
    BOOKS_CLOSURE = "books_closure"
    DOCUMENTATION = "documentation"
    INTERNAL_CONTROLS = "internal_controls"
    TAX_COMPUTATION = "tax_computation"
    STATUTORY_COMPLIANCE = "statutory_compliance"
    PARTNER_REVIEW = "partner_review"


class EscalationLevel(StrEnum):
    """Escalation levels for blocked or high-risk items."""

    STAFF = "staff"
    MANAGER = "manager"
    PARTNER = "partner"
    EXTERNAL = "external"


# ── Evidence and Artifact Models ────────────────────────────────────────────

class EvidenceRef(BaseModel):
    """Reference to an evidence artifact supporting task completion."""

    type: str = Field(
        ...,
        description="Evidence type: 'document', 'report', 'reconciliation', 'screenshot'.",
    )
    name: str = Field(..., description="Human-readable name of the evidence.")
    url: str | None = Field(default=None, description="URL to access the evidence artifact.")
    verified: bool = Field(default=False, description="Whether the evidence has been verified.")
    notes: str | None = None


class Blocker(BaseModel):
    """A blocker preventing task completion."""

    description: str
    blocking_since: datetime = Field(default_factory=datetime.utcnow)
    escalation_level: EscalationLevel = EscalationLevel.STAFF
    resolved: bool = False
    resolved_at: datetime | None = None


# ── Audit Task ──────────────────────────────────────────────────────────────

class AuditTask(BaseModel):
    """An individual task within an audit readiness plan."""

    id: UUID = Field(default_factory=uuid4)
    title: str = Field(..., min_length=1, max_length=300)
    description: str = Field(..., min_length=1, max_length=2000)
    category: TaskCategory
    status: TaskStatus = TaskStatus.PENDING
    priority: TaskPriority = TaskPriority.MEDIUM
    assigned_to: str | None = Field(
        default=None,
        description="Person or role assigned (e.g., 'audit_agent', 'staff:ramesh').",
    )
    depends_on: list[UUID] = Field(
        default_factory=list,
        description="Task IDs that must complete before this task can start.",
    )
    evidence_refs: list[EvidenceRef] = Field(default_factory=list)
    blockers: list[Blocker] = Field(default_factory=list)
    estimated_hours: float = Field(default=1.0, ge=0)
    actual_hours: float | None = None
    day_number: int = Field(
        default=1,
        ge=1,
        description="Scheduled day within the audit plan (1-30).",
    )
    auto_executable: bool = Field(
        default=False,
        description="Whether the agent can execute this task autonomously.",
    )
    started_at: datetime | None = None
    completed_at: datetime | None = None
    notes: str | None = None


# ── Checkpoint ──────────────────────────────────────────────────────────────

class Checkpoint(BaseModel):
    """A review gate within the audit readiness plan.

    At each checkpoint, the agent pauses and waits for human review
    before proceeding to the next phase.
    """

    id: UUID = Field(default_factory=uuid4)
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1, max_length=1000)
    day_number: int = Field(..., ge=1, description="Day in the plan when this checkpoint occurs.")
    requires_review: bool = Field(
        default=True,
        description="Whether human review is mandatory to proceed.",
    )
    reviewer: str | None = Field(
        default=None,
        description="Designated reviewer (e.g., 'partner:mohan').",
    )
    tasks_to_review: list[UUID] = Field(
        default_factory=list,
        description="Task IDs that should be reviewed at this checkpoint.",
    )
    approved: bool = False
    approved_at: datetime | None = None
    approved_by: str | None = None
    feedback: str | None = Field(
        default=None,
        max_length=2000,
        description="Reviewer feedback or notes.",
    )
    created_at: datetime = Field(default_factory=datetime.utcnow)


class CheckpointApproval(BaseModel):
    """Request to approve or reject a checkpoint."""

    approved: bool
    reviewer: str = Field(..., min_length=1)
    feedback: str | None = Field(default=None, max_length=2000)


# ── Milestone ───────────────────────────────────────────────────────────────

class Milestone(BaseModel):
    """A major milestone within the audit readiness plan."""

    id: UUID = Field(default_factory=uuid4)
    title: str
    description: str
    day_number: int = Field(..., ge=1)
    task_ids: list[UUID] = Field(default_factory=list)
    checkpoint_id: UUID | None = None
    completed: bool = False
    completed_at: datetime | None = None


# ── Audit Plan ──────────────────────────────────────────────────────────────

class AuditPlanRequest(BaseModel):
    """Request to create a new audit readiness plan."""

    client_id: str = Field(..., min_length=1, max_length=100)
    client_name: str = Field(default="", max_length=200)
    financial_year: str = Field(
        default="2025-26",
        pattern=r"^\d{4}-\d{2}$",
        description="Financial year (e.g., '2025-26').",
    )
    audit_type: str = Field(
        default="statutory",
        description="Type of audit: 'statutory', 'tax', 'internal', 'gst'.",
    )
    target_completion_days: int = Field(
        default=30,
        ge=7,
        le=90,
        description="Target days to complete the audit readiness plan.",
    )
    special_instructions: str | None = Field(
        default=None,
        max_length=2000,
    )


class AuditPlan(BaseModel):
    """Complete audit readiness plan with tasks, milestones, and checkpoints."""

    id: UUID = Field(default_factory=uuid4)
    client_id: str
    client_name: str = ""
    financial_year: str = "2025-26"
    audit_type: str = "statutory"
    status: PlanStatus = PlanStatus.DRAFT
    tasks: list[AuditTask] = Field(default_factory=list)
    milestones: list[Milestone] = Field(default_factory=list)
    checkpoints: list[Checkpoint] = Field(default_factory=list)
    progress_pct: float = Field(
        default=0.0,
        ge=0.0,
        le=100.0,
        description="Overall completion percentage.",
    )
    total_tasks: int = Field(default=0, ge=0)
    completed_tasks: int = Field(default=0, ge=0)
    blocked_tasks: int = Field(default=0, ge=0)
    next_checkpoint: Checkpoint | None = None
    escalations: list[str] = Field(
        default_factory=list,
        description="Items escalated to partner attention.",
    )
    created_at: datetime = Field(default_factory=datetime.utcnow)
    started_at: datetime | None = None
    target_completion_at: datetime | None = None
    completed_at: datetime | None = None


class PlanStatusResponse(BaseModel):
    """Simplified plan status for progress polling."""

    plan_id: UUID
    status: PlanStatus
    progress_pct: float
    total_tasks: int
    completed_tasks: int
    blocked_tasks: int
    current_phase: str = ""
    next_action: str = ""
    escalations: list[str] = Field(default_factory=list)
    estimated_completion: datetime | None = None
