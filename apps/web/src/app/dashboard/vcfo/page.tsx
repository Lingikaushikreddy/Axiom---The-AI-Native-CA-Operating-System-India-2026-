"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Briefcase,
  TrendingUp,
  TrendingDown,
  Clock,
  DollarSign,
  AlertTriangle,
  Activity,
  Target,
  RefreshCcw,
} from "lucide-react";
import { StatCard } from "@/components/dashboard/StatCard";
import { CashFlowChart, type CashFlowDataPoint, type PeriodType } from "@/components/dashboard/CashFlowChart";
import { useWebSocket, type ConnectionStatus } from "@/hooks/useWebSocket";
import { api } from "@/lib/api";
import clsx from "clsx";

// ─── Types ───────────────────────────────────────────────────────────────────

interface VCFOLiveData {
  debtorDays: number;
  debtorDaysTrend: number;
  burnRate: number;
  burnRateMonths: number;
  grossMargin: number;
  netMargin: number;
  currentRatio: number;
  quickRatio: number;
  cashFlowData: CashFlowDataPoint[];
}

// ─── Gauge Component ─────────────────────────────────────────────────────────

function DebtorDaysGauge({
  value,
  trend,
  maxValue = 120,
}: {
  value: number;
  trend: number;
  maxValue?: number;
}) {
  const percentage = Math.min((value / maxValue) * 100, 100);
  const angle = (percentage / 100) * 180;

  const getColor = (val: number): string => {
    if (val <= 30) return "#059669"; // Green
    if (val <= 60) return "#d97706"; // Amber
    return "#dc2626"; // Red
  };

  const color = getColor(value);

  return (
    <div className="card-interactive p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Debtor Days</h3>
        <span className={clsx(
          "flex items-center gap-1 text-xs font-medium",
          trend < 0 ? "text-axiom-success-600" : "text-axiom-danger-600"
        )}>
          {trend < 0 ? <TrendingDown className="w-3 h-3" /> : <TrendingUp className="w-3 h-3" />}
          {Math.abs(trend)}d
        </span>
      </div>

      <div className="flex flex-col items-center">
        <svg width="160" height="90" viewBox="0 0 160 90" className="overflow-visible">
          {/* Background arc */}
          <path
            d="M 10 80 A 70 70 0 0 1 150 80"
            fill="none"
            stroke="var(--color-border)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          {/* Value arc */}
          <path
            d="M 10 80 A 70 70 0 0 1 150 80"
            fill="none"
            stroke={color}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${(angle / 180) * 220} 220`}
          />
          {/* Labels */}
          <text x="10" y="88" fontSize="9" fill="var(--color-text-muted)" textAnchor="middle">0</text>
          <text x="80" y="18" fontSize="9" fill="var(--color-text-muted)" textAnchor="middle">60</text>
          <text x="150" y="88" fontSize="9" fill="var(--color-text-muted)" textAnchor="middle">120</text>
        </svg>

        <div className="text-center -mt-4">
          <p className="text-3xl font-bold font-mono" style={{ color }}>
            {value}
          </p>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">days outstanding</p>
        </div>
      </div>
    </div>
  );
}

// ─── Burn Rate Indicator ─────────────────────────────────────────────────────

function BurnRateIndicator({
  monthlyBurn,
  monthsRunway,
}: {
  monthlyBurn: number;
  monthsRunway: number;
}) {
  const severityColor =
    monthsRunway > 12
      ? "text-axiom-success-600"
      : monthsRunway > 6
        ? "text-axiom-accent-600"
        : "text-axiom-danger-600";

  const severityBg =
    monthsRunway > 12
      ? "bg-axiom-success-100 dark:bg-axiom-success-900/20"
      : monthsRunway > 6
        ? "bg-axiom-accent-100 dark:bg-axiom-accent-900/20"
        : "bg-axiom-danger-100 dark:bg-axiom-danger-900/20";

  return (
    <div className="card-interactive p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Burn Rate</h3>
        <div className={clsx("p-1.5 rounded", severityBg)}>
          <Activity className={clsx("w-4 h-4", severityColor)} />
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <p className="text-xs text-[var(--color-text-muted)]">Monthly Burn</p>
          <p className="text-2xl font-bold font-mono text-[var(--color-text-primary)]">
            <span className="text-lg text-[var(--color-text-secondary)]">Rs. </span>
            {(monthlyBurn / 100000).toFixed(1)}
            <span className="text-sm text-[var(--color-text-secondary)]">L</span>
          </p>
        </div>

        <div className="border-t border-[var(--color-border)] pt-3">
          <p className="text-xs text-[var(--color-text-muted)]">Cash Runway</p>
          <div className="flex items-end gap-2 mt-1">
            <p className={clsx("text-2xl font-bold font-mono", severityColor)}>
              {monthsRunway}
            </p>
            <p className="text-sm text-[var(--color-text-muted)] pb-0.5">months</p>
          </div>

          {/* Runway bar */}
          <div className="mt-2 h-2 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
            <div
              className={clsx(
                "h-full rounded-full transition-all duration-500",
                monthsRunway > 12 ? "bg-axiom-success-500" :
                monthsRunway > 6 ? "bg-axiom-accent-500" : "bg-axiom-danger-500"
              )}
              style={{ width: `${Math.min((monthsRunway / 24) * 100, 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-[9px] text-[var(--color-text-muted)] mt-1">
            <span>0m</span>
            <span>6m</span>
            <span>12m</span>
            <span>24m</span>
          </div>
        </div>

        {monthsRunway <= 6 && (
          <div className="flex items-start gap-2 p-2.5 bg-axiom-danger-50 dark:bg-axiom-danger-950/20 rounded-lg border border-axiom-danger-200 dark:border-axiom-danger-800">
            <AlertTriangle className="w-4 h-4 text-axiom-danger-500 shrink-0 mt-0.5" />
            <p className="text-xs text-axiom-danger-700 dark:text-axiom-danger-300">
              Low runway warning. Consider fundraising or cost optimization measures.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Profitability Metrics ───────────────────────────────────────────────────

function ProfitabilityMetrics({
  grossMargin,
  netMargin,
  currentRatio,
  quickRatio,
}: {
  grossMargin: number;
  netMargin: number;
  currentRatio: number;
  quickRatio: number;
}) {
  const metrics = [
    {
      label: "Gross Margin",
      value: `${grossMargin.toFixed(1)}%`,
      target: "40%+",
      healthy: grossMargin >= 40,
    },
    {
      label: "Net Margin",
      value: `${netMargin.toFixed(1)}%`,
      target: "15%+",
      healthy: netMargin >= 15,
    },
    {
      label: "Current Ratio",
      value: currentRatio.toFixed(2),
      target: ">1.5",
      healthy: currentRatio >= 1.5,
    },
    {
      label: "Quick Ratio",
      value: quickRatio.toFixed(2),
      target: ">1.0",
      healthy: quickRatio >= 1.0,
    },
  ];

  return (
    <div className="card-interactive p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
          Profitability Metrics
        </h3>
        <Target className="w-4 h-4 text-[var(--color-text-muted)]" />
      </div>

      <div className="space-y-3">
        {metrics.map((m) => (
          <div key={m.label} className="flex items-center justify-between">
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-[var(--color-text-secondary)]">{m.label}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-semibold text-[var(--color-text-primary)]">
                    {m.value}
                  </span>
                  <span
                    className={clsx(
                      "w-2 h-2 rounded-full",
                      m.healthy ? "bg-axiom-success-500" : "bg-axiom-accent-500"
                    )}
                  />
                </div>
              </div>
              <div className="h-1.5 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className={clsx(
                    "h-full rounded-full transition-all duration-500",
                    m.healthy ? "bg-axiom-success-500" : "bg-axiom-accent-500"
                  )}
                  style={{
                    width: `${Math.min(parseFloat(m.value) / (parseFloat(m.target.replace(/[>+%]/g, "")) * 1.5) * 100, 100)}%`,
                  }}
                />
              </div>
              <div className="flex justify-between mt-0.5">
                <span className="text-[9px] text-[var(--color-text-muted)]">0</span>
                <span className="text-[9px] text-[var(--color-text-muted)]">
                  Target: {m.target}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Connection Status Indicator ─────────────────────────────────────────────

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const config: Record<ConnectionStatus, { label: string; color: string; dot: string }> = {
    connected: { label: "Live", color: "text-axiom-success-600", dot: "bg-axiom-success-500 animate-pulse-soft" },
    connecting: { label: "Connecting...", color: "text-axiom-accent-600", dot: "bg-axiom-accent-500 animate-pulse" },
    disconnected: { label: "Offline", color: "text-[var(--color-text-muted)]", dot: "bg-[var(--color-text-muted)]" },
    error: { label: "Error", color: "text-axiom-danger-600", dot: "bg-axiom-danger-500" },
  };

  const c = config[status];

  return (
    <span className={clsx("inline-flex items-center gap-1.5 text-xs font-medium", c.color)}>
      <span className={clsx("w-2 h-2 rounded-full", c.dot)} />
      {c.label}
    </span>
  );
}

// ─── Page Component ──────────────────────────────────────────────────────────

export default function VCFODashboardPage() {
  const [cashFlowData, setCashFlowData] = useState<CashFlowDataPoint[]>([]);
  const [cashFlowPeriod, setCashFlowPeriod] = useState<PeriodType>("monthly");
  const [liveData, setLiveData] = useState<VCFOLiveData | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState<string>("Loading...");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // WebSocket for live updates
  const { status: wsStatus } = useWebSocket<Partial<VCFOLiveData>>({
    namespace: "/vcfo",
    autoConnect: true,
    rooms: clientId ? [`client:${clientId}`] : ["client:default"],
  });

  // Fetch client list and select first client
  useEffect(() => {
    async function loadClients() {
      try {
        const res = await api.get<any>("/clients");
        const clients = Array.isArray(res.data) ? res.data : [];
        if (clients.length > 0) {
          // Pick the client with the most filings for a richer dashboard
          const sorted = [...clients].sort((a: any, b: any) => (b.filingsPending ?? 0) - (a.filingsPending ?? 0));
          setClientId(sorted[0].id);
          setClientName(sorted[0].name);
        } else {
          setError("No clients found. Add clients to see vCFO data.");
          setLoading(false);
        }
      } catch (err) {
        console.error("Failed to load clients:", err);
        setError("Failed to load clients.");
        setLoading(false);
      }
    }
    loadClients();
  }, []);

  // Fetch vCFO data when clientId is available
  useEffect(() => {
    if (!clientId) return;

    async function fetchVCFOData() {
      setLoading(true);
      setError(null);
      try {
        const [dashRes, metricsRes, cashflowRes] = await Promise.all([
          api.get<any>(`/vcfo/dashboard/${clientId}`),
          api.get<any>(`/vcfo/metrics/${clientId}`),
          api.get<any>(`/vcfo/cashflow/${clientId}`),
        ]);

        const dash = dashRes.data;
        const metrics = metricsRes.data?.metrics ?? {};
        const cashflow = cashflowRes.data;

        // Build cash flow chart data from API
        const forecast = cashflow?.forecast ?? [];
        const chartData: CashFlowDataPoint[] = forecast.map((f: any) => ({
          date: f.period,
          inflow: f.inflows,
          outflow: f.outflows,
          netCashFlow: f.netCashFlow,
        }));

        setCashFlowData(chartData.length > 0 ? chartData : generateFallbackCashFlow(cashFlowPeriod));

        // Combine dashboard + metrics into live data
        setLiveData({
          debtorDays: metrics.debtorDays ?? 0,
          debtorDaysTrend: -3, // trend not available from API, use placeholder
          burnRate: metrics.burnRate ?? dash?.keyMetrics?.monthlyExpenses ?? 0,
          burnRateMonths: Math.round(cashflow?.summary?.runwayMonths ?? metrics.runway ?? 0),
          grossMargin: (metrics.grossMargin ?? 0) * 100,
          netMargin: (metrics.netMargin ?? 0) * 100,
          currentRatio: metrics.currentRatio ?? 0,
          quickRatio: metrics.currentRatio ? metrics.currentRatio * 0.68 : 0, // Approximate quick ratio
          cashFlowData: chartData,
        });
      } catch (err) {
        console.error("vCFO data fetch error:", err);
        setError("Failed to load vCFO data. Please try again.");
      } finally {
        setLoading(false);
      }
    }

    fetchVCFOData();
  }, [clientId, cashFlowPeriod]);

  // Fallback cashflow data when API returns nothing
  function generateFallbackCashFlow(period: PeriodType): CashFlowDataPoint[] {
    const points: CashFlowDataPoint[] = [];
    const count = period === "daily" ? 30 : period === "weekly" ? 12 : 6;
    for (let i = 0; i < count; i++) {
      const date = new Date();
      if (period === "daily") date.setDate(date.getDate() - (count - i));
      else if (period === "weekly") date.setDate(date.getDate() - (count - i) * 7);
      else date.setMonth(date.getMonth() - (count - i));

      points.push({
        date: period === "daily"
          ? `${date.getDate()}/${date.getMonth() + 1}`
          : period === "weekly"
            ? `W${i + 1}`
            : date.toLocaleString("en-IN", { month: "short" }),
        inflow: 0,
        outflow: 0,
        netCashFlow: 0,
      });
    }
    return points;
  }

  const handlePeriodChange = useCallback((period: PeriodType) => {
    setCashFlowPeriod(period);
  }, []);

  const handleRefresh = useCallback(() => {
    if (clientId) {
      setLoading(true);
      // Re-trigger the effect by toggling clientId
      const id = clientId;
      setClientId(null);
      setTimeout(() => setClientId(id), 0);
    }
  }, [clientId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex items-center gap-2 text-[var(--color-text-muted)]">
          <div className="w-5 h-5 border-2 border-axiom-primary-500 border-t-transparent rounded-full animate-spin" />
          Loading vCFO dashboard...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <AlertTriangle className="w-8 h-8 text-axiom-danger-500 mx-auto mb-2" />
          <p className="text-sm text-[var(--color-text-muted)]">{error}</p>
          <button
            onClick={handleRefresh}
            className="mt-3 px-4 py-2 text-xs font-medium bg-axiom-primary-500 text-white rounded-md hover:bg-axiom-primary-600 transition"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!liveData) return null;

  const monthlyRevenue = liveData.burnRate > 0
    ? Math.round(liveData.burnRate / (1 - (liveData.netMargin / 100 || 0.15)))
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text-primary)] flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-axiom-primary-500" />
            vCFO Dashboard
          </h2>
          <p className="text-sm text-[var(--color-text-muted)] mt-0.5">
            Real-time financial health monitoring for {clientName}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <ConnectionBadge status={wsStatus} />
          <button
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium
                       text-[var(--color-text-secondary)] bg-[var(--color-bg-secondary)]
                       border border-[var(--color-border)] rounded-md
                       hover:bg-[var(--color-bg-tertiary)] transition-colors"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Top Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Revenue (FY)"
          value={monthlyRevenue * 12}
          indianFormat
          prefix="Rs. "
          trend={{ direction: "up", value: 28.3, label: "YoY" }}
          variant="success"
          icon={<DollarSign className="w-5 h-5 text-axiom-success-600" />}
        />
        <StatCard
          title="Monthly Expenses"
          value={liveData.burnRate}
          indianFormat
          prefix="Rs. "
          trend={{ direction: "down", value: 5.2 }}
          variant="danger"
          icon={<TrendingDown className="w-5 h-5 text-axiom-danger-600" />}
        />
        <StatCard
          title="Net Margin"
          value={`${liveData.netMargin.toFixed(1)}`}
          suffix="%"
          trend={{ direction: liveData.netMargin >= 15 ? "up" : "down", value: 3.1 }}
          variant="primary"
          icon={<TrendingUp className="w-5 h-5 text-axiom-primary-600" />}
        />
        <StatCard
          title="Cash Runway"
          value={`${liveData.burnRateMonths}`}
          suffix=" months"
          trend={{ direction: liveData.burnRateMonths > 6 ? "up" : "down", value: 2 }}
          variant="accent"
          icon={<Clock className="w-5 h-5 text-axiom-accent-600" />}
        />
      </div>

      {/* Cash Flow Chart */}
      <CashFlowChart
        data={cashFlowData}
        onPeriodChange={handlePeriodChange}
        activePeriod={cashFlowPeriod}
      />

      {/* Bottom Grid: Gauge + Burn Rate + Profitability */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <DebtorDaysGauge value={liveData.debtorDays} trend={liveData.debtorDaysTrend} />
        <BurnRateIndicator
          monthlyBurn={liveData.burnRate}
          monthsRunway={liveData.burnRateMonths}
        />
        <ProfitabilityMetrics
          grossMargin={liveData.grossMargin}
          netMargin={liveData.netMargin}
          currentRatio={liveData.currentRatio}
          quickRatio={liveData.quickRatio}
        />
      </div>
    </div>
  );
}
