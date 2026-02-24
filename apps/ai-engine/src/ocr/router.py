"""
Axiom AI Engine - OCR API Router.

Endpoints for receipt/invoice OCR extraction, batch processing,
and job status tracking for Indian CA compliance workflows.
"""

from __future__ import annotations

import asyncio
import time
from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

import structlog
from fastapi import APIRouter, File, HTTPException, UploadFile, status

from config import get_settings
from ocr.engine import get_ocr_engine
from ocr.models import (
    BatchJob,
    BatchJobCreate,
    OCRJobStatus,
    OCRResult,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

router = APIRouter()

# ── In-memory job store (production: use Redis) ─────────────────────────────

_batch_jobs: dict[UUID, BatchJob] = {}

SUPPORTED_MIME_TYPES = {
    "image/jpeg", "image/png", "image/tiff", "image/bmp",
    "image/webp", "application/pdf",
}
MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB


# ── Single Extraction ───────────────────────────────────────────────────────

@router.post(
    "/extract",
    response_model=OCRResult,
    summary="Extract structured data from a receipt or invoice image",
    description=(
        "Upload a receipt or invoice image (JPEG, PNG, TIFF, PDF) and receive "
        "structured data including vendor name, GSTIN, amounts, and tax breakdowns. "
        "Optimized for Indian GST-compliant invoices."
    ),
)
async def extract_receipt(
    file: UploadFile = File(..., description="Receipt/invoice image file"),
) -> OCRResult:
    """Extract structured receipt data from a single uploaded image.

    The engine applies pre-processing (deskew, denoise, binarize) followed by
    multi-strategy OCR extraction and Indian receipt parsing.
    """
    # Validate file type
    if file.content_type and file.content_type not in SUPPORTED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported file type: {file.content_type}. "
                   f"Supported: {', '.join(sorted(SUPPORTED_MIME_TYPES))}",
        )

    # Read file contents
    contents = await file.read()

    # Validate file size
    if len(contents) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File too large ({len(contents)} bytes). Maximum: {MAX_FILE_SIZE_BYTES} bytes.",
        )

    if len(contents) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    logger.info(
        "ocr_extract_request",
        filename=file.filename,
        content_type=file.content_type,
        size_bytes=len(contents),
    )

    engine = get_ocr_engine()
    result = await engine.extract(contents, filename=file.filename or "unknown")

    # Log low-confidence extractions for monitoring
    settings = get_settings()
    if result.confidence < settings.ocr_confidence_threshold:
        logger.warning(
            "ocr_low_confidence",
            filename=file.filename,
            confidence=result.confidence,
            threshold=settings.ocr_confidence_threshold,
        )

    return result


# ── Batch Processing ────────────────────────────────────────────────────────

@router.post(
    "/batch",
    response_model=BatchJob,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Batch process multiple receipts/invoices",
    description=(
        "Upload multiple receipt/invoice files for batch OCR processing. "
        "Returns a job ID to track progress. Results are available via the "
        "status endpoint when processing is complete."
    ),
)
async def batch_extract(
    files: list[UploadFile] = File(
        ...,
        description="List of receipt/invoice image files",
    ),
    callback_url: str | None = None,
    priority: int = 0,
) -> BatchJob:
    """Create a batch OCR processing job for multiple files.

    Files are validated and queued for asynchronous processing.
    The returned job object includes a UUID to poll for status.
    """
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one file is required.",
        )

    if len(files) > 50:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum 50 files per batch, got {len(files)}.",
        )

    # Validate all files before starting
    file_data: list[tuple[bytes, str]] = []
    for f in files:
        if f.content_type and f.content_type not in SUPPORTED_MIME_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail=f"Unsupported file type for '{f.filename}': {f.content_type}",
            )
        contents = await f.read()
        if len(contents) > MAX_FILE_SIZE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File '{f.filename}' is too large ({len(contents)} bytes).",
            )
        file_data.append((contents, f.filename or "unknown"))

    # Create batch job
    job = BatchJob(
        id=uuid4(),
        status=OCRJobStatus.PROCESSING,
        total_files=len(file_data),
        callback_url=callback_url,
        created_at=datetime.utcnow(),
    )
    _batch_jobs[job.id] = job

    logger.info(
        "batch_job_created",
        job_id=str(job.id),
        total_files=job.total_files,
        priority=priority,
    )

    # Process asynchronously
    asyncio.create_task(_process_batch(job.id, file_data))

    return job


async def _process_batch(
    job_id: UUID,
    file_data: list[tuple[bytes, str]],
) -> None:
    """Process a batch of files asynchronously.

    Runs OCR extraction on each file with bounded concurrency and updates
    the job status as files are processed.
    """
    job = _batch_jobs.get(job_id)
    if job is None:
        return

    settings = get_settings()
    engine = get_ocr_engine()
    semaphore = asyncio.Semaphore(settings.ocr_batch_max_concurrency)
    start_time = time.perf_counter()

    async def _process_single(data: bytes, filename: str) -> OCRResult | None:
        async with semaphore:
            try:
                result = await engine.extract(data, filename=filename)
                job.processed_files += 1
                return result
            except Exception as exc:
                job.failed_files += 1
                job.errors.append({
                    "filename": filename,
                    "error": str(exc),
                })
                logger.error("batch_file_failed", filename=filename, error=str(exc))
                return None

    # Process all files concurrently with bounded concurrency
    tasks = [_process_single(data, fname) for data, fname in file_data]
    results = await asyncio.gather(*tasks)

    # Collect non-None results
    job.results = [r for r in results if r is not None]
    job.processing_time_ms = round((time.perf_counter() - start_time) * 1000, 2)
    job.completed_at = datetime.utcnow()

    if job.failed_files == 0:
        job.status = OCRJobStatus.COMPLETED
    elif job.processed_files > 0:
        job.status = OCRJobStatus.PARTIALLY_COMPLETED
    else:
        job.status = OCRJobStatus.FAILED

    logger.info(
        "batch_job_completed",
        job_id=str(job_id),
        status=job.status,
        processed=job.processed_files,
        failed=job.failed_files,
        time_ms=job.processing_time_ms,
    )

    # Notify callback URL if configured
    if job.callback_url:
        await _notify_callback(job)


async def _notify_callback(job: BatchJob) -> None:
    """Send webhook notification when batch job completes."""
    import httpx

    if not job.callback_url:
        return

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            await client.post(
                job.callback_url,
                json={
                    "job_id": str(job.id),
                    "status": job.status,
                    "total_files": job.total_files,
                    "processed_files": job.processed_files,
                    "failed_files": job.failed_files,
                },
            )
        logger.info("batch_callback_sent", job_id=str(job.id), url=job.callback_url)
    except Exception as exc:
        logger.error("batch_callback_failed", job_id=str(job.id), error=str(exc))


# ── Job Status ──────────────────────────────────────────────────────────────

@router.get(
    "/status/{job_id}",
    response_model=BatchJob,
    summary="Check batch OCR job status",
    description="Retrieve the current status and results of a batch OCR processing job.",
)
async def get_batch_status(job_id: UUID) -> BatchJob:
    """Get the current status of a batch OCR job by its ID."""
    job = _batch_jobs.get(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch job '{job_id}' not found.",
        )
    return job
