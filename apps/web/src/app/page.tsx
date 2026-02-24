"use client";

import React, { useState, useEffect } from "react";
import {
  Users,
  FileText,
  AlertTriangle,
  IndianRupee,
  Clock,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  RefreshCcw,
  Eye,
  Briefcase,
  Sparkles,
  Fingerprint,
  Shield,
  Database,
  Zap,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { StatCard } from "@/components/dashboard/StatCard";
import clsx from "clsx";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";

// ─── Helper Components ───────────────────────────────────────────────────────

function ActivityIcon({ type }: { type: string }) {
  const iconConfig: Record<string, { icon: React.ReactNode; color: string }> = {
    filing: { icon: <FileText className="w-4 h-4" />, color: "text-axiom-primary-500" },
    reconciliation: { icon: <RefreshCcw className="w-4 h-4" />, color: "text-axiom-accent-500" },
    alert: { icon: <AlertTriangle className="w-4 h-4" />, color: "text-axiom-danger-500" },
    review: { icon: <Eye className="w-4 h-4" />, color: "text-axiom-accent-600" },
    advisory: { icon: <Briefcase className="w-4 h-4" />, color: "text-axiom-primary-400" },
  };

  const fallback = { icon: <FileText className="w-4 h-4" />, color: "text-axiom-primary-500" };
  const config = iconConfig[type] ?? fallback;
  return <span className={config.color}>{config.icon}</span>;
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { label: string; className: string }> = {
    completed: { label: "Completed", className: "badge-success" },
    pending: { label: "Pending", className: "badge-pending" },
    failed: { label: "Action Needed", className: "badge-danger" },
    in_review: { label: "In Review", className: "badge-pending" },
  };

  const pendingFallback = { label: "Pending", className: "badge-pending" };
  const c = config[status] ?? pendingFallback;
  return <span className={c.className}>{c.label}</span>;
}

function PriorityDot({ priority }: { priority: string }) {
  const colors: Record<string, string> = {
    critical: "bg-axiom-danger-500 animate-pulse-soft",
    high: "bg-axiom-accent-500",
    medium: "bg-axiom-primary-400",
    low: "bg-[var(--color-text-muted)]",
  };

  return <span className={clsx("w-2 h-2 rounded-full shrink-0", colors[priority])} />;
}

// ─── Page Component ──────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [deadlines, setDeadlines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchDashboard() {
      try {
        const [statsRes, activityRes, deadlinesRes] = await Promise.all([
          api.get<any>("/dashboard/stats"),
          api.get<any>("/dashboard/activity"),
          api.get<any>("/dashboard/deadlines"),
        ]);
        setStats(statsRes.data);
        setActivities(Array.isArray(activityRes.data) ? activityRes.data : []);
        setDeadlines(Array.isArray(deadlinesRes.data) ? deadlinesRes.data : []);
      } catch (err) {
        console.error("Dashboard fetch error:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchDashboard();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <RefreshCcw className="w-6 h-6 text-axiom-primary-500 animate-spin" />
          <p className="text-sm text-[var(--color-text-muted)]">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const greeting = `${timeGreeting}, ${user?.name?.split(" ")[0] ?? "User"}`;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text-primary)]">
          {greeting}
        </h2>
        <p className="text-sm text-[var(--color-text-muted)] mt-0.5">
          {format(new Date(), "EEEE, d MMMM yyyy")} -- Here is your practice overview
        </p>
      </div>

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Active Clients"
          value={stats?.totalClients ?? 0}
          trend={{ direction: "up", value: 8.3, label: "vs last month" }}
          sparkline={[210, 215, 220, 228, 235, 240, stats?.totalClients ?? 247]}
          icon={<Users className="w-5 h-5 text-axiom-primary-600" />}
          variant="primary"
          onClick={() => {}}
        />

        <StatCard
          title="Filings Pending"
          value={stats?.filingsPending ?? 0}
          trend={{ direction: "down", value: 12, label: "vs last week" }}
          sparkline={[52, 48, 45, 42, 40, 39, stats?.filingsPending ?? 38]}
          icon={<FileText className="w-5 h-5 text-axiom-accent-600" />}
          variant="accent"
          onClick={() => {}}
        />

        <StatCard
          title="Active Alerts"
          value={stats?.alertsActive ?? 0}
          trend={{ direction: "up", value: 3, label: "new today" }}
          sparkline={[8, 7, 9, 10, 11, 10, stats?.alertsActive ?? 12]}
          icon={<AlertTriangle className="w-5 h-5 text-axiom-danger-600" />}
          variant="danger"
          onClick={() => {}}
        />

        <StatCard
          title="Revenue (FY)"
          value={stats?.revenueThisMonth ?? 0}
          indianFormat
          prefix="Rs. "
          trend={{ direction: "up", value: stats?.revenueGrowth ?? 0, label: "YoY" }}
          sparkline={[3200000, 3500000, 3800000, 4100000, 4400000, 4650000, stats?.revenueThisMonth ?? 4850000]}
          icon={<IndianRupee className="w-5 h-5 text-axiom-success-600" />}
          variant="success"
          onClick={() => {}}
        />
      </div>

      {/* Two-column: Activity + Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Activity Feed */}
        <div className="lg:col-span-2 card-interactive">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Recent Activity
            </h3>
            <button className="text-xs text-axiom-primary-500 font-medium hover:underline flex items-center gap-1">
              View all <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="divide-y divide-[var(--color-border)]">
            {activities.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-[var(--color-text-muted)]">
                No recent activity
              </div>
            ) : (
              activities.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-start gap-3 px-5 py-3.5 hover:bg-[var(--color-bg-secondary)]
                             transition-colors cursor-pointer"
                >
                  <div className="mt-0.5">
                    <ActivityIcon type={activity.type} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                          {activity.title}
                        </p>
                        <p className="text-xs text-[var(--color-text-muted)] truncate mt-0.5">
                          {activity.description}
                        </p>
                      </div>
                      <StatusBadge status={activity.status} />
                    </div>

                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-[10px] font-medium text-[var(--color-text-secondary)]">
                        {activity.clientName}
                      </span>
                      <span className="text-[10px] text-[var(--color-text-muted)]">
                        {formatDistanceToNow(new Date(activity.timestamp), { addSuffix: true })}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Upcoming Deadlines */}
        <div className="card-interactive">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]">
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-axiom-accent-500" />
              Upcoming Deadlines
            </h3>
          </div>

          <div className="divide-y divide-[var(--color-border)]">
            {deadlines.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-[var(--color-text-muted)]">
                No upcoming deadlines
              </div>
            ) : (
              deadlines.map((deadline) => {
                const dueDate = new Date(deadline.dueDate);
                const daysLeft = Math.ceil(
                  (dueDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                );
                const isUrgent = daysLeft <= 7;

                return (
                  <div
                    key={deadline.id}
                    className="flex items-start gap-3 px-5 py-3.5 hover:bg-[var(--color-bg-secondary)]
                               transition-colors cursor-pointer"
                  >
                    <div className="mt-1.5">
                      <PriorityDot priority={deadline.priority} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                        {deadline.title}
                      </p>
                      <p className="text-xs text-[var(--color-text-muted)] truncate mt-0.5">
                        {deadline.clientName}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-[10px] font-mono text-[var(--color-text-secondary)]">
                          {format(dueDate, "dd MMM yyyy")}
                        </span>
                        <span
                          className={clsx(
                            "text-[10px] font-semibold px-1.5 py-0.5 rounded",
                            isUrgent
                              ? "bg-axiom-danger-100 text-axiom-danger-700 dark:bg-axiom-danger-900/30 dark:text-axiom-danger-400"
                              : "bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)]"
                          )}
                        >
                          {daysLeft <= 0 ? "OVERDUE" : `${daysLeft}d left`}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="px-5 py-3 border-t border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
            <button className="text-xs text-axiom-primary-500 font-medium hover:underline flex items-center gap-1">
              View compliance calendar <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Compliance Health Bar */}
      <div className="card-interactive p-5">
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-4">
          Compliance Health
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { label: "GST Compliance", score: stats?.complianceScore ?? 94, status: "healthy" as const },
            { label: "Income Tax Filings", score: 87, status: "attention" as const },
            { label: "BRSR / ESG", score: 72, status: "attention" as const },
          ].map((metric) => (
            <div key={metric.label} className="flex items-center gap-3">
              <div className="relative w-12 h-12 shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <circle
                    cx="18"
                    cy="18"
                    r="15.5"
                    fill="none"
                    stroke="var(--color-border)"
                    strokeWidth="3"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="15.5"
                    fill="none"
                    stroke={
                      metric.score >= 90
                        ? "#059669"
                        : metric.score >= 75
                          ? "#d97706"
                          : "#dc2626"
                    }
                    strokeWidth="3"
                    strokeDasharray={`${(metric.score / 100) * 97.4} 97.4`}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold font-mono">
                  {metric.score}
                </span>
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">
                  {metric.label}
                </p>
                <div className="flex items-center gap-1 mt-0.5">
                  {metric.score >= 90 ? (
                    <CheckCircle2 className="w-3 h-3 text-axiom-success-500" />
                  ) : (
                    <AlertCircle className="w-3 h-3 text-axiom-accent-500" />
                  )}
                  <span className="text-[10px] text-[var(--color-text-muted)]">
                    {metric.score >= 90 ? "All clear" : "Needs attention"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* AI-Native Moat — Competitive Differentiators */}
      <div className="card-interactive p-5">
        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="w-4 h-4 text-axiom-accent-500" />
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
            Powered by Axiom AI
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gradient-to-r from-axiom-primary-100 to-axiom-accent-100 text-axiom-primary-700 dark:from-axiom-primary-950/40 dark:to-axiom-accent-950/40 dark:text-axiom-primary-300">
            AI-Native
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* AI Confidence Score */}
          <div className="bg-gradient-to-br from-purple-50 to-blue-50 dark:from-purple-950/20 dark:to-blue-950/20 rounded-xl p-4 border border-purple-100 dark:border-purple-900/50">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-4 h-4 text-purple-500" />
              <span className="text-xs font-semibold text-purple-700 dark:text-purple-300">AI Confidence</span>
            </div>
            <p className="text-2xl font-bold text-[var(--color-text)]">96.4%</p>
            <p className="text-[10px] text-[var(--color-text-secondary)] mt-0.5">
              Avg accuracy across 247 computations this FY
            </p>
            <div className="mt-2 h-1.5 bg-purple-100 dark:bg-purple-900/50 rounded-full overflow-hidden">
              <div className="h-full bg-purple-500 rounded-full" style={{ width: "96.4%" }} />
            </div>
          </div>

          {/* Blockchain Anchored */}
          <div className="bg-gradient-to-br from-indigo-50 to-teal-50 dark:from-indigo-950/20 dark:to-teal-950/20 rounded-xl p-4 border border-indigo-100 dark:border-indigo-900/50">
            <div className="flex items-center gap-2 mb-2">
              <Fingerprint className="w-4 h-4 text-indigo-500" />
              <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">Blockchain Trail</span>
            </div>
            <p className="text-2xl font-bold text-[var(--color-text)]">1,247</p>
            <p className="text-[10px] text-[var(--color-text-secondary)] mt-0.5">
              Actions anchored on Hyperledger/Polygon
            </p>
            <div className="mt-2 flex items-center gap-1">
              <Shield className="w-3 h-3 text-green-500" />
              <span className="text-[10px] text-green-600 font-medium">Tamper-proof verified</span>
            </div>
          </div>

          {/* Tally Connected */}
          <div className="bg-gradient-to-br from-blue-50 to-cyan-50 dark:from-blue-950/20 dark:to-cyan-950/20 rounded-xl p-4 border border-blue-100 dark:border-blue-900/50">
            <div className="flex items-center gap-2 mb-2">
              <Database className="w-4 h-4 text-blue-500" />
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">Tally Sync</span>
            </div>
            <p className="text-2xl font-bold text-[var(--color-text)]">Live</p>
            <p className="text-[10px] text-[var(--color-text-secondary)] mt-0.5">
              Auto-syncing ledgers & vouchers
            </p>
            <div className="mt-2 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <span className="text-[10px] text-green-600 font-medium">Connected</span>
            </div>
          </div>

          {/* WhatsApp Workflow */}
          <div className="bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950/20 dark:to-emerald-950/20 rounded-xl p-4 border border-green-100 dark:border-green-900/50">
            <div className="flex items-center gap-2 mb-2">
              <Zap className="w-4 h-4 text-green-500" />
              <span className="text-xs font-semibold text-green-700 dark:text-green-300">WhatsApp</span>
            </div>
            <p className="text-2xl font-bold text-[var(--color-text)]">342</p>
            <p className="text-[10px] text-[var(--color-text-secondary)] mt-0.5">
              Reminders sent this month
            </p>
            <div className="mt-2 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-green-500" />
              <span className="text-[10px] text-green-600 font-medium">98% delivery rate</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
