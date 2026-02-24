"""
Axiom AI Engine - Anomaly Detection Engine.

Multi-layered anomaly detection for Indian GST invoice data:
  1. Duplicate invoice detection (fuzzy matching)
  2. Circular trading detection (graph analysis)
  3. Suspicious pattern detection (timing, amount spikes, GSTIN anomalies)
  4. Statistical outlier detection (Isolation Forest)
  5. Risk scoring and explanation generation

Designed for CA firms to catch fraud, filing errors, and compliance risks
before they escalate into audit findings.
"""

from __future__ import annotations

import time
from collections import defaultdict
from datetime import datetime, timedelta
from difflib import SequenceMatcher
from typing import Any
from uuid import uuid4

import numpy as np
import structlog
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

from config import get_settings
from anomaly.models import (
    AffectedInvoice,
    AlertStatus,
    AnomalyAlert,
    AnomalyType,
    EvidenceItem,
    InvoiceInput,
    RiskSummary,
    ScanResult,
    Severity,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger()


class AnomalyEngine:
    """Multi-layered anomaly detection engine for Indian GST invoices.

    Combines rule-based checks (duplicate detection, GSTIN validation),
    graph analysis (circular trading), and ML-based outlier detection
    (Isolation Forest) to produce risk-scored alerts with evidence.
    """

    def __init__(self) -> None:
        self._settings = get_settings()
        self._scaler = StandardScaler()

    # ── Public API ───────────────────────────────────────────────────────

    async def scan_invoices(
        self,
        client_id: str,
        invoices: list[InvoiceInput],
        scan_types: list[AnomalyType] | None = None,
        sensitivity: float = 0.5,
    ) -> ScanResult:
        """Scan a set of invoices for anomalies.

        Args:
            client_id: Client identifier for alert association.
            invoices: List of invoices to scan.
            scan_types: Specific anomaly types to check (None = all).
            sensitivity: Detection sensitivity (0=lenient, 1=strict).

        Returns:
            ScanResult with all detected anomalies, risk scores, and evidence.
        """
        start_time = time.perf_counter()
        all_alerts: list[AnomalyAlert] = []

        logger.info(
            "anomaly_scan_started",
            client_id=client_id,
            invoice_count=len(invoices),
            sensitivity=sensitivity,
        )

        types_to_scan = scan_types or list(AnomalyType)

        # 1. Duplicate invoice detection
        if AnomalyType.DUPLICATE_INVOICE in types_to_scan:
            duplicates = self._detect_duplicates(invoices, sensitivity)
            all_alerts.extend(duplicates)

        # 2. Circular trading detection
        if AnomalyType.CIRCULAR_TRADING in types_to_scan:
            circular = self._detect_circular_trading(invoices)
            all_alerts.extend(circular)

        # 3. Suspicious pattern detection
        suspicious_types = {
            AnomalyType.SUSPICIOUS_PATTERN,
            AnomalyType.TIMING_ANOMALY,
            AnomalyType.GSTIN_ANOMALY,
            AnomalyType.FREQUENCY_ANOMALY,
        }
        if suspicious_types.intersection(set(types_to_scan)):
            suspicious = self._detect_suspicious_patterns(invoices, sensitivity)
            all_alerts.extend(suspicious)

        # 4. Statistical outlier detection (Isolation Forest)
        if AnomalyType.AMOUNT_OUTLIER in types_to_scan and len(invoices) >= 10:
            outliers = self._detect_outliers(invoices, sensitivity)
            all_alerts.extend(outliers)

        # Assign client_id to all alerts
        for alert in all_alerts:
            alert.client_id = client_id

        # Build risk summary
        risk_summary = self._compute_risk_summary(all_alerts)

        elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)

        logger.info(
            "anomaly_scan_completed",
            client_id=client_id,
            anomalies_found=len(all_alerts),
            risk_score=risk_summary.overall_risk_score,
            time_ms=elapsed_ms,
        )

        return ScanResult(
            client_id=client_id,
            total_scanned=len(invoices),
            anomalies_found=len(all_alerts),
            risk_summary=risk_summary,
            alerts=all_alerts,
            scan_duration_ms=elapsed_ms,
        )

    # ── Duplicate Invoice Detection ──────────────────────────────────────

    def _detect_duplicates(
        self,
        invoices: list[InvoiceInput],
        sensitivity: float,
    ) -> list[AnomalyAlert]:
        """Detect duplicate invoices using fuzzy matching.

        Compares vendor_name + amount + date combinations. Two invoices are
        flagged if their similarity score exceeds the threshold adjusted by
        sensitivity.
        """
        alerts: list[AnomalyAlert] = []
        threshold = self._settings.anomaly_duplicate_similarity_threshold
        # Adjust threshold based on sensitivity (higher sensitivity = lower threshold)
        adjusted_threshold = threshold - (sensitivity * 0.15)

        checked_pairs: set[tuple[int, int]] = set()

        for i, inv_a in enumerate(invoices):
            for j, inv_b in enumerate(invoices):
                if i >= j or (i, j) in checked_pairs:
                    continue
                checked_pairs.add((i, j))

                similarity = self._compute_invoice_similarity(inv_a, inv_b)
                if similarity >= adjusted_threshold:
                    risk_score = min(similarity * 100, 100.0)
                    severity = self._score_to_severity(risk_score)

                    alerts.append(AnomalyAlert(
                        id=uuid4(),
                        type=AnomalyType.DUPLICATE_INVOICE,
                        severity=severity,
                        title=f"Potential duplicate invoice detected",
                        description=(
                            f"Invoices from '{inv_a.vendor_name}' ({inv_a.invoice_number or 'N/A'}) "
                            f"and '{inv_b.vendor_name}' ({inv_b.invoice_number or 'N/A'}) "
                            f"have {similarity:.0%} similarity. "
                            f"Amount: INR {inv_a.amount:,.2f} vs INR {inv_b.amount:,.2f}, "
                            f"Date: {inv_a.date.date()} vs {inv_b.date.date()}."
                        ),
                        risk_score=round(risk_score, 1),
                        evidence=[
                            EvidenceItem(
                                type="invoice_comparison",
                                description=f"Similarity score: {similarity:.4f}",
                                data={
                                    "similarity": round(similarity, 4),
                                    "vendor_match": SequenceMatcher(
                                        None,
                                        inv_a.vendor_name.lower(),
                                        inv_b.vendor_name.lower(),
                                    ).ratio(),
                                    "amount_diff_pct": (
                                        abs(inv_a.amount - inv_b.amount)
                                        / max(inv_a.amount, 1.0) * 100
                                    ),
                                    "date_diff_days": abs((inv_a.date - inv_b.date).days),
                                },
                            ),
                        ],
                        affected_invoices=[
                            AffectedInvoice(
                                invoice_id=inv_a.invoice_id,
                                invoice_number=inv_a.invoice_number,
                                vendor_name=inv_a.vendor_name,
                                vendor_gstin=inv_a.vendor_gstin,
                                amount=inv_a.amount,
                                date=inv_a.date,
                                role="primary",
                            ),
                            AffectedInvoice(
                                invoice_id=inv_b.invoice_id,
                                invoice_number=inv_b.invoice_number,
                                vendor_name=inv_b.vendor_name,
                                vendor_gstin=inv_b.vendor_gstin,
                                amount=inv_b.amount,
                                date=inv_b.date,
                                role="duplicate",
                            ),
                        ],
                        recommended_action=(
                            "Review both invoices to confirm if this is a genuine duplicate. "
                            "If confirmed, reverse the duplicate ITC claim before the next filing."
                        ),
                    ))

        return alerts

    def _compute_invoice_similarity(
        self, a: InvoiceInput, b: InvoiceInput,
    ) -> float:
        """Compute weighted similarity between two invoices.

        Weights:
          - Vendor name similarity: 30%
          - Amount proximity: 30%
          - Date proximity: 20%
          - GSTIN match: 20%
        """
        # Vendor name fuzzy match
        vendor_sim = SequenceMatcher(
            None, a.vendor_name.lower().strip(), b.vendor_name.lower().strip(),
        ).ratio()

        # Amount proximity (within 5% = perfect match)
        if max(a.amount, b.amount) == 0:
            amount_sim = 1.0
        else:
            pct_diff = abs(a.amount - b.amount) / max(a.amount, b.amount)
            amount_sim = max(1.0 - (pct_diff / 0.05), 0.0)

        # Date proximity (same day = 1.0, 7+ days apart = 0.0)
        date_diff = abs((a.date - b.date).days)
        date_sim = max(1.0 - (date_diff / 7.0), 0.0)

        # GSTIN exact match
        gstin_sim = 0.0
        if a.vendor_gstin and b.vendor_gstin:
            gstin_sim = 1.0 if a.vendor_gstin == b.vendor_gstin else 0.0
        elif not a.vendor_gstin and not b.vendor_gstin:
            gstin_sim = 0.5  # Both missing - neutral

        weighted = (
            vendor_sim * 0.30
            + amount_sim * 0.30
            + date_sim * 0.20
            + gstin_sim * 0.20
        )
        return weighted

    # ── Circular Trading Detection ───────────────────────────────────────

    def _detect_circular_trading(
        self, invoices: list[InvoiceInput],
    ) -> list[AnomalyAlert]:
        """Detect circular trading patterns using graph analysis.

        Builds a directed graph of GSTIN-to-GSTIN transactions and searches
        for cycles that could indicate circular trading (A sells to B, B sells
        to C, C sells back to A to inflate ITC claims).
        """
        alerts: list[AnomalyAlert] = []

        # Build adjacency list from GSTIN pairs
        graph: dict[str, set[str]] = defaultdict(set)
        edge_invoices: dict[tuple[str, str], list[InvoiceInput]] = defaultdict(list)

        for inv in invoices:
            if inv.vendor_gstin and inv.buyer_gstin:
                seller = inv.vendor_gstin
                buyer = inv.buyer_gstin
                graph[seller].add(buyer)
                edge_invoices[(seller, buyer)].append(inv)

        # Find cycles using DFS
        cycles = self._find_cycles(graph)

        for cycle in cycles:
            # Compute total value flowing through the cycle
            total_value = 0.0
            cycle_invoices: list[AffectedInvoice] = []
            evidence_data: list[dict[str, Any]] = []

            for idx in range(len(cycle)):
                edge = (cycle[idx], cycle[(idx + 1) % len(cycle)])
                for inv in edge_invoices.get(edge, []):
                    total_value += inv.amount
                    cycle_invoices.append(AffectedInvoice(
                        invoice_id=inv.invoice_id,
                        invoice_number=inv.invoice_number,
                        vendor_name=inv.vendor_name,
                        vendor_gstin=inv.vendor_gstin,
                        amount=inv.amount,
                        date=inv.date,
                        role="counterparty",
                    ))

                evidence_data.append({
                    "from_gstin": edge[0],
                    "to_gstin": edge[1],
                    "invoice_count": len(edge_invoices.get(edge, [])),
                })

            risk_score = min(70.0 + (len(cycle) * 5), 100.0)
            cycle_str = " -> ".join(cycle) + f" -> {cycle[0]}"

            alerts.append(AnomalyAlert(
                id=uuid4(),
                type=AnomalyType.CIRCULAR_TRADING,
                severity=Severity.CRITICAL if total_value > 1_000_000 else Severity.HIGH,
                title=f"Circular trading pattern detected ({len(cycle)} entities)",
                description=(
                    f"A circular trading pattern involving {len(cycle)} GSTINs has been detected: "
                    f"{cycle_str}. "
                    f"Total value: INR {total_value:,.2f}. "
                    f"This pattern may indicate fraudulent ITC claims."
                ),
                risk_score=round(risk_score, 1),
                evidence=[
                    EvidenceItem(
                        type="graph_edge",
                        description=f"Trading cycle: {cycle_str}",
                        data={
                            "cycle": cycle,
                            "edges": evidence_data,
                            "total_value": total_value,
                        },
                    ),
                ],
                affected_invoices=cycle_invoices[:20],  # Cap for response size
                recommended_action=(
                    "Immediately investigate the business substance of these transactions. "
                    "Verify that goods/services were actually delivered between parties. "
                    "Consider reporting to the GST department if fraud is confirmed."
                ),
            ))

        return alerts

    @staticmethod
    def _find_cycles(graph: dict[str, set[str]], max_length: int = 5) -> list[list[str]]:
        """Find cycles in a directed graph using DFS.

        Only finds cycles up to max_length to avoid combinatorial explosion.
        Returns unique cycles (normalized to start from the lexicographically smallest node).
        """
        cycles: list[list[str]] = []
        seen_cycles: set[tuple[str, ...]] = set()

        def dfs(node: str, path: list[str], visited: set[str]) -> None:
            if len(path) > max_length:
                return
            for neighbor in graph.get(node, set()):
                if neighbor == path[0] and len(path) >= 3:
                    # Found a cycle: normalize it
                    min_idx = path.index(min(path))
                    normalized = tuple(path[min_idx:] + path[:min_idx])
                    if normalized not in seen_cycles:
                        seen_cycles.add(normalized)
                        cycles.append(list(normalized))
                elif neighbor not in visited:
                    visited.add(neighbor)
                    dfs(neighbor, path + [neighbor], visited)
                    visited.discard(neighbor)

        for start_node in graph:
            dfs(start_node, [start_node], {start_node})

        return cycles

    # ── Suspicious Pattern Detection ─────────────────────────────────────

    def _detect_suspicious_patterns(
        self,
        invoices: list[InvoiceInput],
        sensitivity: float,
    ) -> list[AnomalyAlert]:
        """Detect suspicious filing and transaction patterns.

        Checks:
          - Unusual filing timing (invoices clustered near deadline)
          - Amount spikes relative to historical average
          - GSTIN format anomalies
          - Unusual invoice frequency from specific vendors
        """
        alerts: list[AnomalyAlert] = []

        # Group invoices by vendor
        vendor_invoices: dict[str, list[InvoiceInput]] = defaultdict(list)
        for inv in invoices:
            vendor_invoices[inv.vendor_name.lower().strip()].append(inv)

        # ---- GSTIN Format Anomalies ----
        for inv in invoices:
            if inv.vendor_gstin:
                gstin_issues = self._check_gstin_anomalies(inv.vendor_gstin)
                if gstin_issues:
                    alerts.append(AnomalyAlert(
                        id=uuid4(),
                        type=AnomalyType.GSTIN_ANOMALY,
                        severity=Severity.HIGH,
                        title=f"GSTIN anomaly for vendor '{inv.vendor_name}'",
                        description=(
                            f"GSTIN {inv.vendor_gstin} has the following issues: "
                            f"{'; '.join(gstin_issues)}"
                        ),
                        risk_score=75.0,
                        evidence=[
                            EvidenceItem(
                                type="pattern",
                                description="GSTIN validation failure",
                                data={"gstin": inv.vendor_gstin, "issues": gstin_issues},
                            ),
                        ],
                        affected_invoices=[AffectedInvoice(
                            invoice_id=inv.invoice_id,
                            invoice_number=inv.invoice_number,
                            vendor_name=inv.vendor_name,
                            vendor_gstin=inv.vendor_gstin,
                            amount=inv.amount,
                            date=inv.date,
                        )],
                        recommended_action=(
                            "Verify the GSTIN on the GST portal (https://services.gst.gov.in). "
                            "Do not claim ITC until the GSTIN is verified."
                        ),
                    ))

        # ---- Amount Spike Detection ----
        all_amounts = [inv.amount for inv in invoices if inv.amount > 0]
        if len(all_amounts) >= 5:
            mean_amount = float(np.mean(all_amounts))
            std_amount = float(np.std(all_amounts))
            spike_threshold = mean_amount + (2.5 - sensitivity) * std_amount

            for inv in invoices:
                if inv.amount > spike_threshold and inv.amount > mean_amount * 3:
                    alerts.append(AnomalyAlert(
                        id=uuid4(),
                        type=AnomalyType.SUSPICIOUS_PATTERN,
                        severity=Severity.MEDIUM,
                        title=f"Unusual amount spike: INR {inv.amount:,.2f}",
                        description=(
                            f"Invoice {inv.invoice_number or inv.invoice_id} from "
                            f"'{inv.vendor_name}' has an amount of INR {inv.amount:,.2f} "
                            f"which is {inv.amount / mean_amount:.1f}x the average "
                            f"(INR {mean_amount:,.2f}). This exceeds the spike threshold."
                        ),
                        risk_score=min(60.0 + (inv.amount / mean_amount) * 5, 95.0),
                        evidence=[
                            EvidenceItem(
                                type="pattern",
                                description="Amount spike analysis",
                                data={
                                    "amount": inv.amount,
                                    "mean": round(mean_amount, 2),
                                    "std": round(std_amount, 2),
                                    "multiplier": round(inv.amount / mean_amount, 2),
                                },
                            ),
                        ],
                        affected_invoices=[AffectedInvoice(
                            invoice_id=inv.invoice_id,
                            invoice_number=inv.invoice_number,
                            vendor_name=inv.vendor_name,
                            amount=inv.amount,
                            date=inv.date,
                        )],
                        recommended_action=(
                            "Verify the invoice amount with the vendor. Check if this "
                            "represents a bulk purchase or one-time capital expenditure."
                        ),
                    ))

        # ---- Filing Timing Anomaly (invoices clustered near deadline) ----
        deadline_invoices: list[InvoiceInput] = []
        for inv in invoices:
            day_of_month = inv.date.day
            # Suspicious if many invoices are dated near GST filing deadlines
            if day_of_month in {10, 11, 19, 20}:
                deadline_invoices.append(inv)

        if len(deadline_invoices) > len(invoices) * 0.3 and len(invoices) >= 10:
            alerts.append(AnomalyAlert(
                id=uuid4(),
                type=AnomalyType.TIMING_ANOMALY,
                severity=Severity.MEDIUM,
                title="Unusual clustering of invoices near filing deadlines",
                description=(
                    f"{len(deadline_invoices)} out of {len(invoices)} invoices "
                    f"({len(deadline_invoices) / len(invoices):.0%}) are dated near "
                    f"GST filing deadlines (10th-11th, 19th-20th). This pattern "
                    f"may indicate backdating or last-minute invoice creation."
                ),
                risk_score=55.0,
                evidence=[
                    EvidenceItem(
                        type="pattern",
                        description="Deadline clustering analysis",
                        data={
                            "deadline_count": len(deadline_invoices),
                            "total_count": len(invoices),
                            "ratio": round(len(deadline_invoices) / len(invoices), 2),
                        },
                    ),
                ],
                affected_invoices=[
                    AffectedInvoice(
                        invoice_id=inv.invoice_id,
                        invoice_number=inv.invoice_number,
                        vendor_name=inv.vendor_name,
                        amount=inv.amount,
                        date=inv.date,
                    )
                    for inv in deadline_invoices[:10]
                ],
                recommended_action=(
                    "Review the business rationale for invoices dated near filing deadlines. "
                    "Verify delivery/service dates match invoice dates."
                ),
            ))

        # ---- Vendor Frequency Anomaly ----
        for vendor, inv_list in vendor_invoices.items():
            if len(inv_list) < 3:
                continue
            dates = sorted([inv.date for inv in inv_list])
            gaps = [(dates[i + 1] - dates[i]).days for i in range(len(dates) - 1)]
            if not gaps:
                continue
            avg_gap = float(np.mean(gaps))
            min_gap = min(gaps)
            if min_gap <= 1 and len(inv_list) >= 5:
                alerts.append(AnomalyAlert(
                    id=uuid4(),
                    type=AnomalyType.FREQUENCY_ANOMALY,
                    severity=Severity.LOW,
                    title=f"High-frequency invoicing from '{inv_list[0].vendor_name}'",
                    description=(
                        f"Vendor '{inv_list[0].vendor_name}' has {len(inv_list)} invoices "
                        f"with minimum gap of {min_gap} day(s) (avg {avg_gap:.1f} days). "
                        f"Very frequent invoicing may indicate invoice splitting."
                    ),
                    risk_score=40.0,
                    evidence=[
                        EvidenceItem(
                            type="pattern",
                            description="Frequency analysis",
                            data={
                                "invoice_count": len(inv_list),
                                "min_gap_days": min_gap,
                                "avg_gap_days": round(avg_gap, 1),
                            },
                        ),
                    ],
                    affected_invoices=[
                        AffectedInvoice(
                            invoice_id=inv.invoice_id,
                            invoice_number=inv.invoice_number,
                            vendor_name=inv.vendor_name,
                            amount=inv.amount,
                            date=inv.date,
                        )
                        for inv in inv_list[:5]
                    ],
                    recommended_action=(
                        "Check if the vendor is splitting invoices to stay below "
                        "threshold limits. Verify delivery schedules."
                    ),
                ))

        return alerts

    @staticmethod
    def _check_gstin_anomalies(gstin: str) -> list[str]:
        """Check GSTIN for structural anomalies."""
        issues: list[str] = []

        if len(gstin) != 15:
            issues.append(f"Invalid length ({len(gstin)} chars, expected 15)")
            return issues

        state_code = gstin[:2]
        valid_states = {
            "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
            "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
            "21", "22", "23", "24", "26", "27", "29", "30", "31", "32",
            "33", "34", "35", "36", "37",
        }
        if state_code not in valid_states:
            issues.append(f"Invalid state code '{state_code}'")

        # PAN structure (chars 3-12): AAAAA0000A
        pan = gstin[2:12]
        if not pan[:5].isalpha():
            issues.append("PAN alphabetic portion is invalid")
        if not pan[5:9].isdigit():
            issues.append("PAN numeric portion is invalid")
        if not pan[9].isalpha():
            issues.append("PAN check letter is invalid")

        # 13th character should be a digit (entity number)
        if not gstin[12].isdigit() and not gstin[12].isalpha():
            issues.append("Entity number (13th char) is invalid")

        # 14th character must be 'Z'
        if gstin[13] != "Z":
            issues.append(f"14th character should be 'Z', found '{gstin[13]}'")

        return issues

    # ── Statistical Outlier Detection ────────────────────────────────────

    def _detect_outliers(
        self,
        invoices: list[InvoiceInput],
        sensitivity: float,
    ) -> list[AnomalyAlert]:
        """Detect outlier invoices using Isolation Forest.

        Features used:
          - Amount (log-scaled)
          - Tax-to-amount ratio
          - Day of month
          - Day of week
        """
        alerts: list[AnomalyAlert] = []

        if len(invoices) < 10:
            return alerts

        # Build feature matrix
        features = np.array([
            [
                np.log1p(inv.amount),
                inv.tax_amount / max(inv.amount, 1.0),
                inv.date.day / 31.0,
                inv.date.weekday() / 6.0,
            ]
            for inv in invoices
        ])

        # Adjust contamination based on sensitivity
        contamination = self._settings.anomaly_contamination_rate * (0.5 + sensitivity)
        contamination = min(max(contamination, 0.01), 0.3)

        # Fit Isolation Forest
        model = IsolationForest(
            n_estimators=100,
            contamination=contamination,
            random_state=42,
            n_jobs=-1,
        )

        # Scale features
        scaled_features = self._scaler.fit_transform(features)

        predictions = model.fit_predict(scaled_features)
        anomaly_scores = model.decision_function(scaled_features)

        for i, (pred, score) in enumerate(zip(predictions, anomaly_scores)):
            if pred == -1:  # Outlier
                inv = invoices[i]
                # Convert score to 0-100 risk (more negative = more anomalous)
                risk_score = min(max((-score + 0.5) * 100, 10.0), 95.0)
                severity = self._score_to_severity(risk_score)

                alerts.append(AnomalyAlert(
                    id=uuid4(),
                    type=AnomalyType.AMOUNT_OUTLIER,
                    severity=severity,
                    title=f"Statistical outlier: INR {inv.amount:,.2f} from '{inv.vendor_name}'",
                    description=(
                        f"Invoice {inv.invoice_number or inv.invoice_id} is a statistical "
                        f"outlier based on Isolation Forest analysis. "
                        f"Anomaly score: {score:.4f}. "
                        f"The combination of amount (INR {inv.amount:,.2f}), "
                        f"tax ratio ({inv.tax_amount / max(inv.amount, 1.0):.2%}), "
                        f"and timing ({inv.date.strftime('%A, %d %b')}) is unusual."
                    ),
                    risk_score=round(risk_score, 1),
                    evidence=[
                        EvidenceItem(
                            type="pattern",
                            description="Isolation Forest outlier detection",
                            data={
                                "anomaly_score": round(float(score), 4),
                                "features": {
                                    "log_amount": round(float(features[i][0]), 4),
                                    "tax_ratio": round(float(features[i][1]), 4),
                                    "day_normalized": round(float(features[i][2]), 4),
                                    "weekday_normalized": round(float(features[i][3]), 4),
                                },
                            },
                        ),
                    ],
                    affected_invoices=[AffectedInvoice(
                        invoice_id=inv.invoice_id,
                        invoice_number=inv.invoice_number,
                        vendor_name=inv.vendor_name,
                        vendor_gstin=inv.vendor_gstin,
                        amount=inv.amount,
                        date=inv.date,
                    )],
                    recommended_action=(
                        "Review this invoice for data entry errors or unusual transactions. "
                        "Cross-check with purchase orders and delivery receipts."
                    ),
                ))

        return alerts

    # ── Risk Scoring ─────────────────────────────────────────────────────

    @staticmethod
    def _score_to_severity(risk_score: float) -> Severity:
        """Convert a numeric risk score (0-100) to a severity level."""
        if risk_score >= 80:
            return Severity.CRITICAL
        if risk_score >= 60:
            return Severity.HIGH
        if risk_score >= 40:
            return Severity.MEDIUM
        return Severity.LOW

    @staticmethod
    def _compute_risk_summary(alerts: list[AnomalyAlert]) -> RiskSummary:
        """Compute aggregate risk summary from a list of alerts."""
        summary = RiskSummary()
        for alert in alerts:
            match alert.severity:
                case Severity.LOW:
                    summary.low += 1
                case Severity.MEDIUM:
                    summary.medium += 1
                case Severity.HIGH:
                    summary.high += 1
                case Severity.CRITICAL:
                    summary.critical += 1

        # Overall risk = weighted average
        if alerts:
            weights = {Severity.LOW: 10, Severity.MEDIUM: 30, Severity.HIGH: 60, Severity.CRITICAL: 90}
            total_weight = sum(weights[a.severity] for a in alerts)
            summary.overall_risk_score = round(total_weight / len(alerts), 1)

        return summary


# ── Module-level singleton ───────────────────────────────────────────────────

_engine_instance: AnomalyEngine | None = None


def get_anomaly_engine() -> AnomalyEngine:
    """Return singleton anomaly engine instance."""
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = AnomalyEngine()
    return _engine_instance
