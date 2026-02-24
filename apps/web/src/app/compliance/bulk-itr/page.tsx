"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  FileStack,
  Play,
  Send,
  Users,
  CheckCircle2,
  Clock,
  FileSearch,
  FileCheck2,
  FilePen,
} from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { api, type ClientSummary, type TaxComputation } from "@/lib/api";
import { notificationsApi } from "@/lib/notifications-api";
import clsx from "clsx";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ClientCard {
  id: string;
  name: string;
  pan: string;
  stage: "not_started" | "documents_collected" | "ai_computed" | "under_review" | "filed";
  taxLiability?: number;
  lastUpdated?: string;
  computationId?: string;
}

// ─── Stage Configuration ─────────────────────────────────────────────────────

const STAGES: { key: ClientCard["stage"]; label: string; icon: React.ReactNode; color: string }[] = [
  { key: "not_started", label: "Not Started", icon: <Clock className="w-4 h-4" />, color: "text-gray-500" },
  { key: "documents_collected", label: "Docs Collected", icon: <FileSearch className="w-4 h-4" />, color: "text-blue-500" },
  { key: "ai_computed", label: "AI Computed", icon: <FilePen className="w-4 h-4" />, color: "text-purple-500" },
  { key: "under_review", label: "Under Review", icon: <FileCheck2 className="w-4 h-4" />, color: "text-amber-500" },
  { key: "filed", label: "Filed", icon: <CheckCircle2 className="w-4 h-4" />, color: "text-green-500" },
];

// ─── Format INR ──────────────────────────────────────────────────────────────

function formatINR(n: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function BulkITRPage() {
  const { t } = useTranslation();
  const [cards, setCards] = useState<ClientCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [assessmentYear] = useState("2025-2026");
  const [sendingReminders, setSendingReminders] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [clientsRes, computationsRes] = await Promise.all([
        api.get<ClientSummary[]>("/clients"),
        api.get<TaxComputation[]>("/tax/computations"),
      ]);

      const clients = Array.isArray(clientsRes.data) ? clientsRes.data : [];
      const computations = Array.isArray(computationsRes.data) ? computationsRes.data : [];

      // Map clients to cards, derive stage from computation status
      const mappedCards: ClientCard[] = clients.map((c) => {
        const comp = computations.find((co) => co.clientId === c.id);
        let stage: ClientCard["stage"] = "not_started";
        if (comp) {
          if (comp.status === "filed") stage = "filed";
          else if (comp.status === "approved") stage = "filed";
          else if (comp.status === "review") stage = "under_review";
          else if (comp.status === "draft") stage = "ai_computed";
        }

        return {
          id: c.id,
          name: c.name,
          pan: c.pan,
          stage,
          taxLiability: comp?.taxPayable,
          lastUpdated: comp ? new Date().toLocaleDateString("en-IN") : undefined,
          computationId: comp?.id,
        };
      });

      setCards(mappedCards);
    } catch {
      // empty
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filedCount = cards.filter((c) => c.stage === "filed").length;
  const totalCount = cards.length;
  const progressPercent = totalCount > 0 ? Math.round((filedCount / totalCount) * 100) : 0;

  async function handleSendReminders() {
    const notStartedIds = cards
      .filter((c) => selectedIds.has(c.id) && c.stage === "not_started")
      .map((c) => c.id);
    if (!notStartedIds.length) return;

    setSendingReminders(true);
    try {
      await notificationsApi.bulkSend({
        clientIds: notStartedIds,
        type: "WHATSAPP",
        template: "itr_reminder",
        message: `Dear Client, kindly submit your documents for ITR filing AY ${assessmentYear}. We need Form 16, bank statements, and investment proofs at the earliest.`,
      });
    } catch {
      // handle
    } finally {
      setSendingReminders(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-axiom-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--color-text-primary)] flex items-center gap-2">
            <FileStack className="w-5 h-5 text-axiom-primary-500" />
            {t("bulkItr.title")}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">{t("bulkItr.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--color-text-muted)]">AY:</span>
          <span className="px-3 py-1.5 rounded-lg bg-[var(--color-bg-secondary)] border border-[var(--color-border)] text-sm font-medium text-[var(--color-text-primary)]">
            {assessmentYear}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-[var(--color-text-primary)]">
            {t("bulkItr.progress")}: {filedCount} of {totalCount} clients filed
          </span>
          <span className="text-sm font-bold text-axiom-primary-600">{progressPercent}%</span>
        </div>
        <div className="w-full h-3 bg-[var(--color-bg-secondary)] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-axiom-primary-500 to-axiom-accent-500 rounded-full transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Bulk Actions */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 p-3 rounded-lg bg-axiom-primary-50 dark:bg-axiom-primary-950/20 border border-axiom-primary-200 dark:border-axiom-primary-800">
          <span className="text-sm text-axiom-primary-700 dark:text-axiom-primary-300">
            {selectedIds.size} client{selectedIds.size > 1 ? "s" : ""} selected
          </span>
          <div className="flex-1" />
          <button
            onClick={handleSendReminders}
            disabled={sendingReminders}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-green-600 text-white hover:bg-green-700 transition-colors disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {sendingReminders ? "Sending..." : t("bulkItr.sendReminder")}
          </button>
        </div>
      )}

      {/* 5-Column Stage Board */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {STAGES.map((stage) => {
          const stageCards = cards.filter((c) => c.stage === stage.key);
          return (
            <div key={stage.key} className="space-y-2">
              {/* Column header */}
              <div className="flex items-center gap-2 px-2 py-1.5">
                <span className={stage.color}>{stage.icon}</span>
                <span className="text-xs font-semibold text-[var(--color-text-primary)]">{stage.label}</span>
                <span className="ml-auto text-[10px] px-1.5 py-0.5 bg-[var(--color-bg-secondary)] rounded-full text-[var(--color-text-muted)] font-medium">
                  {stageCards.length}
                </span>
              </div>

              {/* Cards */}
              <div className="space-y-2 min-h-[100px]">
                {stageCards.length === 0 ? (
                  <div className="p-3 rounded-lg border border-dashed border-[var(--color-border)] text-center">
                    <p className="text-[10px] text-[var(--color-text-muted)]">No clients</p>
                  </div>
                ) : (
                  stageCards.map((card) => (
                    <div
                      key={card.id}
                      onClick={() => toggleSelect(card.id)}
                      className={clsx(
                        "p-3 rounded-lg border cursor-pointer transition-all hover:shadow-sm",
                        selectedIds.has(card.id)
                          ? "border-axiom-primary-500 bg-axiom-primary-50/50 dark:bg-axiom-primary-950/10"
                          : "border-[var(--color-border)] bg-[var(--color-bg-primary)]"
                      )}
                    >
                      <div className="flex items-start justify-between">
                        <p className="text-sm font-medium text-[var(--color-text-primary)] leading-tight">{card.name}</p>
                        {selectedIds.has(card.id) && (
                          <CheckCircle2 className="w-4 h-4 text-axiom-primary-500 shrink-0" />
                        )}
                      </div>
                      <p className="text-[10px] font-mono text-[var(--color-text-muted)] mt-0.5">{card.pan}</p>
                      {card.taxLiability !== undefined && (
                        <p className="text-xs font-medium text-[var(--color-text-secondary)] mt-1.5">
                          Tax: {formatINR(card.taxLiability)}
                        </p>
                      )}
                      {card.lastUpdated && (
                        <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                          Updated: {card.lastUpdated}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
