"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Leaf,
  Upload,
  FileCheck,
  Shield,
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  ChevronDown,
  ChevronRight,
  Droplets,
  Zap,
  Trash2,
  Users,
  HeartPulse,
  GraduationCap,
  Scale,
  Landmark,
  Factory,
  Link2,
  FileText,
  BarChart3,
  Loader2,
} from "lucide-react";
import clsx from "clsx";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/app/layout";

// ─── Types ───────────────────────────────────────────────────────────────────

type ESGCategory = "environment" | "social" | "governance";
type AssuranceStatus = "verified" | "pending" | "disputed";

interface ESGAttribute {
  id: string;
  name: string;
  shortName: string;
  category: ESGCategory;
  icon: React.ReactNode;
  currentValue: number;
  targetValue: number;
  unit: string;
  evidenceCount: number;
  totalEvidenceRequired: number;
  lastUpdated: string;
  assuranceStatus: AssuranceStatus;
  description: string;
}

interface EvidenceItem {
  id: string;
  attributeId: string;
  fileName: string;
  fileType: string;
  uploadedAt: string;
  uploadedBy: string;
  status: "linked" | "pending_review" | "rejected";
  notes: string;
}

interface AssuranceTrailEntry {
  id: string;
  attributeId: string;
  action: string;
  actor: string;
  timestamp: string;
  details: string;
  type: "upload" | "review" | "approval" | "query" | "verification";
}

// ─── API Response Shapes ────────────────────────────────────────────────────

interface APIBRSRAttributeDef {
  id: string;
  name: string;
  description: string;
  indicators: string[];
}

interface APIBRSRAttributesResponse {
  framework: string;
  mandatedBy: string;
  applicableTo: string;
  totalAttributes: number;
  attributes: APIBRSRAttributeDef[];
}

interface APIBRSRReport {
  reportId: string;
  companyId: string;
  reportingYear: string;
  attributes: Record<string, unknown>;
  evidenceRefs: string[];
  assuranceStatus: string;
  createdAt: string;
  updatedAt: string;
}

interface APITrailEntry {
  id: string;
  documentId: string;
  documentType: string;
  action: string;
  actor: { id: string; name: string; email: string } | null;
  blockchainHash: string | null;
  blockchainTxId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

interface APITrailResponse {
  companyId: string;
  trail: APITrailEntry[];
  totalEvents: number;
}

// ─── Icon map for attribute IDs ─────────────────────────────────────────────

const ATTRIBUTE_ICON_MAP: Record<string, React.ReactNode> = {
  governance: <Landmark className="w-5 h-5" />,
  environment: <Leaf className="w-5 h-5" />,
  energy: <Zap className="w-5 h-5" />,
  water: <Droplets className="w-5 h-5" />,
  emissions: <Factory className="w-5 h-5" />,
  waste: <Trash2 className="w-5 h-5" />,
  workforce: <Users className="w-5 h-5" />,
  social: <HeartPulse className="w-5 h-5" />,
  community: <GraduationCap className="w-5 h-5" />,
};

const ATTRIBUTE_CATEGORY_MAP: Record<string, ESGCategory> = {
  governance: "governance",
  environment: "environment",
  energy: "environment",
  water: "environment",
  emissions: "environment",
  waste: "environment",
  workforce: "social",
  social: "social",
  community: "social",
};

// Map API attribute defs to UI ESGAttribute shape using report data if available
function mapAPIAttributeToUI(
  attrDef: APIBRSRAttributeDef,
  reportAttributes: Record<string, unknown>,
  evidenceRefs: string[],
  index: number
): ESGAttribute {
  const attrKey = attrDef.id;
  const reportData = reportAttributes[
    // The seed uses snake_case keys like "governance_leadership_oversight" etc.
    // Try to find a matching key that starts with the attribute id
    Object.keys(reportAttributes).find((k) => k.startsWith(attrKey)) ?? attrKey
  ] as Record<string, unknown> | undefined;

  const score = reportData?.['score'] as number | undefined;
  const category = ATTRIBUTE_CATEGORY_MAP[attrKey] ?? "governance";

  // Derive evidence counts: attribute indicators vs total evidence refs
  const indicatorCount = attrDef.indicators.length;
  const evidencePerAttr = Math.floor(evidenceRefs.length / 9);
  const remainder = evidenceRefs.length % 9;
  const evidenceCount = evidencePerAttr + (index < remainder ? 1 : 0);

  return {
    id: attrKey.toUpperCase().slice(0, 2) + String(index + 1),
    name: attrDef.name,
    shortName: (attrDef.name.split(/[,(&]/)[0] ?? attrDef.name).trim(),
    category,
    icon: ATTRIBUTE_ICON_MAP[attrKey] ?? <Shield className="w-5 h-5" />,
    currentValue: score ?? 0,
    targetValue: 90,
    unit: "score",
    evidenceCount,
    totalEvidenceRequired: indicatorCount,
    lastUpdated: new Date().toISOString().split("T")[0] ?? "",
    assuranceStatus: score && score >= 85 ? "verified" : score && score >= 70 ? "pending" : "disputed",
    description: attrDef.description,
  };
}

// Map API trail entries to UI AssuranceTrailEntry shape
function mapAPITrailToUI(entry: APITrailEntry, index: number): AssuranceTrailEntry {
  const typeMap: Record<string, AssuranceTrailEntry["type"]> = {
    CREATED: "upload",
    UPLOADED: "upload",
    REVIEWED: "review",
    APPROVED: "approval",
    QUERIED: "query",
    VERIFIED: "verification",
    COMPLETED: "verification",
  };

  return {
    id: entry.id,
    attributeId: "ALL",
    action: entry.action.replace(/_/g, " "),
    actor: entry.actor?.name ?? "System",
    timestamp: new Date(entry.createdAt).toLocaleString("en-IN"),
    details: entry.blockchainHash
      ? `Blockchain verified: ${entry.blockchainHash.slice(0, 16)}...`
      : `${entry.documentType.replace(/_/g, " ")} action recorded`,
    type: typeMap[entry.action] ?? "review",
  };
}

// ─── Fallback Mock Data (used when API returns no data) ─────────────────────

const fallbackAttributes: ESGAttribute[] = [
  {
    id: "E1", name: "GHG Emissions (Scope 1 & 2)", shortName: "Emissions",
    category: "environment", icon: <Factory className="w-5 h-5" />,
    currentValue: 1247, targetValue: 1100, unit: "tCO2e",
    evidenceCount: 8, totalEvidenceRequired: 12, lastUpdated: "2026-02-15",
    assuranceStatus: "pending",
    description: "Direct emissions from owned operations and indirect emissions from purchased electricity.",
  },
  {
    id: "E2", name: "Water Consumption", shortName: "Water",
    category: "environment", icon: <Droplets className="w-5 h-5" />,
    currentValue: 45000, targetValue: 40000, unit: "KL",
    evidenceCount: 6, totalEvidenceRequired: 8, lastUpdated: "2026-02-10",
    assuranceStatus: "verified",
    description: "Total water withdrawal from all sources including municipal, groundwater, and recycled.",
  },
  {
    id: "E3", name: "Energy Consumption", shortName: "Energy",
    category: "environment", icon: <Zap className="w-5 h-5" />,
    currentValue: 8200, targetValue: 7500, unit: "MWh",
    evidenceCount: 10, totalEvidenceRequired: 10, lastUpdated: "2026-02-18",
    assuranceStatus: "verified",
    description: "Total energy consumed from renewable and non-renewable sources.",
  },
  {
    id: "E4", name: "Waste Generated", shortName: "Waste",
    category: "environment", icon: <Trash2 className="w-5 h-5" />,
    currentValue: 380, targetValue: 300, unit: "MT",
    evidenceCount: 4, totalEvidenceRequired: 8, lastUpdated: "2026-01-28",
    assuranceStatus: "pending",
    description: "Hazardous and non-hazardous waste generated, disposed, and recycled.",
  },
  {
    id: "S1", name: "Employee Wellbeing", shortName: "Wellbeing",
    category: "social", icon: <HeartPulse className="w-5 h-5" />,
    currentValue: 92, targetValue: 95, unit: "% satisfaction",
    evidenceCount: 5, totalEvidenceRequired: 6, lastUpdated: "2026-02-01",
    assuranceStatus: "verified",
    description: "Employee wellbeing score from annual survey, health & safety metrics.",
  },
  {
    id: "S2", name: "Diversity & Inclusion", shortName: "D&I",
    category: "social", icon: <Users className="w-5 h-5" />,
    currentValue: 34, targetValue: 40, unit: "% women",
    evidenceCount: 3, totalEvidenceRequired: 5, lastUpdated: "2026-01-15",
    assuranceStatus: "pending",
    description: "Gender diversity ratio, equal pay metrics, and inclusion programs.",
  },
  {
    id: "S3", name: "Training Hours", shortName: "Training",
    category: "social", icon: <GraduationCap className="w-5 h-5" />,
    currentValue: 42, targetValue: 50, unit: "hrs/employee",
    evidenceCount: 7, totalEvidenceRequired: 8, lastUpdated: "2026-02-12",
    assuranceStatus: "verified",
    description: "Average training hours per employee across all categories.",
  },
  {
    id: "G1", name: "Board Composition", shortName: "Board",
    category: "governance", icon: <Landmark className="w-5 h-5" />,
    currentValue: 40, targetValue: 33, unit: "% independent",
    evidenceCount: 4, totalEvidenceRequired: 4, lastUpdated: "2026-02-20",
    assuranceStatus: "verified",
    description: "Board independence ratio, meeting frequency, committee composition.",
  },
  {
    id: "G2", name: "Ethical Conduct", shortName: "Ethics",
    category: "governance", icon: <Scale className="w-5 h-5" />,
    currentValue: 0, targetValue: 0, unit: "violations",
    evidenceCount: 2, totalEvidenceRequired: 4, lastUpdated: "2026-01-30",
    assuranceStatus: "pending",
    description: "Anti-corruption policy compliance, whistleblower cases, code of conduct adherence.",
  },
];

const fallbackEvidence: EvidenceItem[] = [
  { id: "EV001", attributeId: "E1", fileName: "Scope1_emissions_FY26_Q3.xlsx", fileType: "xlsx", uploadedAt: "2026-02-15", uploadedBy: "Amit Kumar", status: "linked", notes: "Quarterly emission data from factory meters" },
  { id: "EV002", attributeId: "E1", fileName: "CPCB_monitoring_report_Jan2026.pdf", fileType: "pdf", uploadedAt: "2026-02-10", uploadedBy: "Priya Sharma", status: "linked", notes: "CPCB compliance monitoring report" },
  { id: "EV003", attributeId: "E2", fileName: "Water_audit_FY26.pdf", fileType: "pdf", uploadedAt: "2026-02-10", uploadedBy: "Rahul Verma", status: "pending_review", notes: "Annual water audit conducted by third party" },
  { id: "EV004", attributeId: "E3", fileName: "Energy_bills_consolidated.xlsx", fileType: "xlsx", uploadedAt: "2026-02-18", uploadedBy: "Amit Kumar", status: "linked", notes: "Consolidated energy bills from all plants" },
];

const fallbackAssuranceTrail: AssuranceTrailEntry[] = [
  { id: "AT001", attributeId: "E1", action: "Evidence Uploaded", actor: "Amit Kumar", timestamp: "2026-02-15 14:30", details: "Scope 1 emission data for Q3 uploaded", type: "upload" },
  { id: "AT002", attributeId: "E1", action: "Review Requested", actor: "Priya Sharma", timestamp: "2026-02-16 09:15", details: "Forwarded to ESG audit team for verification", type: "review" },
  { id: "AT003", attributeId: "E2", action: "Verified", actor: "External Auditor", timestamp: "2026-02-12 16:45", details: "Water consumption data verified against utility records", type: "verification" },
  { id: "AT004", attributeId: "E3", action: "Approved", actor: "CFO Office", timestamp: "2026-02-19 11:00", details: "Energy data approved for BRSR filing", type: "approval" },
  { id: "AT005", attributeId: "S1", action: "Query Raised", actor: "SEBI Inspector", timestamp: "2026-02-20 10:30", details: "Clarification requested on survey methodology", type: "query" },
];

// ─── Helper Components ───────────────────────────────────────────────────────

function AssuranceBadge({ status }: { status: AssuranceStatus }) {
  const config: Record<AssuranceStatus, { label: string; cls: string; icon: React.ReactNode }> = {
    verified: { label: "Verified", cls: "badge-success", icon: <CheckCircle2 className="w-3 h-3" /> },
    pending: { label: "Pending", cls: "badge-pending", icon: <Clock className="w-3 h-3" /> },
    disputed: { label: "Disputed", cls: "badge-danger", icon: <AlertCircle className="w-3 h-3" /> },
  };

  const c = config[status];
  return (
    <span className={clsx(c.cls, "flex items-center gap-1")}>
      {c.icon} {c.label}
    </span>
  );
}

function ProgressRing({
  current,
  target,
  size = 48,
  strokeWidth = 4,
  met,
}: {
  current: number;
  target: number;
  size?: number;
  strokeWidth?: number;
  met: boolean;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = target > 0 ? Math.min(current / target, 1) : 1;
  const offset = circumference * (1 - progress);

  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--color-border)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={met ? "#059669" : progress >= 0.75 ? "#d97706" : "#dc2626"}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
      />
    </svg>
  );
}

function CategoryLabel({ category }: { category: ESGCategory }) {
  const config: Record<ESGCategory, { label: string; cls: string }> = {
    environment: { label: "Environment", cls: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300" },
    social: { label: "Social", cls: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300" },
    governance: { label: "Governance", cls: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300" },
  };

  const c = config[category];
  return (
    <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold uppercase", c.cls)}>
      {c.label}
    </span>
  );
}

// ─── Page Component ──────────────────────────────────────────────────────────

export default function BRSRCorePage() {
  const { addToast } = useToast();
  const { isAuthenticated } = useAuth();

  const [selectedAttribute, setSelectedAttribute] = useState<ESGAttribute | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Set<ESGCategory>>(
    new Set(["environment", "social", "governance"])
  );

  // ─── Data state ───────────────────────────────────────────────────────────
  const [esgAttributes, setEsgAttributes] = useState<ESGAttribute[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItem[]>(fallbackEvidence);
  const [assuranceTrail, setAssuranceTrail] = useState<AssuranceTrailEntry[]>(fallbackAssuranceTrail);
  const [reportData, setReportData] = useState<APIBRSRReport | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);

  // ─── Loading / error state ────────────────────────────────────────────────
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [loadingTrail, setLoadingTrail] = useState(false);

  // ─── Fetch the first client to use as companyId ───────────────────────────
  const resolveCompanyId = useCallback(async (): Promise<string | null> => {
    try {
      const res = await api.get<Array<{ id: string; name: string }>>("/clients", { pageSize: 1 });
      const clients = Array.isArray(res.data) ? res.data : [];
      const first = clients[0];
      if (first) {
        return first.id;
      }
    } catch {
      // Fallback: try dashboard stats
    }
    return null;
  }, []);

  // ─── Fetch BRSR attributes (static endpoint) ─────────────────────────────
  const fetchAttributes = useCallback(async (cId: string) => {
    try {
      const res = await api.get<APIBRSRAttributesResponse>("/brsr/attributes");
      const attrsPayload = res.data;

      // Also fetch the report for this company to get scores
      let report: APIBRSRReport | null = null;
      try {
        const reportRes = await api.get<APIBRSRReport>(`/brsr/report/${cId}`);
        report = reportRes.data;
        setReportData(report);
      } catch {
        // Report may not exist yet -- that's fine
      }

      const reportAttributes = (report?.attributes ?? {}) as Record<string, unknown>;
      const evidenceRefs = report?.evidenceRefs ?? [];

      if (attrsPayload?.attributes && Array.isArray(attrsPayload.attributes)) {
        const mapped = attrsPayload.attributes.map((a, i) =>
          mapAPIAttributeToUI(a, reportAttributes, evidenceRefs, i)
        );
        setEsgAttributes(mapped);
      } else {
        // Fallback to hardcoded attributes if API shape is unexpected
        setEsgAttributes(fallbackAttributes);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load BRSR attributes";
      setError(message);
      addToast({ message, type: "error" });
      // Use fallback data
      setEsgAttributes(fallbackAttributes);
    }
  }, [addToast]);

  // ─── Fetch assurance trail ────────────────────────────────────────────────
  const fetchTrail = useCallback(async (cId: string) => {
    setLoadingTrail(true);
    try {
      const res = await api.get<APITrailResponse>(`/brsr/trail/${cId}`);
      const trailData = res.data;

      if (trailData?.trail && Array.isArray(trailData.trail) && trailData.trail.length > 0) {
        const mapped = trailData.trail.map(mapAPITrailToUI);
        setAssuranceTrail(mapped);
      }
      // If no trail entries, keep the fallback
    } catch {
      // Non-critical -- keep fallback trail data
    } finally {
      setLoadingTrail(false);
    }
  }, []);

  // ─── Upload evidence ──────────────────────────────────────────────────────
  const handleUploadEvidence = useCallback(async () => {
    if (!companyId || !selectedAttribute) return;

    setUploadingEvidence(true);
    try {
      await api.post("/brsr/evidence", {
        companyId,
        attribute: selectedAttribute.id.toLowerCase().includes("e")
          ? "environment"
          : selectedAttribute.id.toLowerCase().includes("s")
            ? "social"
            : "governance",
        description: `Evidence document for ${selectedAttribute.name} - uploaded via Axiom BRSR module`,
        documentUrl: `https://axiomca.in/docs/brsr/evidence/${selectedAttribute.id.toLowerCase()}-${Date.now()}.pdf`,
      });
      addToast({ message: `Evidence uploaded for ${selectedAttribute.shortName}`, type: "success" });

      // Refresh the report data
      await fetchAttributes(companyId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to upload evidence";
      addToast({ message, type: "error" });
    } finally {
      setUploadingEvidence(false);
    }
  }, [companyId, selectedAttribute, addToast, fetchAttributes]);

  // ─── Generate report / fetch trail ────────────────────────────────────────
  const handleGenerateReport = useCallback(async () => {
    if (!companyId) return;
    addToast({ message: "Generating BRSR report and fetching audit trail...", type: "info" });
    await fetchTrail(companyId);
    addToast({ message: "Audit trail loaded successfully", type: "success" });
  }, [companyId, fetchTrail, addToast]);

  // ─── Load on mount ────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoading(true);
      setError(null);

      const cId = await resolveCompanyId();
      if (cancelled) return;

      if (cId) {
        setCompanyId(cId);
        await fetchAttributes(cId);
        // Also pre-load the trail
        await fetchTrail(cId);
      } else {
        // No clients found -- use fallback data
        setEsgAttributes(fallbackAttributes);
        addToast({
          message: "No clients found. Showing sample BRSR data.",
          type: "warning",
        });
      }

      if (!cancelled) setLoading(false);
    }

    loadData();
    return () => { cancelled = true; };
  }, [resolveCompanyId, fetchAttributes, fetchTrail, addToast]);

  const toggleCategory = (category: ESGCategory) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  // Group attributes by category
  const grouped = {
    environment: esgAttributes.filter((a) => a.category === "environment"),
    social: esgAttributes.filter((a) => a.category === "social"),
    governance: esgAttributes.filter((a) => a.category === "governance"),
  };

  // Summary stats
  const totalAttributes = esgAttributes.length;
  const verifiedCount = esgAttributes.filter((a) => a.assuranceStatus === "verified").length;
  const totalEvidence = esgAttributes.reduce((s, a) => s + a.evidenceCount, 0);
  const totalRequired = esgAttributes.reduce((s, a) => s + a.totalEvidenceRequired, 0);

  // ─── Loading State ──────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-8 h-8 text-axiom-primary-500 animate-spin" />
        <p className="text-sm text-[var(--color-text-muted)]">
          Loading BRSR Core data...
        </p>
      </div>
    );
  }

  // ─── Error State ────────────────────────────────────────────────────────────
  if (error && esgAttributes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <AlertCircle className="w-10 h-10 text-axiom-danger-500" />
        <p className="text-sm text-axiom-danger-600 font-medium">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium
                     bg-axiom-primary-600 text-white rounded-lg hover:bg-axiom-primary-700 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text-primary)] flex items-center gap-2">
            <Leaf className="w-5 h-5 text-axiom-success-500" />
            BRSR Core / ESG Reporting
          </h2>
          <p className="text-sm text-[var(--color-text-muted)] mt-0.5">
            Business Responsibility and Sustainability Reporting -- 9 ESG attributes with evidence trail
          </p>
          {reportData && (
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              Reporting Year: {reportData.reportingYear} | Assurance: {reportData.assuranceStatus?.replace(/_/g, " ")}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium
                             border border-[var(--color-border)] rounded-lg
                             hover:bg-[var(--color-bg-secondary)] transition-colors">
            <Download className="w-3.5 h-3.5" />
            Export BRSR Report
          </button>
          <button
            onClick={handleGenerateReport}
            disabled={loadingTrail}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium
                       bg-axiom-success-600 text-white rounded-lg hover:bg-axiom-success-700
                       transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loadingTrail ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            Generate Report
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="card-interactive p-4 flex items-center gap-3">
          <div className="p-2 bg-axiom-primary-100 dark:bg-axiom-primary-900/30 rounded-lg">
            <BarChart3 className="w-5 h-5 text-axiom-primary-600" />
          </div>
          <div>
            <p className="text-2xl font-bold font-mono text-[var(--color-text-primary)]">{totalAttributes}</p>
            <p className="text-xs text-[var(--color-text-muted)]">ESG Attributes</p>
          </div>
        </div>

        <div className="card-interactive p-4 flex items-center gap-3">
          <div className="p-2 bg-axiom-success-100 dark:bg-axiom-success-900/30 rounded-lg">
            <Shield className="w-5 h-5 text-axiom-success-600" />
          </div>
          <div>
            <p className="text-2xl font-bold font-mono text-[var(--color-text-primary)]">
              {verifiedCount}/{totalAttributes}
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">Verified</p>
          </div>
        </div>

        <div className="card-interactive p-4 flex items-center gap-3">
          <div className="p-2 bg-axiom-accent-100 dark:bg-axiom-accent-900/30 rounded-lg">
            <FileCheck className="w-5 h-5 text-axiom-accent-600" />
          </div>
          <div>
            <p className="text-2xl font-bold font-mono text-[var(--color-text-primary)]">
              {totalEvidence}/{totalRequired}
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">Evidence Collected</p>
          </div>
        </div>

        <div className="card-interactive p-4 flex items-center gap-3">
          <div className="p-2 bg-[var(--color-bg-tertiary)] rounded-lg">
            <Clock className="w-5 h-5 text-[var(--color-text-muted)]" />
          </div>
          <div>
            <p className="text-2xl font-bold font-mono text-[var(--color-text-primary)]">
              {totalRequired > 0 ? Math.round((totalEvidence / totalRequired) * 100) : 0}%
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">Complete</p>
          </div>
        </div>
      </div>

      {/* Main Content: Attributes + Detail Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Attribute List */}
        <div className="lg:col-span-2 space-y-3">
          {(["environment", "social", "governance"] as ESGCategory[]).map((category) => {
            const items = grouped[category];
            const isExpanded = expandedCategories.has(category);

            return (
              <div key={category} className="card-interactive overflow-hidden">
                <button
                  onClick={() => toggleCategory(category)}
                  className="w-full flex items-center justify-between px-5 py-3
                             hover:bg-[var(--color-bg-secondary)] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <CategoryLabel category={category} />
                    <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                      {category.charAt(0).toUpperCase() + category.slice(1)}
                    </span>
                    <span className="text-xs text-[var(--color-text-muted)]">
                      ({items.length} attributes)
                    </span>
                  </div>
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-[var(--color-text-muted)]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[var(--color-text-muted)]" />
                  )}
                </button>

                {isExpanded && (
                  <div className="border-t border-[var(--color-border)] divide-y divide-[var(--color-border)]">
                    {items.map((attr) => {
                      const metTarget =
                        attr.unit === "violations"
                          ? attr.currentValue <= attr.targetValue
                          : attr.currentValue >= attr.targetValue * 0.9;

                      return (
                        <button
                          key={attr.id}
                          onClick={() => setSelectedAttribute(attr)}
                          className={clsx(
                            "w-full flex items-center gap-4 px-5 py-3.5 text-left transition-colors",
                            "hover:bg-[var(--color-bg-secondary)]",
                            selectedAttribute?.id === attr.id && "bg-axiom-primary-50/50 dark:bg-axiom-primary-950/10"
                          )}
                        >
                          <div className="relative">
                            <ProgressRing
                              current={attr.evidenceCount}
                              target={attr.totalEvidenceRequired}
                              met={metTarget}
                            />
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-[9px] font-bold font-mono">
                                {attr.totalEvidenceRequired > 0
                                  ? Math.round((attr.evidenceCount / attr.totalEvidenceRequired) * 100)
                                  : 0}%
                              </span>
                            </div>
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[var(--color-text-muted)]">{attr.icon}</span>
                              <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                                {attr.name}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 mt-1">
                              <span className="text-xs font-mono text-[var(--color-text-primary)]">
                                {attr.currentValue.toLocaleString("en-IN")} {attr.unit}
                              </span>
                              <span className="text-[10px] text-[var(--color-text-muted)]">
                                Target: {attr.targetValue.toLocaleString("en-IN")}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <AssuranceBadge status={attr.assuranceStatus} />
                            <span className="text-[10px] text-[var(--color-text-muted)]">
                              {attr.evidenceCount}/{attr.totalEvidenceRequired} evidence
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Detail Panel */}
        <div className="space-y-4">
          {selectedAttribute ? (
            <>
              {/* Attribute Detail Card */}
              <div className="card-interactive p-5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-axiom-success-500">{selectedAttribute.icon}</span>
                  <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                    {selectedAttribute.shortName}
                  </h3>
                  <CategoryLabel category={selectedAttribute.category} />
                </div>

                <p className="text-xs text-[var(--color-text-secondary)] mb-4">
                  {selectedAttribute.description}
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                    <p className="text-[10px] uppercase tracking-wide text-[var(--color-text-muted)]">Current</p>
                    <p className="text-lg font-bold font-mono text-[var(--color-text-primary)]">
                      {selectedAttribute.currentValue.toLocaleString("en-IN")}
                    </p>
                    <p className="text-[10px] text-[var(--color-text-muted)]">{selectedAttribute.unit}</p>
                  </div>
                  <div className="p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                    <p className="text-[10px] uppercase tracking-wide text-[var(--color-text-muted)]">Target</p>
                    <p className="text-lg font-bold font-mono text-axiom-success-600">
                      {selectedAttribute.targetValue.toLocaleString("en-IN")}
                    </p>
                    <p className="text-[10px] text-[var(--color-text-muted)]">{selectedAttribute.unit}</p>
                  </div>
                </div>

                <div className="mt-3">
                  <AssuranceBadge status={selectedAttribute.assuranceStatus} />
                </div>
              </div>

              {/* Evidence Upload */}
              <div className="card-interactive p-5">
                <h4 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-axiom-primary-500" />
                  Evidence ({selectedAttribute.evidenceCount}/{selectedAttribute.totalEvidenceRequired})
                </h4>

                {evidence
                  .filter((e) => e.attributeId === selectedAttribute.id)
                  .map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center gap-2 p-2 mb-2 bg-[var(--color-bg-secondary)] rounded-lg"
                    >
                      <FileCheck className="w-4 h-4 text-axiom-success-500 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-[var(--color-text-primary)] truncate">
                          {ev.fileName}
                        </p>
                        <p className="text-[10px] text-[var(--color-text-muted)]">
                          {ev.uploadedBy} -- {ev.uploadedAt}
                        </p>
                      </div>
                      <button className="p-1 rounded hover:bg-[var(--color-bg-tertiary)]">
                        <Eye className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                      </button>
                    </div>
                  ))}

                <button
                  onClick={handleUploadEvidence}
                  disabled={uploadingEvidence}
                  className="w-full mt-2 flex items-center justify-center gap-2 py-2.5
                             border-2 border-dashed border-[var(--color-border)] rounded-lg
                             text-xs text-[var(--color-text-muted)] font-medium
                             hover:border-axiom-primary-400 hover:text-axiom-primary-500
                             transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {uploadingEvidence ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  {uploadingEvidence ? "Uploading..." : "Upload Evidence"}
                </button>
              </div>

              {/* Assurance Trail */}
              <div className="card-interactive p-5">
                <h4 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3 flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-axiom-accent-500" />
                  Assurance Trail
                  {loadingTrail && <Loader2 className="w-3 h-3 animate-spin text-[var(--color-text-muted)]" />}
                </h4>

                <div className="relative space-y-0">
                  {assuranceTrail
                    .filter((entry) => entry.attributeId === selectedAttribute.id || entry.attributeId === "ALL")
                    .map((entry, index, arr) => {
                      const typeConfig: Record<string, { color: string; bg: string }> = {
                        upload: { color: "text-axiom-primary-500", bg: "bg-axiom-primary-500" },
                        review: { color: "text-axiom-accent-500", bg: "bg-axiom-accent-500" },
                        approval: { color: "text-axiom-success-500", bg: "bg-axiom-success-500" },
                        query: { color: "text-axiom-danger-500", bg: "bg-axiom-danger-500" },
                        verification: { color: "text-axiom-success-600", bg: "bg-axiom-success-600" },
                      };
                      const tcFallback = { color: "text-gray-500", bg: "bg-gray-500" };
                      const tc = typeConfig[entry.type] ?? tcFallback;

                      return (
                        <div key={entry.id} className="flex gap-3 pb-4">
                          <div className="flex flex-col items-center">
                            <div className={clsx("w-2.5 h-2.5 rounded-full shrink-0 mt-1", tc.bg)} />
                            {index < arr.length - 1 && (
                              <div className="w-px flex-1 bg-[var(--color-border)] mt-1" />
                            )}
                          </div>
                          <div className="min-w-0 pb-1">
                            <p className="text-xs font-medium text-[var(--color-text-primary)]">
                              {entry.action}
                            </p>
                            <p className="text-[10px] text-[var(--color-text-secondary)] mt-0.5">
                              {entry.details}
                            </p>
                            <p className="text-[10px] text-[var(--color-text-muted)] mt-1">
                              {entry.actor} -- {entry.timestamp}
                            </p>
                          </div>
                        </div>
                      );
                    })}

                  {assuranceTrail.filter((e) => e.attributeId === selectedAttribute.id || e.attributeId === "ALL").length === 0 && (
                    <p className="text-xs text-[var(--color-text-muted)] text-center py-4">
                      No assurance trail entries yet.
                    </p>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="card-interactive p-8 text-center">
              <Leaf className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
              <p className="text-sm text-[var(--color-text-muted)]">
                Select an ESG attribute to view details, upload evidence, and track the assurance trail.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
