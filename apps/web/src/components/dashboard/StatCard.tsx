"use client";

import React from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import clsx from "clsx";

// ─── Types ───────────────────────────────────────────────────────────────────

export type TrendDirection = "up" | "down" | "neutral";

export interface StatCardProps {
  title: string;
  value: string | number;
  /** Format value using Indian number system */
  indianFormat?: boolean;
  /** Prefix for the value (e.g., currency symbol) */
  prefix?: string;
  /** Suffix for the value (e.g., %, days) */
  suffix?: string;
  trend?: {
    direction: TrendDirection;
    value: number;
    label?: string;
  };
  /** Mini sparkline data points (7-30 values) */
  sparkline?: number[];
  /** Click handler for drill-down */
  onClick?: () => void;
  /** Optional icon component */
  icon?: React.ReactNode;
  /** Color variant */
  variant?: "default" | "primary" | "success" | "danger" | "accent";
  /** Loading state */
  loading?: boolean;
}

// ─── Sparkline Mini Chart ────────────────────────────────────────────────────

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null;

  const width = 80;
  const height = 24;
  const padding = 2;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data.map((value, index) => {
    const x = padding + (index / (data.length - 1)) * (width - padding * 2);
    const y = height - padding - ((value - min) / range) * (height - padding * 2);
    return `${x},${y}`;
  });

  const polylinePoints = points.join(" ");

  // Create filled area path
  const firstPoint = points[0] ?? "0,0";
  const lastPoint = points[points.length - 1] ?? "0,0";
  const areaPath = `M ${firstPoint} ${points.slice(1).map((p) => `L ${p}`).join(" ")} L ${lastPoint.split(",")[0]},${height} L ${firstPoint.split(",")[0]},${height} Z`;

  return (
    <svg width={width} height={height} className="overflow-visible">
      <defs>
        <linearGradient id={`sparkline-fill-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.2} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path
        d={areaPath}
        fill={`url(#sparkline-fill-${color})`}
      />
      <polyline
        points={polylinePoints}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Last point dot */}
      <circle
        cx={Number(lastPoint.split(",")[0])}
        cy={Number(lastPoint.split(",")[1])}
        r={2}
        fill={color}
      />
    </svg>
  );
}

// ─── Format Helpers ──────────────────────────────────────────────────────────

function formatIndianNumber(num: number): string {
  const str = Math.abs(num).toFixed(0);
  let result = "";
  const len = str.length;

  if (len <= 3) return (num < 0 ? "-" : "") + str;

  result = str.slice(-3);
  let remaining = str.slice(0, -3);

  while (remaining.length > 2) {
    result = remaining.slice(-2) + "," + result;
    remaining = remaining.slice(0, -2);
  }

  if (remaining.length > 0) {
    result = remaining + "," + result;
  }

  return (num < 0 ? "-" : "") + result;
}

// ─── Variant Config ──────────────────────────────────────────────────────────

const variantConfig: Record<
  string,
  { iconBg: string; sparkColor: string; accentBorder: string }
> = {
  default: {
    iconBg: "bg-[var(--color-bg-tertiary)]",
    sparkColor: "#3b82f6",
    accentBorder: "border-l-[var(--color-border)]",
  },
  primary: {
    iconBg: "bg-axiom-primary-100 dark:bg-axiom-primary-900/30",
    sparkColor: "#2563eb",
    accentBorder: "border-l-axiom-primary-500",
  },
  success: {
    iconBg: "bg-axiom-success-100 dark:bg-axiom-success-900/30",
    sparkColor: "#059669",
    accentBorder: "border-l-axiom-success-500",
  },
  danger: {
    iconBg: "bg-axiom-danger-100 dark:bg-axiom-danger-900/30",
    sparkColor: "#dc2626",
    accentBorder: "border-l-axiom-danger-500",
  },
  accent: {
    iconBg: "bg-axiom-accent-100 dark:bg-axiom-accent-900/30",
    sparkColor: "#d97706",
    accentBorder: "border-l-axiom-accent-500",
  },
};

// ─── Component ───────────────────────────────────────────────────────────────

export function StatCard({
  title,
  value,
  indianFormat = false,
  prefix,
  suffix,
  trend,
  sparkline,
  onClick,
  icon,
  variant = "default",
  loading = false,
}: StatCardProps) {
  const defaultCfg = { iconBg: "bg-[var(--color-bg-tertiary)]", sparkColor: "#3b82f6", accentBorder: "border-l-[var(--color-border)]" };
  const config = variantConfig[variant] ?? defaultCfg;

  const displayValue =
    typeof value === "number" && indianFormat
      ? formatIndianNumber(value)
      : String(value);

  const TrendIcon =
    trend?.direction === "up"
      ? TrendingUp
      : trend?.direction === "down"
        ? TrendingDown
        : Minus;

  const trendColor =
    trend?.direction === "up"
      ? "text-axiom-success-600 dark:text-axiom-success-400"
      : trend?.direction === "down"
        ? "text-axiom-danger-600 dark:text-axiom-danger-400"
        : "text-[var(--color-text-muted)]";

  if (loading) {
    return (
      <div className="card-interactive p-4 border-l-4 border-l-transparent">
        <div className="animate-pulse space-y-3">
          <div className="h-3 w-24 bg-[var(--color-bg-tertiary)] rounded" />
          <div className="h-7 w-32 bg-[var(--color-bg-tertiary)] rounded" />
          <div className="h-3 w-20 bg-[var(--color-bg-tertiary)] rounded" />
        </div>
      </div>
    );
  }

  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className={clsx(
        "card-interactive p-4 w-full text-left border-l-4 transition-all",
        config.accentBorder,
        onClick && "cursor-pointer active:scale-[0.98]",
        !onClick && "cursor-default"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          {/* Title */}
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)] mb-1">
            {title}
          </p>

          {/* Value */}
          <p className="text-2xl font-semibold font-mono tabular-nums text-[var(--color-text-primary)] truncate">
            {prefix && (
              <span className="text-lg text-[var(--color-text-secondary)]">
                {prefix}
              </span>
            )}
            {displayValue}
            {suffix && (
              <span className="text-sm text-[var(--color-text-secondary)] ml-1">
                {suffix}
              </span>
            )}
          </p>

          {/* Trend */}
          {trend && (
            <div className={clsx("flex items-center gap-1 mt-1.5", trendColor)}>
              <TrendIcon className="w-3.5 h-3.5" />
              <span className="text-xs font-medium">
                {trend.direction === "up" ? "+" : trend.direction === "down" ? "-" : ""}
                {Math.abs(trend.value)}%
              </span>
              {trend.label && (
                <span className="text-xs text-[var(--color-text-muted)]">
                  {trend.label}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right section: icon or sparkline */}
        <div className="flex flex-col items-end gap-2">
          {icon && (
            <div
              className={clsx(
                "p-2 rounded-lg",
                config.iconBg
              )}
            >
              {icon}
            </div>
          )}
          {sparkline && sparkline.length >= 2 && (
            <Sparkline data={sparkline} color={config.sparkColor} />
          )}
        </div>
      </div>
    </button>
  );
}

export default StatCard;
