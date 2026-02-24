"use client";

import React, { useState, useMemo } from "react";
import {
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Calendar, TrendingUp, ArrowDownRight, ArrowUpRight } from "lucide-react";
import clsx from "clsx";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CashFlowDataPoint {
  date: string;
  inflow: number;
  outflow: number;
  netCashFlow: number;
}

export type PeriodType = "daily" | "weekly" | "monthly";

export interface CashFlowChartProps {
  data: CashFlowDataPoint[];
  onPeriodChange?: (period: PeriodType) => void;
  activePeriod?: PeriodType;
  loading?: boolean;
  currency?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatCurrency(value: number, compact = false): string {
  if (compact) {
    if (Math.abs(value) >= 10000000) {
      return `${(value / 10000000).toFixed(1)}Cr`;
    }
    if (Math.abs(value) >= 100000) {
      return `${(value / 100000).toFixed(1)}L`;
    }
    if (Math.abs(value) >= 1000) {
      return `${(value / 1000).toFixed(0)}K`;
    }
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

// ─── Custom Tooltip ──────────────────────────────────────────────────────────

interface TooltipPayloadEntry {
  name: string;
  value: number;
  color: string;
  dataKey: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-lg shadow-panel p-3 text-xs">
      <p className="font-medium text-[var(--color-text-primary)] mb-2">{label}</p>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4 mb-1">
          <div className="flex items-center gap-1.5">
            <div
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            <span className="text-[var(--color-text-secondary)]">{entry.name}</span>
          </div>
          <span
            className={clsx(
              "font-mono font-medium",
              entry.dataKey === "netCashFlow"
                ? entry.value >= 0
                  ? "text-axiom-success-600"
                  : "text-axiom-danger-600"
                : "text-[var(--color-text-primary)]"
            )}
          >
            {formatCurrency(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Component ───────────────────────────────────────────────────────────────

export function CashFlowChart({
  data,
  onPeriodChange,
  activePeriod = "monthly",
  loading = false,
  currency = "INR",
}: CashFlowChartProps) {
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodType>(activePeriod);

  // Aggregate metrics
  const metrics = useMemo(() => {
    if (data.length === 0) {
      return { totalInflow: 0, totalOutflow: 0, netCash: 0, trend: 0 };
    }

    const totalInflow = data.reduce((sum, d) => sum + d.inflow, 0);
    const totalOutflow = data.reduce((sum, d) => sum + d.outflow, 0);
    const netCash = totalInflow - totalOutflow;

    // Calculate trend from first half vs second half
    const mid = Math.floor(data.length / 2);
    const firstHalfNet = data
      .slice(0, mid)
      .reduce((sum, d) => sum + d.netCashFlow, 0);
    const secondHalfNet = data
      .slice(mid)
      .reduce((sum, d) => sum + d.netCashFlow, 0);
    const trend =
      firstHalfNet !== 0
        ? ((secondHalfNet - firstHalfNet) / Math.abs(firstHalfNet)) * 100
        : 0;

    return { totalInflow, totalOutflow, netCash, trend };
  }, [data]);

  const handlePeriodChange = (period: PeriodType) => {
    setSelectedPeriod(period);
    onPeriodChange?.(period);
  };

  const periods: { key: PeriodType; label: string }[] = [
    { key: "daily", label: "Daily" },
    { key: "weekly", label: "Weekly" },
    { key: "monthly", label: "Monthly" },
  ];

  // Suppress unused variable warning (currency used for future i18n)
  void currency;

  return (
    <div className="card-interactive p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-5">
        <div>
          <h3 className="text-base font-semibold text-[var(--color-text-primary)]">
            Cash Flow Analysis
          </h3>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Real-time inflow/outflow monitoring
          </p>
        </div>

        {/* Period selector */}
        <div className="flex items-center gap-1 bg-[var(--color-bg-secondary)] rounded-lg p-0.5">
          {periods.map((period) => (
            <button
              key={period.key}
              onClick={() => handlePeriodChange(period.key)}
              className={clsx(
                "px-3 py-1.5 text-xs font-medium rounded-md transition-all",
                selectedPeriod === period.key
                  ? "bg-axiom-primary-600 text-white shadow-sm"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              )}
            >
              {period.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-3 gap-4 mb-5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-axiom-success-100 dark:bg-axiom-success-900/20 rounded">
            <ArrowUpRight className="w-3.5 h-3.5 text-axiom-success-600" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
              Total Inflow
            </p>
            <p className="text-sm font-semibold font-mono text-axiom-success-600">
              {formatCurrency(metrics.totalInflow, true)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-axiom-danger-100 dark:bg-axiom-danger-900/20 rounded">
            <ArrowDownRight className="w-3.5 h-3.5 text-axiom-danger-600" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
              Total Outflow
            </p>
            <p className="text-sm font-semibold font-mono text-axiom-danger-600">
              {formatCurrency(metrics.totalOutflow, true)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-axiom-primary-100 dark:bg-axiom-primary-900/20 rounded">
            <TrendingUp className="w-3.5 h-3.5 text-axiom-primary-600" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
              Net Cash
            </p>
            <p
              className={clsx(
                "text-sm font-semibold font-mono",
                metrics.netCash >= 0 ? "text-axiom-success-600" : "text-axiom-danger-600"
              )}
            >
              {formatCurrency(metrics.netCash, true)}
            </p>
          </div>
        </div>
      </div>

      {/* Chart */}
      {loading ? (
        <div className="h-[300px] flex items-center justify-center">
          <div className="flex items-center gap-2 text-[var(--color-text-muted)] text-sm">
            <div className="w-5 h-5 border-2 border-axiom-primary-500 border-t-transparent rounded-full animate-spin" />
            Loading cash flow data...
          </div>
        </div>
      ) : data.length === 0 ? (
        <div className="h-[300px] flex items-center justify-center">
          <div className="text-center">
            <Calendar className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-2" />
            <p className="text-sm text-[var(--color-text-muted)]">
              No cash flow data for this period
            </p>
          </div>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={data} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
            <defs>
              <linearGradient id="inflowGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#059669" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#059669" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="outflowGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#dc2626" stopOpacity={0.15} />
                <stop offset="100%" stopColor="#dc2626" stopOpacity={0} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--color-border)"
              strokeOpacity={0.5}
            />

            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "var(--color-text-muted)" }}
              tickLine={false}
              axisLine={{ stroke: "var(--color-border)" }}
            />

            <YAxis
              tick={{ fontSize: 11, fill: "var(--color-text-muted)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => formatCurrency(value, true)}
              width={60}
            />

            <Tooltip content={<CustomTooltip />} />

            <Legend
              verticalAlign="top"
              height={36}
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: "12px" }}
            />

            <Area
              type="monotone"
              dataKey="inflow"
              name="Inflow"
              stroke="#059669"
              strokeWidth={2}
              fill="url(#inflowGradient)"
            />

            <Area
              type="monotone"
              dataKey="outflow"
              name="Outflow"
              stroke="#dc2626"
              strokeWidth={2}
              fill="url(#outflowGradient)"
            />

            <Line
              type="monotone"
              dataKey="netCashFlow"
              name="Net Cash Flow"
              stroke="#2563eb"
              strokeWidth={2.5}
              strokeDasharray="5 3"
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export default CashFlowChart;
