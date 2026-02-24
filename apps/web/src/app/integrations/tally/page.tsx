"use client";

import React, { useState, useCallback } from "react";
import {
  Database,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wifi,
  WifiOff,
  ArrowDownToLine,
  FileSpreadsheet,
  Package,
  IndianRupee,
  Receipt,
  Clock,
  Shield,
  Zap,
  ChevronRight,
} from "lucide-react";
import clsx from "clsx";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface TallyConnection {
  host: string;
  port: number;
  companyName: string;
}

type SyncStatus = "idle" | "connecting" | "connected" | "syncing" | "synced" | "error";

interface SyncResult {
  status: string;
  companyName: string;
  syncedAt: string;
  durationMs: number;
  counts: {
    ledgers: number;
    vouchers: number;
    stockItems: number;
    outstandings: number;
  };
  errors: string[];
}

// ─── Sync Type Config ───────────────────────────────────────────────────────────

const SYNC_TYPES = [
  { id: "COMPANY_INFO", label: "Company Info", icon: Database, desc: "Basic company details, PAN, GSTIN" },
  { id: "LEDGER_LIST", label: "Ledgers", icon: FileSpreadsheet, desc: "All ledger accounts with balances" },
  { id: "VOUCHER_LIST", label: "Vouchers", icon: Receipt, desc: "Sales, Purchase, Journal entries" },
  { id: "STOCK_ITEMS", label: "Stock Items", icon: Package, desc: "Inventory with HSN codes" },
  { id: "OUTSTANDING", label: "Outstandings", icon: IndianRupee, desc: "Receivables & payables aging" },
  { id: "GST_SUMMARY", label: "GST Summary", icon: Receipt, desc: "GSTR-1 computation data" },
  { id: "TRIAL_BALANCE", label: "Trial Balance", icon: FileSpreadsheet, desc: "Complete trial balance" },
] as const;

// ─── Component ──────────────────────────────────────────────────────────────────

export default function TallyIntegrationPage() {
  const [connection, setConnection] = useState<TallyConnection>({
    host: "localhost",
    port: 9000,
    companyName: "",
  });
  const [status, setStatus] = useState<SyncStatus>("idle");
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(
    new Set(["COMPANY_INFO", "LEDGER_LIST", "VOUCHER_LIST"])
  );
  const [error, setError] = useState<string | null>(null);

  const API_URL = process.env['NEXT_PUBLIC_API_URL'] || "http://localhost:4000";

  const getToken = () => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("axiom_access_token");
    }
    return null;
  };

  // ── Test Connection ─────────────────────────────────────────────────────────
  const testConnection = useCallback(async () => {
    setStatus("connecting");
    setError(null);

    try {
      const token = getToken();
      const res = await fetch(`${API_URL}/tally/ping`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          host: connection.host,
          port: connection.port,
          companyName: connection.companyName || "Default",
          timeoutMs: 10000,
        }),
      });

      const json = await res.json();
      if (json.success && json.data?.connected) {
        setStatus("connected");
      } else {
        setStatus("error");
        setError(json.data?.error || "Could not connect to Tally");
      }
    } catch {
      setStatus("error");
      setError("Network error. Ensure the Axiom API is running.");
    }
  }, [connection, API_URL]);

  // ── Full Sync ───────────────────────────────────────────────────────────────
  const runSync = useCallback(async () => {
    if (!connection.companyName) {
      setError("Please enter your Tally company name");
      return;
    }

    setStatus("syncing");
    setError(null);
    setSyncResult(null);

    try {
      const token = getToken();
      // For demo, we use a placeholder client ID
      const clientsRes = await fetch(`${API_URL}/clients`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const clientsJson = await clientsRes.json();
      const clientId = clientsJson.data?.[0]?.id;

      if (!clientId) {
        setStatus("error");
        setError("No clients found. Add a client first.");
        return;
      }

      const res = await fetch(`${API_URL}/tally/sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          clientId,
          connectionConfig: {
            host: connection.host,
            port: connection.port,
            companyName: connection.companyName,
            timeoutMs: 15000,
          },
          syncTypes: Array.from(selectedTypes),
        }),
      });

      const json = await res.json();
      if (json.success) {
        setSyncResult(json.data);
        setStatus("synced");
      } else {
        setStatus("error");
        setError(json.error?.message || "Sync failed");
      }
    } catch {
      setStatus("error");
      setError("Network error during sync");
    }
  }, [connection, selectedTypes, API_URL]);

  const toggleSyncType = (id: string) => {
    setSelectedTypes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text)]">
          Tally Integration
        </h1>
        <p className="text-sm text-[var(--color-text-secondary)] mt-1">
          Connect your Tally Prime / ERP 9 to sync ledgers, vouchers, and GST data automatically.
          <span className="ml-1 text-axiom-primary-500 font-medium">Tally + Axiom = Smarter Practice</span>
        </p>
      </div>

      {/* Connection Card */}
      <div className="card p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className={clsx(
            "w-10 h-10 rounded-xl flex items-center justify-center",
            status === "connected" || status === "synced"
              ? "bg-green-100 dark:bg-green-950"
              : status === "error"
                ? "bg-red-100 dark:bg-red-950"
                : "bg-blue-100 dark:bg-blue-950"
          )}>
            {status === "connected" || status === "synced" ? (
              <Wifi className="w-5 h-5 text-green-600" />
            ) : status === "error" ? (
              <WifiOff className="w-5 h-5 text-red-500" />
            ) : (
              <Database className="w-5 h-5 text-blue-600" />
            )}
          </div>
          <div>
            <h2 className="font-semibold text-[var(--color-text)]">Tally Connection</h2>
            <p className="text-xs text-[var(--color-text-secondary)]">
              {status === "idle" && "Configure your Tally HTTP endpoint"}
              {status === "connecting" && "Testing connection..."}
              {status === "connected" && "Connected to Tally"}
              {status === "syncing" && "Syncing data from Tally..."}
              {status === "synced" && "Sync completed successfully"}
              {status === "error" && "Connection failed"}
            </p>
          </div>
          <div className="ml-auto">
            <StatusBadge status={status} />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
          <div>
            <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1.5">
              Host Address
            </label>
            <input
              type="text"
              value={connection.host}
              onChange={(e) => setConnection({ ...connection, host: e.target.value })}
              className="input w-full"
              placeholder="localhost"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1.5">
              Port
            </label>
            <input
              type="number"
              value={connection.port}
              onChange={(e) => setConnection({ ...connection, port: parseInt(e.target.value) || 9000 })}
              className="input w-full"
              placeholder="9000"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1.5">
              Company Name (in Tally)
            </label>
            <input
              type="text"
              value={connection.companyName}
              onChange={(e) => setConnection({ ...connection, companyName: e.target.value })}
              className="input w-full"
              placeholder="e.g. Sharma & Associates"
            />
          </div>
        </div>

        {error && (
          <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg p-3 mb-4">
            <div className="flex items-center gap-2 text-sm text-red-700 dark:text-red-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <p>{error}</p>
            </div>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={testConnection}
            disabled={status === "connecting" || status === "syncing"}
            className="btn-secondary flex items-center gap-2"
          >
            <Wifi className="w-4 h-4" />
            Test Connection
          </button>
          <button
            onClick={runSync}
            disabled={status === "syncing" || status === "connecting"}
            className="btn-primary flex items-center gap-2"
          >
            {status === "syncing" ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowDownToLine className="w-4 h-4" />
            )}
            {status === "syncing" ? "Syncing..." : "Sync Now"}
          </button>
        </div>
      </div>

      {/* Sync Types Selection */}
      <div className="card p-6">
        <h2 className="font-semibold text-[var(--color-text)] mb-4">Data to Sync</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {SYNC_TYPES.map((type) => {
            const Icon = type.icon;
            const selected = selectedTypes.has(type.id);
            return (
              <button
                key={type.id}
                onClick={() => toggleSyncType(type.id)}
                className={clsx(
                  "flex items-center gap-3 p-3 rounded-xl border text-left transition-all",
                  selected
                    ? "border-axiom-primary-500 bg-axiom-primary-50 dark:bg-axiom-primary-950/30"
                    : "border-[var(--color-border)] hover:border-axiom-primary-300"
                )}
              >
                <div className={clsx(
                  "w-9 h-9 rounded-lg flex items-center justify-center shrink-0",
                  selected
                    ? "bg-axiom-primary-100 dark:bg-axiom-primary-900"
                    : "bg-gray-100 dark:bg-gray-800"
                )}>
                  <Icon className={clsx("w-4 h-4", selected ? "text-axiom-primary-600" : "text-gray-500")} />
                </div>
                <div className="min-w-0">
                  <p className={clsx(
                    "text-sm font-medium",
                    selected ? "text-axiom-primary-700 dark:text-axiom-primary-300" : "text-[var(--color-text)]"
                  )}>
                    {type.label}
                  </p>
                  <p className="text-xs text-[var(--color-text-secondary)] truncate">{type.desc}</p>
                </div>
                {selected && <CheckCircle2 className="w-4 h-4 text-axiom-primary-500 ml-auto shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sync Results */}
      {syncResult && (
        <div className="card p-6">
          <div className="flex items-center gap-3 mb-5">
            <CheckCircle2 className="w-5 h-5 text-green-500" />
            <h2 className="font-semibold text-[var(--color-text)]">Sync Results</h2>
            <span className="text-xs text-[var(--color-text-secondary)] ml-auto">
              {syncResult.durationMs}ms
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            <StatCard label="Ledgers" value={syncResult.counts.ledgers} icon={FileSpreadsheet} />
            <StatCard label="Vouchers" value={syncResult.counts.vouchers} icon={Receipt} />
            <StatCard label="Stock Items" value={syncResult.counts.stockItems} icon={Package} />
            <StatCard label="Outstandings" value={syncResult.counts.outstandings} icon={IndianRupee} />
          </div>

          {syncResult.errors.length > 0 && (
            <div className="bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 rounded-lg p-3">
              <p className="text-sm font-medium text-yellow-800 dark:text-yellow-200 mb-1">
                Partial sync — {syncResult.errors.length} error(s)
              </p>
              {syncResult.errors.map((err, i) => (
                <p key={i} className="text-xs text-yellow-600 dark:text-yellow-400">{err}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* How It Works */}
      <div className="card p-6">
        <h2 className="font-semibold text-[var(--color-text)] mb-4">How Tally + Axiom Works</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <StepCard
            step={1}
            icon={Database}
            title="Tally Stays Your Source of Truth"
            desc="Keep doing bookkeeping in Tally. Your data stays on your machine. We read, never write."
          />
          <StepCard
            step={2}
            icon={Zap}
            title="Axiom Adds AI Intelligence"
            desc="We sync ledgers & vouchers to run GST reconciliation, tax computation, and anomaly detection."
          />
          <StepCard
            step={3}
            icon={Shield}
            title="Your Data, Your Control"
            desc="Data syncs over your local network. We use TLS encryption and never store raw Tally files."
          />
        </div>
      </div>

      {/* FAQ */}
      <div className="card p-6">
        <h2 className="font-semibold text-[var(--color-text)] mb-4">Frequently Asked Questions</h2>
        <div className="space-y-3">
          <FaqItem
            q="Do I need to change anything in Tally?"
            a="No. Just ensure Tally Prime is running with ODBC/HTTP Server enabled (default on port 9000). Go to F12 → Advanced → Enable ODBC Server."
          />
          <FaqItem
            q="Will this affect my Tally data?"
            a="Never. Axiom only reads data from Tally. We never write back or modify your books. Tally remains your single source of truth."
          />
          <FaqItem
            q="Which Tally versions are supported?"
            a="Tally ERP 9 Release 6.0+, TallyPrime 1.0+, and TallyPrime 7.0+ (with JSON support). XML works across all versions."
          />
          <FaqItem
            q="Is my data secure during sync?"
            a="Yes. Data travels over your local network (localhost). For cloud sync, we use TLS 1.3 encryption and store data in AWS Mumbai (ap-south-1) only."
          />
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: SyncStatus }) {
  const config = {
    idle: { label: "Not Connected", cls: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400" },
    connecting: { label: "Connecting...", cls: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" },
    connected: { label: "Connected", cls: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" },
    syncing: { label: "Syncing...", cls: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" },
    synced: { label: "Synced", cls: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" },
    error: { label: "Error", cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" },
  }[status];

  return (
    <span className={clsx("px-2.5 py-1 rounded-full text-xs font-medium", config.cls)}>
      {config.label}
    </span>
  );
}

function StatCard({ label, value, icon: Icon }: { label: string; value: number; icon: React.ElementType }) {
  return (
    <div className="bg-[var(--color-bg-secondary)] rounded-xl p-4 text-center">
      <Icon className="w-5 h-5 text-[var(--color-text-secondary)] mx-auto mb-2" />
      <p className="text-2xl font-bold text-[var(--color-text)]">{value.toLocaleString("en-IN")}</p>
      <p className="text-xs text-[var(--color-text-secondary)]">{label}</p>
    </div>
  );
}

function StepCard({ step, icon: Icon, title, desc }: { step: number; icon: React.ElementType; title: string; desc: string }) {
  return (
    <div className="relative">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-7 h-7 rounded-full bg-axiom-primary-100 dark:bg-axiom-primary-900 flex items-center justify-center">
          <span className="text-xs font-bold text-axiom-primary-600">{step}</span>
        </div>
        <Icon className="w-4 h-4 text-axiom-primary-500" />
      </div>
      <h3 className="text-sm font-semibold text-[var(--color-text)] mb-1">{title}</h3>
      <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">{desc}</p>
    </div>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="border border-[var(--color-border)] rounded-lg overflow-hidden cursor-pointer"
      onClick={() => setOpen(!open)}
    >
      <div className="flex items-center justify-between px-4 py-3">
        <p className="text-sm font-medium text-[var(--color-text)]">{q}</p>
        <ChevronRight className={clsx("w-4 h-4 text-[var(--color-text-secondary)] transition-transform", open && "rotate-90")} />
      </div>
      {open && (
        <div className="px-4 pb-3">
          <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">{a}</p>
        </div>
      )}
    </div>
  );
}
