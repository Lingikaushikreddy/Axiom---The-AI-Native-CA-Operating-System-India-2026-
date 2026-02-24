"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Calculator,
  Receipt,
  Leaf,
  Briefcase,
  TrendingUp,
  Settings,
  Users,
  ChevronLeft,
  ChevronRight,
  Shield,
  Bell,
  HelpCircle,
  Keyboard,
  IndianRupee,
  MessageSquare,
  FileStack,
  Database,
  ShieldCheck,
  CreditCard,
} from "lucide-react";
import clsx from "clsx";
import { useKeyboardContext } from "@/components/keyboard/KeyboardProvider";
import { useTranslation } from "@/lib/i18n";

// ─── Types ───────────────────────────────────────────────────────────────────

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  badge?: number;
  children?: NavItem[];
}

interface NavSection {
  title: string;
  items: NavItem[];
}

// ─── Component ───────────────────────────────────────────────────────────────

export interface SidebarProps {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function Sidebar({ collapsed, onCollapsedChange, mobileOpen, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const { showShortcutsHelp } = useKeyboardContext();
  const { t } = useTranslation();
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [notificationCount] = useState(7);

  // ─── Navigation Structure (uses i18n) ─────────────────────────────────────
  const navigationSections: NavSection[] = [
    {
      title: t("nav.overview"),
      items: [
        { label: t("nav.dashboard"), href: "/", icon: <LayoutDashboard className="w-4.5 h-4.5" /> },
      ],
    },
    {
      title: t("nav.compliance"),
      items: [
        {
          label: t("nav.tax"),
          href: "/compliance/tax",
          icon: <Calculator className="w-4.5 h-4.5" />,
          badge: 12,
          children: [
            { label: t("tax.computations"), href: "/compliance/tax?tab=compute", icon: <></> },
            { label: t("tax.reviewQueue"), href: "/compliance/tax?tab=review", icon: <></> },
            { label: t("tax.filingStatus"), href: "/compliance/tax?tab=filings", icon: <></> },
          ],
        },
        { label: t("nav.gst"), href: "/compliance/gst", icon: <Receipt className="w-4.5 h-4.5" />, badge: 5 },
        { label: t("nav.brsr"), href: "/compliance/brsr", icon: <Leaf className="w-4.5 h-4.5" /> },
        { label: t("nav.bulkItr"), href: "/compliance/bulk-itr", icon: <FileStack className="w-4.5 h-4.5" /> },
      ],
    },
    {
      title: t("nav.advisory"),
      items: [
        { label: t("nav.vcfo"), href: "/dashboard/vcfo", icon: <Briefcase className="w-4.5 h-4.5" /> },
        { label: t("nav.fundraising"), href: "/advisory/fundraising", icon: <TrendingUp className="w-4.5 h-4.5" /> },
      ],
    },
    {
      title: t("nav.practiceManagement"),
      items: [
        { label: t("nav.billing"), href: "/billing", icon: <IndianRupee className="w-4.5 h-4.5" /> },
        { label: t("nav.notifications"), href: "/notifications", icon: <MessageSquare className="w-4.5 h-4.5" /> },
        { label: "Pricing", href: "/pricing", icon: <CreditCard className="w-4.5 h-4.5" /> },
      ],
    },
    {
      title: "Integrations",
      items: [
        { label: "Tally Sync", href: "/integrations/tally", icon: <Database className="w-4.5 h-4.5" /> },
      ],
    },
    {
      title: t("nav.admin"),
      items: [
        { label: t("nav.clients"), href: "/admin/clients", icon: <Users className="w-4.5 h-4.5" /> },
        { label: t("nav.auditTrail"), href: "/admin/audit", icon: <Shield className="w-4.5 h-4.5" /> },
        { label: "Trust Center", href: "/trust", icon: <ShieldCheck className="w-4.5 h-4.5" /> },
        { label: t("nav.settings"), href: "/admin/settings", icon: <Settings className="w-4.5 h-4.5" /> },
      ],
    },
  ];

  // Auto-expand section if current path matches a child
  useEffect(() => {
    for (const section of navigationSections) {
      for (const item of section.items) {
        if (item.children) {
          const isChildActive = item.children.some((child) =>
            pathname.startsWith(child.href.split("?")[0] ?? child.href)
          );
          if (isChildActive || pathname === item.href) {
            setExpandedItems((prev) => new Set(prev).add(item.href));
          }
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Close mobile menu on navigation
  useEffect(() => {
    if (mobileOpen) onMobileClose?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const toggleExpanded = (href: string) => {
    setExpandedItems((prev) => {
      const next = new Set(prev);
      if (next.has(href)) next.delete(href);
      else next.add(href);
      return next;
    });
  };

  const isActive = (href: string): boolean => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href.split("?")[0] ?? href);
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={onMobileClose}
        />
      )}

      <aside
        className={clsx(
          "fixed left-0 top-0 bottom-0 z-40 flex flex-col",
          "bg-sidebar border-r border-[#1e293b]",
          "sidebar-transition",
          // Desktop
          "hidden md:flex",
          collapsed ? "md:w-[var(--sidebar-collapsed-width)]" : "md:w-[var(--sidebar-width)]",
          // Mobile: show as drawer when open
          mobileOpen && "!flex w-[280px]"
        )}
      >
        {/* Logo */}
        <div className="flex items-center h-[var(--header-height)] px-4 border-b border-[#1e293b]">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 bg-gradient-to-br from-axiom-primary-400 to-axiom-accent-500 rounded-lg flex items-center justify-center shrink-0">
              <span className="text-white font-bold text-sm">Ax</span>
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-white tracking-tight truncate">Axiom</h1>
                <p className="text-[9px] text-sidebar-text tracking-wider uppercase">AI-Native CA OS</p>
              </div>
            )}
          </Link>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 custom-scrollbar">
          {navigationSections.map((section) => (
            <div key={section.title} className="mb-4">
              {(!collapsed || mobileOpen) && (
                <p className="px-3 mb-1.5 text-[9px] uppercase tracking-[0.15em] font-semibold text-sidebar-text/50">
                  {section.title}
                </p>
              )}

              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const active = isActive(item.href);
                  const expanded = expandedItems.has(item.href);
                  const showLabel = !collapsed || mobileOpen;

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={(e) => {
                          if (item.children && showLabel) {
                            e.preventDefault();
                            toggleExpanded(item.href);
                          }
                        }}
                        className={clsx(
                          "flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all text-[13px]",
                          active
                            ? "bg-sidebar-active text-sidebar-text-active font-medium"
                            : "text-sidebar-text hover:text-sidebar-text-active hover:bg-sidebar-hover"
                        )}
                        title={!showLabel ? item.label : undefined}
                      >
                        <span className={clsx("shrink-0", active && "text-axiom-accent-500")}>
                          {item.icon}
                        </span>
                        {showLabel && (
                          <>
                            <span className="flex-1 truncate">{item.label}</span>
                            {item.badge !== undefined && item.badge > 0 && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold leading-none rounded-full bg-axiom-accent-600 text-white">
                                {item.badge}
                              </span>
                            )}
                          </>
                        )}
                      </Link>

                      {/* Children */}
                      {showLabel && item.children && expanded && (
                        <ul className="ml-7 mt-0.5 space-y-0.5 border-l border-[#1e293b] pl-3">
                          {item.children.map((child) => (
                            <li key={child.href}>
                              <Link
                                href={child.href}
                                className={clsx(
                                  "block px-2 py-1.5 text-xs rounded transition-colors",
                                  isActive(child.href)
                                    ? "text-sidebar-text-active font-medium"
                                    : "text-sidebar-text/70 hover:text-sidebar-text-active"
                                )}
                              >
                                {child.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom Actions */}
        <div className="border-t border-[#1e293b] p-2 space-y-0.5">
          <button
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-sidebar-text hover:text-sidebar-text-active hover:bg-sidebar-hover transition-all"
            title={t("nav.notifications")}
          >
            <span className="relative shrink-0">
              <Bell className="w-4.5 h-4.5" />
              {notificationCount > 0 && (
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-axiom-danger-500 rounded-full flex items-center justify-center">
                  <span className="text-[8px] font-bold text-white">{notificationCount}</span>
                </span>
              )}
            </span>
            {(!collapsed || mobileOpen) && <span className="truncate">{t("nav.notifications")}</span>}
          </button>

          <button
            onClick={showShortcutsHelp}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-sidebar-text hover:text-sidebar-text-active hover:bg-sidebar-hover transition-all"
            title={t("nav.shortcuts")}
          >
            <Keyboard className="w-4.5 h-4.5 shrink-0" />
            {(!collapsed || mobileOpen) && <span className="truncate">{t("nav.shortcuts")}</span>}
          </button>

          <button
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-sidebar-text hover:text-sidebar-text-active hover:bg-sidebar-hover transition-all"
            title={t("nav.help")}
          >
            <HelpCircle className="w-4.5 h-4.5 shrink-0" />
            {(!collapsed || mobileOpen) && <span className="truncate">{t("nav.help")}</span>}
          </button>

          <button
            onClick={() => onCollapsedChange(!collapsed)}
            className="w-full flex items-center justify-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-sidebar-text hover:text-sidebar-text-active hover:bg-sidebar-hover transition-all hidden md:flex"
            title={collapsed ? "Expand Sidebar (Ctrl+B)" : "Collapse Sidebar (Ctrl+B)"}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4 shrink-0" />
                <span className="text-xs truncate">{t("nav.collapse")}</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
