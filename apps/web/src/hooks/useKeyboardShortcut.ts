"use client";

import { useEffect, useCallback, useRef } from "react";
import { matchesShortcut, type KeyboardShortcut } from "@/lib/shortcuts";

/**
 * Options for the useKeyboardShortcut hook.
 */
interface UseKeyboardShortcutOptions {
  /** Whether the shortcut is currently enabled (default: true) */
  enabled?: boolean;
  /**
   * If true, the shortcut will not fire when focus is inside
   * an input, textarea, or contentEditable element.
   */
  ignoreInputs?: boolean;
  /** Specific element to scope the listener to (default: document) */
  targetRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Custom hook for registering keyboard shortcuts.
 *
 * Supports Tally-style keyboard combos and integrates with
 * the Axiom shortcut registry.
 *
 * @example
 * ```tsx
 * useKeyboardShortcut(
 *   { id: "save", keys: ["Ctrl+S"], ... },
 *   () => handleSave(),
 *   { ignoreInputs: false }
 * );
 * ```
 */
export function useKeyboardShortcut(
  shortcut: KeyboardShortcut | Pick<KeyboardShortcut, "keys" | "preventDefault">,
  callback: (event: KeyboardEvent) => void,
  options: UseKeyboardShortcutOptions = {}
): void {
  const { enabled = true, ignoreInputs = true, targetRef } = options;
  const callbackRef = useRef(callback);

  // Keep the callback ref stable to avoid re-subscribing on every render
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled) return;

      // Skip if user is typing in an input field
      if (ignoreInputs) {
        const target = event.target as HTMLElement;
        const tagName = target.tagName.toLowerCase();
        const isEditable = target.isContentEditable;

        if (tagName === "input" || tagName === "textarea" || isEditable) {
          return;
        }
      }

      if (matchesShortcut(event, shortcut.keys)) {
        if (shortcut.preventDefault) {
          event.preventDefault();
          event.stopPropagation();
        }
        callbackRef.current(event);
      }
    },
    [enabled, ignoreInputs, shortcut.keys, shortcut.preventDefault]
  );

  useEffect(() => {
    const target = targetRef?.current || document;
    target.addEventListener("keydown", handleKeyDown as EventListener);

    return () => {
      target.removeEventListener("keydown", handleKeyDown as EventListener);
    };
  }, [handleKeyDown, targetRef]);
}

/**
 * Hook to register multiple shortcuts at once.
 *
 * @example
 * ```tsx
 * useKeyboardShortcuts([
 *   { shortcut: GLOBAL_SHORTCUTS[0], handler: () => openPalette() },
 *   { shortcut: GLOBAL_SHORTCUTS[1], handler: () => showHelp() },
 * ]);
 * ```
 */
export function useKeyboardShortcuts(
  shortcuts: Array<{
    shortcut: KeyboardShortcut | Pick<KeyboardShortcut, "keys" | "preventDefault">;
    handler: (event: KeyboardEvent) => void;
    options?: UseKeyboardShortcutOptions;
  }>
): void {
  const handlersRef = useRef(shortcuts.map((s) => s.handler));

  useEffect(() => {
    handlersRef.current = shortcuts.map((s) => s.handler);
  }, [shortcuts]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      for (let i = 0; i < shortcuts.length; i++) {
        const entry = shortcuts[i];
        if (!entry) continue;
        const { shortcut, options = {} } = entry;
        const { enabled = true, ignoreInputs = true } = options;

        if (!enabled) continue;

        if (ignoreInputs) {
          const target = event.target as HTMLElement;
          const tagName = target.tagName.toLowerCase();
          if (
            tagName === "input" ||
            tagName === "textarea" ||
            target.isContentEditable
          ) {
            continue;
          }
        }

        if (matchesShortcut(event, shortcut.keys)) {
          if (shortcut.preventDefault) {
            event.preventDefault();
            event.stopPropagation();
          }
          handlersRef.current[i]?.(event);
          return; // Only fire the first matching shortcut
        }
      }
    };

    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [shortcuts]);
}

export default useKeyboardShortcut;
