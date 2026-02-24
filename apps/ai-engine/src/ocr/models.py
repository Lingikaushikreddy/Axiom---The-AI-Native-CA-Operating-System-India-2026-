"""
Axiom AI Engine - OCR Pydantic Models.

Data models for receipt/invoice OCR extraction, batch processing,
and structured data output for Indian GST compliance documents.
"""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID, uuid4

from pydantic import BaseModel, Field, field_validator


class OCRJobStatus(StrEnum):
    """Status of a batch OCR job."""

    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    PARTIALLY_COMPLETED = "partially_completed"


class LineItem(BaseModel):
    """Individual item on a receipt or invoice."""

    description: str = Field(..., min_length=1, max_length=500)
    hsn_code: str | None = Field(
        default=None,
        description="Harmonized System of Nomenclature code for GST classification.",
    )
    quantity: float | None = Field(default=None, ge=0)
    unit_price: float | None = Field(default=None, ge=0)
    amount: float = Field(..., ge=0)
    tax_rate: float | None = Field(
        default=None,
        ge=0,
        le=100,
        description="Tax rate percentage (e.g., 5, 12, 18, 28).",
    )
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)


class ReceiptData(BaseModel):
    """Structured data extracted from an Indian receipt or invoice."""

    vendor_name: str = Field(..., min_length=1, max_length=500)
    vendor_address: str | None = Field(default=None, max_length=1000)
    gstin: str | None = Field(
        default=None,
        description="15-character GSTIN of the vendor (e.g., 27AADCB2230M1Z3).",
    )
    invoice_number: str | None = Field(default=None, max_length=100)
    date: datetime | None = Field(
        default=None,
        description="Invoice/receipt date.",
    )
    place_of_supply: str | None = Field(
        default=None,
        description="State code or name for place of supply.",
    )
    items: list[LineItem] = Field(default_factory=list)
    subtotal: float = Field(default=0.0, ge=0)
    cgst: float = Field(
        default=0.0,
        ge=0,
        description="Central Goods and Services Tax amount.",
    )
    sgst: float = Field(
        default=0.0,
        ge=0,
        description="State Goods and Services Tax amount.",
    )
    igst: float = Field(
        default=0.0,
        ge=0,
        description="Integrated Goods and Services Tax amount.",
    )
    cess: float = Field(
        default=0.0,
        ge=0,
        description="Compensation cess amount.",
    )
    total: float = Field(default=0.0, ge=0)
    confidence_score: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Overall confidence of the extraction (0.0 - 1.0).",
    )
    field_confidences: dict[str, float] = Field(
        default_factory=dict,
        description="Per-field confidence scores.",
    )

    @field_validator("gstin")
    @classmethod
    def validate_gstin_format(cls, v: str | None) -> str | None:
        """Validate GSTIN format: 15-character alphanumeric, e.g. 27AADCB2230M1Z3."""
        if v is None:
            return v
        v = v.strip().upper()
        if len(v) != 15:
            msg = f"GSTIN must be exactly 15 characters, got {len(v)}"
            raise ValueError(msg)
        if not v[:2].isdigit():
            msg = "GSTIN must start with a 2-digit state code"
            raise ValueError(msg)
        if not v.isalnum():
            msg = "GSTIN must be alphanumeric"
            raise ValueError(msg)
        return v


class OCRWarning(BaseModel):
    """Warning generated during OCR processing."""

    code: str = Field(..., description="Machine-readable warning code.")
    message: str = Field(..., description="Human-readable warning description.")
    field: str | None = Field(default=None, description="Affected field name, if applicable.")
    severity: str = Field(default="low", pattern=r"^(low|medium|high)$")


class OCRResult(BaseModel):
    """Complete result of a single OCR extraction."""

    raw_text: str = Field(default="", description="Raw text extracted before structuring.")
    structured_data: ReceiptData | None = Field(
        default=None,
        description="Structured receipt data, if extraction succeeded.",
    )
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    strategy_used: str = Field(
        default="tesseract",
        description="OCR strategy that produced this result.",
    )
    processing_time_ms: float = Field(default=0.0, ge=0)
    warnings: list[OCRWarning] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class BatchJobCreate(BaseModel):
    """Request to create a batch OCR job."""

    callback_url: str | None = Field(
        default=None,
        description="Webhook URL to notify when batch is complete.",
    )
    priority: int = Field(default=0, ge=0, le=10, description="Job priority (0=normal, 10=urgent).")


class BatchJob(BaseModel):
    """Batch OCR processing job."""

    id: UUID = Field(default_factory=uuid4)
    status: OCRJobStatus = Field(default=OCRJobStatus.PENDING)
    total_files: int = Field(default=0, ge=0)
    processed_files: int = Field(default=0, ge=0)
    failed_files: int = Field(default=0, ge=0)
    results: list[OCRResult] = Field(default_factory=list)
    errors: list[dict[str, str]] = Field(default_factory=list)
    callback_url: str | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    completed_at: datetime | None = None
    processing_time_ms: float = Field(default=0.0, ge=0)

    @property
    def progress_pct(self) -> float:
        """Compute completion percentage."""
        if self.total_files == 0:
            return 0.0
        return round((self.processed_files / self.total_files) * 100, 1)
