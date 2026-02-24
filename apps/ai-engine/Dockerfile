# ==============================================================================
# Axiom AI Engine - Multi-Stage Dockerfile
# Python 3.12 / FastAPI / Tesseract OCR / ML Models
# ==============================================================================

# --- Stage 1: Builder ---
FROM python:3.12-slim AS builder

WORKDIR /build

# Install build-time system dependencies
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        build-essential \
        gcc \
        g++ \
        libffi-dev && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

# Install Python dependencies into a virtual env for clean copy
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

RUN pip install --no-cache-dir --upgrade pip setuptools wheel && \
    pip install --no-cache-dir -r requirements.txt


# --- Stage 2: Runtime ---
FROM python:3.12-slim AS runtime

LABEL maintainer="Axiom Engineering <engineering@axiom.in>"
LABEL description="Axiom AI/ML Engine - OCR, Predictive Analytics, Anomaly Detection"
LABEL version="1.0.0"

# Install runtime system dependencies
# - tesseract-ocr: OCR engine for receipt/invoice scanning
# - poppler-utils: PDF-to-image conversion (pdftoimage)
# - libgomp1: OpenMP runtime required by scikit-learn and torch
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        tesseract-ocr \
        tesseract-ocr-eng \
        tesseract-ocr-hin \
        poppler-utils \
        libgomp1 \
        curl && \
    rm -rf /var/lib/apt/lists/*

# Copy virtual env from builder
COPY --from=builder /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Create non-root user
RUN groupadd --gid 1001 axiom && \
    useradd --uid 1001 --gid axiom --shell /bin/bash --create-home axiom

WORKDIR /app

# Copy application source
COPY src/ ./src/
COPY pyproject.toml .

# Create directories for model cache and temporary uploads
RUN mkdir -p /app/models /app/tmp/uploads && \
    chown -R axiom:axiom /app

# Switch to non-root user
USER axiom

# Environment defaults
ENV PYTHONPATH="/app/src" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    MODEL_PATH="/app/models" \
    TRANSFORMERS_CACHE="/app/models/transformers" \
    TORCH_HOME="/app/models/torch"

EXPOSE 8000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# Run with uvicorn - workers configurable via env
CMD ["uvicorn", "main:app", \
     "--host", "0.0.0.0", \
     "--port", "8000", \
     "--workers", "2", \
     "--loop", "uvloop", \
     "--http", "httptools", \
     "--log-level", "info", \
     "--access-log"]
