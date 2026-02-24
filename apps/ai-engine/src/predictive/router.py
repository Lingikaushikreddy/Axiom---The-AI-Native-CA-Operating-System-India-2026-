"""
Axiom AI Engine - Predictive Analytics API Router.

Endpoints for GST liability forecasting, seasonal trend analysis,
and cash flow prediction for Indian CA compliance workflows.
"""

from __future__ import annotations

from typing import Any

import structlog
from fastapi import APIRouter, HTTPException, Query, status

from config import get_settings
from predictive.engine import get_predictive_engine
from predictive.models import (
    CashFlowForecast,
    GSTLiabilityForecast,
    GSTLiabilityRequest,
    TrendAnalysisResult,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

router = APIRouter()

# ── Mock data store (production: fetch from Axiom backend API) ──────────────

_client_data_store: dict[str, list[dict[str, Any]]] = {}


def _get_client_historical_data(client_id: str) -> list[dict[str, Any]]:
    """Retrieve historical data for a client.

    In production, this fetches from the Axiom backend API.
    Returns sample data for demonstration when no data exists.
    """
    if client_id in _client_data_store:
        return _client_data_store[client_id]

    # Generate sample historical data for demonstration
    import random
    random.seed(hash(client_id) % 2**32)

    data: list[dict[str, Any]] = []
    base_liability = random.uniform(50000, 500000)

    for year in [2024, 2025]:
        for month in range(1, 13):
            seasonal = 1.15 if month in {10, 11, 12, 1, 3} else (
                0.85 if month in {6, 7} else 1.0
            )
            noise = random.uniform(0.9, 1.1)
            output_tax = base_liability * seasonal * noise
            input_tax = output_tax * random.uniform(0.5, 0.8)
            net_liability = output_tax - input_tax

            data.append({
                "period": f"{year}-{month:02d}",
                "output_tax": round(output_tax, 2),
                "input_tax": round(input_tax, 2),
                "net_liability": round(net_liability, 2),
                "inflows": round(output_tax * 1.2, 2),
                "outflows": round(output_tax * 0.9, 2),
            })

    _client_data_store[client_id] = data
    return data


# ── GST Liability Forecast ──────────────────────────────────────────────────

@router.post(
    "/gst-liability",
    response_model=GSTLiabilityForecast,
    summary="Forecast GST liability",
    description=(
        "Generate a forward-looking GST liability forecast using Gradient Boosting "
        "ensemble with time-series decomposition. Accounts for seasonal patterns, "
        "credit utilization, and filing history specific to Indian GST compliance."
    ),
)
async def forecast_gst_liability(
    request: GSTLiabilityRequest,
) -> GSTLiabilityForecast:
    """Forecast GST liability for a client based on historical filing data.

    The model considers:
      - Seasonal business patterns (festive season, monsoon, FY-end)
      - Input tax credit utilization trends
      - Filing regularity and timing patterns
      - Year-over-year growth trends
    """
    logger.info(
        "gst_liability_forecast_requested",
        client_id=request.client_id,
        data_points=len(request.historical_data),
        horizon_days=request.horizon_days,
    )

    engine = get_predictive_engine()

    try:
        forecast = await engine.forecast_gst_liability(
            client_id=request.client_id,
            historical_data=request.historical_data,
            horizon_days=request.horizon_days,
        )
        return forecast
    except Exception as exc:
        logger.error(
            "gst_liability_forecast_failed",
            client_id=request.client_id,
            error=str(exc),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Forecast generation failed: {exc}",
        ) from exc


# ── Seasonal Trend Analysis ─────────────────────────────────────────────────

@router.get(
    "/trends/{client_id}",
    response_model=TrendAnalysisResult,
    summary="Analyze seasonal trends",
    description=(
        "Perform time-series decomposition on a client's financial data to "
        "identify seasonal patterns, overall trends, and year-over-year changes. "
        "Uses additive decomposition (Y = Trend + Seasonal + Residual)."
    ),
)
async def get_seasonal_trends(
    client_id: str,
    periods: int = Query(
        default=24,
        ge=6,
        le=60,
        description="Number of monthly periods to analyze.",
    ),
) -> TrendAnalysisResult:
    """Analyze seasonal trends for a client's GST filing history.

    Returns decomposed trend, seasonal, and residual components with
    year-over-year comparisons.
    """
    logger.info("trend_analysis_requested", client_id=client_id, periods=periods)

    data = _get_client_historical_data(client_id)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No historical data found for client '{client_id}'.",
        )

    # Limit to requested periods
    data = data[-periods:]

    engine = get_predictive_engine()
    try:
        result = await engine.analyze_trends(client_id, data)
        return result
    except Exception as exc:
        logger.error("trend_analysis_failed", client_id=client_id, error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Trend analysis failed: {exc}",
        ) from exc


# ── Cash Flow Forecast ──────────────────────────────────────────────────────

@router.get(
    "/cashflow/{client_id}",
    response_model=CashFlowForecast,
    summary="Forecast cash flow",
    description=(
        "Generate a daily cash flow forecast accounting for regular business "
        "inflows/outflows, GST payment deadlines (20th of each month), "
        "advance tax dates, and seasonal patterns."
    ),
)
async def get_cashflow_forecast(
    client_id: str,
    horizon_days: int = Query(
        default=30,
        ge=7,
        le=180,
        description="Forecast horizon in days.",
    ),
) -> CashFlowForecast:
    """Forecast daily cash flow for a client over the specified horizon.

    Identifies potential cash crunches and recommends actions to maintain
    healthy cash positions around GST and advance tax payment dates.
    """
    logger.info(
        "cashflow_forecast_requested",
        client_id=client_id,
        horizon_days=horizon_days,
    )

    data = _get_client_historical_data(client_id)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No historical data found for client '{client_id}'.",
        )

    engine = get_predictive_engine()
    try:
        result = await engine.forecast_cashflow(
            client_id=client_id,
            data=data,
            horizon_days=horizon_days,
        )
        return result
    except Exception as exc:
        logger.error("cashflow_forecast_failed", client_id=client_id, error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Cash flow forecast failed: {exc}",
        ) from exc
