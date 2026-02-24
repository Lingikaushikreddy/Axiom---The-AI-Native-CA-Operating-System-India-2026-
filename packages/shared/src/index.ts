/**
 * @module @axiom/shared
 * Shared utilities, constants, validators, and error classes
 * for the Axiom AI-Native CA Operating System.
 *
 * @example
 * ```ts
 * import { formatINR, validatePAN, AxiomError, GST_RATES } from '@axiom/shared';
 * ```
 */

// Constants
export {
  GST_RATES,
  GST_COMPENSATION_CESS,
  NEW_REGIME_SLABS,
  OLD_REGIME_SLABS,
  SURCHARGE_TIERS,
  NEW_REGIME_MAX_SURCHARGE_RATE,
  CESS_RATE,
  STANDARD_DEDUCTION_NEW_REGIME,
  STANDARD_DEDUCTION_OLD_REGIME,
  REBATE_87A_NEW_REGIME_LIMIT,
  REBATE_87A_NEW_REGIME_AMOUNT,
  BRSR_ATTRIBUTE_CATEGORIES,
  BRSR_ATTRIBUTES,
  AA_FI_TYPES,
  AA_FI_TYPE_CATEGORIES,
  GST_STATE_CODES,
  IDENTIFIER_LENGTHS,
  DATE_FORMATS,
} from './constants';

export type {
  GSTRateKey,
  GSTRateValue,
  TaxSlab,
  BRSRAttributeCategory,
  AAFIType,
} from './constants';

// Validators
export {
  PAN_ENTITY_TYPES,
  PANSchema,
  validatePAN,
  GSTINSchema,
  validateGSTIN,
  AadhaarMaskedSchema,
  maskAadhaar,
  EmailSchema,
  validateEmail,
  PhoneSchema,
  validatePhone,
  IFSCSchema,
  validateIFSC,
} from './validators';

export type { PANEntityType } from './validators';

// Errors
export {
  AxiomError,
  ValidationError,
  ConsentError,
  ComplianceError,
  IntegrationError,
  AuthenticationError,
  AuthorizationError,
  isAxiomError,
  isErrorCategory,
} from './errors';

export type { ErrorSeverity, ErrorCategory } from './errors';

// Utilities
export {
  formatINR,
  formatDateIndian,
  formatDateISO,
  getFinancialYear,
  getAssessmentYear,
  parseFinancialYear,
  calculatePercentage,
  percentageChange,
  roundToNearestTen,
  roundToNearestRupee,
  generateId,
  deepClone,
  chunk,
  sleep,
  retryWithBackoff,
} from './utils';
