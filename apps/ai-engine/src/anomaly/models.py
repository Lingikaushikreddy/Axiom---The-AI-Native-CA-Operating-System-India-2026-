"""
Axiom AI Engine - Anomaly Detection Pydantic Models.

Data models for invoice anomaly scanning, alert management,
and risk scoring for Indian CA compliance workflows.
"""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from pydantic import BaseModel, Field


class AnomalyType(StrEnum):
    """Classification of anomaly types detected in invoice data."""

    DUPLICATE_INVOICE = "duplicate"
    CIRCULAR_TRADING = "circular"
    SUSPICIOUS_PATTERN = "suspicious"
    AMOUNT_OUTLIER = "amount_outlier"
    TIMING_ANOMALY = "timing_anomaly"
    GSTIN_ANOMALY = "gstin_anomaly"
    FREQUENCY_ANOMALY = "frequency_anomaly"


class Severity(StrEnum):
    """Alert severity levels aligned with audit risk assessment."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class AlertStatus(StrEnum):
    """Lifecycle status of an anomaly alert."""

    ACTIVE = "active"
    ACKNOWLEDGED = "acknowledged"
    INVESTIGATING = "investigating"
    DISMISSED = "dismissed"
    RESOLVED = "resolved"


# ── Evidence Models ─────────────────────────────────────────────────────────

class EvidenceItem(BaseModel):
    """A piece of evidence supporting an anomaly finding."""

    type: str = Field(
        ...,
        description="Evidence type: 'invoice', 'transaction', 'pattern', 'graph_edge'.",
    )
    description: str = Field(..., description="Human-readable description of the evidence.")
    reference_id: str | None = Field(
        default=None,
        description="Reference to the source document/record.",
    )
    data: dict = Field(
        default_factory=dict,
        description="Structured evidence data.",
    )


class AffectedInvoice(BaseModel):
    """Invoice identified as part of an anomaly."""

    invoice_id: str
    invoice_number: str | None = None
    vendor_name: str | None = None
    vendor_gstin: str | None = None
    amount: float = Field(default=0.0, ge=0)
    date: datetime | None = None
    role: str = Field(
        default="primary",
        description="Role in the anomaly: 'primary', 'duplicate', 'counterparty'.",
    )


# ── Alert Models ────────────────────────────────────────────────────────────

class AnomalyAlert(BaseModel):
    """An anomaly alert raised by the detection engine."""

    id: UUID = Field(default_factory=uuid4)
    type: AnomalyType
    severity: Severity
    status: AlertStatus = AlertStatus.ACTIVE
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1, max_length=2000)
    risk_score: float = Field(
        ...,
        ge=0.0,
        le=100.0,
        description="Numeric risk score (0-100). Higher = more risky.",
    )
    evidence: list[EvidenceItem] = Field(default_factory=list)
    affected_invoices: list[AffectedInvoice] = Field(default_factory=list)
    recommended_action: str = Field(
        default="",
        max_length=1000,
        description="Suggested action for the CA to take.",
    )
    client_id: str | None = None
    detected_at: datetime = Field(default_factory=datetime.utcnow)
    acknowledged_at: datetime | None = None
    acknowledged_by: str | None = None
    resolved_at: datetime | None = None


class AlertUpdateRequest(BaseModel):
    """Request to update an alert's status."""

    status: AlertStatus
    notes: str | None = Field(default=None, max_length=1000)
    acknowledged_by: str | None = None


# ── Scan Models ─────────────────────────────────────────────────────────────

class InvoiceInput(BaseModel):
    """Input invoice for anomaly scanning."""

    invoice_id: str
    invoice_number: str | None = None
    vendor_name: str
    vendor_gstin: str | None = None
    buyer_gstin: str | None = None
    amount: float = Field(..., ge=0)
    tax_amount: float = Field(default=0.0, ge=0)
    date: datetime
    category: str | None = None


class ScanRequest(BaseModel):
    """Request to scan a set of invoices for anomalies."""

    client_id: str = Field(..., min_length=1, max_length=100)
    invoices: list[InvoiceInput] = Field(..., min_length=1)
    scan_types: list[AnomalyType] | None = Field(
        default=None,
        description="Specific anomaly types to scan for. None = scan all.",
    )
    sensitivity: float = Field(
        default=0.5,
        ge=0.0,
        le=1.0,
        description="Detection sensitivity (0=lenient, 1=strict).",
    )


class RiskSummary(BaseModel):
    """Summary of risk distribution across severity levels."""

    low: int = 0
    medium: int = 0
    high: int = 0
    critical: int = 0
    overall_risk_score: float = Field(
        default=0.0,
        ge=0.0,
        le=100.0,
        description="Aggregate risk score for the entire scan.",
    )


class ScanResult(BaseModel):
    """Result of an anomaly scan operation."""

    client_id: str
    total_scanned: int = Field(default=0, ge=0)
    anomalies_found: int = Field(default=0, ge=0)
    risk_summary: RiskSummary = Field(default_factory=RiskSummary)
    alerts: list[AnomalyAlert] = Field(default_factory=list)
    scan_duration_ms: float = Field(default=0.0, ge=0)
    scanned_at: datetime = Field(default_factory=datetime.utcnow)
