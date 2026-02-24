"use client";

import React, { Fragment } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  Bell,
  Sun,
  Moon,
  ChevronRight,
  User,
  LogOut,
  Settings,
  Shield,
  Globe,
  Menu,
} from "lucide-react";
import clsx from "clsx";
import { useKeyboardContext } from "@/components/keyboard/KeyboardProvider";
import { useAuth } from "@/lib/auth";
import { useTranslation, LOCALE_LABELS, type Locale } from "@/lib/i18n";

// ─── Types ───────────────────────────────────────────────────────────────────

interface BreadcrumbSegment {
  label: string;
  href?: string;
}

interface HeaderProps {
  theme: "light" | "dark";
  onThemeToggle: () => void;
  onMobileMenuToggle?: () => void;
}

// ─── Breadcrumb Generator ────────────────────────────────────────────────────

function useBreadcrumbs(): BreadcrumbSegment[] {
  const pathname = usePathname();

  const routeLabels: Record<string, string> = {
    "/": "Dashboard",
    "/compliance": "Compliance",
    "/compliance/tax": "Tax (IT Act 2025)",
    "/compliance/gst": "GST Reconciliation",
    "/compliance/brsr": "BRSR Core / ESG",
    "/dashboard": "Dashboard",
    "/dashboard/vcfo": "vCFO Analytics",
    "/advisory": "Advisory",
    "/advisory/fundraising": "Fundraising",
    "/admin": "Admin",
    "/admin/clients": "Clients",
    "/admin/audit": "Audit Trail",
    "/admin/settings": "Settings",
  };

  if (pathname === "/") {
    return [{ label: "Dashboard" }];
  }

  const segments = pathname.split("/").filter(Boolean);
  const breadcrumbs: BreadcrumbSegment[] = [{ label: "Home", href: "/" }];

  let currentPath = "";
  for (let i = 0; i < segments.length; i++) {
    currentPath += `/${segments[i]}`;
    const isLast = i === segments.length - 1;
    const seg = segments[i] ?? "";
    const label = routeLabels[currentPath] || seg.charAt(0).toUpperCase() + seg.slice(1);

    breadcrumbs.push({
      label,
      href: isLast ? undefined : currentPath,
    });
  }

  return breadcrumbs;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function Header({ theme, onThemeToggle, onMobileMenuToggle }: HeaderProps) {
  const breadcrumbs = useBreadcrumbs();
  const router = useRouter();
  const { openCommandPalette } = useKeyboardContext();
  const { locale, setLocale, t } = useTranslation();
  const [userMenuOpen, setUserMenuOpen] = React.useState(false);
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  const [langMenuOpen, setLangMenuOpen] = React.useState(false);

  // Auth store — live user data
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);

  // Derive display values from the authenticated user (with safe fallbacks)
  const displayName = user?.name ?? "User";
  const displayEmail = user?.email ?? "";
  const displayRole = user?.role ?? "CA";
  const initials = displayName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase();

  const roleBadgeColors: Record<string, string> = {
    "Senior CA": "bg-axiom-primary-100 text-axiom-primary-800 dark:bg-axiom-primary-900/30 dark:text-axiom-primary-300",
    "Partner": "bg-axiom-accent-100 text-axiom-accent-800 dark:bg-axiom-accent-900/30 dark:text-axiom-accent-300",
    "Article": "bg-axiom-success-100 text-axiom-success-800 dark:bg-axiom-success-900/30 dark:text-axiom-success-300",
    "Admin": "bg-axiom-danger-100 text-axiom-danger-800 dark:bg-axiom-danger-900/30 dark:text-axiom-danger-300",
  };

  // Mock notifications (kept as-is; badge count drives the bell indicator)
  const notifications = [
    { id: "1", title: "GST filing deadline approaching", time: "5 min ago", unread: true },
    { id: "2", title: "Tax computation approved - Sharma & Co", time: "1 hour ago", unread: true },
    { id: "3", title: "BRSR evidence uploaded for ESG Attribute 3", time: "3 hours ago", unread: false },
  ];

  const unreadCount = notifications.filter((n) => n.unread).length;

  // ─── Sign-out handler ───────────────────────────────────────────────────────
  const handleSignOut = React.useCallback(() => {
    setUserMenuOpen(false);
    logout();
    router.push("/login");
  }, [logout, router]);

  return (
    <header
      className="sticky top-0 z-30 h-[var(--header-height)] border-b border-[var(--color-border)]
                  bg-[var(--color-bg-primary)]/95 backdrop-blur-sm"
    >
      <div className="flex items-center justify-between h-full px-5">
        {/* Left: Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="flex items-center min-w-0">
          <ol className="flex items-center gap-1 text-sm">
            {breadcrumbs.map((crumb, index) => (
              <Fragment key={index}>
                {index > 0 && (
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
                )}
                <li className="min-w-0">
                  {crumb.href ? (
                    <Link
                      href={crumb.href}
                      className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors truncate"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-medium text-[var(--color-text-primary)] truncate">
                      {crumb.label}
                    </span>
                  )}
                </li>
              </Fragment>
            ))}
          </ol>
        </nav>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          {/* Mobile hamburger */}
          {onMobileMenuToggle && (
            <button
              onClick={onMobileMenuToggle}
              className="p-2 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] transition-colors md:hidden"
              title="Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          {/* Search Trigger */}
          <button
            onClick={openCommandPalette}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg
                       bg-[var(--color-bg-secondary)] border border-[var(--color-border)]
                       text-xs text-[var(--color-text-muted)]
                       hover:border-[var(--color-border-hover)] hover:text-[var(--color-text-secondary)]
                       transition-colors min-w-[200px]"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search...</span>
            <kbd className="kbd ml-auto">Ctrl+K</kbd>
          </button>

          {/* Theme Toggle */}
          <button
            onClick={onThemeToggle}
            className="p-2 rounded-lg text-[var(--color-text-muted)]
                       hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]
                       transition-colors"
            title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
          >
            {theme === "light" ? (
              <Moon className="w-4 h-4" />
            ) : (
              <Sun className="w-4 h-4" />
            )}
          </button>

          {/* Language Switcher */}
          <div className="relative">
            <button
              onClick={() => { setLangMenuOpen(!langMenuOpen); setUserMenuOpen(false); setNotificationsOpen(false); }}
              className="p-2 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              title="Language"
            >
              <Globe className="w-4 h-4" />
            </button>

            {langMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setLangMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-1 w-36 z-50 bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-lg shadow-panel animate-scale-in overflow-hidden">
                  {(["en", "te", "hi"] as Locale[]).map((loc) => (
                    <button
                      key={loc}
                      onClick={() => { setLocale(loc); setLangMenuOpen(false); }}
                      className={clsx(
                        "w-full px-4 py-2.5 text-left text-xs transition-colors hover:bg-[var(--color-bg-secondary)]",
                        locale === loc
                          ? "font-bold text-axiom-primary-600 bg-axiom-primary-50 dark:bg-axiom-primary-950/20"
                          : "text-[var(--color-text-secondary)]"
                      )}
                    >
                      {LOCALE_LABELS[loc]}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => {
                setNotificationsOpen(!notificationsOpen);
                setUserMenuOpen(false);
              }}
              className="relative p-2 rounded-lg text-[var(--color-text-muted)]
                         hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]
                         transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 bg-axiom-danger-500 rounded-full
                                 flex items-center justify-center">
                  <span className="text-[9px] font-bold text-white">{unreadCount}</span>
                </span>
              )}
            </button>

            {/* Notifications Dropdown */}
            {notificationsOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setNotificationsOpen(false)} />
                <div className="absolute right-0 top-full mt-1 w-80 z-50
                                bg-[var(--color-bg-primary)] border border-[var(--color-border)]
                                rounded-lg shadow-panel animate-scale-in overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--color-border)]">
                    <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                      Notifications
                    </h3>
                  </div>
                  <div className="max-h-64 overflow-y-auto custom-scrollbar">
                    {notifications.map((notification) => (
                      <button
                        key={notification.id}
                        className={clsx(
                          "w-full px-4 py-3 text-left border-b border-[var(--color-border)] last:border-0",
                          "hover:bg-[var(--color-bg-secondary)] transition-colors",
                          notification.unread && "bg-axiom-primary-50/50 dark:bg-axiom-primary-950/10"
                        )}
                      >
                        <div className="flex items-start gap-2">
                          {notification.unread && (
                            <span className="w-2 h-2 mt-1.5 bg-axiom-primary-500 rounded-full shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs text-[var(--color-text-primary)] leading-relaxed">
                              {notification.title}
                            </p>
                            <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                              {notification.time}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className="px-4 py-2 border-t border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
                    <button className="text-xs text-axiom-primary-500 font-medium hover:underline">
                      View all notifications
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* User Menu */}
          <div className="relative">
            <button
              onClick={() => {
                setUserMenuOpen(!userMenuOpen);
                setNotificationsOpen(false);
              }}
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg
                         hover:bg-[var(--color-bg-secondary)] transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-axiom-primary-600 flex items-center justify-center">
                <span className="text-xs font-semibold text-white">
                  {initials}
                </span>
              </div>
              <div className="hidden sm:block text-left min-w-0">
                <p className="text-xs font-medium text-[var(--color-text-primary)] truncate">
                  {displayName}
                </p>
                <span
                  className={clsx(
                    "inline-block px-1.5 py-0.5 text-[9px] font-semibold rounded",
                    roleBadgeColors[displayRole] || roleBadgeColors["Article"]
                  )}
                >
                  {displayRole}
                </span>
              </div>
            </button>

            {/* User Dropdown */}
            {userMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-1 w-56 z-50
                                bg-[var(--color-bg-primary)] border border-[var(--color-border)]
                                rounded-lg shadow-panel animate-scale-in overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--color-border)]">
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">
                      {displayName}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">{displayEmail}</p>
                  </div>
                  <div className="py-1">
                    {[
                      { label: "Profile", icon: <User className="w-3.5 h-3.5" />, href: "/admin/profile" },
                      { label: "Settings", icon: <Settings className="w-3.5 h-3.5" />, href: "/admin/settings" },
                      { label: "Audit Log", icon: <Shield className="w-3.5 h-3.5" />, href: "/admin/audit" },
                    ].map((item) => (
                      <Link
                        key={item.label}
                        href={item.href}
                        className="flex items-center gap-2 px-4 py-2 text-xs text-[var(--color-text-secondary)]
                                   hover:bg-[var(--color-bg-secondary)] transition-colors"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        {item.icon}
                        {item.label}
                      </Link>
                    ))}
                  </div>
                  <div className="border-t border-[var(--color-border)] py-1">
                    <button
                      onClick={handleSignOut}
                      className="flex items-center gap-2 w-full px-4 py-2 text-xs
                                 text-axiom-danger-600 hover:bg-axiom-danger-50 dark:hover:bg-axiom-danger-950/20
                                 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

export default Header;
