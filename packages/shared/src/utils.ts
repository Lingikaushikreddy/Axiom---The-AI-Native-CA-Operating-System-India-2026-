/**
 * @module @axiom/shared/utils
 * Shared utility functions for the Axiom platform.
 * Covers currency formatting (INR), date formatting, percentage calculations,
 * and other common helpers used across packages.
 */

// ---------------------------------------------------------------------------
// Currency Formatting (INR / Indian Numbering System)
// ---------------------------------------------------------------------------

/**
 * Format a number as Indian Rupees using the Indian numbering system.
 * The Indian system groups digits as: X,XX,XX,XXX (lakhs, crores).
 *
 * @param amount - The amount in INR (paisa precision supported)
 * @param options - Formatting options
 * @returns Formatted currency string (e.g., "12,34,567.89")
 *
 * @example
 * ```ts
 * formatINR(1234567.89) // "₹12,34,567.89"
 * formatINR(1234567.89, { symbol: false }) // "12,34,567.89"
 * formatINR(1500000, { words: true }) // "₹15 Lakhs"
 * ```
 */
export function formatINR(
  amount: number,
  options?: {
    /** Whether to include the ₹ symbol. Default: true */
    symbol?: boolean;
    /** Number of decimal places. Default: 2 */
    decimals?: number;
    /** Whether to express in words (Lakhs/Crores). Default: false */
    words?: boolean;
    /** Whether to show sign for negative amounts. Default: true */
    showSign?: boolean;
  },
): string {
  const { symbol = true, decimals = 2, words = false, showSign = true } = options ?? {};
  const prefix = symbol ? '₹' : '';
  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);

  if (words) {
    return `${isNegative && showSign ? '-' : ''}${prefix}${formatINRWords(absAmount)}`;
  }

  const fixed = absAmount.toFixed(decimals);
  const [integerPart, decimalPart] = fixed.split('.');

  const formatted = applyIndianGrouping(integerPart!);
  const sign = isNegative && showSign ? '-' : '';
  const decimalSuffix = decimals > 0 && decimalPart ? `.${decimalPart}` : '';

  return `${sign}${prefix}${formatted}${decimalSuffix}`;
}

/**
 * Apply the Indian numbering system grouping to an integer string.
 * Groups: rightmost 3 digits, then every 2 digits.
 */
function applyIndianGrouping(intStr: string): string {
  if (intStr.length <= 3) return intStr;

  const lastThree = intStr.substring(intStr.length - 3);
  const remaining = intStr.substring(0, intStr.length - 3);

  // Group remaining digits in pairs from right to left
  const pairs: string[] = [];
  for (let i = remaining.length; i > 0; i -= 2) {
    const start = Math.max(0, i - 2);
    pairs.unshift(remaining.substring(start, i));
  }

  return `${pairs.join(',')},${lastThree}`;
}

/**
 * Express an INR amount in Indian word notation (Lakhs, Crores).
 */
function formatINRWords(amount: number): string {
  if (amount >= 1_00_00_000) {
    const crores = amount / 1_00_00_000;
    const formatted = crores % 1 === 0 ? crores.toFixed(0) : crores.toFixed(2);
    return `${formatted} Crores`;
  }
  if (amount >= 1_00_000) {
    const lakhs = amount / 1_00_000;
    const formatted = lakhs % 1 === 0 ? lakhs.toFixed(0) : lakhs.toFixed(2);
    return `${formatted} Lakhs`;
  }
  if (amount >= 1_000) {
    const thousands = amount / 1_000;
    const formatted = thousands % 1 === 0 ? thousands.toFixed(0) : thousands.toFixed(2);
    return `${formatted} Thousand`;
  }
  return amount.toFixed(2);
}

// ---------------------------------------------------------------------------
// Date Formatting Utilities
// ---------------------------------------------------------------------------

/**
 * Format a Date to the Indian standard display format (DD/MM/YYYY).
 * @param date - The date to format
 */
export function formatDateIndian(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Format a Date to ISO 8601 date string (YYYY-MM-DD).
 * @param date - The date to format
 */
export function formatDateISO(date: Date): string {
  return date.toISOString().split('T')[0]!;
}

/**
 * Get the Financial Year string for a given date.
 * Financial Year in India: April 1 to March 31.
 *
 * @param date - The date to determine FY for
 * @returns Financial Year string (e.g., "2025-26")
 *
 * @example
 * ```ts
 * getFinancialYear(new Date('2025-06-15')) // "2025-26"
 * getFinancialYear(new Date('2026-01-15')) // "2025-26"
 * ```
 */
export function getFinancialYear(date: Date): string {
  const month = date.getMonth(); // 0-indexed
  const year = date.getFullYear();

  // April (3) to March (2): if month >= April, FY starts this year
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;

  return `${startYear}-${String(endYear).slice(2)}`;
}

/**
 * Get the Assessment Year for a given Financial Year start year.
 * AY = FY + 1.
 *
 * @param fyStartYear - The starting year of the Financial Year
 * @returns Assessment Year string (e.g., "2026-27")
 */
export function getAssessmentYear(fyStartYear: number): string {
  const ayStart = fyStartYear + 1;
  const ayEnd = ayStart + 1;
  return `${ayStart}-${String(ayEnd).slice(2)}`;
}

/**
 * Parse a Financial Year string back to start and end dates.
 * @param fy - Financial Year string (e.g., "2025-26")
 * @returns Start date (April 1) and end date (March 31)
 */
export function parseFinancialYear(fy: string): {
  startDate: Date;
  endDate: Date;
  startYear: number;
  endYear: number;
} {
  const match = fy.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid Financial Year format: "${fy}". Expected format: "2025-26"`);
  }

  const startYear = parseInt(match[1]!, 10);
  const endYearShort = parseInt(match[2]!, 10);
  const endYear = Math.floor(startYear / 100) * 100 + endYearShort;

  if (endYear !== startYear + 1) {
    throw new Error(`Invalid Financial Year: end year must be start year + 1`);
  }

  return {
    startDate: new Date(startYear, 3, 1), // April 1
    endDate: new Date(endYear, 2, 31), // March 31
    startYear,
    endYear,
  };
}

// ---------------------------------------------------------------------------
// Percentage Calculations
// ---------------------------------------------------------------------------

/**
 * Calculate percentage with configurable precision.
 * @param numerator - The part
 * @param denominator - The whole
 * @param precision - Decimal places (default: 2)
 * @returns Percentage value, or 0 if denominator is 0
 */
export function calculatePercentage(numerator: number, denominator: number, precision: number = 2): number {
  if (denominator === 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(precision));
}

/**
 * Calculate the percentage difference between two values.
 * @param oldValue - The original value
 * @param newValue - The new value
 * @param precision - Decimal places (default: 2)
 * @returns Percentage change (positive = increase, negative = decrease)
 */
export function percentageChange(oldValue: number, newValue: number, precision: number = 2): number {
  if (oldValue === 0) {
    return newValue === 0 ? 0 : Infinity;
  }
  return Number((((newValue - oldValue) / Math.abs(oldValue)) * 100).toFixed(precision));
}

// ---------------------------------------------------------------------------
// Rounding Utilities (Section 288B of Income Tax Act)
// ---------------------------------------------------------------------------

/**
 * Round to the nearest ten as required by Section 288B of the Income Tax Act.
 * Total income and tax are rounded to the nearest multiple of ten.
 *
 * @param amount - The amount to round
 * @returns Amount rounded to the nearest 10
 */
export function roundToNearestTen(amount: number): number {
  return Math.round(amount / 10) * 10;
}

/**
 * Round to the nearest rupee (no paisa) as common in tax computations.
 * @param amount - The amount to round
 */
export function roundToNearestRupee(amount: number): number {
  return Math.round(amount);
}

// ---------------------------------------------------------------------------
// Miscellaneous Helpers
// ---------------------------------------------------------------------------

/**
 * Generate a unique identifier with an optional prefix.
 * Uses timestamp + random component for uniqueness.
 *
 * @param prefix - Optional prefix (e.g., "TXN", "CONSENT")
 * @returns Unique identifier string
 */
export function generateId(prefix?: string): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 10);
  const id = `${timestamp}${random}`;
  return prefix ? `${prefix}_${id}` : id;
}

/**
 * Deep clone a serializable object.
 * Uses structuredClone when available, falls back to JSON round-trip.
 *
 * @param obj - The object to clone
 * @returns Deep cloned copy
 */
export function deepClone<T>(obj: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(obj);
  }
  return JSON.parse(JSON.stringify(obj)) as T;
}

/**
 * Chunk an array into smaller arrays of a specified size.
 * Useful for batch processing (e.g., bulk GST reconciliation).
 *
 * @param array - The array to chunk
 * @param size - The chunk size
 * @returns Array of chunks
 */
export function chunk<T>(array: readonly T[], size: number): T[][] {
  if (size <= 0) throw new Error('Chunk size must be positive');

  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size) as T[]);
  }
  return chunks;
}

/**
 * Sleep for a specified number of milliseconds.
 * Useful for rate limiting and retry backoff.
 *
 * @param ms - Duration in milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry a function with exponential backoff.
 *
 * @param fn - The async function to retry
 * @param options - Retry configuration
 * @returns The function's return value on success
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options?: {
    /** Maximum number of attempts. Default: 3 */
    maxAttempts?: number;
    /** Initial delay in ms. Default: 1000 */
    initialDelayMs?: number;
    /** Backoff multiplier. Default: 2 */
    multiplier?: number;
    /** Maximum delay in ms. Default: 30000 */
    maxDelayMs?: number;
  },
): Promise<T> {
  const { maxAttempts = 3, initialDelayMs = 1000, multiplier = 2, maxDelayMs = 30_000 } = options ?? {};

  let lastError: Error | undefined;
  let delay = initialDelayMs;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt < maxAttempts) {
        await sleep(Math.min(delay, maxDelayMs));
        delay *= multiplier;
      }
    }
  }

  throw lastError;
}
