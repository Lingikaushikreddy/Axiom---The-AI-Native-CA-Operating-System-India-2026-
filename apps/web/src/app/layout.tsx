"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { KeyboardProvider } from "@/components/keyboard/KeyboardProvider";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { useAuth } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n";
import clsx from "clsx";
import "@/styles/globals.css";

// ─── Toast Notification System ───────────────────────────────────────────────

interface Toast {
  id: string;
  message: string;
  type: "success" | "error" | "info" | "warning";
  duration?: number;
}

interface ToastContextValue {
  addToast: (toast: Omit<Toast, "id">) => void;
  removeToast: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextValue>({
  addToast: () => {},
  removeToast: () => {},
});

export function useToast() {
  return React.useContext(ToastContext);
}

function ToastContainer({ toasts, onRemove }: { toasts: Toast[]; onRemove: (id: string) => void }) {
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={clsx(
            "animate-slide-in-right px-4 py-3 rounded-lg shadow-panel border",
            "flex items-start gap-2 text-sm",
            toast.type === "success" &&
              "bg-axiom-success-50 border-axiom-success-200 text-axiom-success-800 dark:bg-axiom-success-950/50 dark:border-axiom-success-800 dark:text-axiom-success-200",
            toast.type === "error" &&
              "bg-axiom-danger-50 border-axiom-danger-200 text-axiom-danger-800 dark:bg-axiom-danger-950/50 dark:border-axiom-danger-800 dark:text-axiom-danger-200",
            toast.type === "info" &&
              "bg-axiom-primary-50 border-axiom-primary-200 text-axiom-primary-800 dark:bg-axiom-primary-950/50 dark:border-axiom-primary-800 dark:text-axiom-primary-200",
            toast.type === "warning" &&
              "bg-axiom-accent-50 border-axiom-accent-200 text-axiom-accent-800 dark:bg-axiom-accent-950/50 dark:border-axiom-accent-800 dark:text-axiom-accent-200"
          )}
        >
          <p className="flex-1">{toast.message}</p>
          <button
            onClick={() => onRemove(toast.id)}
            className="text-current opacity-50 hover:opacity-100 shrink-0 text-lg leading-none"
          >
            &times;
          </button>
        </div>
      ))}
    </div>
  );
}

// ─── Root Layout ─────────────────────────────────────────────────────────────

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [mounted, setMounted] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isLoginPage = pathname === "/login";

  // Hydration guard
  useEffect(() => {
    setMounted(true);
  }, []);

  // ─── Auth guard: hydrate store, then redirect if unauthenticated ──────────
  useEffect(() => {
    // Hydrate auth state from localStorage on mount
    useAuth.getState().hydrate();

    const token = localStorage.getItem("axiom_access_token");

    if (!isLoginPage && !token) {
      // Not on login page and no token => redirect to login
      router.push("/login");
    } else {
      setAuthChecked(true);
    }
  }, [isLoginPage, router]);

  // Load theme from localStorage
  useEffect(() => {
    const stored = localStorage.getItem("axiom-theme");
    if (stored === "dark" || stored === "light") {
      setTheme(stored);
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      setTheme("dark");
    }

    const storedCollapsed = localStorage.getItem("axiom-sidebar-collapsed");
    if (storedCollapsed === "true") {
      setSidebarCollapsed(true);
    }
  }, []);

  // Persist theme
  useEffect(() => {
    if (mounted) {
      document.documentElement.classList.toggle("dark", theme === "dark");
      localStorage.setItem("axiom-theme", theme);
    }
  }, [theme, mounted]);

  // Persist sidebar state
  useEffect(() => {
    if (mounted) {
      localStorage.setItem("axiom-sidebar-collapsed", String(sidebarCollapsed));
    }
  }, [sidebarCollapsed, mounted]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const addToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newToast: Toast = { ...toast, id };
    setToasts((prev) => [...prev, newToast]);

    // Auto-remove after duration
    const duration = toast.duration ?? 5000;
    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // ─── While auth is being checked (and we are not on the login page),
  //     render a minimal shell to avoid flash of content ─────────────────────
  if (!authChecked && !isLoginPage) {
    return (
      <html lang="en" suppressHydrationWarning>
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Axiom - AI-Native CA Operating System</title>
        </head>
        <body className="invisible" />
      </html>
    );
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Axiom - AI-Native CA Operating System</title>
        <meta
          name="description"
          content="Axiom is the AI-native operating system for Chartered Accountants in India. Compliance, advisory, and automation powered by AI."
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body className={clsx(!mounted && "invisible")}>
        <ToastContext.Provider value={{ addToast, removeToast }}>
          <I18nProvider>
          <KeyboardProvider>
            <div className="flex min-h-screen">
              {/* Sidebar — hidden on login page */}
              {!isLoginPage && (
                <Sidebar
                  collapsed={sidebarCollapsed}
                  onCollapsedChange={setSidebarCollapsed}
                  mobileOpen={mobileMenuOpen}
                  onMobileClose={() => setMobileMenuOpen(false)}
                />
              )}

              {/* Main Content Area */}
              <div
                className={clsx(
                  "flex-1 flex flex-col min-h-screen content-shift",
                  isLoginPage
                    ? "ml-0"
                    : sidebarCollapsed
                      ? "ml-[var(--sidebar-collapsed-width)]"
                      : "ml-[var(--sidebar-width)]"
                )}
              >
                {!isLoginPage && (
                  <Header theme={theme} onThemeToggle={toggleTheme} onMobileMenuToggle={() => setMobileMenuOpen(!mobileMenuOpen)} />
                )}

                <main className="flex-1 p-5">
                  {children}
                </main>

                {/* Footer — hidden on login page */}
                {!isLoginPage && (
                  <footer className="px-5 py-3 border-t border-[var(--color-border)] text-[10px] text-[var(--color-text-muted)]">
                    <div className="flex items-center justify-between">
                      <span>Axiom v0.1.0 -- AI-Native CA Operating System</span>
                      <span>
                        Press <kbd className="kbd">Ctrl+K</kbd> for command palette
                        {" | "}
                        <kbd className="kbd">?</kbd> for shortcuts
                      </span>
                    </div>
                  </footer>
                )}
              </div>
            </div>

            {/* Toast Notifications */}
            <ToastContainer toasts={toasts} onRemove={removeToast} />
          </KeyboardProvider>
          </I18nProvider>
        </ToastContext.Provider>
      </body>
    </html>
  );
}
