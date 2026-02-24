/**
 * @module @axiom/tax-engine/tax-year
 * Handles the new "Tax Year" concept introduced by the Income Tax Act 2025.
 * The Tax Year replaces the Financial Year / Assessment Year duality with
 * a unified concept: Tax Year = April 1 to March 31.
 *
 * Provides conversion between AY, FY, and TY references, date validation,
 * and period overlap detection for multi-year computations.
 */

import {
  startOfDay,
  endOfDay,
  differenceInCalendarDays,
  isWithinInterval,
  isValid,
  isBefore,
  isAfter,
  max,
  min,
} from 'date-fns';
import type { TaxYear, TaxYearInput, PeriodOverlap } from './types';
import { TaxYearInputSchema } from './types';

// ---------------------------------------------------------------------------
// Tax Year Construction
// ---------------------------------------------------------------------------

/**
 * Create a TaxYear object from a start year.
 * The Tax Year runs from April 1 of the start year to March 31 of the next year.
 *
 * @param input - The start year (e.g., 2025 for TY 2025-26)
 * @returns A fully populated TaxYear object
 * @throws {Error} If the start year is invalid
 *
 * @example
 * ```ts
 * const ty = createTaxYear({ startYear: 2025 });
 * // ty.label = "TY 2025-26"
 * // ty.startDate = April 1, 2025
 * // ty.endDate = March 31, 2026
 * // ty.assessmentYear = "2026-27"
 * ```
 */
export function createTaxYear(input: TaxYearInput): TaxYear {
  const parsed = TaxYearInputSchema.parse(input);
  const { startYear } = parsed;
  const endYear = startYear + 1;

  const startDate = new Date(startYear, 3, 1); // April 1
  const endDate = new Date(endYear, 2, 31);    // March 31

  return {
    label: `TY ${startYear}-${String(endYear).slice(2)}`,
    startYear,
    startDate: startOfDay(startDate),
    endDate: endOfDay(endDate),
    financialYear: `${startYear}-${String(endYear).slice(2)}`,
    assessmentYear: `${endYear}-${String(endYear + 1).slice(2)}`,
    filingDueDate: new Date(endYear, 6, 31),  // July 31 of AY
    auditFilingDueDate: new Date(endYear, 9, 31), // October 31 of AY
  };
}

// ---------------------------------------------------------------------------
// Conversion Functions
// ---------------------------------------------------------------------------

/**
 * Convert a Financial Year string to a TaxYear object.
 * Financial Year "2025-26" maps to Tax Year 2025-26 (they are the same period).
 *
 * @param fy - Financial Year string (e.g., "2025-26")
 * @returns TaxYear object
 */
export function fromFinancialYear(fy: string): TaxYear {
  const match = fy.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid Financial Year format: "${fy}". Expected "YYYY-YY" (e.g., "2025-26").`);
  }
  const startYear = parseInt(match[1]!, 10);
  return createTaxYear({ startYear });
}

/**
 * Convert an Assessment Year string to a TaxYear object.
 * Assessment Year "2026-27" corresponds to Tax Year 2025-26.
 *
 * @param ay - Assessment Year string (e.g., "2026-27")
 * @returns TaxYear object
 */
export function fromAssessmentYear(ay: string): TaxYear {
  const match = ay.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid Assessment Year format: "${ay}". Expected "YYYY-YY" (e.g., "2026-27").`);
  }
  const ayStartYear = parseInt(match[1]!, 10);
  // Tax Year starts one year before the Assessment Year
  return createTaxYear({ startYear: ayStartYear - 1 });
}

/**
 * Get the TaxYear for a specific date.
 * Determines which tax year a given date falls within.
 *
 * @param date - The date to classify
 * @returns TaxYear that contains the given date
 *
 * @example
 * ```ts
 * getTaxYearForDate(new Date('2025-06-15')); // TY 2025-26
 * getTaxYearForDate(new Date('2026-01-15')); // TY 2025-26
 * getTaxYearForDate(new Date('2026-04-01')); // TY 2026-27
 * ```
 */
export function getTaxYearForDate(date: Date): TaxYear {
  if (!isValid(date)) {
    throw new Error('Invalid date provided');
  }

  const month = date.getMonth(); // 0-indexed (0 = January)
  const year = date.getFullYear();

  // If month is April (3) to December (11), TY starts this year
  // If month is January (0) to March (2), TY started last year
  const startYear = month >= 3 ? year : year - 1;
  return createTaxYear({ startYear });
}

// ---------------------------------------------------------------------------
// Date Validation
// ---------------------------------------------------------------------------

/**
 * Validate that a date falls within a specific tax year.
 *
 * @param date - The date to validate
 * @param taxYear - The tax year to check against
 * @returns Whether the date is within the tax year
 */
export function isDateInTaxYear(date: Date, taxYear: TaxYear): boolean {
  if (!isValid(date)) return false;

  return isWithinInterval(date, {
    start: taxYear.startDate,
    end: taxYear.endDate,
  });
}

/**
 * Validate that a date falls within the April 1 - March 31 tax year boundary.
 * This is a general validation that the date represents a valid day in any tax year.
 *
 * @param date - The date to validate
 * @returns Validation result with the corresponding tax year
 */
export function validateTaxYearDate(date: Date): {
  valid: boolean;
  taxYear: TaxYear | null;
  error: string | null;
} {
  if (!isValid(date)) {
    return { valid: false, taxYear: null, error: 'Invalid date' };
  }

  try {
    const taxYear = getTaxYearForDate(date);
    return { valid: true, taxYear, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return { valid: false, taxYear: null, error: message };
  }
}

/**
 * Check if a filing date is within the permissible filing window.
 * Non-audit: due by July 31 of AY
 * Audit: due by October 31 of AY
 * Belated: permissible until December 31 of AY
 *
 * @param filingDate - The date of filing
 * @param taxYear - The tax year being filed for
 * @param isAuditCase - Whether the assessee's accounts are subject to audit
 * @returns Filing status details
 */
export function checkFilingDeadline(
  filingDate: Date,
  taxYear: TaxYear,
  isAuditCase: boolean,
): {
  onTime: boolean;
  belated: boolean;
  daysLate: number;
  applicableDeadline: Date;
  lateFee: number;
  interestApplicable: boolean;
} {
  const deadline = isAuditCase ? taxYear.auditFilingDueDate : taxYear.filingDueDate;
  const belatedDeadline = new Date(taxYear.startYear + 2, 11, 31); // December 31 of AY

  const daysLate = Math.max(0, differenceInCalendarDays(filingDate, deadline));
  const onTime = !isAfter(filingDate, deadline);
  const belated = !onTime && !isAfter(filingDate, belatedDeadline);

  // Late fee under Section 234F equivalent (new Act Section 460)
  let lateFee = 0;
  if (!onTime) {
    lateFee = 5000; // Default late fee
    // Reduced fee for small taxpayers (total income ≤ ₹5 lakhs)
    // Note: actual income check would be done at computation level
  }

  return {
    onTime,
    belated,
    daysLate,
    applicableDeadline: deadline,
    lateFee,
    interestApplicable: !onTime,
  };
}

// ---------------------------------------------------------------------------
// Period Overlap Detection
// ---------------------------------------------------------------------------

/**
 * Detect overlap between two date periods.
 * Useful for multi-year income computations, capital gain holding periods,
 * and employment tenure calculations.
 *
 * @param period1Start - Start of the first period
 * @param period1End - End of the first period
 * @param period2Start - Start of the second period
 * @param period2End - End of the second period
 * @returns PeriodOverlap result with overlap details
 */
export function detectPeriodOverlap(
  period1Start: Date,
  period1End: Date,
  period2Start: Date,
  period2End: Date,
): PeriodOverlap {
  // Validate inputs
  if (!isValid(period1Start) || !isValid(period1End) || !isValid(period2Start) || !isValid(period2End)) {
    throw new Error('All period dates must be valid');
  }
  if (isAfter(period1Start, period1End)) {
    throw new Error('Period 1 start must be before or equal to end');
  }
  if (isAfter(period2Start, period2End)) {
    throw new Error('Period 2 start must be before or equal to end');
  }

  // Calculate overlap
  const overlapStart = max([period1Start, period2Start]);
  const overlapEnd = min([period1End, period2End]);

  if (isAfter(overlapStart, overlapEnd)) {
    return {
      overlaps: false,
      overlapDays: 0,
      overlapStart: null,
      overlapEnd: null,
    };
  }

  const overlapDays = differenceInCalendarDays(overlapEnd, overlapStart) + 1;

  return {
    overlaps: true,
    overlapDays,
    overlapStart,
    overlapEnd,
  };
}

/**
 * Detect if two tax years overlap.
 * Tax years should never overlap, but this validates that they don't
 * (useful for data integrity checks).
 *
 * @param ty1 - First tax year
 * @param ty2 - Second tax year
 * @returns PeriodOverlap result
 */
export function detectTaxYearOverlap(ty1: TaxYear, ty2: TaxYear): PeriodOverlap {
  return detectPeriodOverlap(ty1.startDate, ty1.endDate, ty2.startDate, ty2.endDate);
}

/**
 * Get all tax years that a date range spans.
 * Useful for determining which returns need to be filed for a period of income.
 *
 * @param startDate - Start of the income period
 * @param endDate - End of the income period
 * @returns Array of TaxYear objects that the period spans
 */
export function getTaxYearsInRange(startDate: Date, endDate: Date): TaxYear[] {
  if (!isValid(startDate) || !isValid(endDate)) {
    throw new Error('Both dates must be valid');
  }
  if (isAfter(startDate, endDate)) {
    throw new Error('Start date must be before or equal to end date');
  }

  const taxYears: TaxYear[] = [];
  const firstTY = getTaxYearForDate(startDate);
  const lastTY = getTaxYearForDate(endDate);

  let currentStartYear = firstTY.startYear;
  while (currentStartYear <= lastTY.startYear) {
    taxYears.push(createTaxYear({ startYear: currentStartYear }));
    currentStartYear++;
  }

  return taxYears;
}

/**
 * Calculate the number of days in a tax year that a date range covers.
 * Used for proportionate calculations (e.g., salary for part of a year).
 *
 * @param startDate - Start of the period
 * @param endDate - End of the period
 * @param taxYear - The tax year to calculate days for
 * @returns Number of days in the tax year covered by the period
 */
export function daysInTaxYear(startDate: Date, endDate: Date, taxYear: TaxYear): number {
  const overlap = detectPeriodOverlap(startDate, endDate, taxYear.startDate, taxYear.endDate);
  return overlap.overlapDays;
}
