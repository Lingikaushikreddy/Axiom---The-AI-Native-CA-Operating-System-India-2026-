/**
 * @module @axiom/tax-engine
 * Income Tax computation engine for the Axiom platform.
 * Supports the new Income Tax Act 2025 with section mapping from the 1961 Act,
 * unified Tax Year handling, full tax computation (old/new regime),
 * and CBDT regulatory change monitoring.
 *
 * @example
 * ```ts
 * import {
 *   crosswalkSection,
 *   createTaxYear,
 *   computeTax,
 *   compareRegimes,
 *   propagateRuleChange,
 * } from '@axiom/tax-engine';
 * ```
 */

// Section Mapper
export {
  crosswalkSection,
  getSectionsByStatus,
  getOldRegimeOnlySections,
  convertScheduleReference,
  getAllMappings,
  searchMappings,
} from './section-mapper';

// Tax Year
export {
  createTaxYear,
  fromFinancialYear,
  fromAssessmentYear,
  getTaxYearForDate,
  isDateInTaxYear,
  validateTaxYearDate,
  checkFilingDeadline,
  detectPeriodOverlap,
  detectTaxYearOverlap,
  getTaxYearsInRange,
  daysInTaxYear,
} from './tax-year';

// Computation
export {
  computeTax,
  compareRegimes,
  classifyIncome,
  calculateDeductions,
  calculateSlabTax,
  calculateSpecialRateTax,
  calculateSurcharge,
  calculateRebate87A,
  computeAMT,
  ComputationInputSchema,
} from './computation';

export type { ComputationInput } from './computation';

// Regulatory Monitor
export {
  DefaultNotificationParser,
  propagateRuleChange,
  RuleVersionTracker,
} from './regulatory-monitor';

export type { NotificationParser } from './regulatory-monitor';

// Types
export type {
  TaxRegime,
  SectionMappingStatus,
  SectionMapping,
  CrosswalkResult,
  TaxYear,
  TaxYearInput,
  PeriodOverlap,
  IncomeHead,
  CapitalGainType,
  CapitalGainAssetCategory,
  IncomeEntry,
  CapitalGainDetails,
  DeductionClaim,
  TaxComputation,
  AMTComputation,
  NotificationType,
  CBDTNotification,
  RuleVersion,
  RuleCascade,
} from './types';

export { TaxYearInputSchema } from './types';
