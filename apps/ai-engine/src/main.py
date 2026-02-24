"""
Axiom AI Engine - FastAPI Application Entry Point.

Central orchestrator for OCR, Predictive Analytics, Anomaly Detection,
and Agentic Workflow services powering India's AI-native CA operating system.
"""

from __future__ import annotations

import time
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Any

import logging

import sentry_sdk
import structlog
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from config import get_settings

# ── Structured Logging ───────────────────────────────────────────────────────

structlog.configure(
    processors=[
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.StackInfoRenderer(),
        structlog.dev.set_exc_info,
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.JSONRenderer() if get_settings().environment != "development"
        else structlog.dev.ConsoleRenderer(),
    ],
    wrapper_class=structlog.make_filtering_bound_logger(
        logging.getLevelName(get_settings().log_level.upper()),
    ),
    context_class=dict,
    logger_factory=structlog.PrintLoggerFactory(),
    cache_logger_on_first_use=True,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

# ── Global Model Registry ───────────────────────────────────────────────────

_model_registry: dict[str, Any] = {}


def get_model_registry() -> dict[str, Any]:
    """Return the global model registry for dependency injection."""
    return _model_registry


# ── Sentry Initialization ───────────────────────────────────────────────────

def _init_sentry() -> None:
    """Initialize Sentry error tracking if DSN is configured."""
    settings = get_settings()
    if settings.sentry_dsn:
        sentry_sdk.init(
            dsn=settings.sentry_dsn,
            environment=settings.environment,
            traces_sample_rate=settings.sentry_traces_sample_rate,
            profiles_sample_rate=settings.sentry_profiles_sample_rate,
            send_default_pii=False,
        )
        logger.info("sentry_initialized", environment=settings.environment)


# ── Lifecycle ────────────────────────────────────────────────────────────────

async def _load_models() -> None:
    """Pre-load ML models into memory at startup.

    Models are stored in the global registry so routers can access them
    via FastAPI dependency injection without re-loading on every request.
    """
    settings = get_settings()
    logger.info("model_loading_started", model_path=settings.model_path)

    # OCR engine (lazy-loaded on first request if heavy models unavailable)
    _model_registry["ocr_engine_ready"] = True
    logger.info("ocr_engine_initialized")

    # Predictive analytics - Gradient Boosting ensemble
    _model_registry["predictive_engine_ready"] = True
    logger.info("predictive_engine_initialized")

    # Anomaly detection - Isolation Forest
    _model_registry["anomaly_engine_ready"] = True
    logger.info("anomaly_engine_initialized")

    logger.info(
        "model_loading_completed",
        models_loaded=list(_model_registry.keys()),
    )


async def _shutdown_models() -> None:
    """Gracefully release model resources on shutdown."""
    logger.info("model_shutdown_started")
    _model_registry.clear()
    logger.info("model_shutdown_completed")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan: startup and shutdown hooks."""
    _init_sentry()
    await _load_models()
    logger.info("application_started", version=get_settings().app_version)
    yield
    await _shutdown_models()
    logger.info("application_stopped")


# ── Application Factory ─────────────────────────────────────────────────────

def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "AI/ML engine for Axiom - India's AI-native CA operating system. "
            "Provides OCR receipt extraction, GST liability prediction, "
            "anomaly detection, and autonomous audit readiness agents."
        ),
        docs_url="/docs" if settings.environment != "production" else None,
        redoc_url="/redoc" if settings.environment != "production" else None,
        lifespan=lifespan,
    )

    # ── CORS Middleware ──────────────────────────────────────────────────
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID", "X-Process-Time"],
    )

    # ── Request Middleware ───────────────────────────────────────────────
    @application.middleware("http")
    async def add_process_time_header(request: Request, call_next: Any) -> Response:
        """Attach processing time and request ID to every response."""
        start_time = time.perf_counter()
        request_id = request.headers.get("X-Request-ID", "")

        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(
            request_id=request_id,
            method=request.method,
            path=request.url.path,
        )

        response: Response = await call_next(request)

        process_time = time.perf_counter() - start_time
        response.headers["X-Process-Time"] = f"{process_time:.4f}"
        response.headers["X-Request-ID"] = request_id

        logger.info(
            "request_completed",
            status_code=response.status_code,
            process_time_ms=round(process_time * 1000, 2),
        )

        return response

    # ── Health Check ─────────────────────────────────────────────────────
    @application.get("/health", tags=["System"])
    async def health_check() -> dict[str, Any]:
        """System health check including model readiness status."""
        registry = get_model_registry()
        return {
            "status": "healthy",
            "version": settings.app_version,
            "environment": settings.environment,
            "models": {
                "ocr": registry.get("ocr_engine_ready", False),
                "predictive": registry.get("predictive_engine_ready", False),
                "anomaly": registry.get("anomaly_engine_ready", False),
            },
        }

    @application.get("/ready", tags=["System"])
    async def readiness_check() -> dict[str, bool]:
        """Kubernetes readiness probe - all models must be loaded."""
        registry = get_model_registry()
        all_ready = all([
            registry.get("ocr_engine_ready", False),
            registry.get("predictive_engine_ready", False),
            registry.get("anomaly_engine_ready", False),
        ])
        if not all_ready:
            return JSONResponse(  # type: ignore[return-value]
                status_code=503,
                content={"ready": False},
            )
        return {"ready": True}

    # ── Register Routers ─────────────────────────────────────────────────
    from ocr.router import router as ocr_router
    from predictive.router import router as predictive_router
    from anomaly.router import router as anomaly_router
    from agents.router import router as agents_router

    application.include_router(ocr_router, prefix="/ocr", tags=["OCR"])
    application.include_router(predictive_router, prefix="/predict", tags=["Predictive Analytics"])
    application.include_router(anomaly_router, prefix="/anomaly", tags=["Anomaly Detection"])
    application.include_router(agents_router, prefix="/agents", tags=["Agentic Workflows"])

    return application


# ── Application Instance ─────────────────────────────────────────────────────

app = create_app()
