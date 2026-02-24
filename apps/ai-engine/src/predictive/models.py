"""
Axiom AI Engine - Predictive Analytics Pydantic Models.

Data models for GST liability forecasting, seasonal trend analysis,
and cash flow prediction for Indian CA firms.
"""

from __future__ import annotations

from datetime import date, datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field


class TrendDirection(StrEnum):
    """Direction of a detected trend."""

    INCREASING = "increasing"
    DECREASING = "decreasing"
    STABLE = "stable"
    CYCLICAL = "cyclical"


class RiskLevel(StrEnum):
    """Risk classification levels."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ConfidenceInterval(BaseModel):
    """Statistical confidence interval for a prediction."""

    lower: float = Field(..., description="Lower bound of the interval.")
    upper: float = Field(..., description="Upper bound of the interval.")
    confidence_level: float = Field(
        default=0.95,
        ge=0.5,
        le=0.99,
        description="Confidence level (e.g. 0.95 for 95%).",
    )


class ContributingFactor(BaseModel):
    """A factor contributing to a prediction outcome."""

    name: str = Field(..., description="Factor name (e.g., 'seasonal_index', 'credit_utilization').")
    impact: float = Field(
        ...,
        description="Impact magnitude (-1.0 to 1.0). Positive increases prediction.",
    )
    description: str = Field(..., description="Human-readable explanation of the factor.")


# ── GST Liability Forecast ──────────────────────────────────────────────────

class GSTLiabilityRequest(BaseModel):
    """Request to forecast GST liability for a client."""

    client_id: str = Field(..., min_length=1, max_length=100)
    historical_data: list[dict[str, Any]] = Field(
        ...,
        min_length=1,
        description=(
            "Historical GST filing data. Each entry should contain: "
            "period (YYYY-MM), output_tax, input_tax, net_liability."
        ),
    )
    horizon_days: int | None = Field(
        default=None,
        ge=1,
        le=365,
        description="Forecast horizon in days. Defaults to config value.",
    )


class GSTLiabilityForecast(BaseModel):
    """GST liability forecast result."""

    client_id: str
    predicted_amount: float = Field(..., description="Predicted net GST liability in INR.")
    confidence_interval: ConfidenceInterval
    contributing_factors: list[ContributingFactor] = Field(default_factory=list)
    forecast_date: date = Field(..., description="Date the forecast is for.")
    forecast_horizon_days: int
    model_version: str = Field(default="v1.0.0")
    training_samples_used: int = Field(default=0, ge=0)
    created_at: datetime = Field(default_factory=datetime.utcnow)


# ── Seasonal Trend ──────────────────────────────────────────────────────────

class SeasonalTrend(BaseModel):
    """Seasonal trend analysis result for a single period."""

    period: str = Field(..., description="Period identifier (e.g. 'Q1', 'Mar', 'FY2025-Q3').")
    trend_direction: TrendDirection
    magnitude: float = Field(
        ...,
        description="Magnitude of the trend as a multiplier (e.g. 1.15 = 15% increase).",
    )
    seasonal_component: float = Field(
        ...,
        description="Seasonal adjustment factor isolated from the overall trend.",
    )
    residual: float = Field(
        default=0.0,
        description="Unexplained variation after removing trend and seasonal components.",
    )
    yoy_change_pct: float | None = Field(
        default=None,
        description="Year-over-year percentage change, if prior year data exists.",
    )


class TrendAnalysisResult(BaseModel):
    """Complete trend analysis response."""

    client_id: str
    trends: list[SeasonalTrend] = Field(default_factory=list)
    overall_direction: TrendDirection = TrendDirection.STABLE
    forecast_next_period: float | None = Field(
        default=None,
        description="Predicted value for the next period.",
    )
    analysis_period: str = Field(
        default="",
        description="Period range analyzed (e.g. 'Apr 2024 - Mar 2025').",
    )
    decomposition_method: str = Field(default="additive")


# ── Cash Flow Forecast ──────────────────────────────────────────────────────

class CashFlowEntry(BaseModel):
    """A single cash flow projection entry."""

    date: date
    inflows: float = Field(default=0.0, ge=0, description="Expected cash inflows in INR.")
    outflows: float = Field(default=0.0, ge=0, description="Expected cash outflows in INR.")
    net_position: float = Field(default=0.0, description="Net cash position (inflows - outflows).")
    cumulative_position: float = Field(default=0.0, description="Running cumulative position.")
    category_breakdown: dict[str, float] = Field(
        default_factory=dict,
        description="Breakdown by category (e.g., 'gst_payment', 'vendor_payments').",
    )


class RiskFlag(BaseModel):
    """A risk flag identified in cash flow analysis."""

    risk_level: RiskLevel
    description: str
    affected_period: str = Field(..., description="Period when the risk materializes.")
    recommended_action: str


class CashFlowForecast(BaseModel):
    """Cash flow forecast result."""

    client_id: str
    entries: list[CashFlowEntry] = Field(default_factory=list)
    total_inflows: float = Field(default=0.0, ge=0)
    total_outflows: float = Field(default=0.0, ge=0)
    net_position: float = Field(default=0.0)
    risk_flags: list[RiskFlag] = Field(default_factory=list)
    forecast_horizon_days: int = Field(default=30)
    model_version: str = Field(default="v1.0.0")
    created_at: datetime = Field(default_factory=datetime.utcnow)
