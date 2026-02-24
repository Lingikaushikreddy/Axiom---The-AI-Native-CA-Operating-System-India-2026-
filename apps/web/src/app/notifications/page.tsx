"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  MessageSquare,
  Send,
  History,
  Phone,
  Mail,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
} from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { notificationsApi, type NotificationTemplate, type Notification } from "@/lib/notifications-api";
import { api, type ClientSummary } from "@/lib/api";
import clsx from "clsx";

// ─── Status Badge ────────────────────────────────────────────────────────────

function NotifStatusBadge({ status }: { status: string }) {
  const config: Record<string, { icon: React.ReactNode; label: string; cls: string }> = {
    QUEUED: { icon: <Clock className="w-3 h-3" />, label: "Queued", cls: "text-gray-600 bg-gray-100 dark:bg-gray-800 dark:text-gray-300" },
    SENT: { icon: <Send className="w-3 h-3" />, label: "Sent", cls: "text-blue-600 bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300" },
    DELIVERED: { icon: <CheckCircle2 className="w-3 h-3" />, label: "Delivered", cls: "text-green-600 bg-green-100 dark:bg-green-900/30 dark:text-green-300" },
    FAILED: { icon: <XCircle className="w-3 h-3" />, label: "Failed", cls: "text-red-600 bg-red-100 dark:bg-red-900/30 dark:text-red-300" },
  };
  const fallback = { icon: <Clock className="w-3 h-3" />, label: "Queued", cls: "text-gray-600 bg-gray-100 dark:bg-gray-800 dark:text-gray-300" };
  const c = config[status] ?? fallback;
  return (
    <span className={clsx("inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full", c.cls)}>
      {c.icon} {c.label}
    </span>
  );
}

function ChannelIcon({ type }: { type: string }) {
  if (type === "WHATSAPP") return <MessageSquare className="w-4 h-4 text-green-500" />;
  if (type === "SMS") return <Phone className="w-4 h-4 text-blue-500" />;
  return <Mail className="w-4 h-4 text-purple-500" />;
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function NotificationsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"send" | "history">("send");
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [history, setHistory] = useState<Notification[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Send form state
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [channel, setChannel] = useState<"WHATSAPP" | "SMS" | "EMAIL">("WHATSAPP");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState<number | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [tplRes, histRes, cliRes] = await Promise.all([
        notificationsApi.getTemplates(),
        notificationsApi.getHistory(),
        api.get<ClientSummary[]>("/clients"),
      ]);
      setTemplates(Array.isArray(tplRes.data) ? tplRes.data : []);
      setHistory(Array.isArray(histRes.data) ? histRes.data : []);
      setClients(Array.isArray(cliRes.data) ? cliRes.data : []);
    } catch {
      // empty state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // When template changes, prefill message
  useEffect(() => {
    if (selectedTemplate) {
      const tpl = templates.find((t) => t.id === selectedTemplate);
      if (tpl) setMessage(tpl.message);
    }
  }, [selectedTemplate, templates]);

  async function handleSend() {
    if (!selectedClientIds.length || !message.trim()) return;
    setSending(true);
    try {
      if (selectedClientIds.length === 1) {
        await notificationsApi.send({
          clientId: selectedClientIds[0] ?? "",
          type: channel,
          template: selectedTemplate || "custom",
          message,
        });
        setSentCount(1);
      } else {
        const res = await notificationsApi.bulkSend({
          clientIds: selectedClientIds,
          type: channel,
          template: selectedTemplate || "custom",
          message,
        });
        setSentCount(res.data?.count ?? selectedClientIds.length);
      }
      fetchData();
      // Reset after 3s
      setTimeout(() => setSentCount(null), 3000);
    } catch {
      // handle error
    } finally {
      setSending(false);
    }
  }

  function toggleClient(id: string) {
    setSelectedClientIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  }

  function selectAllClients() {
    if (selectedClientIds.length === clients.length) {
      setSelectedClientIds([]);
    } else {
      setSelectedClientIds(clients.map((c) => c.id));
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
      <div>
        <h1 className="text-xl font-bold text-[var(--color-text-primary)]">{t("notif.title")}</h1>
        <p className="text-sm text-[var(--color-text-muted)]">{t("notif.subtitle")}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-[var(--color-border)]">
        <button
          onClick={() => setTab("send")}
          className={clsx(
            "flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 transition-colors",
            tab === "send"
              ? "border-axiom-primary-500 text-axiom-primary-600"
              : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]"
          )}
        >
          <Send className="w-4 h-4" /> {t("notif.send")}
        </button>
        <button
          onClick={() => setTab("history")}
          className={clsx(
            "flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 transition-colors",
            tab === "history"
              ? "border-axiom-primary-500 text-axiom-primary-600"
              : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]"
          )}
        >
          <History className="w-4 h-4" /> {t("notif.history")}
        </button>
      </div>

      {/* Send Tab */}
      {tab === "send" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Client picker */}
          <div className="card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                <Users className="w-4 h-4" /> {t("notif.selectClients")}
              </h3>
              <button onClick={selectAllClients} className="text-xs text-axiom-primary-500 hover:underline">
                {selectedClientIds.length === clients.length ? "Deselect All" : "Select All"}
              </button>
            </div>
            <div className="space-y-1 max-h-60 overflow-y-auto custom-scrollbar">
              {clients.map((c) => (
                <label
                  key={c.id}
                  className={clsx(
                    "flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors text-sm",
                    selectedClientIds.includes(c.id)
                      ? "bg-axiom-primary-50 dark:bg-axiom-primary-950/20 text-axiom-primary-700 dark:text-axiom-primary-300"
                      : "hover:bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)]"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={selectedClientIds.includes(c.id)}
                    onChange={() => toggleClient(c.id)}
                    className="accent-axiom-primary-500"
                  />
                  <span className="truncate">{c.name}</span>
                  <span className="ml-auto text-[10px] font-mono text-[var(--color-text-muted)]">{c.pan}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-[var(--color-text-muted)]">{selectedClientIds.length} selected</p>
          </div>

          {/* Right: Message composer */}
          <div className="lg:col-span-2 card p-4 space-y-4">
            {/* Template */}
            <div>
              <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">{t("notif.template")}</label>
              <select
                value={selectedTemplate}
                onChange={(e) => setSelectedTemplate(e.target.value)}
                className="input-field w-full text-sm"
              >
                <option value="">Custom Message</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                ))}
              </select>
            </div>

            {/* Channel */}
            <div>
              <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">{t("notif.channel")}</label>
              <div className="flex gap-2">
                {(["WHATSAPP", "SMS", "EMAIL"] as const).map((ch) => (
                  <button
                    key={ch}
                    onClick={() => setChannel(ch)}
                    className={clsx(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors",
                      channel === ch
                        ? "border-axiom-primary-500 bg-axiom-primary-50 text-axiom-primary-700 dark:bg-axiom-primary-950/20 dark:text-axiom-primary-300"
                        : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-secondary)]"
                    )}
                  >
                    <ChannelIcon type={ch} />
                    {ch === "WHATSAPP" ? "WhatsApp" : ch === "SMS" ? "SMS" : "Email"}
                  </button>
                ))}
              </div>
            </div>

            {/* Message */}
            <div>
              <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">{t("notif.message")}</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                maxLength={1000}
                className="input-field w-full text-sm resize-none"
                placeholder="Type your message here..."
              />
              <p className="text-right text-[10px] text-[var(--color-text-muted)]">{message.length}/1000</p>
            </div>

            {/* Send Actions */}
            <div className="flex items-center gap-3">
              <button
                onClick={handleSend}
                disabled={sending || !selectedClientIds.length || !message.trim()}
                className={clsx(
                  "flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors",
                  sending || !selectedClientIds.length || !message.trim()
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed dark:bg-gray-700 dark:text-gray-500"
                    : "bg-green-600 text-white hover:bg-green-700"
                )}
              >
                <Send className="w-4 h-4" />
                {sending ? "Sending..." : selectedClientIds.length > 1 ? `Send to ${selectedClientIds.length} clients` : "Send"}
              </button>

              {sentCount !== null && (
                <span className="flex items-center gap-1 text-sm text-green-600">
                  <CheckCircle2 className="w-4 h-4" /> Sent to {sentCount} client{sentCount > 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* History Tab */}
      {tab === "history" && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--color-bg-secondary)] text-[var(--color-text-muted)] text-xs uppercase tracking-wider">
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Client</th>
                <th className="px-4 py-3 text-center">Channel</th>
                <th className="px-4 py-3 text-left">Template</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-left">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--color-text-muted)]">
                    No notifications sent yet.
                  </td>
                </tr>
              ) : (
                history.map((n) => (
                  <tr key={n.id} className="hover:bg-[var(--color-bg-secondary)]/50 transition-colors">
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {new Date(n.created_at).toLocaleDateString("en-IN")}
                    </td>
                    <td className="px-4 py-3">{n.client?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center">
                        <ChannelIcon type={n.type} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">{n.template}</td>
                    <td className="px-4 py-3 text-center">
                      <NotifStatusBadge status={n.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--color-text-muted)] max-w-[200px] truncate">
                      {n.message}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
