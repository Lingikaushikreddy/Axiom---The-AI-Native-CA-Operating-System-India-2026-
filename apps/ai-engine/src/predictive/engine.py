"""
Axiom AI Engine - Predictive Analytics Engine.

Implements GST liability forecasting, seasonal trend decomposition,
and cash flow prediction using Gradient Boosting ensembles with
time-series decomposition tailored for Indian CA compliance cycles.

Key Features:
  - Feature engineering for GST filing patterns
  - Seasonal decomposition (additive model)
  - Gradient Boosting ensemble with confidence intervals
  - Model versioning for A/B testing
"""

from __future__ import annotations

import hashlib
import time
from datetime import date, datetime, timedelta
from typing import Any

import numpy as np
import pandas as pd
import structlog
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.model_selection import cross_val_score
from sklearn.preprocessing import StandardScaler

from config import get_settings
from predictive.models import (
    CashFlowEntry,
    CashFlowForecast,
    ConfidenceInterval,
    ContributingFactor,
    GSTLiabilityForecast,
    RiskFlag,
    RiskLevel,
    SeasonalTrend,
    TrendAnalysisResult,
    TrendDirection,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

# ── Indian Fiscal Calendar Constants ────────────────────────────────────────

# Indian financial year: April to March
# GST filing deadlines: GSTR-1 (11th), GSTR-3B (20th)
FY_START_MONTH = 4  # April
GSTR1_DEADLINE_DAY = 11
GSTR3B_DEADLINE_DAY = 20

# Months with typically higher business activity in India
HIGH_ACTIVITY_MONTHS = {10, 11, 12, 1, 3}  # Oct-Dec (festive), Jan, Mar (FY close)
LOW_ACTIVITY_MONTHS = {6, 7}  # Monsoon slowdown


class PredictiveEngine:
    """Gradient Boosting ensemble for GST liability and cash flow forecasting.

    The engine maintains versioned models per client, supports A/B testing
    between model versions, and generates human-readable explanations for
    each prediction.
    """

    def __init__(self) -> None:
        self._settings = get_settings()
        self._model_cache: dict[str, dict[str, Any]] = {}
        self._scaler = StandardScaler()

    # ── GST Liability Forecasting ────────────────────────────────────────

    async def forecast_gst_liability(
        self,
        client_id: str,
        historical_data: list[dict[str, Any]],
        horizon_days: int | None = None,
    ) -> GSTLiabilityForecast:
        """Forecast GST liability using Gradient Boosting with time-series features.

        Args:
            client_id: Unique client identifier.
            historical_data: List of dicts with keys: period, output_tax, input_tax, net_liability.
            horizon_days: Forecast horizon in days (defaults to config).

        Returns:
            GSTLiabilityForecast with predicted amount, confidence interval, and contributing factors.
        """
        start_time = time.perf_counter()
        horizon = horizon_days or self._settings.prediction_horizon_days

        logger.info(
            "gst_forecast_started",
            client_id=client_id,
            data_points=len(historical_data),
            horizon_days=horizon,
        )

        # Build DataFrame from historical data
        df = self._prepare_gst_dataframe(historical_data)

        if len(df) < self._settings.prediction_min_training_samples:
            # Not enough data: return heuristic-based estimate
            return self._heuristic_gst_forecast(client_id, df, horizon)

        # Feature engineering
        features_df = self._engineer_gst_features(df)

        # Train model
        model, feature_importances = self._train_gst_model(features_df)

        # Generate forecast
        forecast_features = self._generate_forecast_features(features_df, horizon)
        prediction = float(model.predict(forecast_features.reshape(1, -1))[0])

        # Confidence interval via quantile estimation
        confidence_interval = self._estimate_confidence_interval(
            model, features_df, forecast_features,
        )

        # Contributing factors from feature importances
        contributing_factors = self._explain_prediction(
            feature_importances, features_df.columns.tolist(),
        )

        forecast_date = date.today() + timedelta(days=horizon)
        model_version = self._compute_model_version(client_id, len(df))

        elapsed = round((time.perf_counter() - start_time) * 1000, 2)
        logger.info(
            "gst_forecast_completed",
            client_id=client_id,
            predicted_amount=prediction,
            time_ms=elapsed,
        )

        return GSTLiabilityForecast(
            client_id=client_id,
            predicted_amount=round(max(prediction, 0.0), 2),
            confidence_interval=confidence_interval,
            contributing_factors=contributing_factors,
            forecast_date=forecast_date,
            forecast_horizon_days=horizon,
            model_version=model_version,
            training_samples_used=len(df),
        )

    def _prepare_gst_dataframe(self, data: list[dict[str, Any]]) -> pd.DataFrame:
        """Convert raw historical data into a structured DataFrame."""
        df = pd.DataFrame(data)

        # Ensure required columns
        required_cols = {"period", "output_tax", "input_tax", "net_liability"}
        missing = required_cols - set(df.columns)
        if missing:
            # Fill missing columns with zeros
            for col in missing:
                df[col] = 0.0

        # Parse period to datetime
        if "period" in df.columns:
            df["date"] = pd.to_datetime(df["period"], format="%Y-%m", errors="coerce")
            df = df.dropna(subset=["date"]).sort_values("date").reset_index(drop=True)

        # Ensure numeric types
        for col in ["output_tax", "input_tax", "net_liability"]:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0)

        return df

    def _engineer_gst_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Extract features from historical GST data for model training.

        Features:
          - Temporal: month, quarter, is_fy_end, days_since_start
          - Seasonal: seasonal index, high/low activity flags
          - Financial: credit utilization ratio, liability trend, rolling averages
          - Filing: filing_regularity score
        """
        features = pd.DataFrame(index=df.index)

        # Temporal features
        features["month"] = df["date"].dt.month
        features["quarter"] = df["date"].dt.quarter
        features["is_fy_end"] = (df["date"].dt.month == 3).astype(int)
        features["is_fy_start"] = (df["date"].dt.month == 4).astype(int)
        features["days_in_month"] = df["date"].dt.days_in_month

        # Seasonal indicators
        features["is_festive_season"] = df["date"].dt.month.isin(HIGH_ACTIVITY_MONTHS).astype(int)
        features["is_monsoon"] = df["date"].dt.month.isin(LOW_ACTIVITY_MONTHS).astype(int)

        # Seasonal index: average net_liability for each month / overall average
        monthly_avg = df.groupby(df["date"].dt.month)["net_liability"].transform("mean")
        overall_avg = df["net_liability"].mean()
        features["seasonal_index"] = (
            monthly_avg / overall_avg if overall_avg != 0 else 1.0
        )

        # Credit utilization ratio: input_tax / output_tax
        features["credit_utilization"] = np.where(
            df["output_tax"] > 0,
            df["input_tax"] / df["output_tax"],
            0.0,
        )
        features["credit_utilization"] = features["credit_utilization"].clip(0, 2)

        # Rolling features
        features["liability_ma3"] = df["net_liability"].rolling(window=3, min_periods=1).mean()
        features["liability_ma6"] = df["net_liability"].rolling(window=6, min_periods=1).mean()
        features["liability_std3"] = df["net_liability"].rolling(window=3, min_periods=1).std().fillna(0)

        # Trend: linear slope over recent periods
        features["liability_trend"] = (
            df["net_liability"].diff().rolling(window=3, min_periods=1).mean().fillna(0)
        )

        # Lag features
        features["liability_lag1"] = df["net_liability"].shift(1).fillna(df["net_liability"].iloc[0])
        features["liability_lag2"] = df["net_liability"].shift(2).fillna(df["net_liability"].iloc[0])
        features["liability_lag12"] = df["net_liability"].shift(12).fillna(df["net_liability"].mean())

        # Year-over-year change
        features["yoy_change"] = (
            df["net_liability"] - df["net_liability"].shift(12)
        ).fillna(0)

        # Output/Input tax levels
        features["output_tax"] = df["output_tax"]
        features["input_tax"] = df["input_tax"]
        features["net_liability"] = df["net_liability"]

        return features.fillna(0)

    def _train_gst_model(
        self, features_df: pd.DataFrame,
    ) -> tuple[GradientBoostingRegressor, np.ndarray]:
        """Train a Gradient Boosting Regressor on the engineered features.

        Returns the fitted model and feature importance array.
        """
        target = features_df["net_liability"].values
        feature_cols = [c for c in features_df.columns if c != "net_liability"]
        X = features_df[feature_cols].values

        model = GradientBoostingRegressor(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.8,
            min_samples_split=5,
            min_samples_leaf=3,
            loss="huber",
            random_state=42,
        )

        model.fit(X, target)

        logger.debug(
            "gst_model_trained",
            n_features=X.shape[1],
            n_samples=X.shape[0],
        )

        return model, model.feature_importances_

    def _generate_forecast_features(
        self, features_df: pd.DataFrame, horizon_days: int,
    ) -> np.ndarray:
        """Generate feature vector for the forecast period.

        Uses the most recent values and projects temporal features forward.
        """
        last_row = features_df.iloc[-1].copy()
        forecast_date = datetime.now() + timedelta(days=horizon_days)

        # Update temporal features
        last_row["month"] = forecast_date.month
        last_row["quarter"] = (forecast_date.month - 1) // 3 + 1
        last_row["is_fy_end"] = 1 if forecast_date.month == 3 else 0
        last_row["is_fy_start"] = 1 if forecast_date.month == 4 else 0
        last_row["is_festive_season"] = 1 if forecast_date.month in HIGH_ACTIVITY_MONTHS else 0
        last_row["is_monsoon"] = 1 if forecast_date.month in LOW_ACTIVITY_MONTHS else 0

        # Shift lag features
        last_row["liability_lag2"] = last_row["liability_lag1"]
        last_row["liability_lag1"] = last_row.get("net_liability", 0)

        feature_cols = [c for c in features_df.columns if c != "net_liability"]
        return last_row[feature_cols].values.astype(float)

    def _estimate_confidence_interval(
        self,
        model: GradientBoostingRegressor,
        features_df: pd.DataFrame,
        forecast_features: np.ndarray,
    ) -> ConfidenceInterval:
        """Estimate prediction confidence interval using staged predictions.

        Uses the variance of individual tree predictions in the ensemble
        to approximate a confidence interval.
        """
        feature_cols = [c for c in features_df.columns if c != "net_liability"]
        X = features_df[feature_cols].values

        # Get residuals from training data
        predictions = model.predict(X)
        target = features_df["net_liability"].values
        residuals = target - predictions
        residual_std = float(np.std(residuals))

        # Point prediction
        point_pred = float(model.predict(forecast_features.reshape(1, -1))[0])

        # Z-score for confidence level
        conf_level = self._settings.prediction_confidence_level
        z_score = 1.96  # 95% default
        if conf_level >= 0.99:
            z_score = 2.576
        elif conf_level >= 0.95:
            z_score = 1.96
        elif conf_level >= 0.90:
            z_score = 1.645

        margin = z_score * residual_std

        return ConfidenceInterval(
            lower=round(max(point_pred - margin, 0.0), 2),
            upper=round(point_pred + margin, 2),
            confidence_level=conf_level,
        )

    def _explain_prediction(
        self,
        importances: np.ndarray,
        feature_names: list[str],
    ) -> list[ContributingFactor]:
        """Generate human-readable explanations from feature importances."""
        feature_cols = [f for f in feature_names if f != "net_liability"]
        if len(importances) != len(feature_cols):
            return []

        # Sort by importance
        sorted_indices = np.argsort(importances)[::-1]

        descriptions: dict[str, str] = {
            "seasonal_index": "Seasonal business activity pattern for this period",
            "credit_utilization": "Ratio of input tax credits to output tax obligations",
            "liability_ma3": "3-month moving average of GST liability",
            "liability_ma6": "6-month moving average trend",
            "liability_trend": "Recent direction of liability changes",
            "is_festive_season": "Festive season (Oct-Jan) typically increases transactions",
            "is_monsoon": "Monsoon period typically slows business activity",
            "is_fy_end": "Financial year-end (March) drives reconciliation activity",
            "month": "Month-specific filing and business patterns",
            "liability_lag1": "Previous month GST liability",
            "yoy_change": "Year-over-year change in liability",
            "output_tax": "Total output tax collected",
            "input_tax": "Total input tax credits available",
        }

        factors: list[ContributingFactor] = []
        for idx in sorted_indices[:5]:  # Top 5 factors
            name = feature_cols[idx]
            importance = float(importances[idx])
            if importance < 0.01:
                continue
            factors.append(ContributingFactor(
                name=name,
                impact=round(importance, 4),
                description=descriptions.get(name, f"Feature: {name}"),
            ))

        return factors

    def _heuristic_gst_forecast(
        self,
        client_id: str,
        df: pd.DataFrame,
        horizon_days: int,
    ) -> GSTLiabilityForecast:
        """Fallback heuristic forecast when training data is insufficient.

        Uses simple moving average with seasonal adjustment.
        """
        if len(df) == 0:
            return GSTLiabilityForecast(
                client_id=client_id,
                predicted_amount=0.0,
                confidence_interval=ConfidenceInterval(lower=0.0, upper=0.0),
                forecast_date=date.today() + timedelta(days=horizon_days),
                forecast_horizon_days=horizon_days,
                contributing_factors=[
                    ContributingFactor(
                        name="insufficient_data",
                        impact=0.0,
                        description="No historical data available for prediction.",
                    ),
                ],
            )

        avg_liability = float(df["net_liability"].mean())
        std_liability = float(df["net_liability"].std()) if len(df) > 1 else avg_liability * 0.2

        forecast_month = (datetime.now() + timedelta(days=horizon_days)).month
        seasonal_factor = 1.15 if forecast_month in HIGH_ACTIVITY_MONTHS else (
            0.85 if forecast_month in LOW_ACTIVITY_MONTHS else 1.0
        )

        predicted = avg_liability * seasonal_factor

        return GSTLiabilityForecast(
            client_id=client_id,
            predicted_amount=round(max(predicted, 0.0), 2),
            confidence_interval=ConfidenceInterval(
                lower=round(max(predicted - 2 * std_liability, 0.0), 2),
                upper=round(predicted + 2 * std_liability, 2),
                confidence_level=0.80,
            ),
            forecast_date=date.today() + timedelta(days=horizon_days),
            forecast_horizon_days=horizon_days,
            contributing_factors=[
                ContributingFactor(
                    name="heuristic_method",
                    impact=1.0,
                    description=(
                        f"Insufficient data ({len(df)} samples). "
                        f"Using moving average with seasonal adjustment."
                    ),
                ),
            ],
            model_version="heuristic-v1",
            training_samples_used=len(df),
        )

    # ── Seasonal Trend Analysis ──────────────────────────────────────────

    async def analyze_trends(
        self,
        client_id: str,
        data: list[dict[str, Any]],
    ) -> TrendAnalysisResult:
        """Perform seasonal decomposition on client financial data.

        Uses additive decomposition: Y = Trend + Seasonal + Residual
        """
        df = self._prepare_gst_dataframe(data)

        if len(df) < 6:
            return TrendAnalysisResult(
                client_id=client_id,
                overall_direction=TrendDirection.STABLE,
                analysis_period="insufficient data",
            )

        values = df["net_liability"].values
        n = len(values)

        # Compute trend component (centered moving average)
        window = min(12, n // 2) if n >= 4 else 2
        trend = pd.Series(values).rolling(window=window, center=True, min_periods=1).mean().values

        # Compute seasonal component
        detrended = values - trend
        monthly_pattern: dict[int, list[float]] = {}
        for i, dt in enumerate(df["date"]):
            month = dt.month
            monthly_pattern.setdefault(month, []).append(detrended[i])

        seasonal_indices: dict[int, float] = {}
        for month, vals in monthly_pattern.items():
            seasonal_indices[month] = float(np.mean(vals))

        # Normalize seasonal component to sum to zero
        seasonal_mean = np.mean(list(seasonal_indices.values()))
        for month in seasonal_indices:
            seasonal_indices[month] -= seasonal_mean

        # Build seasonal trend entries
        trends: list[SeasonalTrend] = []
        for i in range(n):
            month = df["date"].iloc[i].month
            period_str = df["date"].iloc[i].strftime("%Y-%m")
            seasonal_comp = seasonal_indices.get(month, 0.0)
            residual = float(values[i] - trend[i] - seasonal_comp)

            # Determine trend direction for this period
            if i >= 2:
                recent_slope = float(trend[i] - trend[i - 2])
                if recent_slope > values.std() * 0.1:
                    direction = TrendDirection.INCREASING
                elif recent_slope < -values.std() * 0.1:
                    direction = TrendDirection.DECREASING
                else:
                    direction = TrendDirection.STABLE
            else:
                direction = TrendDirection.STABLE

            magnitude = float(trend[i] / values.mean()) if values.mean() != 0 else 1.0

            # Year-over-year change
            yoy = None
            if i >= 12:
                yoy = round(((values[i] - values[i - 12]) / values[i - 12]) * 100, 2) \
                    if values[i - 12] != 0 else None

            trends.append(SeasonalTrend(
                period=period_str,
                trend_direction=direction,
                magnitude=round(magnitude, 4),
                seasonal_component=round(seasonal_comp, 2),
                residual=round(residual, 2),
                yoy_change_pct=yoy,
            ))

        # Overall direction from the full trend line
        if n >= 3:
            overall_slope = float(trend[-1] - trend[0]) / n
            std_val = float(values.std())
            if overall_slope > std_val * 0.05:
                overall = TrendDirection.INCREASING
            elif overall_slope < -std_val * 0.05:
                overall = TrendDirection.DECREASING
            else:
                overall = TrendDirection.STABLE
        else:
            overall = TrendDirection.STABLE

        # Simple forecast for next period
        forecast_next = None
        if n >= 3:
            next_month = (df["date"].iloc[-1].month % 12) + 1
            next_seasonal = seasonal_indices.get(next_month, 0.0)
            forecast_next = round(float(trend[-1]) + next_seasonal, 2)

        analysis_period = (
            f"{df['date'].iloc[0].strftime('%b %Y')} - "
            f"{df['date'].iloc[-1].strftime('%b %Y')}"
        )

        return TrendAnalysisResult(
            client_id=client_id,
            trends=trends,
            overall_direction=overall,
            forecast_next_period=forecast_next,
            analysis_period=analysis_period,
        )

    # ── Cash Flow Forecast ───────────────────────────────────────────────

    async def forecast_cashflow(
        self,
        client_id: str,
        data: list[dict[str, Any]],
        horizon_days: int = 30,
    ) -> CashFlowForecast:
        """Forecast cash flows based on historical patterns and known obligations.

        Projects daily cash positions accounting for:
          - Regular business inflows/outflows
          - GST payment deadlines (20th of each month)
          - Vendor payment cycles
          - Seasonal patterns
        """
        df = pd.DataFrame(data) if data else pd.DataFrame()

        entries: list[CashFlowEntry] = []
        risk_flags: list[RiskFlag] = []
        total_inflows = 0.0
        total_outflows = 0.0
        cumulative = 0.0

        # Compute baseline daily averages from history
        if len(df) > 0 and "inflows" in df.columns and "outflows" in df.columns:
            avg_daily_inflow = float(df["inflows"].sum()) / max(len(df), 1)
            avg_daily_outflow = float(df["outflows"].sum()) / max(len(df), 1)
            inflow_std = float(df["inflows"].std()) if len(df) > 1 else avg_daily_inflow * 0.2
        else:
            avg_daily_inflow = 0.0
            avg_daily_outflow = 0.0
            inflow_std = 0.0

        today = date.today()

        for day_offset in range(horizon_days):
            forecast_date = today + timedelta(days=day_offset)
            month = forecast_date.month
            day = forecast_date.day

            # Seasonal adjustment
            if month in HIGH_ACTIVITY_MONTHS:
                seasonal_factor = 1.15
            elif month in LOW_ACTIVITY_MONTHS:
                seasonal_factor = 0.85
            else:
                seasonal_factor = 1.0

            # Daily inflow estimate
            daily_inflow = avg_daily_inflow * seasonal_factor
            daily_outflow = avg_daily_outflow

            # GST payment outflow on the 20th
            category_breakdown: dict[str, float] = {
                "regular_business": round(daily_outflow * 0.7, 2),
            }

            if day == GSTR3B_DEADLINE_DAY:
                gst_payment = avg_daily_outflow * 5  # Approximate monthly GST
                daily_outflow += gst_payment
                category_breakdown["gst_payment"] = round(gst_payment, 2)

            # Quarter-end advance tax (15th of Jun, Sep, Dec, Mar)
            if day == 15 and month in {6, 9, 12, 3}:
                advance_tax = avg_daily_outflow * 10
                daily_outflow += advance_tax
                category_breakdown["advance_tax"] = round(advance_tax, 2)

            net = daily_inflow - daily_outflow
            cumulative += net
            total_inflows += daily_inflow
            total_outflows += daily_outflow

            entries.append(CashFlowEntry(
                date=forecast_date,
                inflows=round(daily_inflow, 2),
                outflows=round(daily_outflow, 2),
                net_position=round(net, 2),
                cumulative_position=round(cumulative, 2),
                category_breakdown=category_breakdown,
            ))

            # Risk detection
            if cumulative < 0:
                risk_flags.append(RiskFlag(
                    risk_level=RiskLevel.HIGH if cumulative < -avg_daily_inflow * 5 else RiskLevel.MEDIUM,
                    description=(
                        f"Negative cash position of INR {abs(cumulative):,.2f} "
                        f"projected on {forecast_date.isoformat()}."
                    ),
                    affected_period=forecast_date.isoformat(),
                    recommended_action=(
                        "Accelerate receivable collections or arrange short-term credit facility."
                    ),
                ))

        # Deduplicate risk flags (keep first occurrence per risk level)
        seen_levels: set[str] = set()
        unique_flags: list[RiskFlag] = []
        for flag in risk_flags:
            key = f"{flag.risk_level}_{flag.affected_period[:7]}"
            if key not in seen_levels:
                seen_levels.add(key)
                unique_flags.append(flag)

        return CashFlowForecast(
            client_id=client_id,
            entries=entries,
            total_inflows=round(total_inflows, 2),
            total_outflows=round(total_outflows, 2),
            net_position=round(total_inflows - total_outflows, 2),
            risk_flags=unique_flags[:10],  # Cap at 10 flags
            forecast_horizon_days=horizon_days,
        )

    # ── Utilities ────────────────────────────────────────────────────────

    @staticmethod
    def _compute_model_version(client_id: str, n_samples: int) -> str:
        """Generate a deterministic model version hash for tracking."""
        version_input = f"{client_id}:{n_samples}:gb-v1"
        digest = hashlib.sha256(version_input.encode()).hexdigest()[:8]
        return f"gb-v1-{digest}"


# ── Module-level singleton ───────────────────────────────────────────────────

_engine_instance: PredictiveEngine | None = None


def get_predictive_engine() -> PredictiveEngine:
    """Return singleton predictive engine instance."""
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = PredictiveEngine()
    return _engine_instance
