"""
Axiom AI Engine - Anomaly Detection API Router.

Endpoints for scanning invoices for anomalies, managing alerts,
and reviewing risk assessments for Indian CA compliance.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

import structlog
from fastapi import APIRouter, HTTPException, Query, status

from anomaly.engine import get_anomaly_engine
from anomaly.models import (
    AlertStatus,
    AlertUpdateRequest,
    AnomalyAlert,
    ScanRequest,
    ScanResult,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

router = APIRouter()

# ── In-memory alert store (production: use Redis/PostgreSQL) ────────────────

_alert_store: dict[UUID, AnomalyAlert] = {}
_client_alerts: dict[str, list[UUID]] = {}


# ── Invoice Scanning ────────────────────────────────────────────────────────

@router.post(
    "/scan",
    response_model=ScanResult,
    summary="Scan invoices for anomalies",
    description=(
        "Upload a set of invoices for comprehensive anomaly scanning. "
        "Detects duplicate invoices, circular trading patterns, suspicious "
        "amounts, timing anomalies, GSTIN issues, and statistical outliers. "
        "Returns risk-scored alerts with evidence and recommended actions."
    ),
)
async def scan_invoices(request: ScanRequest) -> ScanResult:
    """Scan a batch of invoices for anomalies and compliance risks.

    The engine runs multiple detection layers:
      1. Duplicate detection (fuzzy matching on vendor + amount + date)
      2. Circular trading detection (graph cycle analysis on GSTINs)
      3. Suspicious pattern detection (timing, amounts, GSTIN format)
      4. Statistical outlier detection (Isolation Forest)

    Each detected anomaly is risk-scored and includes evidence artifacts.
    """
    logger.info(
        "anomaly_scan_requested",
        client_id=request.client_id,
        invoice_count=len(request.invoices),
        scan_types=[t.value for t in request.scan_types] if request.scan_types else "all",
        sensitivity=request.sensitivity,
    )

    if len(request.invoices) > 10_000:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Maximum 10,000 invoices per scan request.",
        )

    engine = get_anomaly_engine()

    try:
        result = await engine.scan_invoices(
            client_id=request.client_id,
            invoices=request.invoices,
            scan_types=request.scan_types,
            sensitivity=request.sensitivity,
        )

        # Persist alerts to the in-memory store
        for alert in result.alerts:
            _alert_store[alert.id] = alert
            _client_alerts.setdefault(request.client_id, []).append(alert.id)

        logger.info(
            "anomaly_scan_completed",
            client_id=request.client_id,
            anomalies_found=result.anomalies_found,
            overall_risk=result.risk_summary.overall_risk_score,
        )

        return result

    except Exception as exc:
        logger.error(
            "anomaly_scan_failed",
            client_id=request.client_id,
            error=str(exc),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Anomaly scan failed: {exc}",
        ) from exc


# ── Alert Management ────────────────────────────────────────────────────────

@router.get(
    "/alerts/{client_id}",
    response_model=list[AnomalyAlert],
    summary="Get active alerts for a client",
    description=(
        "Retrieve all anomaly alerts for a specific client. "
        "Supports filtering by status and severity."
    ),
)
async def get_client_alerts(
    client_id: str,
    alert_status: AlertStatus | None = Query(
        default=None,
        description="Filter by alert status.",
    ),
    min_risk_score: float = Query(
        default=0.0,
        ge=0.0,
        le=100.0,
        description="Minimum risk score filter.",
    ),
    limit: int = Query(
        default=50,
        ge=1,
        le=500,
        description="Maximum number of alerts to return.",
    ),
    offset: int = Query(
        default=0,
        ge=0,
        description="Pagination offset.",
    ),
) -> list[AnomalyAlert]:
    """Get anomaly alerts for a client with optional filtering.

    Returns alerts sorted by risk score (highest first).
    """
    alert_ids = _client_alerts.get(client_id, [])

    if not alert_ids:
        return []

    alerts: list[AnomalyAlert] = []
    for alert_id in alert_ids:
        alert = _alert_store.get(alert_id)
        if alert is None:
            continue
        # Apply filters
        if alert_status and alert.status != alert_status:
            continue
        if alert.risk_score < min_risk_score:
            continue
        alerts.append(alert)

    # Sort by risk score descending
    alerts.sort(key=lambda a: a.risk_score, reverse=True)

    # Apply pagination
    return alerts[offset : offset + limit]


@router.put(
    "/alerts/{alert_id}",
    response_model=AnomalyAlert,
    summary="Update alert status",
    description=(
        "Acknowledge, dismiss, or resolve an anomaly alert. "
        "Used by CAs during their review workflow."
    ),
)
async def update_alert(
    alert_id: UUID,
    update: AlertUpdateRequest,
) -> AnomalyAlert:
    """Update the status of an anomaly alert.

    Valid transitions:
      - active -> acknowledged, investigating, dismissed
      - acknowledged -> investigating, resolved, dismissed
      - investigating -> resolved, dismissed
    """
    alert = _alert_store.get(alert_id)
    if alert is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Alert '{alert_id}' not found.",
        )

    # Validate status transitions
    valid_transitions: dict[AlertStatus, set[AlertStatus]] = {
        AlertStatus.ACTIVE: {
            AlertStatus.ACKNOWLEDGED, AlertStatus.INVESTIGATING, AlertStatus.DISMISSED,
        },
        AlertStatus.ACKNOWLEDGED: {
            AlertStatus.INVESTIGATING, AlertStatus.RESOLVED, AlertStatus.DISMISSED,
        },
        AlertStatus.INVESTIGATING: {
            AlertStatus.RESOLVED, AlertStatus.DISMISSED,
        },
        AlertStatus.DISMISSED: set(),
        AlertStatus.RESOLVED: set(),
    }

    allowed = valid_transitions.get(alert.status, set())
    if update.status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Cannot transition from '{alert.status}' to '{update.status}'. "
                f"Valid transitions: {', '.join(s.value for s in allowed) or 'none'}."
            ),
        )

    # Apply update
    alert.status = update.status

    if update.status in {AlertStatus.ACKNOWLEDGED, AlertStatus.INVESTIGATING}:
        alert.acknowledged_at = datetime.utcnow()
        alert.acknowledged_by = update.acknowledged_by

    if update.status == AlertStatus.RESOLVED:
        alert.resolved_at = datetime.utcnow()

    logger.info(
        "alert_updated",
        alert_id=str(alert_id),
        new_status=update.status,
        by=update.acknowledged_by,
    )

    return alert
