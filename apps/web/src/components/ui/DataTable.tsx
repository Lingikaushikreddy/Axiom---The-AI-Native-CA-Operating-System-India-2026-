"use client";

import React, { useState, useCallback, useRef, useMemo } from "react";
import {
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Check,
} from "lucide-react";
import clsx from "clsx";
import { useKeyboardShortcut } from "@/hooks/useKeyboardShortcut";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Column<T> {
  key: string;
  header: string;
  /** Render function for the cell value */
  render?: (row: T, rowIndex: number) => React.ReactNode;
  /** Accessor function to get raw value for sorting */
  accessor?: (row: T) => string | number | boolean | null;
  sortable?: boolean;
  align?: "left" | "center" | "right";
  width?: string;
  /** If true, uses monospace font for numeric data */
  numeric?: boolean;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  /** Unique key extractor for each row */
  rowKey: (row: T) => string;
  /** Enable row selection */
  selectable?: boolean;
  /** Callback when selection changes */
  onSelectionChange?: (selectedKeys: Set<string>) => void;
  /** Callback when a row is activated (Enter key or double-click) */
  onRowActivate?: (row: T) => void;
  /** Pagination settings */
  pagination?: {
    page: number;
    pageSize: number;
    totalCount: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
  };
  /** Enable export functionality */
  exportable?: boolean;
  /** Table caption for accessibility */
  caption?: string;
  /** Loading state */
  loading?: boolean;
  /** Empty state message */
  emptyMessage?: string;
  /** Enable keyboard navigation within the table */
  keyboardNav?: boolean;
}

type SortDirection = "asc" | "desc" | null;

interface SortState {
  column: string | null;
  direction: SortDirection;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function exportToCSV<T>(columns: Column<T>[], data: T[], filename: string): void {
  const headers = columns.map((col) => col.header);
  const rows = data.map((row) =>
    columns.map((col) => {
      const value = col.accessor ? col.accessor(row) : (row as Record<string, unknown>)[col.key];
      if (value === null || value === undefined) return "";
      return String(value).includes(",") ? `"${value}"` : String(value);
    })
  );

  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// ─── Component ───────────────────────────────────────────────────────────────

export function DataTable<T>({
  columns,
  data,
  rowKey,
  selectable = false,
  onSelectionChange,
  onRowActivate,
  pagination,
  exportable = false,
  caption,
  loading = false,
  emptyMessage = "No data available",
  keyboardNav = true,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState>({ column: null, direction: null });
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [focusedRow, setFocusedRow] = useState<number>(-1);
  const tableRef = useRef<HTMLTableElement>(null);

  // Sort data
  const sortedData = useMemo(() => {
    if (!sort.column || !sort.direction) return data;

    const col = columns.find((c) => c.key === sort.column);
    if (!col) return data;

    return [...data].sort((a, b) => {
      const accessor = col.accessor || ((row: T) => (row as Record<string, unknown>)[col.key]);
      const aVal = accessor(a);
      const bVal = accessor(b);

      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;

      let comparison = 0;
      if (typeof aVal === "number" && typeof bVal === "number") {
        comparison = aVal - bVal;
      } else {
        comparison = String(aVal).localeCompare(String(bVal));
      }

      return sort.direction === "desc" ? -comparison : comparison;
    });
  }, [data, sort, columns]);

  // Handle sort toggle
  const handleSort = useCallback(
    (columnKey: string) => {
      const col = columns.find((c) => c.key === columnKey);
      if (!col?.sortable) return;

      setSort((prev) => {
        if (prev.column !== columnKey) return { column: columnKey, direction: "asc" };
        if (prev.direction === "asc") return { column: columnKey, direction: "desc" };
        return { column: null, direction: null };
      });
    },
    [columns]
  );

  // Handle row selection
  const toggleRowSelection = useCallback(
    (key: string) => {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        onSelectionChange?.(next);
        return next;
      });
    },
    [onSelectionChange]
  );

  const toggleAllSelection = useCallback(() => {
    setSelectedKeys((prev) => {
      const allKeys = sortedData.map(rowKey);
      const allSelected = allKeys.every((key) => prev.has(key));
      const next = allSelected ? new Set<string>() : new Set(allKeys);
      onSelectionChange?.(next);
      return next;
    });
  }, [sortedData, rowKey, onSelectionChange]);

  // Keyboard navigation
  useKeyboardShortcut(
    { keys: ["ArrowUp"], preventDefault: true },
    () => {
      if (!keyboardNav) return;
      setFocusedRow((prev) => Math.max(0, prev - 1));
    },
    { enabled: keyboardNav && focusedRow >= 0 }
  );

  useKeyboardShortcut(
    { keys: ["ArrowDown"], preventDefault: true },
    () => {
      if (!keyboardNav) return;
      setFocusedRow((prev) => Math.min(sortedData.length - 1, prev + 1));
    },
    { enabled: keyboardNav }
  );

  useKeyboardShortcut(
    { keys: ["Enter"], preventDefault: true },
    () => {
      const row = sortedData[focusedRow];
      if (focusedRow >= 0 && focusedRow < sortedData.length && row) {
        onRowActivate?.(row);
      }
    },
    { enabled: keyboardNav && focusedRow >= 0 }
  );

  useKeyboardShortcut(
    { keys: ["Space"], preventDefault: true },
    () => {
      const row = sortedData[focusedRow];
      if (selectable && focusedRow >= 0 && focusedRow < sortedData.length && row) {
        toggleRowSelection(rowKey(row));
      }
    },
    { enabled: keyboardNav && selectable && focusedRow >= 0 }
  );

  // Pagination
  const totalPages = pagination
    ? Math.ceil(pagination.totalCount / pagination.pageSize)
    : 1;

  // Sort icon helper
  const SortIcon = ({ columnKey }: { columnKey: string }) => {
    if (sort.column !== columnKey) {
      return <ChevronsUpDown className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />;
    }
    return sort.direction === "asc" ? (
      <ChevronUp className="w-3.5 h-3.5 text-axiom-primary-500" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 text-axiom-primary-500" />
    );
  };

  return (
    <div className="w-full">
      {/* Toolbar */}
      {exportable && (
        <div className="flex items-center justify-end gap-2 mb-3">
          <button
            onClick={() => exportToCSV(columns, sortedData, `export-${Date.now()}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium
                       text-[var(--color-text-secondary)] bg-[var(--color-bg-secondary)]
                       border border-[var(--color-border)] rounded-md
                       hover:bg-[var(--color-bg-tertiary)] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
        <table
          ref={tableRef}
          className="w-full text-sm"
          role="grid"
          aria-label={caption}
          onFocus={() => {
            if (focusedRow === -1 && sortedData.length > 0) {
              setFocusedRow(0);
            }
          }}
          tabIndex={keyboardNav ? 0 : undefined}
        >
          {caption && <caption className="sr-only">{caption}</caption>}

          <thead>
            <tr className="bg-[var(--color-bg-secondary)] border-b border-[var(--color-border)]">
              {selectable && (
                <th className="w-10 px-3 py-2.5">
                  <button
                    onClick={toggleAllSelection}
                    className={clsx(
                      "w-4 h-4 rounded border flex items-center justify-center transition-colors",
                      selectedKeys.size === sortedData.length && sortedData.length > 0
                        ? "bg-axiom-primary-600 border-axiom-primary-600 text-white"
                        : "border-[var(--color-border)] hover:border-axiom-primary-400"
                    )}
                    aria-label="Select all rows"
                  >
                    {selectedKeys.size === sortedData.length && sortedData.length > 0 && (
                      <Check className="w-3 h-3" />
                    )}
                  </button>
                </th>
              )}
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={clsx(
                    "px-3 py-2.5 text-xs font-semibold uppercase tracking-wider",
                    "text-[var(--color-text-muted)]",
                    col.align === "right" && "text-right",
                    col.align === "center" && "text-center",
                    col.sortable && "cursor-pointer select-none hover:text-[var(--color-text-primary)]"
                  )}
                  style={col.width ? { width: col.width } : undefined}
                  onClick={() => col.sortable && handleSort(col.key)}
                  aria-sort={
                    sort.column === col.key
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  <span className="inline-flex items-center gap-1">
                    {col.header}
                    {col.sortable && <SortIcon columnKey={col.key} />}
                  </span>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="px-3 py-12 text-center text-[var(--color-text-muted)]"
                >
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 border-2 border-axiom-primary-500 border-t-transparent rounded-full animate-spin" />
                    Loading data...
                  </div>
                </td>
              </tr>
            ) : sortedData.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="px-3 py-12 text-center text-[var(--color-text-muted)]"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              sortedData.map((row, index) => {
                const key = rowKey(row);
                const isSelected = selectedKeys.has(key);
                const isFocused = focusedRow === index;

                return (
                  <tr
                    key={key}
                    className={clsx(
                      "border-b border-[var(--color-border)] transition-colors",
                      isSelected && "bg-axiom-primary-50 dark:bg-axiom-primary-950/30",
                      isFocused && "keyboard-nav-active bg-axiom-primary-50/50 dark:bg-axiom-primary-950/20",
                      !isSelected && !isFocused && "hover:bg-[var(--color-bg-secondary)]"
                    )}
                    onClick={() => {
                      setFocusedRow(index);
                      if (selectable) toggleRowSelection(key);
                    }}
                    onDoubleClick={() => onRowActivate?.(row)}
                    role="row"
                    aria-selected={isSelected}
                    data-focused={isFocused}
                  >
                    {selectable && (
                      <td className="w-10 px-3 py-2">
                        <div
                          className={clsx(
                            "w-4 h-4 rounded border flex items-center justify-center transition-colors",
                            isSelected
                              ? "bg-axiom-primary-600 border-axiom-primary-600 text-white"
                              : "border-[var(--color-border)]"
                          )}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                      </td>
                    )}
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={clsx(
                          "px-3 py-2",
                          col.align === "right" && "text-right",
                          col.align === "center" && "text-center",
                          col.numeric && "font-mono tabular-nums"
                        )}
                      >
                        {col.render
                          ? col.render(row, index)
                          : String(
                              (row as Record<string, unknown>)[col.key] ?? ""
                            )}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {pagination && (
        <div className="flex items-center justify-between mt-3 text-xs text-[var(--color-text-secondary)]">
          <div className="flex items-center gap-2">
            <span>
              Showing {Math.min((pagination.page - 1) * pagination.pageSize + 1, pagination.totalCount)}
              {" - "}
              {Math.min(pagination.page * pagination.pageSize, pagination.totalCount)}
              {" of "}
              {pagination.totalCount.toLocaleString("en-IN")}
            </span>
            <select
              value={pagination.pageSize}
              onChange={(e) => pagination.onPageSizeChange(Number(e.target.value))}
              className="px-2 py-1 bg-[var(--color-bg-secondary)] border border-[var(--color-border)]
                         rounded text-xs focus:outline-none focus:ring-1 focus:ring-axiom-primary-500"
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size} / page
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => pagination.onPageChange(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className="p-1 rounded hover:bg-[var(--color-bg-secondary)] disabled:opacity-30
                         disabled:cursor-not-allowed transition-colors"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="px-2 font-medium">
              {pagination.page} / {totalPages}
            </span>

            <button
              onClick={() => pagination.onPageChange(pagination.page + 1)}
              disabled={pagination.page >= totalPages}
              className="p-1 rounded hover:bg-[var(--color-bg-secondary)] disabled:opacity-30
                         disabled:cursor-not-allowed transition-colors"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default DataTable;
