"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  Receipt,
  Plus,
  CreditCard,
  X,
  Send,
} from "lucide-react";
import { StatCard } from "@/components/dashboard/StatCard";
import { useTranslation } from "@/lib/i18n";
import { billingApi, type Invoice, type BillingSummary } from "@/lib/billing-api";
import { api, type ClientSummary } from "@/lib/api";
import clsx from "clsx";

// ─── Status Badge ────────────────────────────────────────────────────────────

function InvoiceStatusBadge({ status }: { status: string }) {
  const config: Record<string, { label: string; cls: string }> = {
    DRAFT: { label: "Draft", cls: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300" },
    SENT: { label: "Sent", cls: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" },
    PAID: { label: "Paid", cls: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" },
    OVERDUE: { label: "Overdue", cls: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" },
    CANCELLED: { label: "Cancelled", cls: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400" },
  };
  const fallback = { label: "Draft", cls: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300" };
  const c = config[status] ?? fallback;
  return (
    <span className={clsx("px-2 py-0.5 text-[10px] font-semibold rounded-full", c.cls)}>
      {c.label}
    </span>
  );
}

// ─── Format INR ──────────────────────────────────────────────────────────────

function formatINR(n: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function BillingPage() {
  const { t } = useTranslation();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>("ALL");
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [paymentInvoiceId, setPaymentInvoiceId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [summaryRes, invoicesRes, clientsRes] = await Promise.all([
        billingApi.getSummary(),
        billingApi.getInvoices(),
        api.get<ClientSummary[]>("/clients"),
      ]);
      setSummary(summaryRes.data);
      setInvoices(Array.isArray(invoicesRes.data) ? invoicesRes.data : []);
      setClients(Array.isArray(clientsRes.data) ? clientsRes.data : []);
    } catch {
      // silently fail — empty state shown
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filteredInvoices = activeTab === "ALL"
    ? invoices
    : invoices.filter((inv) => inv.status === activeTab);

  const tabs = [
    { key: "ALL", label: t("common.all") },
    { key: "SENT", label: t("billing.sent") || "Pending" },
    { key: "PAID", label: t("billing.paid") || "Paid" },
    { key: "OVERDUE", label: t("billing.overdue") || "Overdue" },
  ];

  // ─── Create Invoice Handler ──────────────────────────────────────────────────

  async function handleCreateInvoice(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await billingApi.createInvoice({
        clientId: form.get("clientId") as string,
        amount: Number(form.get("amount")),
        gstAmount: Number(form.get("gstAmount") || 0),
        description: form.get("description") as string,
        dueDate: form.get("dueDate") as string,
      });
      setShowCreateDialog(false);
      fetchData();
    } catch {
      // handle error
    }
  }

  // ─── Record Payment Handler ──────────────────────────────────────────────────

  async function handleRecordPayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!paymentInvoiceId) return;
    const form = new FormData(e.currentTarget);
    try {
      await billingApi.recordPayment(paymentInvoiceId, {
        amount: Number(form.get("amount")),
        method: form.get("method") as string,
        reference: (form.get("reference") as string) || undefined,
        paymentDate: form.get("paymentDate") as string,
        notes: (form.get("notes") as string) || undefined,
      });
      setPaymentInvoiceId(null);
      fetchData();
    } catch {
      // handle error
    }
  }

  // ─── Mark as Sent ────────────────────────────────────────────────────────────

  async function handleMarkSent(id: string) {
    try {
      await billingApi.updateInvoice(id, { status: "SENT" });
      fetchData();
    } catch {
      // handle error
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[var(--color-text-primary)]">{t("billing.title")}</h1>
          <p className="text-sm text-[var(--color-text-muted)]">{t("billing.subtitle")}</p>
        </div>
        <button
          onClick={() => setShowCreateDialog(true)}
          className="flex items-center gap-2 px-4 py-2 bg-axiom-primary-600 text-white text-sm font-medium rounded-lg hover:bg-axiom-primary-700 transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t("billing.createInvoice")}
        </button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t("billing.outstanding")}
          value={formatINR(summary?.totalOutstanding ?? 0)}
          icon={<IndianRupee className="w-5 h-5" />}
          trend={{ direction: "neutral", value: 0 }}
        />
        <StatCard
          title={t("billing.collectedThisMonth")}
          value={formatINR(summary?.collectedThisMonth ?? 0)}
          icon={<TrendingUp className="w-5 h-5" />}
          trend={{ direction: "up", value: 12 }}
        />
        <StatCard
          title={t("billing.overdueAmount")}
          value={formatINR(summary?.overdueAmount ?? 0)}
          icon={<AlertTriangle className="w-5 h-5" />}
          trend={{ direction: "down", value: 5 }}
        />
        <StatCard
          title={t("billing.totalBilled")}
          value={formatINR(summary?.totalBilled ?? 0)}
          icon={<Receipt className="w-5 h-5" />}
          trend={{ direction: "neutral", value: 0 }}
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-[var(--color-border)]">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={clsx(
              "px-4 py-2 text-sm font-medium border-b-2 transition-colors",
              activeTab === tab.key
                ? "border-axiom-primary-500 text-axiom-primary-600"
                : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Invoice Table */}
      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--color-bg-secondary)] text-[var(--color-text-muted)] text-xs uppercase tracking-wider">
              <th className="px-4 py-3 text-left">Invoice #</th>
              <th className="px-4 py-3 text-left">Client</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3 text-right">GST</th>
              <th className="px-4 py-3 text-right">Total</th>
              <th className="px-4 py-3 text-left">Due Date</th>
              <th className="px-4 py-3 text-center">Status</th>
              <th className="px-4 py-3 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {filteredInvoices.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[var(--color-text-muted)]">
                  No invoices found.
                </td>
              </tr>
            ) : (
              filteredInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-[var(--color-bg-secondary)]/50 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs">{inv.invoice_number}</td>
                  <td className="px-4 py-3">{inv.client?.name ?? "—"}</td>
                  <td className="px-4 py-3 text-right">{formatINR(Number(inv.amount))}</td>
                  <td className="px-4 py-3 text-right">{formatINR(Number(inv.gst_amount))}</td>
                  <td className="px-4 py-3 text-right font-medium">
                    {formatINR(Number(inv.amount) + Number(inv.gst_amount))}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {new Date(inv.due_date).toLocaleDateString("en-IN")}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <InvoiceStatusBadge status={inv.status} />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      {inv.status === "DRAFT" && (
                        <button
                          onClick={() => handleMarkSent(inv.id)}
                          className="p-1.5 rounded text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/20 transition-colors"
                          title="Mark as Sent"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {inv.status !== "PAID" && inv.status !== "CANCELLED" && (
                        <button
                          onClick={() => setPaymentInvoiceId(inv.id)}
                          className="p-1.5 rounded text-green-600 hover:bg-green-50 dark:hover:bg-green-950/20 transition-colors"
                          title="Record Payment"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Invoice Dialog */}
      {showCreateDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-xl shadow-panel w-full max-w-md mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">{t("billing.createInvoice")}</h2>
              <button onClick={() => setShowCreateDialog(false)} className="p-1 rounded hover:bg-[var(--color-bg-secondary)]">
                <X className="w-4 h-4 text-[var(--color-text-muted)]" />
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Client</label>
                <select name="clientId" required className="input-field w-full text-sm">
                  <option value="">Select client...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.pan})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Amount (Rs.)</label>
                  <input name="amount" type="number" step="1" min="1" required className="input-field w-full text-sm" placeholder="25000" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">GST (Rs.)</label>
                  <input name="gstAmount" type="number" step="1" min="0" defaultValue="0" className="input-field w-full text-sm" placeholder="4500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Description</label>
                <input name="description" required maxLength={500} className="input-field w-full text-sm" placeholder="ITR Filing – AY 2025-26" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Due Date</label>
                <input name="dueDate" type="date" required className="input-field w-full text-sm" />
              </div>
              <button type="submit" className="w-full py-2 bg-axiom-primary-600 text-white text-sm font-medium rounded-lg hover:bg-axiom-primary-700 transition-colors">
                Create Invoice
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Dialog */}
      {paymentInvoiceId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-xl shadow-panel w-full max-w-md mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">{t("billing.recordPayment")}</h2>
              <button onClick={() => setPaymentInvoiceId(null)} className="p-1 rounded hover:bg-[var(--color-bg-secondary)]">
                <X className="w-4 h-4 text-[var(--color-text-muted)]" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Amount (Rs.)</label>
                <input name="amount" type="number" step="1" min="1" required className="input-field w-full text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Payment Method</label>
                <select name="method" required className="input-field w-full text-sm">
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="NEFT">NEFT / Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Reference / UTR</label>
                <input name="reference" className="input-field w-full text-sm" placeholder="Optional" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Payment Date</label>
                <input name="paymentDate" type="date" required className="input-field w-full text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">Notes</label>
                <input name="notes" className="input-field w-full text-sm" placeholder="Optional" />
              </div>
              <button type="submit" className="w-full py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors">
                Record Payment
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
