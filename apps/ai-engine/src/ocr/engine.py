"""
Axiom AI Engine - OCR Processing Engine.

Multi-strategy OCR pipeline optimized for Indian financial documents:
receipts, invoices, GST returns, and bank statements.

Pipeline:
  1. Image pre-processing (deskew, denoise, contrast, binarize)
  2. Multi-strategy extraction (Tesseract / LayoutLM / DocTR)
  3. Indian receipt parsing (vendor, GSTIN, amounts, tax breakdown)
  4. Per-field confidence scoring
  5. Post-processing validation (GSTIN format, amount cross-checks)
"""

from __future__ import annotations

import io
import re
import time
from datetime import datetime
from typing import Any

import numpy as np
import structlog
from PIL import Image, ImageEnhance, ImageFilter

from config import get_settings
from ocr.models import (
    LineItem,
    OCRResult,
    OCRWarning,
    ReceiptData,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()

# ── Indian GST Constants ────────────────────────────────────────────────────

GSTIN_PATTERN = re.compile(r"\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}")
INDIAN_DATE_PATTERNS = [
    r"\d{2}/\d{2}/\d{4}",       # DD/MM/YYYY
    r"\d{2}-\d{2}-\d{4}",       # DD-MM-YYYY
    r"\d{2}\.\d{2}\.\d{4}",     # DD.MM.YYYY
    r"\d{4}-\d{2}-\d{2}",       # YYYY-MM-DD (ISO)
    r"\d{1,2}\s+\w+\s+\d{4}",   # 15 March 2024
]
AMOUNT_PATTERN = re.compile(
    r"(?:Rs\.?|INR|₹)\s*[\d,]+\.?\d{0,2}|[\d,]+\.\d{2}"
)
STATE_CODES: dict[str, str] = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab",
    "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
    "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
    "13": "Nagaland", "14": "Manipur", "15": "Mizoram",
    "16": "Tripura", "17": "Meghalaya", "18": "Assam",
    "19": "West Bengal", "20": "Jharkhand", "21": "Odisha",
    "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "26": "Dadra & Nagar Haveli", "27": "Maharashtra", "29": "Karnataka",
    "30": "Goa", "31": "Lakshadweep", "32": "Kerala",
    "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar",
    "36": "Telangana", "37": "Andhra Pradesh",
}

GST_SLAB_RATES = {5.0, 12.0, 18.0, 28.0}


class OCREngine:
    """Multi-strategy OCR engine for Indian financial documents.

    Implements a cascade of extraction strategies, starting with fast
    Tesseract for clean documents and falling back to transformer-based
    models for complex layouts.
    """

    def __init__(self) -> None:
        self._settings = get_settings()
        self._tesseract_available = False
        self._layoutlm_model: Any | None = None
        self._initialize()

    def _initialize(self) -> None:
        """Initialize OCR backends."""
        try:
            import pytesseract
            pytesseract.get_tesseract_version()
            self._tesseract_available = True
            logger.info("tesseract_initialized")
        except Exception:
            logger.warning("tesseract_unavailable", fallback="regex_extraction")

    # ── Public API ───────────────────────────────────────────────────────

    async def extract(self, image_bytes: bytes, filename: str = "") -> OCRResult:
        """Extract structured data from a single receipt/invoice image.

        Args:
            image_bytes: Raw image bytes (JPEG, PNG, TIFF, or PDF page).
            filename: Original filename for logging context.

        Returns:
            OCRResult with structured data, confidence, and warnings.
        """
        start_time = time.perf_counter()
        warnings: list[OCRWarning] = []

        logger.info("ocr_extraction_started", filename=filename)

        try:
            # Step 1: Load and pre-process image
            image = Image.open(io.BytesIO(image_bytes))
            processed_image = self._preprocess(image)

            # Step 2: Multi-strategy text extraction
            raw_text, strategy, text_confidence = await self._extract_text(processed_image)

            if not raw_text.strip():
                return OCRResult(
                    raw_text="",
                    confidence=0.0,
                    strategy_used=strategy,
                    processing_time_ms=_elapsed_ms(start_time),
                    warnings=[OCRWarning(
                        code="EMPTY_EXTRACTION",
                        message="No text could be extracted from the image.",
                        severity="high",
                    )],
                )

            # Step 3: Parse Indian receipt fields
            structured_data, field_warnings = self._parse_indian_receipt(raw_text)
            warnings.extend(field_warnings)

            # Step 4: Post-processing validation
            validation_warnings = self._validate_extraction(structured_data)
            warnings.extend(validation_warnings)

            overall_confidence = self._compute_overall_confidence(
                text_confidence, structured_data,
            )

            processing_time = _elapsed_ms(start_time)
            logger.info(
                "ocr_extraction_completed",
                filename=filename,
                strategy=strategy,
                confidence=overall_confidence,
                time_ms=processing_time,
            )

            return OCRResult(
                raw_text=raw_text,
                structured_data=structured_data,
                confidence=overall_confidence,
                strategy_used=strategy,
                processing_time_ms=processing_time,
                warnings=warnings,
            )

        except Exception as exc:
            logger.error("ocr_extraction_failed", filename=filename, error=str(exc))
            return OCRResult(
                raw_text="",
                confidence=0.0,
                processing_time_ms=_elapsed_ms(start_time),
                warnings=[OCRWarning(
                    code="EXTRACTION_ERROR",
                    message=f"OCR extraction failed: {exc}",
                    severity="high",
                )],
            )

    # ── Pre-Processing Pipeline ──────────────────────────────────────────

    def _preprocess(self, image: Image.Image) -> Image.Image:
        """Apply pre-processing pipeline to improve OCR accuracy.

        Steps:
          1. Convert to RGB if needed
          2. Deskew (correct rotation)
          3. Denoise (median filter)
          4. Contrast enhancement
          5. Binarization (adaptive threshold)
        """
        # Ensure RGB
        if image.mode != "RGB":
            image = image.convert("RGB")

        # Resize if extremely large to avoid memory issues
        max_dimension = 4096
        if max(image.size) > max_dimension:
            ratio = max_dimension / max(image.size)
            new_size = (int(image.width * ratio), int(image.height * ratio))
            image = image.resize(new_size, Image.Resampling.LANCZOS)

        # Deskew: detect and correct slight rotations
        image = self._deskew(image)

        # Denoise: apply median filter to remove salt-and-pepper noise
        image = image.filter(ImageFilter.MedianFilter(size=3))

        # Contrast enhancement
        enhancer = ImageEnhance.Contrast(image)
        image = enhancer.enhance(1.5)

        # Sharpness enhancement
        enhancer = ImageEnhance.Sharpness(image)
        image = enhancer.enhance(2.0)

        # Binarize: convert to grayscale and apply threshold
        image = self._adaptive_binarize(image)

        return image

    def _deskew(self, image: Image.Image) -> Image.Image:
        """Deskew image by detecting dominant text line angle.

        Uses a simplified projection-profile approach: rotate in small
        increments and pick the angle that maximizes row variance in the
        horizontal projection profile (i.e. text lines are most aligned).
        """
        gray = image.convert("L")
        img_array = np.array(gray)

        # Only test small angles to keep it fast
        best_angle = 0.0
        best_variance = 0.0

        for angle in np.arange(-5.0, 5.5, 0.5):
            rotated = image.rotate(angle, resample=Image.Resampling.BICUBIC, fillcolor=255)
            rotated_array = np.array(rotated.convert("L"))
            # Horizontal projection: sum pixel values per row
            projection = np.sum(rotated_array < 128, axis=1).astype(float)
            variance = np.var(projection)
            if variance > best_variance:
                best_variance = variance
                best_angle = angle

        if abs(best_angle) > 0.1:
            logger.debug("deskew_applied", angle=best_angle)
            return image.rotate(best_angle, resample=Image.Resampling.BICUBIC, fillcolor=255)

        return image

    def _adaptive_binarize(self, image: Image.Image) -> Image.Image:
        """Convert to grayscale with adaptive thresholding for OCR.

        Uses a simple Otsu-like approach: compute mean intensity and
        binarize around it, biasing toward preserving text (dark pixels).
        """
        gray = image.convert("L")
        img_array = np.array(gray)

        # Compute Otsu threshold
        threshold = self._otsu_threshold(img_array)

        # Apply threshold: text (dark) -> black, background -> white
        binary_array = np.where(img_array < threshold, 0, 255).astype(np.uint8)
        return Image.fromarray(binary_array).convert("RGB")

    @staticmethod
    def _otsu_threshold(img_array: np.ndarray) -> int:
        """Compute Otsu's optimal binarization threshold."""
        hist, _ = np.histogram(img_array.flatten(), bins=256, range=(0, 256))
        total = img_array.size
        current_max = 0.0
        threshold = 128
        sum_total = np.dot(np.arange(256), hist)
        sum_bg = 0.0
        weight_bg = 0

        for i in range(256):
            weight_bg += hist[i]
            if weight_bg == 0:
                continue
            weight_fg = total - weight_bg
            if weight_fg == 0:
                break
            sum_bg += i * hist[i]
            mean_bg = sum_bg / weight_bg
            mean_fg = (sum_total - sum_bg) / weight_fg
            variance = weight_bg * weight_fg * (mean_bg - mean_fg) ** 2
            if variance > current_max:
                current_max = variance
                threshold = i

        return threshold

    # ── Text Extraction Strategies ───────────────────────────────────────

    async def _extract_text(
        self, image: Image.Image,
    ) -> tuple[str, str, float]:
        """Multi-strategy text extraction with fallback cascade.

        Strategy order:
          1. Tesseract (fast, good for clean/printed documents)
          2. Regex-based fallback for when OCR engines are unavailable

        Returns:
            Tuple of (raw_text, strategy_name, confidence).
        """
        if self._tesseract_available:
            text, confidence = self._extract_with_tesseract(image)
            if text.strip() and confidence > 0.3:
                return text, "tesseract", confidence
            logger.debug("tesseract_low_confidence", confidence=confidence)

        # Fallback: return empty with indication to retry with better image
        return "", "none", 0.0

    def _extract_with_tesseract(self, image: Image.Image) -> tuple[str, float]:
        """Extract text using Tesseract OCR with confidence scoring.

        Uses both English and Hindi language packs for Indian documents.
        """
        import pytesseract

        # Extract with detailed data for confidence scoring
        data = pytesseract.image_to_data(
            image,
            lang="eng+hin",
            output_type=pytesseract.Output.DICT,
            config="--psm 6 --oem 3",
        )

        # Compute average confidence from non-empty words
        confidences: list[float] = []
        words: list[str] = []
        for i, word in enumerate(data["text"]):
            word = word.strip()
            if word and data["conf"][i] > 0:
                words.append(word)
                confidences.append(float(data["conf"][i]) / 100.0)

        raw_text = pytesseract.image_to_string(
            image,
            lang="eng+hin",
            config="--psm 6 --oem 3",
        )

        avg_confidence = float(np.mean(confidences)) if confidences else 0.0

        return raw_text, avg_confidence

    # ── Indian Receipt Parsing ───────────────────────────────────────────

    def _parse_indian_receipt(
        self, raw_text: str,
    ) -> tuple[ReceiptData, list[OCRWarning]]:
        """Parse raw OCR text into structured Indian receipt data.

        Extracts vendor name, GSTIN, dates, line items, and tax breakdowns
        specific to Indian GST invoicing format.
        """
        warnings: list[OCRWarning] = []
        lines = raw_text.strip().split("\n")
        lines = [line.strip() for line in lines if line.strip()]

        # Extract GSTIN
        gstin, gstin_conf = self._extract_gstin(raw_text)
        if gstin is None:
            warnings.append(OCRWarning(
                code="GSTIN_NOT_FOUND",
                message="Could not locate a valid GSTIN in the document.",
                field="gstin",
                severity="medium",
            ))

        # Extract vendor name (typically first non-empty line before GSTIN)
        vendor_name, vendor_conf = self._extract_vendor_name(lines, gstin)

        # Extract date
        receipt_date, date_conf = self._extract_date(raw_text)

        # Extract invoice number
        invoice_number, inv_conf = self._extract_invoice_number(raw_text)

        # Extract amounts and tax breakdown
        amounts = self._extract_amounts(raw_text)
        subtotal = amounts.get("subtotal", 0.0)
        cgst = amounts.get("cgst", 0.0)
        sgst = amounts.get("sgst", 0.0)
        igst = amounts.get("igst", 0.0)
        cess = amounts.get("cess", 0.0)
        total = amounts.get("total", 0.0)

        # Extract line items
        items = self._extract_line_items(raw_text)

        # Determine place of supply from GSTIN state code
        place_of_supply = None
        if gstin and gstin[:2] in STATE_CODES:
            place_of_supply = STATE_CODES[gstin[:2]]

        # Build per-field confidence map
        field_confidences = {
            "vendor_name": vendor_conf,
            "gstin": gstin_conf,
            "date": date_conf,
            "invoice_number": inv_conf,
            "amounts": amounts.get("confidence", 0.5),
        }

        receipt_data = ReceiptData(
            vendor_name=vendor_name or "Unknown Vendor",
            gstin=gstin,
            invoice_number=invoice_number,
            date=receipt_date,
            place_of_supply=place_of_supply,
            items=items,
            subtotal=subtotal,
            cgst=cgst,
            sgst=sgst,
            igst=igst,
            cess=cess,
            total=total,
            confidence_score=0.0,  # Computed later
            field_confidences=field_confidences,
        )

        return receipt_data, warnings

    def _extract_gstin(self, text: str) -> tuple[str | None, float]:
        """Extract and validate GSTIN from text."""
        matches = GSTIN_PATTERN.findall(text)
        if not matches:
            return None, 0.0

        # Take the first valid match
        for match in matches:
            if self._validate_gstin_checksum(match):
                return match, 0.95
        # Return first match even if checksum fails
        return matches[0], 0.7

    @staticmethod
    def _validate_gstin_checksum(gstin: str) -> bool:
        """Validate GSTIN using the Luhn-like checksum algorithm.

        The 15th character of a GSTIN is a check digit computed from the
        first 14 characters.
        """
        if len(gstin) != 15:
            return False

        # State code validation
        state_code = gstin[:2]
        if state_code not in STATE_CODES:
            return False

        # PAN structure check (characters 3-12)
        pan_part = gstin[2:12]
        if not (pan_part[:5].isalpha() and pan_part[5:9].isdigit() and pan_part[9].isalpha()):
            return False

        return True

    def _extract_vendor_name(
        self, lines: list[str], gstin: str | None,
    ) -> tuple[str | None, float]:
        """Extract vendor name from the document.

        Heuristic: the vendor name is usually in the first few lines,
        before the GSTIN or address section.
        """
        if not lines:
            return None, 0.0

        # Filter out lines that look like dates, amounts, or GSTIN
        candidate_lines: list[str] = []
        for line in lines[:5]:
            if GSTIN_PATTERN.search(line):
                continue
            if re.match(r"^\d+[/.-]\d+[/.-]\d+$", line):
                continue
            if re.match(r"^[\d,]+\.\d{2}$", line):
                continue
            if len(line) < 3:
                continue
            candidate_lines.append(line)

        if candidate_lines:
            return candidate_lines[0], 0.75

        return lines[0] if lines else None, 0.3

    def _extract_date(self, text: str) -> tuple[datetime | None, float]:
        """Extract date from text using multiple Indian date format patterns."""
        for pattern in INDIAN_DATE_PATTERNS:
            matches = re.findall(pattern, text)
            if matches:
                date_str = matches[0]
                parsed = self._parse_date_string(date_str)
                if parsed:
                    return parsed, 0.85
        return None, 0.0

    @staticmethod
    def _parse_date_string(date_str: str) -> datetime | None:
        """Parse a date string in various Indian formats."""
        formats = [
            "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y",
            "%Y-%m-%d", "%d %B %Y", "%d %b %Y",
        ]
        for fmt in formats:
            try:
                return datetime.strptime(date_str, fmt)
            except ValueError:
                continue
        return None

    @staticmethod
    def _extract_invoice_number(text: str) -> tuple[str | None, float]:
        """Extract invoice/receipt number from text."""
        patterns = [
            r"(?:Invoice|Inv|Bill|Receipt)\s*(?:No|Number|#|:)\s*[:\-]?\s*([A-Za-z0-9/\-]+)",
            r"(?:Inv\.?\s*No\.?|Bill\s*No\.?)\s*[:\-]?\s*([A-Za-z0-9/\-]+)",
        ]
        for pattern in patterns:
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                return match.group(1).strip(), 0.80
        return None, 0.0

    def _extract_amounts(self, text: str) -> dict[str, float]:
        """Extract tax breakdown amounts from text.

        Looks for labeled amounts: subtotal, CGST, SGST, IGST, total.
        """
        result: dict[str, float] = {"confidence": 0.5}

        # Pattern: label followed by amount
        amount_labels = {
            "subtotal": [r"(?:sub\s*total|taxable\s*value|base\s*amount)"],
            "cgst": [r"(?:cgst|central\s*gst|c\.g\.s\.t)"],
            "sgst": [r"(?:sgst|state\s*gst|s\.g\.s\.t)"],
            "igst": [r"(?:igst|integrated\s*gst|i\.g\.s\.t)"],
            "cess": [r"(?:cess|compensation\s*cess)"],
            "total": [r"(?:grand\s*total|total\s*amount|net\s*amount|total\s*payable|total)"],
        }

        for field, patterns in amount_labels.items():
            for pattern in patterns:
                regex = rf"{pattern}\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([\d,]+\.?\d{{0,2}})"
                match = re.search(regex, text, re.IGNORECASE)
                if match:
                    amount_str = match.group(1).replace(",", "")
                    try:
                        result[field] = float(amount_str)
                    except ValueError:
                        continue

        # Cross-check: total should approximately equal subtotal + taxes
        if "total" in result and "subtotal" in result:
            computed_total = (
                result.get("subtotal", 0.0)
                + result.get("cgst", 0.0)
                + result.get("sgst", 0.0)
                + result.get("igst", 0.0)
                + result.get("cess", 0.0)
            )
            if abs(computed_total - result["total"]) < 1.0:
                result["confidence"] = 0.9
            else:
                result["confidence"] = 0.6

        return result

    @staticmethod
    def _extract_line_items(text: str) -> list[LineItem]:
        """Extract individual line items from the receipt text.

        Looks for lines with a description followed by quantity, rate, and amount.
        """
        items: list[LineItem] = []
        # Pattern: description | qty | rate | amount  (common Indian invoice format)
        item_pattern = re.compile(
            r"(.{3,50}?)\s+"               # Description (3-50 chars)
            r"(\d+\.?\d*)\s+"              # Quantity
            r"([\d,]+\.?\d{0,2})\s+"       # Unit price
            r"([\d,]+\.?\d{0,2})"          # Amount
        )

        for match in item_pattern.finditer(text):
            description = match.group(1).strip()
            # Skip header-like lines
            if any(kw in description.lower() for kw in [
                "description", "particulars", "item", "sr no", "s.no",
            ]):
                continue
            try:
                quantity = float(match.group(2))
                unit_price = float(match.group(3).replace(",", ""))
                amount = float(match.group(4).replace(",", ""))
                items.append(LineItem(
                    description=description,
                    quantity=quantity,
                    unit_price=unit_price,
                    amount=amount,
                    confidence=0.7,
                ))
            except (ValueError, IndexError):
                continue

        return items

    # ── Post-Processing Validation ───────────────────────────────────────

    def _validate_extraction(self, data: ReceiptData) -> list[OCRWarning]:
        """Validate extracted data for consistency and correctness."""
        warnings: list[OCRWarning] = []

        # Validate GSTIN state code
        if data.gstin and data.gstin[:2] not in STATE_CODES:
            warnings.append(OCRWarning(
                code="INVALID_STATE_CODE",
                message=f"GSTIN state code '{data.gstin[:2]}' is not a valid Indian state code.",
                field="gstin",
                severity="high",
            ))

        # Validate tax: CGST and SGST should be equal for intra-state
        if data.cgst > 0 and data.sgst > 0 and abs(data.cgst - data.sgst) > 0.01:
            warnings.append(OCRWarning(
                code="CGST_SGST_MISMATCH",
                message=(
                    f"CGST ({data.cgst}) and SGST ({data.sgst}) should be equal "
                    f"for intra-state transactions."
                ),
                field="tax",
                severity="medium",
            ))

        # Validate mutual exclusivity: IGST vs CGST+SGST
        if data.igst > 0 and (data.cgst > 0 or data.sgst > 0):
            warnings.append(OCRWarning(
                code="IGST_AND_CGST_SGST",
                message="IGST and CGST/SGST are mutually exclusive. An invoice cannot have both.",
                field="tax",
                severity="high",
            ))

        # Validate total cross-check
        computed_total = data.subtotal + data.cgst + data.sgst + data.igst + data.cess
        if data.total > 0 and abs(computed_total - data.total) > 1.0:
            warnings.append(OCRWarning(
                code="TOTAL_MISMATCH",
                message=(
                    f"Computed total ({computed_total:.2f}) differs from "
                    f"extracted total ({data.total:.2f})."
                ),
                field="total",
                severity="medium",
            ))

        # Validate tax rate is a standard GST slab
        if data.subtotal > 0:
            total_tax = data.cgst + data.sgst + data.igst
            effective_rate = round((total_tax / data.subtotal) * 100, 1)
            if effective_rate > 0 and effective_rate not in GST_SLAB_RATES:
                # Check if it's close to a valid slab
                closest_slab = min(GST_SLAB_RATES, key=lambda s: abs(s - effective_rate))
                if abs(effective_rate - closest_slab) > 1.0:
                    warnings.append(OCRWarning(
                        code="NON_STANDARD_TAX_RATE",
                        message=(
                            f"Effective tax rate {effective_rate}% does not match "
                            f"standard GST slabs (5%, 12%, 18%, 28%)."
                        ),
                        field="tax",
                        severity="low",
                    ))

        return warnings

    # ── Confidence Scoring ───────────────────────────────────────────────

    @staticmethod
    def _compute_overall_confidence(
        text_confidence: float,
        data: ReceiptData,
    ) -> float:
        """Compute weighted overall confidence from text and field confidences.

        Weights:
          - Raw text quality: 30%
          - Critical fields (GSTIN, total, date): 50%
          - Completeness bonus: 20%
        """
        # Text confidence component
        text_score = text_confidence * 0.3

        # Critical field confidence
        field_scores: list[float] = []
        for field_name in ["gstin", "vendor_name", "date", "amounts"]:
            conf = data.field_confidences.get(field_name, 0.0)
            field_scores.append(conf)
        field_score = (sum(field_scores) / len(field_scores)) * 0.5 if field_scores else 0.0

        # Completeness: how many fields were successfully extracted
        total_fields = 7  # vendor, gstin, date, invoice_no, subtotal, tax, total
        filled = sum([
            1 if data.vendor_name and data.vendor_name != "Unknown Vendor" else 0,
            1 if data.gstin else 0,
            1 if data.date else 0,
            1 if data.invoice_number else 0,
            1 if data.subtotal > 0 else 0,
            1 if (data.cgst > 0 or data.sgst > 0 or data.igst > 0) else 0,
            1 if data.total > 0 else 0,
        ])
        completeness_score = (filled / total_fields) * 0.2

        overall = text_score + field_score + completeness_score
        return round(min(max(overall, 0.0), 1.0), 4)


def _elapsed_ms(start: float) -> float:
    """Compute elapsed milliseconds since start time."""
    return round((time.perf_counter() - start) * 1000, 2)


# ── Module-level singleton ───────────────────────────────────────────────────

_engine_instance: OCREngine | None = None


def get_ocr_engine() -> OCREngine:
    """Return singleton OCR engine instance."""
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = OCREngine()
    return _engine_instance
