"""
Axiom AI Engine - Autonomous Audit Readiness Agent.

An agentic workflow system that autonomously prepares clients for audit
readiness over a configurable period (default 30 days). The agent:

  1. Generates a structured audit readiness plan with milestones
  2. Executes verification tasks autonomously (bank recs, invoice checks, GST filings)
  3. Pauses at configurable review gates for human approval
  4. Tracks progress and reports blockers
  5. Escalates items requiring partner attention

Designed for Indian CA firms following statutory audit, tax audit,
and GST audit procedures.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import structlog

from config import get_settings
from agents.models import (
    AuditPlan,
    AuditTask,
    Blocker,
    Checkpoint,
    CheckpointApproval,
    EscalationLevel,
    EvidenceRef,
    Milestone,
    PlanStatus,
    PlanStatusResponse,
    TaskCategory,
    TaskPriority,
    TaskStatus,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

# ── Plan Storage (production: use Redis/PostgreSQL) ─────────────────────────

_plan_store: dict[UUID, AuditPlan] = {}


class AuditReadinessAgent:
    """Autonomous agent for audit readiness preparation.

    Orchestrates a multi-phase audit readiness workflow with human-in-the-loop
    checkpoints. The agent generates plans, executes tasks, and escalates
    issues according to configurable policies.
    """

    def __init__(self) -> None:
        self._settings = get_settings()

    # ── Plan Generation ──────────────────────────────────────────────────

    async def create_plan(
        self,
        client_id: str,
        client_name: str = "",
        financial_year: str = "2025-26",
        audit_type: str = "statutory",
        target_days: int = 30,
        special_instructions: str | None = None,
    ) -> AuditPlan:
        """Generate a comprehensive audit readiness plan.

        Creates a phased plan with tasks, milestones, and review checkpoints
        tailored to the audit type and Indian compliance requirements.

        Args:
            client_id: Unique client identifier.
            client_name: Display name of the client.
            financial_year: Financial year being audited (e.g., '2025-26').
            audit_type: Type of audit (statutory, tax, internal, gst).
            target_days: Target completion in days.
            special_instructions: Additional instructions from the CA.

        Returns:
            Complete AuditPlan with tasks, milestones, and checkpoints.
        """
        logger.info(
            "audit_plan_generation_started",
            client_id=client_id,
            audit_type=audit_type,
            target_days=target_days,
        )

        plan_id = uuid4()
        tasks: list[AuditTask] = []
        checkpoints: list[Checkpoint] = []
        milestones: list[Milestone] = []

        # ── Phase 1: Data Collection & Reconciliation (Days 1-10) ────────
        phase1_tasks = self._generate_phase1_tasks(plan_id, target_days)
        tasks.extend(phase1_tasks)

        phase1_checkpoint = Checkpoint(
            id=uuid4(),
            title="Phase 1 Review: Data Completeness & Bank Reconciliation",
            description=(
                "Review completed bank reconciliations, verify all data sources "
                "are connected, and confirm opening balances match prior year audit."
            ),
            day_number=min(10, target_days // 3),
            requires_review=True,
            reviewer=None,  # To be assigned
            tasks_to_review=[t.id for t in phase1_tasks],
        )
        checkpoints.append(phase1_checkpoint)

        milestones.append(Milestone(
            id=uuid4(),
            title="Data Collection & Reconciliation Complete",
            description="All bank accounts reconciled, data sources verified, opening balances confirmed.",
            day_number=phase1_checkpoint.day_number,
            task_ids=[t.id for t in phase1_tasks],
            checkpoint_id=phase1_checkpoint.id,
        ))

        # ── Phase 2: Compliance Verification (Days 11-20) ───────────────
        phase2_tasks = self._generate_phase2_tasks(plan_id, target_days)
        tasks.extend(phase2_tasks)

        phase2_checkpoint = Checkpoint(
            id=uuid4(),
            title="Phase 2 Review: GST & TDS Compliance Verification",
            description=(
                "Review GST filing reconciliation, TDS compliance status, "
                "and invoice matching results. Confirm all returns are filed."
            ),
            day_number=min(20, (target_days * 2) // 3),
            requires_review=True,
            tasks_to_review=[t.id for t in phase2_tasks],
        )
        checkpoints.append(phase2_checkpoint)

        milestones.append(Milestone(
            id=uuid4(),
            title="Compliance Verification Complete",
            description="GST reconciliation done, TDS verified, all statutory filings confirmed.",
            day_number=phase2_checkpoint.day_number,
            task_ids=[t.id for t in phase2_tasks],
            checkpoint_id=phase2_checkpoint.id,
        ))

        # ── Phase 3: Final Review & Documentation (Days 21-30) ──────────
        phase3_tasks = self._generate_phase3_tasks(plan_id, target_days, audit_type)
        tasks.extend(phase3_tasks)

        phase3_checkpoint = Checkpoint(
            id=uuid4(),
            title="Phase 3 Review: Audit Readiness Sign-Off",
            description=(
                "Final partner review of all audit working papers, tax computations, "
                "and documentation package. Sign-off for audit commencement."
            ),
            day_number=target_days,
            requires_review=True,
            tasks_to_review=[t.id for t in phase3_tasks],
        )
        checkpoints.append(phase3_checkpoint)

        milestones.append(Milestone(
            id=uuid4(),
            title="Audit Readiness Complete",
            description="All working papers prepared, documentation complete, ready for auditor.",
            day_number=target_days,
            task_ids=[t.id for t in phase3_tasks],
            checkpoint_id=phase3_checkpoint.id,
        ))

        # ── Build Plan ──────────────────────────────────────────────────
        plan = AuditPlan(
            id=plan_id,
            client_id=client_id,
            client_name=client_name,
            financial_year=financial_year,
            audit_type=audit_type,
            status=PlanStatus.ACTIVE,
            tasks=tasks,
            milestones=milestones,
            checkpoints=checkpoints,
            total_tasks=len(tasks),
            started_at=datetime.utcnow(),
            target_completion_at=datetime.utcnow() + timedelta(days=target_days),
        )

        # Update progress
        self._update_plan_progress(plan)

        # Persist
        _plan_store[plan.id] = plan

        logger.info(
            "audit_plan_created",
            plan_id=str(plan.id),
            client_id=client_id,
            total_tasks=len(tasks),
            checkpoints=len(checkpoints),
        )

        # Start autonomous execution in background
        asyncio.create_task(self._execute_plan(plan.id))

        return plan

    def _generate_phase1_tasks(
        self, plan_id: UUID, target_days: int,
    ) -> list[AuditTask]:
        """Generate Phase 1 tasks: Data Collection & Reconciliation."""
        tasks: list[AuditTask] = []
        phase_end = min(10, target_days // 3)

        tasks.append(AuditTask(
            title="Verify opening balances against prior year audited financials",
            description=(
                "Compare current year opening balances for all accounts with the "
                "prior year audited balance sheet. Flag any discrepancies for investigation. "
                "Include: Cash & Bank, Debtors, Creditors, Fixed Assets, Loans."
            ),
            category=TaskCategory.BOOKS_CLOSURE,
            priority=TaskPriority.CRITICAL,
            assigned_to="audit_agent",
            day_number=1,
            auto_executable=True,
            estimated_hours=2.0,
        ))

        tasks.append(AuditTask(
            title="Bank reconciliation for all accounts (12 months)",
            description=(
                "Reconcile all bank accounts for the full financial year. "
                "Match bank statement entries with books of accounts. "
                "Identify and classify: timing differences, unreconciled items, "
                "stale cheques (>6 months), and bank errors."
            ),
            category=TaskCategory.BANK_RECONCILIATION,
            priority=TaskPriority.CRITICAL,
            assigned_to="audit_agent",
            day_number=2,
            auto_executable=True,
            estimated_hours=8.0,
        ))

        tasks.append(AuditTask(
            title="Validate all purchase invoices against GSTR-2A/2B",
            description=(
                "Cross-check purchase register with GSTR-2A/2B auto-populated data. "
                "Identify: missing invoices not in 2B, ITC claimed but not in 2B, "
                "amount mismatches, GSTIN mismatches, and ineligible ITC claims."
            ),
            category=TaskCategory.INVOICE_VERIFICATION,
            priority=TaskPriority.HIGH,
            assigned_to="audit_agent",
            day_number=3,
            auto_executable=True,
            estimated_hours=6.0,
        ))

        tasks.append(AuditTask(
            title="Validate sales invoices against GSTR-1",
            description=(
                "Cross-check sales register with filed GSTR-1. "
                "Identify: unreported sales, B2B vs B2C classification errors, "
                "HSN code mismatches, and place of supply errors."
            ),
            category=TaskCategory.INVOICE_VERIFICATION,
            priority=TaskPriority.HIGH,
            assigned_to="audit_agent",
            day_number=4,
            auto_executable=True,
            estimated_hours=4.0,
        ))

        tasks.append(AuditTask(
            title="Collect and organize all fixed asset records",
            description=(
                "Compile fixed asset register with: acquisition dates, costs, "
                "depreciation rates (as per Companies Act & Income Tax Act), "
                "disposals, and current WDV. Verify physical existence for "
                "items above INR 5 lakhs."
            ),
            category=TaskCategory.DOCUMENTATION,
            priority=TaskPriority.MEDIUM,
            assigned_to="audit_agent",
            day_number=5,
            auto_executable=False,
            estimated_hours=4.0,
        ))

        tasks.append(AuditTask(
            title="Debtors ageing analysis and confirmation",
            description=(
                "Prepare age-wise analysis of trade receivables. "
                "Identify overdue amounts >90 days. Initiate balance confirmation "
                "for top 20 debtors by value. Flag doubtful debts for provisioning."
            ),
            category=TaskCategory.BOOKS_CLOSURE,
            priority=TaskPriority.MEDIUM,
            assigned_to="audit_agent",
            day_number=7,
            auto_executable=True,
            estimated_hours=3.0,
        ))

        tasks.append(AuditTask(
            title="Creditors ageing and reconciliation",
            description=(
                "Prepare age-wise analysis of trade payables. Reconcile top 20 "
                "vendor balances. Identify long-outstanding credits (>365 days) "
                "for write-back consideration under Section 41(1)."
            ),
            category=TaskCategory.BOOKS_CLOSURE,
            priority=TaskPriority.MEDIUM,
            assigned_to="audit_agent",
            day_number=8,
            auto_executable=True,
            estimated_hours=3.0,
        ))

        return tasks

    def _generate_phase2_tasks(
        self, plan_id: UUID, target_days: int,
    ) -> list[AuditTask]:
        """Generate Phase 2 tasks: Compliance Verification."""
        tasks: list[AuditTask] = []
        phase_start = min(11, target_days // 3 + 1)

        tasks.append(AuditTask(
            title="GSTR-3B vs GSTR-1 reconciliation (all months)",
            description=(
                "Reconcile GSTR-3B (summary return) with GSTR-1 (outward supply details) "
                "for all 12 months. Identify: tax amount differences, turnover mismatches, "
                "and ITC reversal discrepancies."
            ),
            category=TaskCategory.GST_FILING_REVIEW,
            priority=TaskPriority.CRITICAL,
            assigned_to="audit_agent",
            day_number=phase_start,
            auto_executable=True,
            estimated_hours=6.0,
        ))

        tasks.append(AuditTask(
            title="GSTR-9/9C annual return data preparation",
            description=(
                "Prepare data for GSTR-9 annual return and GSTR-9C reconciliation "
                "statement. Reconcile audited financials with GST returns. "
                "Compute HSN-wise summary of outward and inward supplies."
            ),
            category=TaskCategory.GST_FILING_REVIEW,
            priority=TaskPriority.HIGH,
            assigned_to="audit_agent",
            day_number=phase_start + 1,
            auto_executable=True,
            estimated_hours=8.0,
        ))

        tasks.append(AuditTask(
            title="TDS compliance verification (Form 26AS/AIS reconciliation)",
            description=(
                "Reconcile TDS deducted and deposited with Form 26AS/AIS. "
                "Verify: correct section codes, timely deduction and deposit, "
                "TDS return filing (24Q, 26Q, 27Q, 27EQ), lower deduction "
                "certificates (Section 197) validity."
            ),
            category=TaskCategory.TDS_COMPLIANCE,
            priority=TaskPriority.HIGH,
            assigned_to="audit_agent",
            day_number=phase_start + 2,
            auto_executable=True,
            estimated_hours=6.0,
        ))

        tasks.append(AuditTask(
            title="TCS compliance check",
            description=(
                "Verify TCS collection and deposit for applicable transactions "
                "(sale of goods >50L, e-commerce, motor vehicles, etc.). "
                "Reconcile with TCS returns filed."
            ),
            category=TaskCategory.TDS_COMPLIANCE,
            priority=TaskPriority.MEDIUM,
            assigned_to="audit_agent",
            day_number=phase_start + 3,
            auto_executable=True,
            estimated_hours=2.0,
        ))

        tasks.append(AuditTask(
            title="ITC eligibility and reversal computation",
            description=(
                "Review ITC claims for eligibility under Section 16/17 of CGST Act. "
                "Compute Rule 42/43 reversals for mixed-use inputs. "
                "Verify blocked credits (Section 17(5)). "
                "Compute ITC reversal for non-payment within 180 days (proviso to Sec 16(2))."
            ),
            category=TaskCategory.GST_FILING_REVIEW,
            priority=TaskPriority.HIGH,
            assigned_to="audit_agent",
            day_number=phase_start + 5,
            auto_executable=True,
            estimated_hours=5.0,
        ))

        tasks.append(AuditTask(
            title="Statutory compliance calendar verification",
            description=(
                "Verify timely compliance with: ROC filings (Annual Return, Financial "
                "Statement), PF/ESI deposits, Professional Tax, GST return filings, "
                "Income Tax advance tax payments. Flag any delayed filings with "
                "potential penalty exposure."
            ),
            category=TaskCategory.STATUTORY_COMPLIANCE,
            priority=TaskPriority.MEDIUM,
            assigned_to="audit_agent",
            day_number=phase_start + 7,
            auto_executable=True,
            estimated_hours=3.0,
        ))

        return tasks

    def _generate_phase3_tasks(
        self, plan_id: UUID, target_days: int, audit_type: str,
    ) -> list[AuditTask]:
        """Generate Phase 3 tasks: Final Review & Documentation."""
        tasks: list[AuditTask] = []
        phase_start = min(21, (target_days * 2) // 3 + 1)

        tasks.append(AuditTask(
            title="Prepare tax computation (Income Tax)",
            description=(
                "Compute total income and tax liability under Income Tax Act. "
                "Include: business income computation, capital gains, other sources, "
                "set-off/carry-forward of losses, deductions (Chapter VI-A), "
                "MAT/AMT computation if applicable, advance tax computation."
            ),
            category=TaskCategory.TAX_COMPUTATION,
            priority=TaskPriority.HIGH,
            assigned_to="audit_agent",
            day_number=phase_start,
            auto_executable=True,
            estimated_hours=6.0,
        ))

        tasks.append(AuditTask(
            title="Prepare depreciation schedule (IT Act & Companies Act)",
            description=(
                "Compute depreciation as per Income Tax Act (WDV method, block of assets) "
                "and Companies Act (SLM/WDV as per Schedule II). "
                "Reconcile the two computations. Account for additions, disposals, "
                "and additional depreciation claims."
            ),
            category=TaskCategory.TAX_COMPUTATION,
            priority=TaskPriority.MEDIUM,
            assigned_to="audit_agent",
            day_number=phase_start + 1,
            auto_executable=True,
            estimated_hours=4.0,
        ))

        if audit_type in ("statutory", "tax"):
            tasks.append(AuditTask(
                title="Prepare related party transaction schedule",
                description=(
                    "Compile all transactions with related parties as defined under "
                    "Section 2(76) of Companies Act and Section 40A(2) of IT Act. "
                    "Verify arm's length pricing. Prepare Form AOC-2 details."
                ),
                category=TaskCategory.DOCUMENTATION,
                priority=TaskPriority.HIGH,
                assigned_to="audit_agent",
                day_number=phase_start + 3,
                auto_executable=False,
                estimated_hours=4.0,
            ))

        tasks.append(AuditTask(
            title="Internal control documentation and testing",
            description=(
                "Document key internal controls over financial reporting. "
                "Test controls for: revenue recognition, purchase authorization, "
                "bank payment approvals, journal entry authorization, "
                "and inventory management."
            ),
            category=TaskCategory.INTERNAL_CONTROLS,
            priority=TaskPriority.MEDIUM,
            assigned_to="audit_agent",
            day_number=phase_start + 5,
            auto_executable=False,
            estimated_hours=6.0,
        ))

        tasks.append(AuditTask(
            title="Compile audit working paper package",
            description=(
                "Assemble complete audit working paper file: "
                "trial balance, lead schedules, supporting schedules, "
                "bank reconciliations, tax computations, compliance checklists, "
                "management representation letter draft, and analytical review notes."
            ),
            category=TaskCategory.DOCUMENTATION,
            priority=TaskPriority.CRITICAL,
            assigned_to="audit_agent",
            day_number=phase_start + 7,
            auto_executable=True,
            estimated_hours=8.0,
        ))

        tasks.append(AuditTask(
            title="Partner review and sign-off preparation",
            description=(
                "Prepare summary of key findings, risk areas, and unresolved items "
                "for partner review. Include: significant audit adjustments, "
                "contingent liabilities, subsequent events, going concern assessment, "
                "and CARO 2020 reporting requirements."
            ),
            category=TaskCategory.PARTNER_REVIEW,
            priority=TaskPriority.CRITICAL,
            assigned_to=None,  # Requires human
            day_number=target_days - 1,
            auto_executable=False,
            estimated_hours=4.0,
        ))

        return tasks

    # ── Task Execution ───────────────────────────────────────────────────

    async def _execute_plan(self, plan_id: UUID) -> None:
        """Execute plan tasks autonomously with checkpoint pauses.

        This runs in the background and processes tasks sequentially by day.
        At each checkpoint, the agent pauses and waits for human approval.
        """
        plan = _plan_store.get(plan_id)
        if plan is None:
            return

        logger.info("plan_execution_started", plan_id=str(plan_id))

        sorted_tasks = sorted(plan.tasks, key=lambda t: (t.day_number, t.priority != TaskPriority.CRITICAL))

        for task in sorted_tasks:
            # Check if plan has been paused or cancelled
            plan = _plan_store.get(plan_id)
            if plan is None or plan.status in {PlanStatus.PAUSED, PlanStatus.CANCELLED}:
                logger.info("plan_execution_stopped", plan_id=str(plan_id), reason=plan.status if plan else "not_found")
                return

            # Check for blocking checkpoint
            checkpoint = self._get_active_checkpoint(plan, task.day_number)
            if checkpoint and not checkpoint.approved:
                plan.status = PlanStatus.AWAITING_REVIEW
                plan.next_checkpoint = checkpoint
                logger.info(
                    "plan_awaiting_checkpoint",
                    plan_id=str(plan_id),
                    checkpoint_id=str(checkpoint.id),
                    checkpoint_title=checkpoint.title,
                )
                return  # Stop execution until checkpoint is approved

            # Check task dependencies
            if not self._are_dependencies_met(plan, task):
                task.status = TaskStatus.BLOCKED
                task.blockers.append(Blocker(
                    description="Dependent tasks not yet completed.",
                    escalation_level=EscalationLevel.STAFF,
                ))
                continue

            # Execute auto-executable tasks
            if task.auto_executable:
                await self._execute_task(plan, task)
            else:
                task.status = TaskStatus.AWAITING_REVIEW
                logger.info(
                    "task_requires_human",
                    plan_id=str(plan_id),
                    task_id=str(task.id),
                    task_title=task.title,
                )

            self._update_plan_progress(plan)

        # Check if all tasks are done
        if all(t.status in {TaskStatus.COMPLETED, TaskStatus.SKIPPED} for t in plan.tasks):
            plan.status = PlanStatus.COMPLETED
            plan.completed_at = datetime.utcnow()
            plan.progress_pct = 100.0
            logger.info("plan_completed", plan_id=str(plan_id))

    async def _execute_task(self, plan: AuditPlan, task: AuditTask) -> None:
        """Execute a single audit task autonomously.

        Simulates task execution with appropriate evidence generation.
        In production, this would call specific verification engines.
        """
        task.status = TaskStatus.IN_PROGRESS
        task.started_at = datetime.utcnow()

        logger.info(
            "task_execution_started",
            plan_id=str(plan.id),
            task_id=str(task.id),
            task_title=task.title,
            category=task.category,
        )

        try:
            # Simulate task execution (in production: call actual verification engines)
            await asyncio.sleep(0.1)  # Non-blocking yield

            # Generate evidence based on task category
            evidence = self._generate_task_evidence(task)
            task.evidence_refs.extend(evidence)

            task.status = TaskStatus.COMPLETED
            task.completed_at = datetime.utcnow()
            task.actual_hours = task.estimated_hours * 0.8  # Simulated actual time

            logger.info(
                "task_completed",
                plan_id=str(plan.id),
                task_id=str(task.id),
                evidence_count=len(evidence),
            )

        except Exception as exc:
            task.status = TaskStatus.FAILED
            task.blockers.append(Blocker(
                description=f"Task execution failed: {exc}",
                escalation_level=EscalationLevel.MANAGER,
            ))
            plan.escalations.append(
                f"Task '{task.title}' failed and requires manual intervention: {exc}"
            )
            logger.error(
                "task_execution_failed",
                plan_id=str(plan.id),
                task_id=str(task.id),
                error=str(exc),
            )

    def _generate_task_evidence(self, task: AuditTask) -> list[EvidenceRef]:
        """Generate evidence artifacts for a completed task."""
        evidence: list[EvidenceRef] = []

        match task.category:
            case TaskCategory.BANK_RECONCILIATION:
                evidence.append(EvidenceRef(
                    type="reconciliation",
                    name=f"Bank Reconciliation Statement - {task.title}",
                    verified=True,
                    notes="Auto-generated by Axiom reconciliation engine.",
                ))
            case TaskCategory.INVOICE_VERIFICATION:
                evidence.append(EvidenceRef(
                    type="report",
                    name=f"Invoice Matching Report - {task.title}",
                    verified=True,
                    notes="Invoices matched against GST portal data.",
                ))
            case TaskCategory.GST_FILING_REVIEW:
                evidence.append(EvidenceRef(
                    type="report",
                    name=f"GST Reconciliation Report - {task.title}",
                    verified=True,
                    notes="GSTR-1/3B/2B reconciliation completed.",
                ))
            case TaskCategory.TDS_COMPLIANCE:
                evidence.append(EvidenceRef(
                    type="report",
                    name=f"TDS Compliance Report - {task.title}",
                    verified=True,
                    notes="TDS deductions reconciled with Form 26AS.",
                ))
            case TaskCategory.TAX_COMPUTATION:
                evidence.append(EvidenceRef(
                    type="document",
                    name=f"Tax Computation - {task.title}",
                    verified=False,
                    notes="Requires partner review before finalization.",
                ))
            case _:
                evidence.append(EvidenceRef(
                    type="document",
                    name=f"Working Paper - {task.title}",
                    verified=False,
                ))

        return evidence

    # ── Checkpoint Management ────────────────────────────────────────────

    def _get_active_checkpoint(
        self, plan: AuditPlan, current_day: int,
    ) -> Checkpoint | None:
        """Get the next unapproved checkpoint that blocks the current day."""
        for cp in sorted(plan.checkpoints, key=lambda c: c.day_number):
            if cp.day_number <= current_day and cp.requires_review and not cp.approved:
                return cp
        return None

    async def approve_checkpoint(
        self,
        plan_id: UUID,
        checkpoint_id: UUID,
        approval: CheckpointApproval,
    ) -> AuditPlan:
        """Process a checkpoint approval or rejection.

        If approved, resume plan execution. If rejected, pause and add feedback.
        """
        plan = _plan_store.get(plan_id)
        if plan is None:
            msg = f"Plan '{plan_id}' not found"
            raise ValueError(msg)

        checkpoint = next((cp for cp in plan.checkpoints if cp.id == checkpoint_id), None)
        if checkpoint is None:
            msg = f"Checkpoint '{checkpoint_id}' not found in plan"
            raise ValueError(msg)

        if approval.approved:
            checkpoint.approved = True
            checkpoint.approved_at = datetime.utcnow()
            checkpoint.approved_by = approval.reviewer
            checkpoint.feedback = approval.feedback

            plan.status = PlanStatus.ACTIVE
            plan.next_checkpoint = None

            logger.info(
                "checkpoint_approved",
                plan_id=str(plan_id),
                checkpoint_id=str(checkpoint_id),
                reviewer=approval.reviewer,
            )

            # Resume execution
            asyncio.create_task(self._execute_plan(plan_id))

        else:
            checkpoint.feedback = approval.feedback
            plan.status = PlanStatus.PAUSED
            plan.escalations.append(
                f"Checkpoint '{checkpoint.title}' rejected by {approval.reviewer}: "
                f"{approval.feedback or 'No feedback provided'}"
            )

            logger.info(
                "checkpoint_rejected",
                plan_id=str(plan_id),
                checkpoint_id=str(checkpoint_id),
                reviewer=approval.reviewer,
                feedback=approval.feedback,
            )

        return plan

    # ── Progress Tracking ────────────────────────────────────────────────

    def _update_plan_progress(self, plan: AuditPlan) -> None:
        """Recalculate plan progress metrics."""
        total = len(plan.tasks)
        if total == 0:
            return

        completed = sum(1 for t in plan.tasks if t.status == TaskStatus.COMPLETED)
        blocked = sum(1 for t in plan.tasks if t.status == TaskStatus.BLOCKED)

        plan.total_tasks = total
        plan.completed_tasks = completed
        plan.blocked_tasks = blocked
        plan.progress_pct = round((completed / total) * 100, 1)

    def _are_dependencies_met(self, plan: AuditPlan, task: AuditTask) -> bool:
        """Check if all task dependencies have been completed."""
        if not task.depends_on:
            return True

        task_map = {t.id: t for t in plan.tasks}
        for dep_id in task.depends_on:
            dep_task = task_map.get(dep_id)
            if dep_task is None or dep_task.status != TaskStatus.COMPLETED:
                return False
        return True

    async def get_plan_status(self, plan_id: UUID) -> PlanStatusResponse:
        """Get current plan status with progress summary."""
        plan = _plan_store.get(plan_id)
        if plan is None:
            msg = f"Plan '{plan_id}' not found"
            raise ValueError(msg)

        # Determine current phase
        completed_phases = 0
        for ms in plan.milestones:
            if ms.completed:
                completed_phases += 1

        phase_names = [
            "Data Collection & Reconciliation",
            "Compliance Verification",
            "Final Review & Documentation",
        ]
        current_phase = phase_names[min(completed_phases, len(phase_names) - 1)]

        # Determine next action
        if plan.status == PlanStatus.AWAITING_REVIEW and plan.next_checkpoint:
            next_action = f"Awaiting review: {plan.next_checkpoint.title}"
        elif plan.blocked_tasks > 0:
            next_action = f"{plan.blocked_tasks} task(s) blocked - resolve dependencies"
        elif plan.status == PlanStatus.ACTIVE:
            pending = [t for t in plan.tasks if t.status == TaskStatus.PENDING]
            if pending:
                next_action = f"Next: {pending[0].title}"
            else:
                next_action = "All tasks in progress or complete"
        else:
            next_action = f"Plan status: {plan.status}"

        return PlanStatusResponse(
            plan_id=plan.id,
            status=plan.status,
            progress_pct=plan.progress_pct,
            total_tasks=plan.total_tasks,
            completed_tasks=plan.completed_tasks,
            blocked_tasks=plan.blocked_tasks,
            current_phase=current_phase,
            next_action=next_action,
            escalations=plan.escalations,
            estimated_completion=plan.target_completion_at,
        )

    # ── Escalation ───────────────────────────────────────────────────────

    async def check_escalations(self, plan_id: UUID) -> list[str]:
        """Check for items that need partner-level escalation.

        Auto-flags:
          - Tasks blocked for more than the configured timeout
          - Critical-severity findings
          - Checkpoint reviews past due
        """
        plan = _plan_store.get(plan_id)
        if plan is None:
            return []

        timeout = timedelta(hours=self._settings.agent_checkpoint_timeout_hours)
        now = datetime.utcnow()
        new_escalations: list[str] = []

        # Check blocked tasks
        for task in plan.tasks:
            if task.status == TaskStatus.BLOCKED:
                for blocker in task.blockers:
                    if not blocker.resolved and (now - blocker.blocking_since) > timeout:
                        escalation_msg = (
                            f"ESCALATION: Task '{task.title}' has been blocked for "
                            f">{self._settings.agent_checkpoint_timeout_hours} hours. "
                            f"Blocker: {blocker.description}"
                        )
                        if escalation_msg not in plan.escalations:
                            plan.escalations.append(escalation_msg)
                            new_escalations.append(escalation_msg)
                            blocker.escalation_level = EscalationLevel.PARTNER

        # Check overdue checkpoints
        for cp in plan.checkpoints:
            if cp.requires_review and not cp.approved:
                if plan.started_at:
                    expected_date = plan.started_at + timedelta(days=cp.day_number)
                    if now > expected_date + timeout:
                        escalation_msg = (
                            f"ESCALATION: Checkpoint '{cp.title}' is overdue. "
                            f"Expected by day {cp.day_number}, now past deadline."
                        )
                        if escalation_msg not in plan.escalations:
                            plan.escalations.append(escalation_msg)
                            new_escalations.append(escalation_msg)

        return new_escalations


# ── Module-level singleton ───────────────────────────────────────────────────

_agent_instance: AuditReadinessAgent | None = None


def get_audit_agent() -> AuditReadinessAgent:
    """Return singleton audit readiness agent instance."""
    global _agent_instance
    if _agent_instance is None:
        _agent_instance = AuditReadinessAgent()
    return _agent_instance
