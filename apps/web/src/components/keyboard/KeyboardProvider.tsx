"use client";

import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcut";
import {
  GLOBAL_SHORTCUTS,
  NAVIGATION_SHORTCUTS,
  ACTION_SHORTCUTS,
  ALL_SHORTCUTS,
  groupShortcutsByCategory,
  formatShortcutDisplay,
  type ShortcutScope,
  type KeyboardShortcut,
} from "@/lib/shortcuts";
import { CommandPalette } from "./CommandPalette";
import { X, Keyboard } from "lucide-react";
import clsx from "clsx";

// ─── Context ─────────────────────────────────────────────────────────────────

interface KeyboardContextValue {
  /** Current active scope for context-aware shortcuts */
  scope: ShortcutScope;
  setScope: (scope: ShortcutScope) => void;
  /** Open the command palette programmatically */
  openCommandPalette: () => void;
  /** Show the keyboard shortcuts overlay */
  showShortcutsHelp: () => void;
  /** Register a page-level shortcut callback */
  registerAction: (shortcutId: string, handler: () => void) => () => void;
}

const KeyboardContext = createContext<KeyboardContextValue>({
  scope: "global",
  setScope: () => {},
  openCommandPalette: () => {},
  showShortcutsHelp: () => {},
  registerAction: () => () => {},
});

export function useKeyboardContext() {
  return useContext(KeyboardContext);
}

// ─── Provider ────────────────────────────────────────────────────────────────

interface KeyboardProviderProps {
  children: React.ReactNode;
}

export function KeyboardProvider({ children }: KeyboardProviderProps) {
  const router = useRouter();
  const [scope, setScope] = useState<ShortcutScope>("global");
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOverlayOpen, setShortcutsOverlayOpen] = useState(false);
  const [actionHandlers] = useState<Map<string, () => void>>(new Map());

  const openCommandPalette = useCallback(() => setCommandPaletteOpen(true), []);
  const showShortcutsHelp = useCallback(() => setShortcutsOverlayOpen(true), []);

  const registerAction = useCallback(
    (shortcutId: string, handler: () => void) => {
      actionHandlers.set(shortcutId, handler);
      return () => {
        actionHandlers.delete(shortcutId);
      };
    },
    [actionHandlers]
  );

  // Dispatch to registered action handlers
  const dispatchAction = useCallback(
    (shortcutId: string) => {
      const handler = actionHandlers.get(shortcutId);
      if (handler) handler();
    },
    [actionHandlers]
  );

  // Register all global + navigation shortcuts
  useKeyboardShortcuts([
    // Command palette
    {
      shortcut: GLOBAL_SHORTCUTS.find((s) => s.id === "command-palette")!,
      handler: () => setCommandPaletteOpen((prev) => !prev),
    },
    // Help overlay
    {
      shortcut: GLOBAL_SHORTCUTS.find((s) => s.id === "help")!,
      handler: () => setShortcutsOverlayOpen((prev) => !prev),
    },
    // Toggle sidebar (dispatched to layout)
    {
      shortcut: GLOBAL_SHORTCUTS.find((s) => s.id === "toggle-sidebar")!,
      handler: () => dispatchAction("toggle-sidebar"),
    },
    // Toggle theme
    {
      shortcut: GLOBAL_SHORTCUTS.find((s) => s.id === "toggle-theme")!,
      handler: () => dispatchAction("toggle-theme"),
    },
    // Escape to close overlays
    {
      shortcut: GLOBAL_SHORTCUTS.find((s) => s.id === "escape")!,
      handler: () => {
        if (commandPaletteOpen) setCommandPaletteOpen(false);
        else if (shortcutsOverlayOpen) setShortcutsOverlayOpen(false);
      },
    },
    // Navigation: Dashboard
    {
      shortcut: GLOBAL_SHORTCUTS.find((s) => s.id === "go-home")!,
      handler: () => router.push("/"),
    },
    // Navigation: Tax
    {
      shortcut: NAVIGATION_SHORTCUTS.find((s) => s.id === "nav-tax")!,
      handler: () => router.push("/compliance/tax"),
    },
    // Navigation: GST
    {
      shortcut: NAVIGATION_SHORTCUTS.find((s) => s.id === "nav-gst")!,
      handler: () => router.push("/compliance/gst"),
    },
    // Navigation: BRSR
    {
      shortcut: NAVIGATION_SHORTCUTS.find((s) => s.id === "nav-brsr")!,
      handler: () => router.push("/compliance/brsr"),
    },
    // Navigation: vCFO
    {
      shortcut: NAVIGATION_SHORTCUTS.find((s) => s.id === "nav-vcfo")!,
      handler: () => router.push("/dashboard/vcfo"),
    },
    // Submit action
    {
      shortcut: ACTION_SHORTCUTS.find((s) => s.id === "submit")!,
      handler: () => dispatchAction("submit"),
    },
    // Export action
    {
      shortcut: ACTION_SHORTCUTS.find((s) => s.id === "export")!,
      handler: () => dispatchAction("export"),
    },
  ]);

  const contextValue = useMemo<KeyboardContextValue>(
    () => ({
      scope,
      setScope,
      openCommandPalette,
      showShortcutsHelp,
      registerAction,
    }),
    [scope, openCommandPalette, showShortcutsHelp, registerAction]
  );

  return (
    <KeyboardContext.Provider value={contextValue}>
      {children}

      {/* Command Palette */}
      <CommandPalette open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen} />

      {/* Shortcuts Help Overlay */}
      {shortcutsOverlayOpen && (
        <ShortcutsOverlay onClose={() => setShortcutsOverlayOpen(false)} />
      )}
    </KeyboardContext.Provider>
  );
}

// ─── Shortcuts Overlay ───────────────────────────────────────────────────────

function ShortcutsOverlay({ onClose }: { onClose: () => void }) {
  const grouped = groupShortcutsByCategory(ALL_SHORTCUTS);

  const categoryLabels: Record<string, string> = {
    global: "Global",
    navigation: "Navigation",
    compliance: "Compliance",
    "data-entry": "Data Entry & Tables",
    reporting: "Reporting",
    actions: "Quick Actions",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className="relative w-full max-w-2xl max-h-[80vh] bg-[var(--color-bg-primary)]
                    border border-[var(--color-border)] rounded-xl shadow-panel
                    animate-scale-in overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)]">
          <div className="flex items-center gap-2">
            <Keyboard className="w-5 h-5 text-axiom-primary-500" />
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--color-bg-secondary)] transition-colors"
          >
            <X className="w-4 h-4 text-[var(--color-text-muted)]" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[60vh] custom-scrollbar">
          <div className="grid grid-cols-2 gap-6">
            {Object.entries(grouped).map(([category, shortcuts]) => {
              if (shortcuts.length === 0) return null;

              return (
                <div key={category}>
                  <h3 className="text-[10px] uppercase tracking-wider font-bold text-[var(--color-text-muted)] mb-3">
                    {categoryLabels[category] || category}
                  </h3>
                  <div className="space-y-2">
                    {shortcuts.map((shortcut: KeyboardShortcut) => (
                      <div
                        key={shortcut.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-sm text-[var(--color-text-secondary)] truncate">
                          {shortcut.label}
                        </span>
                        <span className="shrink-0">
                          {shortcut.keys.map((key, i) => (
                            <React.Fragment key={key}>
                              {i > 0 && (
                                <span className="text-[10px] text-[var(--color-text-muted)] mx-1">
                                  or
                                </span>
                              )}
                              <kbd className={clsx("kbd")}>
                                {formatShortcutDisplay([key])}
                              </kbd>
                            </React.Fragment>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[var(--color-border)] bg-[var(--color-bg-secondary)]
                        text-xs text-[var(--color-text-muted)]">
          Inspired by Tally keyboard navigation. Press <kbd className="kbd">?</kbd> anytime to see this overlay.
        </div>
      </div>
    </div>
  );
}

export default KeyboardProvider;
