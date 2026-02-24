"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  Search,
  FileText,
  Users,
  BarChart3,
  Shield,
  Calculator,
  Receipt,
  Leaf,
  Briefcase,
  Clock,
  ArrowRight,
  Hash,
} from "lucide-react";
import clsx from "clsx";

// ─── Types ───────────────────────────────────────────────────────────────────

interface CommandItem {
  id: string;
  label: string;
  description?: string;
  icon: React.ReactNode;
  category: "navigation" | "actions" | "clients" | "filings" | "recent";
  shortcut?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// ─── Mock Data (replaced by API in production) ───────────────────────────────

const recentItems: CommandItem[] = [
  {
    id: "recent-1",
    label: "ABC Enterprises Pvt Ltd",
    description: "Last viewed 5 minutes ago",
    icon: <Clock className="w-4 h-4" />,
    category: "recent",
    onSelect: () => {},
  },
  {
    id: "recent-2",
    label: "GST Reconciliation - Jan 2026",
    description: "Last edited 1 hour ago",
    icon: <Clock className="w-4 h-4" />,
    category: "recent",
    onSelect: () => {},
  },
  {
    id: "recent-3",
    label: "ITR Computation - Sharma & Co",
    description: "Draft - pending review",
    icon: <Clock className="w-4 h-4" />,
    category: "recent",
    onSelect: () => {},
  },
];

// ─── Component ───────────────────────────────────────────────────────────────

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [activePage, setActivePage] = useState<"root" | "clients" | "sections">("root");

  // Reset state when closing
  useEffect(() => {
    if (!open) {
      setSearch("");
      setActivePage("root");
    }
  }, [open]);

  const navigateTo = useCallback(
    (path: string) => {
      router.push(path);
      onOpenChange(false);
    },
    [router, onOpenChange]
  );

  const navigationItems: CommandItem[] = [
    {
      id: "nav-dashboard",
      label: "Dashboard",
      description: "Overview and quick stats",
      icon: <BarChart3 className="w-4 h-4" />,
      category: "navigation",
      shortcut: "Alt+H",
      onSelect: () => navigateTo("/"),
    },
    {
      id: "nav-tax",
      label: "Tax Module (IT Act 2025)",
      description: "Income tax computations and filings",
      icon: <Calculator className="w-4 h-4" />,
      category: "navigation",
      shortcut: "Alt+T",
      onSelect: () => navigateTo("/compliance/tax"),
    },
    {
      id: "nav-gst",
      label: "GST Reconciliation",
      description: "GSTR-2B matching and vendor analysis",
      icon: <Receipt className="w-4 h-4" />,
      category: "navigation",
      shortcut: "Alt+G",
      onSelect: () => navigateTo("/compliance/gst"),
    },
    {
      id: "nav-brsr",
      label: "BRSR Core / ESG",
      description: "Environmental, Social and Governance reporting",
      icon: <Leaf className="w-4 h-4" />,
      category: "navigation",
      shortcut: "Alt+E",
      onSelect: () => navigateTo("/compliance/brsr"),
    },
    {
      id: "nav-vcfo",
      label: "vCFO Dashboard",
      description: "Cash flow, burn rate, and profitability",
      icon: <Briefcase className="w-4 h-4" />,
      category: "navigation",
      shortcut: "Alt+V",
      onSelect: () => navigateTo("/dashboard/vcfo"),
    },
  ];

  const actionItems: CommandItem[] = [
    {
      id: "action-new-filing",
      label: "New Tax Filing",
      description: "Start a new ITR computation",
      icon: <FileText className="w-4 h-4" />,
      category: "actions",
      shortcut: "Ctrl+N",
      onSelect: () => navigateTo("/compliance/tax?action=new"),
    },
    {
      id: "action-reconcile",
      label: "Run GST Reconciliation",
      description: "Match GSTR-2B with books for current period",
      icon: <Shield className="w-4 h-4" />,
      category: "actions",
      onSelect: () => navigateTo("/compliance/gst?action=reconcile"),
    },
    {
      id: "action-review",
      label: "Review Pending Items",
      description: "Human-in-the-loop review queue",
      icon: <Users className="w-4 h-4" />,
      category: "actions",
      onSelect: () => navigateTo("/compliance/tax?tab=review"),
    },
    {
      id: "action-search-section",
      label: "Search Tax Sections",
      description: "Look up IT Act 2025 sections",
      icon: <Hash className="w-4 h-4" />,
      category: "actions",
      onSelect: () => setActivePage("sections"),
    },
  ];

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in"
        onClick={() => onOpenChange(false)}
      />

      {/* Command Dialog */}
      <div className="relative flex items-start justify-center pt-[15vh]">
        <div className="w-full max-w-xl animate-scale-in">
          <Command
            className="bg-[var(--color-bg-primary)] border border-[var(--color-border)]
                       rounded-xl shadow-panel overflow-hidden"
            loop
          >
            {/* Search Input */}
            <div className="flex items-center gap-2 px-4 border-b border-[var(--color-border)]">
              <Search className="w-4 h-4 text-[var(--color-text-muted)] shrink-0" />
              <Command.Input
                value={search}
                onValueChange={setSearch}
                placeholder={
                  activePage === "root"
                    ? "Search clients, filings, actions..."
                    : activePage === "clients"
                      ? "Search clients by name, PAN, or GSTIN..."
                      : "Search IT Act 2025 sections..."
                }
                className="flex-1 py-3.5 text-sm bg-transparent outline-none
                           placeholder:text-[var(--color-text-muted)]
                           text-[var(--color-text-primary)]"
              />
              {activePage !== "root" && (
                <button
                  onClick={() => {
                    setActivePage("root");
                    setSearch("");
                  }}
                  className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]"
                >
                  Back
                </button>
              )}
              <kbd className="kbd">ESC</kbd>
            </div>

            {/* Results */}
            <Command.List className="max-h-[50vh] overflow-y-auto p-2 custom-scrollbar">
              <Command.Empty className="py-8 text-center text-sm text-[var(--color-text-muted)]">
                No results found. Try a different search term.
              </Command.Empty>

              {activePage === "root" && (
                <>
                  {/* Recent Items */}
                  {!search && (
                    <Command.Group
                      heading={
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)] px-2">
                          Recent
                        </span>
                      }
                    >
                      {recentItems.map((item) => (
                        <CommandItemRow key={item.id} item={item} onSelect={item.onSelect} />
                      ))}
                    </Command.Group>
                  )}

                  {/* Navigation */}
                  <Command.Group
                    heading={
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)] px-2">
                        Navigate
                      </span>
                    }
                  >
                    {navigationItems.map((item) => (
                      <CommandItemRow key={item.id} item={item} onSelect={item.onSelect} />
                    ))}
                  </Command.Group>

                  {/* Quick Actions */}
                  <Command.Group
                    heading={
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)] px-2">
                        Quick Actions
                      </span>
                    }
                  >
                    {actionItems.map((item) => (
                      <CommandItemRow key={item.id} item={item} onSelect={item.onSelect} />
                    ))}
                  </Command.Group>
                </>
              )}

              {activePage === "sections" && (
                <Command.Group
                  heading={
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)] px-2">
                      IT Act 2025 Sections
                    </span>
                  }
                >
                  {[
                    { section: "10(1)", title: "Agricultural Income", chapter: "III" },
                    { section: "10(10D)", title: "Life Insurance Proceeds", chapter: "III" },
                    { section: "44AD", title: "Presumptive Income - Business", chapter: "IV" },
                    { section: "44ADA", title: "Presumptive Income - Professionals", chapter: "IV" },
                    { section: "80C", title: "Deductions - Investments", chapter: "VI-A" },
                    { section: "80D", title: "Deductions - Medical Insurance", chapter: "VI-A" },
                    { section: "115BAC", title: "New Tax Regime Rates", chapter: "XII" },
                    { section: "194C", title: "TDS on Contractors", chapter: "XVII-B" },
                    { section: "194J", title: "TDS on Professional Fees", chapter: "XVII-B" },
                  ].map((s) => (
                    <Command.Item
                      key={s.section}
                      value={`${s.section} ${s.title}`}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer
                                 text-sm text-[var(--color-text-primary)]
                                 data-[selected=true]:bg-axiom-primary-50 dark:data-[selected=true]:bg-axiom-primary-950/30
                                 hover:bg-[var(--color-bg-secondary)]"
                      onSelect={() => {
                        navigateTo(`/compliance/tax?section=${s.section}`);
                      }}
                    >
                      <span className="font-mono text-xs font-semibold text-axiom-primary-600 w-16 shrink-0">
                        {s.section}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="truncate">{s.title}</p>
                        <p className="text-xs text-[var(--color-text-muted)]">
                          Chapter {s.chapter}
                        </p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>

            {/* Footer */}
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--color-border)]
                            bg-[var(--color-bg-secondary)] text-[10px] text-[var(--color-text-muted)]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <kbd className="kbd">&#8593;&#8595;</kbd> Navigate
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="kbd">&#8629;</kbd> Select
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="kbd">ESC</kbd> Close
                </span>
              </div>
              <span className="font-medium text-axiom-primary-500">Axiom</span>
            </div>
          </Command>
        </div>
      </div>
    </div>
  );
}

// ─── Command Item Row ────────────────────────────────────────────────────────

function CommandItemRow({
  item,
  onSelect,
}: {
  item: CommandItem;
  onSelect: () => void;
}) {
  return (
    <Command.Item
      value={`${item.label} ${item.description || ""}`}
      onSelect={onSelect}
      className={clsx(
        "flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer text-sm",
        "text-[var(--color-text-primary)]",
        "data-[selected=true]:bg-axiom-primary-50 dark:data-[selected=true]:bg-axiom-primary-950/30",
        "hover:bg-[var(--color-bg-secondary)]"
      )}
    >
      <span className="text-[var(--color-text-muted)] shrink-0">{item.icon}</span>
      <div className="flex-1 min-w-0">
        <p className="truncate">{item.label}</p>
        {item.description && (
          <p className="text-xs text-[var(--color-text-muted)] truncate">
            {item.description}
          </p>
        )}
      </div>
      {item.shortcut && <kbd className="kbd shrink-0">{item.shortcut}</kbd>}
      <ArrowRight className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
    </Command.Item>
  );
}

export default CommandPalette;
