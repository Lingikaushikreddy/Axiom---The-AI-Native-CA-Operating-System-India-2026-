"""
Axiom AI Engine - Application Configuration.

Centralized configuration using Pydantic Settings with environment variable
support, validation, and sensible defaults for Indian CA compliance workloads.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables.

    All settings can be overridden via environment variables with the
    ``AXIOM_`` prefix (e.g. ``AXIOM_REDIS_URL``).
    """

    model_config = SettingsConfigDict(
        env_prefix="AXIOM_",
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ── Application ──────────────────────────────────────────────────────
    app_name: str = "Axiom AI Engine"
    app_version: str = "1.0.0"
    environment: Literal["development", "staging", "production"] = "development"
    debug: bool = False
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    # ── Server ───────────────────────────────────────────────────────────
    host: str = "0.0.0.0"
    port: int = 8000
    workers: int = 2
    api_base_url: str = "http://localhost:3000/api"

    # ── CORS ─────────────────────────────────────────────────────────────
    cors_origins: list[str] = Field(
        default=["http://localhost:3000", "http://localhost:5173"],
    )

    # ── Redis / Celery ───────────────────────────────────────────────────
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    # ── ML Models ────────────────────────────────────────────────────────
    model_path: str = "/app/models"
    transformers_cache: str = "/app/models/transformers"
    torch_device: Literal["cpu", "cuda", "mps"] = "cpu"

    # ── OCR ──────────────────────────────────────────────────────────────
    ocr_confidence_threshold: float = Field(
        default=0.99,
        ge=0.0,
        le=1.0,
        description="Minimum confidence score to accept an OCR extraction without review.",
    )
    ocr_tesseract_cmd: str = "tesseract"
    ocr_max_image_size_mb: int = 20
    ocr_supported_languages: list[str] = Field(default=["eng", "hin"])
    ocr_batch_max_concurrency: int = 4

    # ── Predictive Analytics ─────────────────────────────────────────────
    prediction_horizon_days: int = Field(
        default=15,
        ge=1,
        le=365,
        description="Number of days to forecast forward for GST liability predictions.",
    )
    prediction_confidence_level: float = Field(
        default=0.95,
        ge=0.5,
        le=0.99,
        description="Confidence level for prediction intervals.",
    )
    prediction_min_training_samples: int = Field(
        default=30,
        ge=10,
        description="Minimum historical data points required to train a prediction model.",
    )

    # ── Anomaly Detection ────────────────────────────────────────────────
    anomaly_contamination_rate: float = Field(
        default=0.05,
        ge=0.001,
        le=0.5,
        description="Expected proportion of anomalies in the dataset for Isolation Forest.",
    )
    anomaly_duplicate_similarity_threshold: float = Field(
        default=0.85,
        ge=0.5,
        le=1.0,
        description="Fuzzy match threshold for duplicate invoice detection.",
    )

    # ── Agents ───────────────────────────────────────────────────────────
    agent_audit_prep_days: int = Field(
        default=30,
        ge=7,
        le=90,
        description="Duration in days for an audit readiness plan.",
    )
    agent_checkpoint_timeout_hours: int = Field(
        default=48,
        ge=1,
        description="Hours to wait for human review at a checkpoint before escalating.",
    )

    # ── Observability ────────────────────────────────────────────────────
    sentry_dsn: str | None = None
    sentry_traces_sample_rate: float = Field(default=0.1, ge=0.0, le=1.0)
    sentry_profiles_sample_rate: float = Field(default=0.1, ge=0.0, le=1.0)

    # ── Validators ───────────────────────────────────────────────────────
    @field_validator("redis_url")
    @classmethod
    def validate_redis_url(cls, v: str) -> str:
        """Ensure Redis URL starts with a valid scheme."""
        if not v.startswith(("redis://", "rediss://")):
            msg = "Redis URL must start with redis:// or rediss://"
            raise ValueError(msg)
        return v

    @field_validator("sentry_dsn")
    @classmethod
    def validate_sentry_dsn(cls, v: str | None) -> str | None:
        """Allow empty string to be treated as None."""
        if v is not None and v.strip() == "":
            return None
        return v


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings singleton."""
    return Settings()
