/**
 * Axiom Keyboard Shortcut Registry
 * Tally-inspired keyboard shortcuts for accountant-native UX.
 * Each shortcut is scoped to a category and page context.
 */

export type ShortcutCategory =
  | "global"
  | "navigation"
  | "compliance"
  | "data-entry"
  | "reporting"
  | "actions";

export type ShortcutScope =
  | "global"
  | "dashboard"
  | "tax"
  | "gst"
  | "brsr"
  | "vcfo"
  | "table"
  | "form";

export interface KeyboardShortcut {
  id: string;
  keys: string[];
  label: string;
  description: string;
  category: ShortcutCategory;
  scope: ShortcutScope;
  /** Whether the shortcut should prevent the browser default action */
  preventDefault: boolean;
}

/**
 * Normalize a KeyboardEvent into a consistent key combo string.
 * Example: Ctrl+Shift+K
 */
export function normalizeKeyCombo(event: KeyboardEvent): string {
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");

  const key = event.key;
  const normalizedKey =
    key === " "
      ? "Space"
      : key.length === 1
        ? key.toUpperCase()
        : key;

  if (!["Control", "Alt", "Shift", "Meta"].includes(key)) {
    parts.push(normalizedKey);
  }

  return parts.join("+");
}

/**
 * Check if a key combo matches a shortcut definition.
 */
export function matchesShortcut(
  event: KeyboardEvent,
  shortcutKeys: string[]
): boolean {
  const combo = normalizeKeyCombo(event);
  return shortcutKeys.some((k) => k === combo);
}

/**
 * Format shortcut keys for display (Mac-friendly).
 */
export function formatShortcutDisplay(keys: string[]): string {
  const isMac =
    typeof navigator !== "undefined" &&
    navigator.platform.toUpperCase().includes("MAC");

  return keys
    .map((key) => {
      if (isMac) {
        return key
          .replace("Ctrl", "\u2318")
          .replace("Alt", "\u2325")
          .replace("Shift", "\u21E7")
          .replace("Enter", "\u21A9")
          .replace("Escape", "esc");
      }
      return key;
    })
    .join(" / ");
}

/**
 * Detect conflicting shortcuts in a set.
 */
export function detectConflicts(
  shortcuts: KeyboardShortcut[]
): Array<{ a: KeyboardShortcut; b: KeyboardShortcut; conflictingKey: string }> {
  const conflicts: Array<{
    a: KeyboardShortcut;
    b: KeyboardShortcut;
    conflictingKey: string;
  }> = [];

  for (let i = 0; i < shortcuts.length; i++) {
    for (let j = i + 1; j < shortcuts.length; j++) {
      const a = shortcuts[i];
      const b = shortcuts[j];
      if (!a || !b) continue;

      // Only check conflicts within overlapping scopes
      if (a.scope !== "global" && b.scope !== "global" && a.scope !== b.scope) {
        continue;
      }

      for (const keyA of a.keys) {
        for (const keyB of b.keys) {
          if (keyA === keyB) {
            conflicts.push({ a, b, conflictingKey: keyA });
          }
        }
      }
    }
  }

  return conflicts;
}

// ─── Global Shortcuts (Tally-style) ──────────────────────────────────────────

export const GLOBAL_SHORTCUTS: KeyboardShortcut[] = [
  {
    id: "command-palette",
    keys: ["Ctrl+K"],
    label: "Command Palette",
    description: "Open the command palette to search and execute actions",
    category: "global",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "help",
    keys: ["Alt+F1", "Shift+?"],
    label: "Help / Shortcuts",
    description: "Show keyboard shortcuts overlay",
    category: "global",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "quick-search",
    keys: ["Ctrl+/"],
    label: "Quick Search",
    description: "Focus the global search bar",
    category: "global",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "toggle-sidebar",
    keys: ["Ctrl+B"],
    label: "Toggle Sidebar",
    description: "Collapse or expand the navigation sidebar",
    category: "global",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "toggle-theme",
    keys: ["Ctrl+Shift+T"],
    label: "Toggle Theme",
    description: "Switch between dark and light mode",
    category: "global",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "notifications",
    keys: ["Ctrl+Shift+N"],
    label: "Notifications",
    description: "Open notification panel",
    category: "global",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "go-home",
    keys: ["Alt+H"],
    label: "Go to Dashboard",
    description: "Navigate to the main dashboard",
    category: "navigation",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "escape",
    keys: ["Escape"],
    label: "Close / Cancel",
    description: "Close current dialog, panel, or cancel the current operation",
    category: "global",
    scope: "global",
    preventDefault: false,
  },
];

// ─── Navigation Shortcuts ────────────────────────────────────────────────────

export const NAVIGATION_SHORTCUTS: KeyboardShortcut[] = [
  {
    id: "nav-tax",
    keys: ["Alt+T"],
    label: "Tax Module",
    description: "Navigate to IT Act 2025 Tax Module",
    category: "navigation",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "nav-gst",
    keys: ["Alt+G"],
    label: "GST Module",
    description: "Navigate to GST Reconciliation",
    category: "navigation",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "nav-brsr",
    keys: ["Alt+E"],
    label: "BRSR / ESG",
    description: "Navigate to BRSR Core ESG Module",
    category: "navigation",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "nav-vcfo",
    keys: ["Alt+V"],
    label: "vCFO Dashboard",
    description: "Navigate to virtual CFO analytics",
    category: "navigation",
    scope: "global",
    preventDefault: true,
  },
];

// ─── Data Entry & Actions ────────────────────────────────────────────────────

export const ACTION_SHORTCUTS: KeyboardShortcut[] = [
  {
    id: "submit",
    keys: ["Ctrl+Enter"],
    label: "Submit / Save",
    description: "Submit the current form or save the current record",
    category: "actions",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "new-entry",
    keys: ["Ctrl+N"],
    label: "New Entry",
    description: "Create a new record in the current context",
    category: "actions",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "export",
    keys: ["Ctrl+E"],
    label: "Export",
    description: "Export current view data (CSV/Excel)",
    category: "actions",
    scope: "global",
    preventDefault: true,
  },
  {
    id: "refresh",
    keys: ["Ctrl+R"],
    label: "Refresh Data",
    description: "Refresh data in the current view",
    category: "actions",
    scope: "global",
    preventDefault: false,
  },
];

// ─── Table Navigation ────────────────────────────────────────────────────────

export const TABLE_SHORTCUTS: KeyboardShortcut[] = [
  {
    id: "table-up",
    keys: ["ArrowUp"],
    label: "Previous Row",
    description: "Move to the previous row in the table",
    category: "data-entry",
    scope: "table",
    preventDefault: true,
  },
  {
    id: "table-down",
    keys: ["ArrowDown"],
    label: "Next Row",
    description: "Move to the next row in the table",
    category: "data-entry",
    scope: "table",
    preventDefault: true,
  },
  {
    id: "table-select",
    keys: ["Space"],
    label: "Select Row",
    description: "Toggle row selection",
    category: "data-entry",
    scope: "table",
    preventDefault: true,
  },
  {
    id: "table-select-all",
    keys: ["Ctrl+A"],
    label: "Select All",
    description: "Select or deselect all rows",
    category: "data-entry",
    scope: "table",
    preventDefault: true,
  },
  {
    id: "table-open",
    keys: ["Enter"],
    label: "Open Row",
    description: "Open the details for the focused row",
    category: "data-entry",
    scope: "table",
    preventDefault: true,
  },
];

// ─── Compliance Module Shortcuts ─────────────────────────────────────────────

export const COMPLIANCE_SHORTCUTS: KeyboardShortcut[] = [
  {
    id: "approve-filing",
    keys: ["Ctrl+Shift+A"],
    label: "Approve Filing",
    description: "Approve the current filing for submission",
    category: "compliance",
    scope: "tax",
    preventDefault: true,
  },
  {
    id: "reconcile",
    keys: ["Ctrl+Shift+R"],
    label: "Run Reconciliation",
    description: "Start GST reconciliation for the selected period",
    category: "compliance",
    scope: "gst",
    preventDefault: true,
  },
  {
    id: "flag-review",
    keys: ["Ctrl+Shift+F"],
    label: "Flag for Review",
    description: "Flag the current item for human-in-the-loop review",
    category: "compliance",
    scope: "tax",
    preventDefault: true,
  },
];

/**
 * All shortcuts combined, for the help overlay and conflict detection.
 */
export const ALL_SHORTCUTS: KeyboardShortcut[] = [
  ...GLOBAL_SHORTCUTS,
  ...NAVIGATION_SHORTCUTS,
  ...ACTION_SHORTCUTS,
  ...TABLE_SHORTCUTS,
  ...COMPLIANCE_SHORTCUTS,
];

/**
 * Get shortcuts applicable to a given scope (includes global shortcuts).
 */
export function getShortcutsForScope(scope: ShortcutScope): KeyboardShortcut[] {
  return ALL_SHORTCUTS.filter((s) => s.scope === "global" || s.scope === scope);
}

/**
 * Group shortcuts by category for display.
 */
export function groupShortcutsByCategory(
  shortcuts: KeyboardShortcut[]
): Record<ShortcutCategory, KeyboardShortcut[]> {
  const groups: Record<ShortcutCategory, KeyboardShortcut[]> = {
    global: [],
    navigation: [],
    compliance: [],
    "data-entry": [],
    reporting: [],
    actions: [],
  };

  for (const shortcut of shortcuts) {
    groups[shortcut.category].push(shortcut);
  }

  return groups;
}
