"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Calculator,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Clock,
  FileText,
  Eye,
  ThumbsUp,
  ThumbsDown,
  ChevronDown,
  Hash,
  BookOpen,
  Brain,
  ShieldCheck,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { DataTable, type Column } from "@/components/ui/DataTable";
import clsx from "clsx";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/app/layout";

// ─── Types ───────────────────────────────────────────────────────────────────

type TabId = "sections" | "compute" | "review" | "filings";

// API section shape (from the IT Act 2025 backend)
interface TaxSectionAPI {
  id: string;
  sectionNumber2025: string;
  title: string;
  description: string;
  sectionNumber1961: string;
  title1961: string;
  category: string;
}

// Local display shape used for the section cards
interface TaxSection {
  section: string;
  title: string;
  chapter: string;
  applicability: string;
  maxDeduction: number | null;
  notes: string;
}

interface TaxComputation {
  id: string;
  clientName: string;
  pan: string;
  assessmentYear: string;
  regime: "old" | "new";
  grossIncome: number;
  deductions: number;
  taxableIncome: number;
  taxPayable: number;
  status: "draft" | "review" | "approved" | "filed";
  aiConfidence: number;
  humanReviewRequired: boolean;
}

interface ReviewItem {
  id: string;
  computationId: string;
  clientName: string;
  fieldName: string;
  aiValue: string;
  suggestedValue: string;
  confidence: number;
  reason: string;
  status: "pending" | "accepted" | "rejected";
}

// ─── Review items derived from computations needing review ───────────────────

function buildReviewItems(computations: TaxComputation[]): ReviewItem[] {
  // Generate review items for computations that need human review
  return computations
    .filter((c) => c.humanReviewRequired && (c.status === "review" || c.status === "draft"))
    .map((c, i) => ({
      id: `R${String(i + 1).padStart(3, "0")}`,
      computationId: c.id,
      clientName: c.clientName,
      fieldName: c.status === "review" ? "AI Confidence Below Threshold" : "Draft Needs Review",
      aiValue: formatINR(c.taxPayable),
      suggestedValue: "Manual verification required",
      confidence: c.aiConfidence,
      reason: c.aiConfidence < 80
        ? `AI confidence is ${c.aiConfidence}% — below the 80% auto-approval threshold. Manual review required.`
        : `Computation is in ${c.status} status and flagged for human review.`,
      status: "pending" as const,
    }));
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert API section shape to the display card shape */
function apiSectionToDisplay(s: TaxSectionAPI): TaxSection {
  return {
    section: s.sectionNumber2025,
    title: s.title,
    chapter: s.category,
    applicability: `1961 Act: ${s.sectionNumber1961} — ${s.title1961}`,
    maxDeduction: null,
    notes: s.description,
  };
}

function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

// ─── Page Component ──────────────────────────────────────────────────────────

export default function TaxModulePage() {
  const { addToast } = useToast();
  const { isAuthenticated } = useAuth();

  const [activeTab, setActiveTab] = useState<TabId>("sections");
  const [sectionSearch, setSectionSearch] = useState("");
  const [selectedReviewItems, setSelectedReviewItems] = useState<Set<string>>(new Set());

  // ─── Section search state ──────────────────────────────────────────────────
  const [sections, setSections] = useState<TaxSection[]>([]);
  const [sectionsLoading, setSectionsLoading] = useState(false);
  const [sectionsError, setSectionsError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ─── Computations state ────────────────────────────────────────────────────
  const [computations, setComputations] = useState<TaxComputation[]>([]);
  const [computationsLoading, setComputationsLoading] = useState(true);

  // ─── Review items state ────────────────────────────────────────────────────
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [reviewActionLoading, setReviewActionLoading] = useState<string | null>(null);

  // ─── Fetch computations from API ──────────────────────────────────────────
  const fetchComputations = useCallback(async () => {
    setComputationsLoading(true);
    try {
      const res = await api.get<TaxComputation[]>("/tax/computations");
      const data = Array.isArray(res.data) ? res.data : [];
      setComputations(data);
      setReviewItems(buildReviewItems(data));
    } catch {
      // If API fails, keep empty state
      setComputations([]);
      setReviewItems([]);
    } finally {
      setComputationsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchComputations();
  }, [fetchComputations]);

  // ─── Fetch sections from API ───────────────────────────────────────────────
  const fetchSections = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSections([]);
      setSectionsError(null);
      setHasSearched(false);
      return;
    }

    setSectionsLoading(true);
    setSectionsError(null);
    setHasSearched(true);

    try {
      const res = await api.get<TaxSectionAPI[]>("/tax/sections", {
        query: query.trim(),
        actVersion: "2025",
      });

      // The API returns { success, data, pagination } — our api client
      // wraps the response as ApiResponse<T> where data is the payload.
      const apiSections: TaxSectionAPI[] = Array.isArray(res.data) ? res.data : [];
      setSections(apiSections.map(apiSectionToDisplay));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to search sections";
      setSectionsError(message);
      setSections([]);
      addToast({ message: `Section search failed: ${message}`, type: "error" });
    } finally {
      setSectionsLoading(false);
    }
  }, [addToast]);

  // Debounced search — triggers 500ms after the user stops typing
  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      fetchSections(sectionSearch);
    }, 500);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [sectionSearch, fetchSections]);

  // ─── Handle search on Enter key ────────────────────────────────────────────
  const handleSectionSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      fetchSections(sectionSearch);
    }
  };

  // ─── Review actions: Accept / Reject ───────────────────────────────────────
  const handleReviewDecision = useCallback(
    async (computationId: string, reviewItemId: string, decision: "approved" | "rejected") => {
      setReviewActionLoading(reviewItemId);

      const notes =
        decision === "approved"
          ? "Approved by CA"
          : "Rejected -- needs revision";

      try {
        await api.put(`/tax/computations/${computationId}/review`, {
          decision,
          notes,
        });

        // Update local review item status
        setReviewItems((prev) =>
          prev.map((item) =>
            item.id === reviewItemId
              ? { ...item, status: decision === "approved" ? "accepted" as const : "rejected" as const }
              : item
          )
        );

        // If approved, update the corresponding computation status
        if (decision === "approved") {
          setComputations((prev) =>
            prev.map((c) =>
              c.id === computationId ? { ...c, status: "approved" as const } : c
            )
          );
        } else {
          setComputations((prev) =>
            prev.map((c) =>
              c.id === computationId ? { ...c, status: "draft" as const } : c
            )
          );
        }

        addToast({
          message:
            decision === "approved"
              ? `Computation ${computationId} approved successfully.`
              : `Computation ${computationId} rejected. Sent back for revision.`,
          type: decision === "approved" ? "success" : "warning",
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Review action failed";
        addToast({ message: `Review failed: ${message}`, type: "error" });
      } finally {
        setReviewActionLoading(null);
      }
    },
    [addToast]
  );

  // ─── Derived counts ───────────────────────────────────────────────────────
  const pendingReviewCount = reviewItems.filter((r) => r.status === "pending").length;

  const tabs: { id: TabId; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: "sections", label: "Section Mapping", icon: <BookOpen className="w-4 h-4" /> },
    { id: "compute", label: "Computations", icon: <Calculator className="w-4 h-4" />, count: computations.length },
    { id: "review", label: "Review Queue", icon: <Eye className="w-4 h-4" />, count: pendingReviewCount },
    { id: "filings", label: "Filing Status", icon: <FileText className="w-4 h-4" /> },
  ];

  // Computation table columns
  const computationColumns: Column<TaxComputation>[] = [
    {
      key: "clientName",
      header: "Client",
      sortable: true,
      accessor: (row) => row.clientName,
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--color-text-primary)]">{row.clientName}</p>
          <p className="text-[10px] font-mono text-[var(--color-text-muted)]">{row.pan}</p>
        </div>
      ),
    },
    {
      key: "assessmentYear",
      header: "AY",
      sortable: true,
      width: "80px",
      accessor: (row) => row.assessmentYear,
    },
    {
      key: "regime",
      header: "Regime",
      width: "80px",
      render: (row) => (
        <span className={clsx(
          "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
          row.regime === "new"
            ? "bg-axiom-primary-100 text-axiom-primary-700 dark:bg-axiom-primary-900/30 dark:text-axiom-primary-300"
            : "bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)]"
        )}>
          {row.regime}
        </span>
      ),
    },
    {
      key: "grossIncome",
      header: "Gross Income",
      sortable: true,
      numeric: true,
      align: "right",
      accessor: (row) => row.grossIncome,
      render: (row) => <span className="font-mono">{formatINR(row.grossIncome)}</span>,
    },
    {
      key: "taxPayable",
      header: "Tax Payable",
      sortable: true,
      numeric: true,
      align: "right",
      accessor: (row) => row.taxPayable,
      render: (row) => <span className="font-mono font-semibold">{formatINR(row.taxPayable)}</span>,
    },
    {
      key: "aiConfidence",
      header: "AI Confidence",
      sortable: true,
      align: "center",
      width: "120px",
      accessor: (row) => row.aiConfidence,
      render: (row) => (
        <div className="flex items-center gap-1.5 justify-center">
          <Brain className={clsx("w-3.5 h-3.5", row.aiConfidence >= 90 ? "text-axiom-success-500" : row.aiConfidence >= 75 ? "text-axiom-accent-500" : "text-axiom-danger-500")} />
          <span className="font-mono text-xs">{row.aiConfidence}%</span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      align: "center",
      accessor: (row) => row.status,
      render: (row) => {
        const config: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
          draft: { label: "Draft", cls: "text-[var(--color-text-muted)]", icon: <Clock className="w-3 h-3" /> },
          review: { label: "Review", cls: "text-axiom-accent-600", icon: <Eye className="w-3 h-3" /> },
          approved: { label: "Approved", cls: "text-axiom-success-600", icon: <CheckCircle2 className="w-3 h-3" /> },
          filed: { label: "Filed", cls: "text-axiom-primary-600", icon: <ShieldCheck className="w-3 h-3" /> },
        };
        const cFallback = { label: "Unknown", cls: "text-gray-500", icon: <Clock className="w-3 h-3" /> };
        const c = config[row.status] ?? cFallback;
        return (
          <span className={clsx("inline-flex items-center gap-1 text-xs font-medium", c.cls)}>
            {c.icon} {c.label}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text-primary)] flex items-center gap-2">
          <Calculator className="w-5 h-5 text-axiom-primary-500" />
          Income Tax Module (IT Act 2025)
        </h2>
        <p className="text-sm text-[var(--color-text-muted)] mt-0.5">
          Section mapping, computations, AI-assisted review, and filing management
        </p>
      </div>

      {/* Tab Navigation */}
      <div className="border-b border-[var(--color-border)]">
        <nav className="flex gap-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                "flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors",
                activeTab === tab.id
                  ? "border-axiom-primary-500 text-axiom-primary-600 dark:text-axiom-primary-400"
                  : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] hover:border-[var(--color-border)]"
              )}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && (
                <span className={clsx(
                  "ml-1 px-1.5 py-0.5 text-[10px] font-bold rounded-full",
                  activeTab === tab.id
                    ? "bg-axiom-primary-100 text-axiom-primary-700 dark:bg-axiom-primary-900/30 dark:text-axiom-primary-300"
                    : "bg-[var(--color-bg-tertiary)] text-[var(--color-text-muted)]"
                )}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === "sections" && (
        <div className="space-y-4">
          {/* Section Search */}
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={sectionSearch}
                onChange={(e) => setSectionSearch(e.target.value)}
                onKeyDown={handleSectionSearchKeyDown}
                placeholder="Search IT Act 2025 sections by number, title, or keyword..."
                className="w-full pl-9 pr-4 py-2 text-sm bg-[var(--color-bg-primary)]
                           border border-[var(--color-border)] rounded-lg
                           focus:outline-none focus:ring-2 focus:ring-axiom-primary-500
                           placeholder:text-[var(--color-text-muted)]"
              />
              {sectionsLoading && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-axiom-primary-500 animate-spin" />
              )}
            </div>
            <button className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium
                               border border-[var(--color-border)] rounded-lg
                               hover:bg-[var(--color-bg-secondary)] transition-colors">
              <Filter className="w-3.5 h-3.5" />
              Filters
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          {/* Error State */}
          {sectionsError && (
            <div className="flex items-center gap-2 p-3 bg-axiom-danger-50 dark:bg-axiom-danger-950/20 border border-axiom-danger-200 dark:border-axiom-danger-800 rounded-lg">
              <AlertCircle className="w-4 h-4 text-axiom-danger-600 shrink-0" />
              <p className="text-sm text-axiom-danger-700 dark:text-axiom-danger-300">{sectionsError}</p>
            </div>
          )}

          {/* Loading State */}
          {sectionsLoading && !sections.length && (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 text-axiom-primary-500 animate-spin" />
              <span className="ml-2 text-sm text-[var(--color-text-muted)]">Searching sections...</span>
            </div>
          )}

          {/* Empty / Prompt State */}
          {!sectionsLoading && !sectionsError && !hasSearched && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <BookOpen className="w-10 h-10 text-[var(--color-text-muted)] mb-3" />
              <p className="text-sm font-medium text-[var(--color-text-secondary)]">
                Search the IT Act 2025 sections
              </p>
              <p className="text-xs text-[var(--color-text-muted)] mt-1 max-w-sm">
                Type a section number, keyword (e.g. &quot;salary&quot;, &quot;deduction&quot;, &quot;capital gains&quot;),
                or an old 1961 Act reference to find the corresponding 2025 Act section.
              </p>
            </div>
          )}

          {/* No Results */}
          {!sectionsLoading && !sectionsError && hasSearched && sections.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Search className="w-8 h-8 text-[var(--color-text-muted)] mb-3" />
              <p className="text-sm text-[var(--color-text-secondary)]">
                No sections found for &quot;{sectionSearch}&quot;
              </p>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                Try a different search term or check the spelling.
              </p>
            </div>
          )}

          {/* Section Cards */}
          {sections.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {sections.map((section) => (
                <div
                  key={section.section}
                  className="card-interactive p-4 cursor-pointer hover:border-axiom-primary-300 dark:hover:border-axiom-primary-700"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-axiom-primary-100 dark:bg-axiom-primary-900/30 rounded-lg shrink-0">
                      <Hash className="w-4 h-4 text-axiom-primary-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-axiom-primary-600">
                          {section.section}
                        </span>
                        <h4 className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                          {section.title}
                        </h4>
                      </div>
                      <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                        {section.chapter}
                      </p>
                      <p className="text-xs text-[var(--color-text-secondary)] mt-2 line-clamp-2">
                        {section.notes}
                      </p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="text-[10px] text-[var(--color-text-muted)]">
                          {section.applicability}
                        </span>
                        {section.maxDeduction && (
                          <span className="text-[10px] font-mono font-medium text-axiom-accent-600">
                            Max: {formatINR(section.maxDeduction)}
                          </span>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--color-text-muted)] shrink-0 mt-1" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "compute" && (
        <DataTable
          columns={computationColumns}
          data={computations}
          rowKey={(row) => row.id}
          loading={computationsLoading}
          selectable
          exportable
          keyboardNav
          caption="Tax Computations"
          onRowActivate={(row) => console.log("Open computation:", row.id)}
          pagination={{
            page: 1,
            pageSize: 25,
            totalCount: computations.length,
            onPageChange: () => {},
            onPageSizeChange: () => {},
          }}
        />
      )}

      {activeTab === "review" && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 p-3 bg-axiom-accent-50 dark:bg-axiom-accent-950/20 border border-axiom-accent-200 dark:border-axiom-accent-800 rounded-lg">
            <Brain className="w-5 h-5 text-axiom-accent-600 shrink-0" />
            <div>
              <p className="text-sm font-medium text-axiom-accent-800 dark:text-axiom-accent-200">
                Human-in-the-Loop Review
              </p>
              <p className="text-xs text-axiom-accent-600 dark:text-axiom-accent-400">
                AI has flagged {pendingReviewCount} items that need your expert verification.
                Review and accept or reject each suggestion.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {reviewItems.map((item) => (
              <div
                key={item.id}
                className={clsx(
                  "card-interactive p-4",
                  item.status === "pending" && "border-l-4 border-l-axiom-accent-500",
                  item.status === "accepted" && "border-l-4 border-l-axiom-success-500 opacity-70",
                  item.status === "rejected" && "border-l-4 border-l-axiom-danger-500 opacity-70"
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-medium text-[var(--color-text-muted)]">
                        {item.clientName}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--color-text-muted)]">
                        #{item.computationId}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">
                      {item.fieldName}
                    </h4>

                    <div className="grid grid-cols-2 gap-4 mt-3">
                      <div className="p-2.5 bg-[var(--color-bg-secondary)] rounded-lg">
                        <p className="text-[10px] uppercase tracking-wide text-[var(--color-text-muted)] mb-1">
                          AI Computed
                        </p>
                        <p className="text-sm font-mono font-medium text-[var(--color-text-primary)]">
                          {item.aiValue}
                        </p>
                      </div>
                      <div className="p-2.5 bg-axiom-accent-50 dark:bg-axiom-accent-950/20 rounded-lg border border-axiom-accent-200 dark:border-axiom-accent-800">
                        <p className="text-[10px] uppercase tracking-wide text-axiom-accent-600 mb-1">
                          Suggested Correction
                        </p>
                        <p className="text-sm font-mono font-medium text-axiom-accent-800 dark:text-axiom-accent-200">
                          {item.suggestedValue}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2 mt-3 p-2 bg-[var(--color-bg-secondary)] rounded">
                      <AlertCircle className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0 mt-0.5" />
                      <p className="text-xs text-[var(--color-text-secondary)]">
                        {item.reason}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col gap-2 shrink-0">
                    <div className="text-center mb-1">
                      <span className={clsx(
                        "text-xs font-mono font-bold",
                        item.confidence >= 80 ? "text-axiom-success-600" :
                        item.confidence >= 60 ? "text-axiom-accent-600" : "text-axiom-danger-600"
                      )}>
                        {item.confidence}%
                      </span>
                      <p className="text-[9px] text-[var(--color-text-muted)]">confidence</p>
                    </div>

                    {item.status === "pending" && (
                      <>
                        <button
                          disabled={reviewActionLoading === item.id}
                          onClick={() => handleReviewDecision(item.computationId, item.id, "approved")}
                          className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium
                                     bg-axiom-success-600 text-white rounded hover:bg-axiom-success-700
                                     transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {reviewActionLoading === item.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ThumbsUp className="w-3 h-3" />
                          )}
                          Accept
                        </button>
                        <button
                          disabled={reviewActionLoading === item.id}
                          onClick={() => handleReviewDecision(item.computationId, item.id, "rejected")}
                          className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium
                                     bg-[var(--color-bg-secondary)] border border-[var(--color-border)]
                                     rounded hover:bg-[var(--color-bg-tertiary)]
                                     transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {reviewActionLoading === item.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ThumbsDown className="w-3 h-3" />
                          )}
                          Reject
                        </button>
                      </>
                    )}

                    {item.status !== "pending" && (
                      <span className={clsx(
                        "text-xs font-medium text-center px-2 py-1 rounded",
                        item.status === "accepted" ? "text-axiom-success-600" : "text-axiom-danger-600"
                      )}>
                        {item.status === "accepted" ? "Accepted" : "Rejected"}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "filings" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {[
              { label: "Total Filings", value: computations.length, icon: <FileText className="w-4 h-4 text-axiom-primary-500" />, bg: "bg-axiom-primary-50 dark:bg-axiom-primary-950/20" },
              { label: "Filed", value: computations.filter(c => c.status === "filed").length, icon: <CheckCircle2 className="w-4 h-4 text-axiom-success-500" />, bg: "bg-axiom-success-50 dark:bg-axiom-success-950/20" },
              { label: "In Review", value: computations.filter(c => c.status === "review").length, icon: <Eye className="w-4 h-4 text-axiom-accent-500" />, bg: "bg-axiom-accent-50 dark:bg-axiom-accent-950/20" },
              { label: "Pending", value: computations.filter(c => c.status === "draft").length, icon: <Clock className="w-4 h-4 text-axiom-danger-500" />, bg: "bg-axiom-danger-50 dark:bg-axiom-danger-950/20" },
            ].map((stat) => (
              <div key={stat.label} className={clsx("flex items-center gap-3 p-4 rounded-lg border border-[var(--color-border)]", stat.bg)}>
                {stat.icon}
                <div>
                  <p className="text-2xl font-bold font-mono text-[var(--color-text-primary)]">{stat.value}</p>
                  <p className="text-xs text-[var(--color-text-muted)]">{stat.label}</p>
                </div>
              </div>
            ))}
          </div>

          <DataTable
            columns={[
              ...computationColumns.filter(c => ["clientName", "assessmentYear", "regime", "taxPayable", "status"].includes(c.key)),
              {
                key: "actions",
                header: "Actions",
                align: "center" as const,
                render: (row: TaxComputation) => (
                  <div className="flex items-center gap-1 justify-center">
                    <button className="p-1 rounded hover:bg-[var(--color-bg-secondary)]" title="View">
                      <Eye className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                    </button>
                    {row.status === "approved" && (
                      <button className="px-2 py-1 text-[10px] font-medium bg-axiom-primary-600 text-white rounded hover:bg-axiom-primary-700">
                        File Now
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            data={computations}
            rowKey={(row) => row.id}
            caption="Filing Status Tracker"
            exportable
          />
        </div>
      )}
    </div>
  );
}
