"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  Receipt,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  RefreshCcw,
  ArrowRight,
  Shield,
  Brain,
  TrendingUp,
  Calendar,
  BarChart3,
  Loader2,
  Clock,
  ArrowUpDown,
  ArrowLeftRight,
  FileX,
  BookX,
  Hash,
  Copy,
  Ban,
  Timer,
  Lock,
  RotateCcw,
} from "lucide-react";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { StatCard } from "@/components/dashboard/StatCard";
import clsx from "clsx";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/app/layout";

// ─── Types ───────────────────────────────────────────────────────────────────

type MatchStatus = "matched" | "mismatched" | "missing_in_2b" | "missing_in_books";
type RiskLevel = "low" | "medium" | "high";

type LapseReason =
  | "SUPPLIER_NOT_FILED"
  | "PERIOD_MISMATCH"
  | "AMOUNT_MISMATCH"
  | "TAX_HEAD_MISMATCH"
  | "CREDIT_NOTE_PENDING"
  | "MISSING_IN_BOOKS"
  | "WRONG_GSTIN"
  | "DUPLICATE_ENTRY"
  | "CANCELLED_GSTIN"
  | "TIME_BARRED"
  | "BLOCKED_ITC"
  | "RCM_MISMATCH";

type LapseResponsibility = "SUPPLIER" | "CLIENT" | "SYSTEM";

type FilterMode = "all" | "supplier" | "client" | "system" | "critical";

interface ReconciliationItem {
  id: string;
  gstin: string;
  vendorName: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  matchStatus: MatchStatus;
  riskLevel: RiskLevel;
  mismatchAmount: number;
  lapseReason: LapseReason | null;
  responsibility: LapseResponsibility | null;
  itcImpact: number;
  recommendedAction: string | null;
  autoResolves: boolean;
}

interface VendorAlert {
  id: string;
  gstin: string;
  vendorName: string;
  riskScore: number;
  reasons: string[];
  lastTransaction: string;
  totalExposure: number;
}

interface LapseSummaryItem {
  reason: string;
  count: number;
  totalItcImpact: number;
  responsibility: string | null;
  recommendedAction: string | null;
  autoResolves: boolean;
  resolvedCount: number;
}

// ─── API response shapes ─────────────────────────────────────────────────────

interface APIMismatch {
  id: string;
  invoice_number: string;
  vendor_gstin: string;
  vendor_name: string | null;
  book_amount: string;
  gstr2b_amount: string;
  difference: string;
  action: "PENDING" | "ACCEPTED" | "DISPUTED" | "RESOLVED";
  lapse_reason: LapseReason | null;
  responsibility: LapseResponsibility | null;
  itc_impact: string | null;
  recommended_action: string | null;
  auto_resolves: boolean;
  created_at: string;
  reconciliation: {
    client: { name: string };
    period: string;
    match_rate: string;
    total_invoices: number;
    matched: number;
    mismatched: number;
  };
}

interface APIRiskyVendor {
  vendorGstin: string;
  totalMismatches: number;
  totalDifference: number;
  riskScore: number;
}

// ─── Mapping helpers ─────────────────────────────────────────────────────────

function deriveMatchStatus(mismatch: APIMismatch): MatchStatus {
  const diff = Number(mismatch.difference);
  if (diff === 0 || mismatch.action === "RESOLVED") return "matched";
  const bookAmt = Number(mismatch.book_amount);
  const gstr2bAmt = Number(mismatch.gstr2b_amount);
  if (gstr2bAmt === 0) return "missing_in_2b";
  if (bookAmt === 0) return "missing_in_books";
  return "mismatched";
}

function deriveRiskLevel(diff: number): RiskLevel {
  if (diff >= 10000) return "high";
  if (diff >= 3000) return "medium";
  return "low";
}

function mapAPIMismatchToUI(m: APIMismatch): ReconciliationItem {
  const bookAmount = Number(m.book_amount);
  const gstr2bAmount = Number(m.gstr2b_amount);
  const difference = Math.abs(Number(m.difference));
  const matchStatus = deriveMatchStatus(m);

  const taxableValue = Math.max(bookAmount, gstr2bAmount);
  const gstTotal = Math.round(taxableValue * 0.18);
  const isInterState = !m.vendor_gstin.startsWith("27");

  return {
    id: m.id,
    gstin: m.vendor_gstin,
    vendorName: m.vendor_name || m.reconciliation?.client?.name || m.vendor_gstin,
    invoiceNumber: m.invoice_number,
    invoiceDate: m.created_at ? (new Date(m.created_at).toISOString().split("T")[0] ?? "") : "",
    taxableValue,
    igst: isInterState ? gstTotal : 0,
    cgst: isInterState ? 0 : Math.round(gstTotal / 2),
    sgst: isInterState ? 0 : Math.round(gstTotal / 2),
    matchStatus,
    riskLevel: deriveRiskLevel(difference),
    mismatchAmount: matchStatus === "matched" ? 0 : difference,
    lapseReason: m.lapse_reason,
    responsibility: m.responsibility,
    itcImpact: m.itc_impact ? Number(m.itc_impact) : 0,
    recommendedAction: m.recommended_action,
    autoResolves: m.auto_resolves,
  };
}

function mapRiskyVendorToAlert(v: APIRiskyVendor, index: number): VendorAlert {
  const reasons: string[] = [];
  if (v.totalMismatches >= 3) reasons.push(`${v.totalMismatches} mismatches detected across reconciliations`);
  if (v.totalDifference >= 50000) reasons.push("High total mismatch exposure");
  if (v.riskScore >= 80) reasons.push("GSTIN status may be suspended or cancelled");
  if (v.riskScore >= 60 && v.riskScore < 80) reasons.push("Inconsistent filing pattern detected");
  if (reasons.length === 0) reasons.push("Vendor flagged by risk scoring engine");

  return {
    id: `VA${String(index + 1).padStart(3, "0")}`,
    gstin: v.vendorGstin,
    vendorName: v.vendorGstin,
    riskScore: v.riskScore,
    reasons,
    lastTransaction: new Date().toISOString().split("T")[0] ?? "",
    totalExposure: v.totalDifference,
  };
}

// ─── Formatting ──────────────────────────────────────────────────────────────

function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

// ─── Lapse Reason Config ─────────────────────────────────────────────────────

const LAPSE_CONFIG: Record<LapseReason, {
  label: string;
  icon: React.ReactNode;
  colorCls: string;
  bgCls: string;
}> = {
  SUPPLIER_NOT_FILED: {
    label: "Supplier Not Filed",
    icon: <AlertTriangle className="w-3 h-3" />,
    colorCls: "text-red-700 dark:text-red-300",
    bgCls: "bg-red-100 dark:bg-red-900/30",
  },
  PERIOD_MISMATCH: {
    label: "QRMP Timing",
    icon: <Clock className="w-3 h-3" />,
    colorCls: "text-blue-700 dark:text-blue-300",
    bgCls: "bg-blue-100 dark:bg-blue-900/30",
  },
  AMOUNT_MISMATCH: {
    label: "Amount Differs",
    icon: <ArrowUpDown className="w-3 h-3" />,
    colorCls: "text-orange-700 dark:text-orange-300",
    bgCls: "bg-orange-100 dark:bg-orange-900/30",
  },
  TAX_HEAD_MISMATCH: {
    label: "IGST/CGST Split",
    icon: <ArrowLeftRight className="w-3 h-3" />,
    colorCls: "text-purple-700 dark:text-purple-300",
    bgCls: "bg-purple-100 dark:bg-purple-900/30",
  },
  CREDIT_NOTE_PENDING: {
    label: "CN Pending",
    icon: <FileX className="w-3 h-3" />,
    colorCls: "text-orange-700 dark:text-orange-300",
    bgCls: "bg-orange-100 dark:bg-orange-900/30",
  },
  MISSING_IN_BOOKS: {
    label: "Not in Books",
    icon: <BookX className="w-3 h-3" />,
    colorCls: "text-blue-700 dark:text-blue-300",
    bgCls: "bg-blue-100 dark:bg-blue-900/30",
  },
  WRONG_GSTIN: {
    label: "Wrong GSTIN",
    icon: <Hash className="w-3 h-3" />,
    colorCls: "text-red-700 dark:text-red-300",
    bgCls: "bg-red-100 dark:bg-red-900/30",
  },
  DUPLICATE_ENTRY: {
    label: "Duplicate",
    icon: <Copy className="w-3 h-3" />,
    colorCls: "text-gray-700 dark:text-gray-300",
    bgCls: "bg-gray-100 dark:bg-gray-900/30",
  },
  CANCELLED_GSTIN: {
    label: "GSTIN Cancelled",
    icon: <Ban className="w-3 h-3" />,
    colorCls: "text-red-700 dark:text-red-300",
    bgCls: "bg-red-100 dark:bg-red-900/30 animate-pulse",
  },
  TIME_BARRED: {
    label: "Time-Barred",
    icon: <Timer className="w-3 h-3" />,
    colorCls: "text-red-700 dark:text-red-300",
    bgCls: "bg-red-100 dark:bg-red-900/30",
  },
  BLOCKED_ITC: {
    label: "Blocked ITC",
    icon: <Lock className="w-3 h-3" />,
    colorCls: "text-gray-700 dark:text-gray-300",
    bgCls: "bg-gray-100 dark:bg-gray-900/30",
  },
  RCM_MISMATCH: {
    label: "RCM Mismatch",
    icon: <RotateCcw className="w-3 h-3" />,
    colorCls: "text-purple-700 dark:text-purple-300",
    bgCls: "bg-purple-100 dark:bg-purple-900/30",
  },
};

// ─── Status Components ───────────────────────────────────────────────────────

function LapseReasonBadge({ reason }: { reason: LapseReason | null }) {
  if (!reason) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-axiom-success-600 bg-axiom-success-50 dark:bg-axiom-success-950/20">
        <CheckCircle2 className="w-3 h-3" /> Matched
      </span>
    );
  }

  const config = LAPSE_CONFIG[reason];
  return (
    <span className={clsx(
      "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium",
      config.colorCls, config.bgCls
    )}>
      {config.icon} {config.label}
    </span>
  );
}

function ResponsibilityBadge({ responsibility }: { responsibility: LapseResponsibility | null }) {
  if (!responsibility) return null;

  const config: Record<LapseResponsibility, { label: string; cls: string }> = {
    SUPPLIER: { label: "Supplier", cls: "text-red-700 bg-red-50 dark:bg-red-900/20 dark:text-red-300" },
    CLIENT: { label: "Client", cls: "text-orange-700 bg-orange-50 dark:bg-orange-900/20 dark:text-orange-300" },
    SYSTEM: { label: "System", cls: "text-blue-700 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-300" },
  };

  const c = config[responsibility];
  return (
    <span className={clsx("px-1.5 py-0.5 rounded text-[9px] font-bold uppercase", c.cls)}>
      {c.label}
    </span>
  );
}

function RiskBadge({ level }: { level: RiskLevel }) {
  const config: Record<RiskLevel, { label: string; cls: string }> = {
    low: { label: "Low", cls: "text-axiom-success-700 bg-axiom-success-100 dark:bg-axiom-success-900/30 dark:text-axiom-success-300" },
    medium: { label: "Medium", cls: "text-axiom-accent-700 bg-axiom-accent-100 dark:bg-axiom-accent-900/30 dark:text-axiom-accent-300" },
    high: { label: "High", cls: "text-axiom-danger-700 bg-axiom-danger-100 dark:bg-axiom-danger-900/30 dark:text-axiom-danger-300" },
  };

  const c = config[level];
  return (
    <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold uppercase", c.cls)}>
      {c.label}
    </span>
  );
}

// ─── Page Component ──────────────────────────────────────────────────────────

export default function GSTReconciliationPage() {
  const { addToast } = useToast();
  const { isAuthenticated } = useAuth();

  const [selectedPeriod, setSelectedPeriod] = useState("Jan 2026");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // ─── Data state ────────────────────────────────────────────────────────────
  const [reconciliationData, setReconciliationData] = useState<ReconciliationItem[]>([]);
  const [vendorAlerts, setVendorAlerts] = useState<VendorAlert[]>([]);
  const [lapseSummary, setLapseSummary] = useState<LapseSummaryItem[]>([]);
  const [totalItcAtRisk, setTotalItcAtRisk] = useState(0);

  // ─── Loading / error state ─────────────────────────────────────────────────
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reconRunning, setReconRunning] = useState(false);
  const [actionInFlight, setActionInFlight] = useState<string | null>(null);

  // ─── Fetch mismatches from API ─────────────────────────────────────────────
  const fetchMismatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<APIMismatch[]>("/gst/mismatches", { pageSize: 100 });

      let mismatches: APIMismatch[];
      if (Array.isArray(res.data)) {
        mismatches = res.data;
      } else if (Array.isArray((res as unknown as { data: APIMismatch[] }).data)) {
        mismatches = (res as unknown as { data: APIMismatch[] }).data;
      } else {
        mismatches = [];
      }

      const mapped = mismatches.map(mapAPIMismatchToUI);
      setReconciliationData(mapped);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load GST mismatches";
      setError(message);
      addToast({ message, type: "error" });
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  // ─── Fetch lapse summary from API ──────────────────────────────────────────
  const fetchLapseSummary = useCallback(async () => {
    try {
      const res = await api.get<{ summary: LapseSummaryItem[]; totalItcAtRisk: number }>("/gst/lapse-summary");
      const data = res.data as unknown as { summary: LapseSummaryItem[]; totalItcAtRisk: number };
      if (data && Array.isArray(data.summary)) {
        setLapseSummary(data.summary);
        setTotalItcAtRisk(data.totalItcAtRisk ?? 0);
      }
    } catch {
      // Non-critical
      setLapseSummary([]);
    }
  }, []);

  // ─── Fetch risky vendors from API ──────────────────────────────────────────
  const fetchRiskyVendors = useCallback(async () => {
    try {
      const res = await api.get<APIRiskyVendor[]>("/gst/risky-vendors", {
        minRiskScore: 30,
        pageSize: 20,
      });
      let vendors: APIRiskyVendor[];
      if (Array.isArray(res.data)) {
        vendors = res.data;
      } else {
        vendors = [];
      }
      setVendorAlerts(vendors.map(mapRiskyVendorToAlert));
    } catch {
      setVendorAlerts([]);
    }
  }, []);

  // ─── Load on mount ─────────────────────────────────────────────────────────
  useEffect(() => {
    fetchMismatches();
    fetchLapseSummary();
    fetchRiskyVendors();
  }, [fetchMismatches, fetchLapseSummary, fetchRiskyVendors]);

  // ─── Run Reconciliation ────────────────────────────────────────────────────
  const handleRunReconciliation = useCallback(async () => {
    setReconRunning(true);
    try {
      await api.post("/gst/reconcile", {
        clientId: "00000000-0000-0000-0000-000000000001",
        gstin: "27AAACB2894M1ZD",
        returnPeriod: "202601",
      });
      addToast({ message: "Reconciliation job queued", type: "success" });
      setTimeout(() => {
        fetchMismatches();
        fetchLapseSummary();
        fetchRiskyVendors();
      }, 3000);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to queue reconciliation";
      addToast({ message, type: "error" });
    } finally {
      setReconRunning(false);
    }
  }, [addToast, fetchMismatches, fetchLapseSummary, fetchRiskyVendors]);

  // ─── Mismatch action (Accept / Dispute / Resolve) ─────────────────────────
  const handleMismatchAction = useCallback(
    async (mismatchId: string, action: string) => {
      setActionInFlight(mismatchId);
      try {
        await api.post(`/gst/actions/${mismatchId}`, {
          action,
          notes: `Action "${action}" taken from GST Reconciliation dashboard`,
        });
        addToast({
          message: `Mismatch ${action.replace("_", " ")} successfully`,
          type: "success",
        });
        fetchMismatches();
        fetchLapseSummary();
        fetchRiskyVendors();
      } catch (err) {
        const message = err instanceof Error ? err.message : "Action failed";
        addToast({ message, type: "error" });
      } finally {
        setActionInFlight(null);
      }
    },
    [addToast, fetchMismatches, fetchLapseSummary, fetchRiskyVendors]
  );

  // ─── Summary stats ─────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const total = reconciliationData.length;
    const matched = reconciliationData.filter((r) => r.matchStatus === "matched").length;
    const mismatched = total - matched;
    const itcAtRisk = reconciliationData.reduce((sum, r) => sum + r.itcImpact, 0);
    const predictedLiability = reconciliationData.reduce(
      (sum, r) => sum + r.igst + r.cgst + r.sgst,
      0
    );

    return { total, matched, mismatched, itcAtRisk, predictedLiability };
  }, [reconciliationData]);

  // ─── Filtered reconciliation data ──────────────────────────────────────────
  const filteredData = useMemo(() => {
    let data = reconciliationData;
    if (filterMode === "supplier") {
      data = data.filter((r) => r.responsibility === "SUPPLIER");
    } else if (filterMode === "client") {
      data = data.filter((r) => r.responsibility === "CLIENT");
    } else if (filterMode === "system") {
      data = data.filter((r) => r.responsibility === "SYSTEM");
    } else if (filterMode === "critical") {
      data = data.filter((r) =>
        r.lapseReason === "CANCELLED_GSTIN" || r.lapseReason === "TIME_BARRED"
      );
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      data = data.filter(
        (r) =>
          r.vendorName.toLowerCase().includes(q) ||
          r.gstin.toLowerCase().includes(q) ||
          r.invoiceNumber.toLowerCase().includes(q)
      );
    }
    return data;
  }, [filterMode, searchQuery, reconciliationData]);

  // ─── Table columns ─────────────────────────────────────────────────────────
  const columns: Column<ReconciliationItem>[] = [
    {
      key: "vendorName",
      header: "Vendor",
      sortable: true,
      accessor: (row) => row.vendorName,
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--color-text-primary)] text-xs">{row.vendorName}</p>
          <p className="text-[10px] font-mono text-[var(--color-text-muted)]">{row.gstin}</p>
        </div>
      ),
    },
    {
      key: "invoiceNumber",
      header: "Invoice",
      sortable: true,
      accessor: (row) => row.invoiceNumber,
      render: (row) => (
        <div>
          <p className="font-mono text-xs text-[var(--color-text-primary)]">{row.invoiceNumber}</p>
          <p className="text-[10px] text-[var(--color-text-muted)]">{row.invoiceDate}</p>
        </div>
      ),
    },
    {
      key: "taxableValue",
      header: "Taxable Value",
      sortable: true,
      numeric: true,
      align: "right",
      accessor: (row) => row.taxableValue,
      render: (row) => <span className="font-mono text-xs">{formatINR(row.taxableValue)}</span>,
    },
    {
      key: "lapseReason",
      header: "Lapse Reason",
      sortable: true,
      align: "center",
      accessor: (row) => row.lapseReason || "",
      render: (row) => <LapseReasonBadge reason={row.lapseReason} />,
    },
    {
      key: "responsibility",
      header: "Whose Issue",
      sortable: true,
      align: "center",
      width: "90px",
      accessor: (row) => row.responsibility || "",
      render: (row) => <ResponsibilityBadge responsibility={row.responsibility} />,
    },
    {
      key: "itcImpact",
      header: "ITC at Risk",
      sortable: true,
      numeric: true,
      align: "right",
      accessor: (row) => row.itcImpact,
      render: (row) => (
        <span className={clsx(
          "font-mono text-xs font-medium",
          row.itcImpact > 10000 ? "text-red-600 dark:text-red-400 font-bold" :
          row.itcImpact > 0 ? "text-orange-600 dark:text-orange-400" :
          "text-[var(--color-text-muted)]"
        )}>
          {row.itcImpact > 0 ? formatINR(row.itcImpact) : "--"}
        </span>
      ),
    },
    {
      key: "riskLevel",
      header: "Risk",
      sortable: true,
      align: "center",
      width: "80px",
      accessor: (row) => row.riskLevel,
      render: (row) => <RiskBadge level={row.riskLevel} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "center",
      width: "160px",
      render: (row) => {
        if (row.matchStatus === "matched") {
          return <span className="text-[10px] text-[var(--color-text-muted)]">--</span>;
        }
        const isProcessing = actionInFlight === row.id;
        return (
          <div className="flex items-center gap-1">
            <button
              disabled={isProcessing}
              onClick={() => handleMismatchAction(row.id, "accept_supplier")}
              className="px-1.5 py-0.5 text-[9px] font-medium bg-axiom-success-100 text-axiom-success-700
                         rounded hover:bg-axiom-success-200 disabled:opacity-50 dark:bg-axiom-success-900/30 dark:text-axiom-success-300"
            >
              Accept
            </button>
            <button
              disabled={isProcessing}
              onClick={() => handleMismatchAction(row.id, "raise_dispute")}
              className="px-1.5 py-0.5 text-[9px] font-medium bg-axiom-accent-100 text-axiom-accent-700
                         rounded hover:bg-axiom-accent-200 disabled:opacity-50 dark:bg-axiom-accent-900/30 dark:text-axiom-accent-300"
            >
              Dispute
            </button>
            <button
              disabled={isProcessing}
              onClick={() => handleMismatchAction(row.id, "ignore")}
              className="px-1.5 py-0.5 text-[9px] font-medium bg-axiom-primary-100 text-axiom-primary-700
                         rounded hover:bg-axiom-primary-200 disabled:opacity-50 dark:bg-axiom-primary-900/30 dark:text-axiom-primary-300"
            >
              Resolve
            </button>
            {isProcessing && <Loader2 className="w-3 h-3 animate-spin text-[var(--color-text-muted)]" />}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text-primary)] flex items-center gap-2">
            <Receipt className="w-5 h-5 text-axiom-primary-500" />
            GST Reconciliation
          </h2>
          <p className="text-sm text-[var(--color-text-muted)] mt-0.5">
            GSTR-2B vs Books reconciliation, vendor risk analysis, and ITC optimization
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg">
            <Calendar className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="text-xs font-medium bg-transparent border-none outline-none text-[var(--color-text-primary)]"
            >
              <option>Jan 2026</option>
              <option>Dec 2025</option>
              <option>Nov 2025</option>
            </select>
          </div>
          <button
            onClick={handleRunReconciliation}
            disabled={reconRunning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium
                       bg-axiom-primary-600 text-white rounded-lg hover:bg-axiom-primary-700
                       transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {reconRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCcw className="w-3.5 h-3.5" />
            )}
            {reconRunning ? "Running..." : "Run Reconciliation"}
          </button>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-axiom-danger-50 border border-axiom-danger-200
                        text-axiom-danger-800 text-sm dark:bg-axiom-danger-950/30 dark:border-axiom-danger-800 dark:text-axiom-danger-200">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
          <button
            onClick={fetchMismatches}
            className="ml-auto text-xs font-medium underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading spinner overlay */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-axiom-primary-500" />
          <p className="text-sm text-[var(--color-text-muted)]">Loading GST reconciliation data...</p>
        </div>
      ) : (
        <>
          {/* Stats Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard
              title="Total Invoices"
              value={stats.total}
              variant="primary"
              icon={<BarChart3 className="w-4 h-4 text-axiom-primary-500" />}
            />
            <StatCard
              title="Matched"
              value={stats.matched}
              suffix={` / ${stats.total}`}
              variant="success"
              icon={<CheckCircle2 className="w-4 h-4 text-axiom-success-500" />}
            />
            <StatCard
              title="ITC at Risk"
              value={totalItcAtRisk || stats.itcAtRisk}
              indianFormat
              prefix="Rs. "
              variant="danger"
              icon={<AlertTriangle className="w-4 h-4 text-axiom-danger-500" />}
            />
            <StatCard
              title="Predicted Liability"
              value={stats.predictedLiability}
              indianFormat
              prefix="Rs. "
              variant="accent"
              icon={<TrendingUp className="w-4 h-4 text-axiom-accent-500" />}
            />
          </div>

          {/* Reconciliation Table */}
          <div className="card-interactive overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--color-border)]">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                GSTR-2B Match / Mismatch Report
              </h3>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search vendor, GSTIN..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-[var(--color-bg-secondary)]
                               border border-[var(--color-border)] rounded-md
                               focus:outline-none focus:ring-1 focus:ring-axiom-primary-500 w-48"
                  />
                </div>
                <select
                  value={filterMode}
                  onChange={(e) => setFilterMode(e.target.value as FilterMode)}
                  className="px-2.5 py-1.5 text-xs bg-[var(--color-bg-secondary)]
                             border border-[var(--color-border)] rounded-md
                             focus:outline-none focus:ring-1 focus:ring-axiom-primary-500"
                >
                  <option value="all">All Mismatches</option>
                  <option value="supplier">Supplier Issues</option>
                  <option value="client">Client Issues</option>
                  <option value="system">Auto-Resolves</option>
                  <option value="critical">Critical (Cancelled / Time-Barred)</option>
                </select>
              </div>
            </div>

            <div className="p-4">
              {filteredData.length === 0 ? (
                <div className="text-center py-10 text-sm text-[var(--color-text-muted)]">
                  No reconciliation records found.
                </div>
              ) : (
                <DataTable
                  columns={columns}
                  data={filteredData}
                  rowKey={(row) => row.id}
                  selectable
                  exportable
                  keyboardNav
                  caption="GSTR-2B Reconciliation"
                />
              )}
            </div>
          </div>

          {/* Bottom Grid: Vendor Alerts + Lapse Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Risky Vendor Alerts */}
            <div className="card-interactive overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--color-border)]">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-axiom-danger-500" />
                  Risky Vendor Alerts
                </h3>
                <span className="badge-danger">{vendorAlerts.length} flagged</span>
              </div>

              <div className="divide-y divide-[var(--color-border)]">
                {vendorAlerts.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-[var(--color-text-muted)]">
                    No risky vendors detected.
                  </div>
                ) : (
                  vendorAlerts.map((alert) => (
                    <div key={alert.id} className="px-5 py-3.5 hover:bg-[var(--color-bg-secondary)] transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                              {alert.vendorName}
                            </p>
                            <span className={clsx(
                              "px-1.5 py-0.5 rounded text-[10px] font-bold",
                              alert.riskScore >= 80
                                ? "bg-axiom-danger-100 text-axiom-danger-700 dark:bg-axiom-danger-900/30 dark:text-axiom-danger-300"
                                : "bg-axiom-accent-100 text-axiom-accent-700 dark:bg-axiom-accent-900/30 dark:text-axiom-accent-300"
                            )}>
                              Risk: {alert.riskScore}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono text-[var(--color-text-muted)] mt-0.5">
                            {alert.gstin}
                          </p>

                          <ul className="mt-2 space-y-0.5">
                            {alert.reasons.map((reason, i) => (
                              <li key={i} className="flex items-start gap-1.5 text-xs text-[var(--color-text-secondary)]">
                                <AlertTriangle className="w-3 h-3 text-axiom-accent-500 shrink-0 mt-0.5" />
                                {reason}
                              </li>
                            ))}
                          </ul>

                          <p className="text-[10px] font-mono text-[var(--color-text-muted)] mt-2">
                            Exposure: <span className="font-semibold text-axiom-danger-600">{formatINR(alert.totalExposure)}</span>
                          </p>
                        </div>

                        <button className="p-1 rounded hover:bg-[var(--color-bg-tertiary)]">
                          <ArrowRight className="w-4 h-4 text-[var(--color-text-muted)]" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Reason for Reconciliation Lapse — Breakdown Panel */}
            <div className="card-interactive overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--color-border)]">
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Brain className="w-4 h-4 text-axiom-primary-500" />
                  Reason for Reconciliation Lapse
                </h3>
                <span className="text-xs font-mono font-bold text-axiom-danger-600">
                  {formatINR(totalItcAtRisk)} ITC at risk
                </span>
              </div>

              <div className="divide-y divide-[var(--color-border)]">
                {lapseSummary.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-[var(--color-text-muted)]">
                    No lapse data available. Run a reconciliation first.
                  </div>
                ) : (
                  lapseSummary.map((item) => {
                    const reason = item.reason as LapseReason;
                    const config = LAPSE_CONFIG[reason];
                    const maxImpact = Math.max(...lapseSummary.map((s) => s.totalItcImpact), 1);
                    const barPercent = Math.round((item.totalItcImpact / maxImpact) * 100);
                    const isCritical = reason === "CANCELLED_GSTIN" || reason === "TIME_BARRED";

                    return (
                      <div
                        key={item.reason}
                        className={clsx(
                          "px-5 py-4 hover:bg-[var(--color-bg-secondary)] transition-colors",
                          isCritical && "border-l-4 border-l-red-500"
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            {/* Reason badge + count */}
                            <div className="flex items-center gap-2 flex-wrap">
                              {config ? (
                                <span className={clsx(
                                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium",
                                  config.colorCls, config.bgCls
                                )}>
                                  {config.icon} {config.label}
                                </span>
                              ) : (
                                <span className="text-xs font-medium text-[var(--color-text-secondary)]">{item.reason}</span>
                              )}
                              <span className="text-[10px] text-[var(--color-text-muted)]">
                                {item.count} item{item.count !== 1 ? "s" : ""}
                              </span>
                              <ResponsibilityBadge responsibility={item.responsibility as LapseResponsibility} />
                            </div>

                            {/* ITC bar */}
                            <div className="mt-2 flex items-center gap-2">
                              <div className="flex-1 h-2 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                                <div
                                  className={clsx(
                                    "h-full rounded-full transition-all duration-500",
                                    isCritical ? "bg-red-500" :
                                    item.totalItcImpact > 5000 ? "bg-orange-500" :
                                    item.totalItcImpact > 0 ? "bg-blue-400" : "bg-green-400"
                                  )}
                                  style={{ width: `${Math.max(barPercent, 3)}%` }}
                                />
                              </div>
                              <span className={clsx(
                                "text-xs font-mono font-semibold whitespace-nowrap",
                                item.totalItcImpact > 10000 ? "text-red-600 dark:text-red-400" :
                                item.totalItcImpact > 0 ? "text-orange-600 dark:text-orange-400" :
                                "text-green-600 dark:text-green-400"
                              )}>
                                {item.totalItcImpact > 0 ? formatINR(item.totalItcImpact) : "Rs. 0"}
                              </span>
                            </div>

                            {/* Recommended action */}
                            {item.recommendedAction && (
                              <p className="mt-1.5 text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                                <span className="font-medium text-[var(--color-text-primary)]">→</span>{" "}
                                {item.recommendedAction}
                              </p>
                            )}

                            {/* Auto-resolve indicator */}
                            {item.autoResolves && (
                              <p className="mt-1 text-[10px] text-blue-600 dark:text-blue-400 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Expected to auto-resolve next quarter
                              </p>
                            )}
                          </div>

                          {/* Resolved indicator */}
                          {item.resolvedCount > 0 && item.resolvedCount === item.count && (
                            <span className="px-2 py-0.5 text-[9px] font-bold uppercase bg-green-100 text-green-700 rounded dark:bg-green-900/30 dark:text-green-300">
                              Resolved
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
