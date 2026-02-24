/**
 * @module @axiom/shared/validators
 * Common validators for Indian regulatory identifiers.
 * All validators use Zod schemas and expose both schema objects and
 * standalone validation functions.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// PAN (Permanent Account Number) — 10-character alphanumeric
// Format: ABCDE1234F  (5 letters, 4 digits, 1 letter)
// 4th character indicates entity type
// ---------------------------------------------------------------------------

/** Valid PAN entity type codes */
export const PAN_ENTITY_TYPES = {
  A: 'Association of Persons (AOP)',
  B: 'Body of Individuals (BOI)',
  C: 'Company',
  F: 'Firm / LLP',
  G: 'Government',
  H: 'Hindu Undivided Family (HUF)',
  J: 'Artificial Juridical Person',
  L: 'Local Authority',
  P: 'Individual (Person)',
  T: 'Trust',
} as const;

export type PANEntityType = keyof typeof PAN_ENTITY_TYPES;

const PAN_REGEX = /^[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]$/;

/** Zod schema for PAN validation */
export const PANSchema = z
  .string()
  .length(10, 'PAN must be exactly 10 characters')
  .toUpperCase()
  .refine((val) => PAN_REGEX.test(val), {
    message: 'Invalid PAN format. Expected pattern: ABCDE1234F',
  });

/**
 * Validate a PAN number and extract entity type.
 * @param pan - The PAN string to validate
 * @returns Validation result with parsed entity type
 */
export function validatePAN(pan: string): {
  valid: boolean;
  normalized: string;
  entityType: PANEntityType | null;
  entityDescription: string | null;
  error: string | null;
} {
  const normalized = pan.trim().toUpperCase();
  const result = PANSchema.safeParse(normalized);

  if (!result.success) {
    return {
      valid: false,
      normalized,
      entityType: null,
      entityDescription: null,
      error: result.error.issues[0]?.message ?? 'Invalid PAN',
    };
  }

  const entityChar = normalized[3] as PANEntityType;
  return {
    valid: true,
    normalized: result.data,
    entityType: entityChar,
    entityDescription: PAN_ENTITY_TYPES[entityChar] ?? null,
    error: null,
  };
}

// ---------------------------------------------------------------------------
// GSTIN (Goods and Services Tax Identification Number) — 15 characters
// Format: 22AAAAA0000A1Z5
//   [0-1]  State code (01-38, 97)
//   [2-11] PAN of the entity
//   [12]   Entity number (1-9, A-Z)
//   [13]   'Z' by default
//   [14]   Check digit (computed via Luhn mod 36)
// ---------------------------------------------------------------------------

const GSTIN_REGEX = /^[0-3][0-9][A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;

/** Zod schema for GSTIN validation */
export const GSTINSchema = z
  .string()
  .length(15, 'GSTIN must be exactly 15 characters')
  .toUpperCase()
  .refine((val) => GSTIN_REGEX.test(val), {
    message: 'Invalid GSTIN format',
  });

/**
 * Compute the GSTIN check digit using the government-prescribed algorithm.
 * Based on a modified Luhn mod-36 approach.
 */
function computeGSTINCheckDigit(gstin14: string): string {
  const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let factor = 1;
  let total = 0;

  for (let i = 0; i < 14; i++) {
    const codePoint = CHARS.indexOf(gstin14[i]!);
    let addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / 36) + (addend % 36);
    total += addend;
  }

  const remainder = total % 36;
  const checkCodePoint = (36 - remainder) % 36;
  return CHARS[checkCodePoint]!;
}

/**
 * Validate a GSTIN and extract embedded PAN and state code.
 * @param gstin - The GSTIN string to validate
 * @returns Validation result with parsed components
 */
export function validateGSTIN(gstin: string): {
  valid: boolean;
  normalized: string;
  stateCode: string | null;
  embeddedPAN: string | null;
  checkDigitValid: boolean;
  error: string | null;
} {
  const normalized = gstin.trim().toUpperCase();
  const formatResult = GSTINSchema.safeParse(normalized);

  if (!formatResult.success) {
    return {
      valid: false,
      normalized,
      stateCode: null,
      embeddedPAN: null,
      checkDigitValid: false,
      error: formatResult.error.issues[0]?.message ?? 'Invalid GSTIN',
    };
  }

  const stateCode = normalized.substring(0, 2);
  const embeddedPAN = normalized.substring(2, 12);
  const expectedCheckDigit = computeGSTINCheckDigit(normalized.substring(0, 14));
  const checkDigitValid = normalized[14] === expectedCheckDigit;

  return {
    valid: checkDigitValid,
    normalized: formatResult.data,
    stateCode,
    embeddedPAN,
    checkDigitValid,
    error: checkDigitValid ? null : `Check digit mismatch: expected ${expectedCheckDigit}, got ${normalized[14]}`,
  };
}

// ---------------------------------------------------------------------------
// Aadhaar (masked) — Only last 4 digits visible, per UIDAI guidelines
// Format for display: XXXX-XXXX-1234
// Format for storage: only last 4 digits + reference hash
// ---------------------------------------------------------------------------

const AADHAAR_FULL_REGEX = /^\d{12}$/;
const AADHAAR_MASKED_REGEX = /^X{4}\s?-?\s?X{4}\s?-?\s?\d{4}$/;

/** Zod schema for masked Aadhaar (for display/storage compliance) */
export const AadhaarMaskedSchema = z
  .string()
  .refine((val) => AADHAAR_MASKED_REGEX.test(val.trim()), {
    message: 'Masked Aadhaar must follow format XXXX-XXXX-1234',
  });

/**
 * Validate the Verhoeff checksum of a full Aadhaar number.
 * Uses the Verhoeff algorithm as specified by UIDAI.
 */
function verhoeffCheck(num: string): boolean {
  const d: number[][] = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
  ];

  const p: number[][] = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
  ];

  let c = 0;
  const reversed = num.split('').reverse().map(Number);

  for (let i = 0; i < reversed.length; i++) {
    c = d[c]![p[i % 8]![reversed[i]!]!]!;
  }

  return c === 0;
}

/**
 * Mask an Aadhaar number for compliant storage and display.
 * Per UIDAI and DPDP Act 2023, only the last 4 digits may be stored/displayed.
 * @param aadhaar - Full 12-digit Aadhaar number (only used transiently for masking)
 * @returns Masked Aadhaar string and validation result
 */
export function maskAadhaar(aadhaar: string): {
  valid: boolean;
  masked: string;
  lastFour: string;
  error: string | null;
} {
  const cleaned = aadhaar.replace(/[\s-]/g, '');

  if (!AADHAAR_FULL_REGEX.test(cleaned)) {
    return {
      valid: false,
      masked: '',
      lastFour: '',
      error: 'Aadhaar must be exactly 12 digits',
    };
  }

  if (!verhoeffCheck(cleaned)) {
    return {
      valid: false,
      masked: '',
      lastFour: '',
      error: 'Aadhaar checksum validation failed',
    };
  }

  const lastFour = cleaned.substring(8);
  return {
    valid: true,
    masked: `XXXX-XXXX-${lastFour}`,
    lastFour,
    error: null,
  };
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

/** Zod schema for email validation */
export const EmailSchema = z
  .string()
  .email('Invalid email address')
  .max(254, 'Email must not exceed 254 characters')
  .transform((val) => val.toLowerCase().trim());

/**
 * Validate an email address.
 * @param email - The email string to validate
 */
export function validateEmail(email: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const result = EmailSchema.safeParse(email);
  if (!result.success) {
    return {
      valid: false,
      normalized: email.toLowerCase().trim(),
      error: result.error.issues[0]?.message ?? 'Invalid email',
    };
  }
  return { valid: true, normalized: result.data, error: null };
}

// ---------------------------------------------------------------------------
// Indian Phone Number
// ---------------------------------------------------------------------------

const INDIAN_PHONE_REGEX = /^(\+91)?[6-9]\d{9}$/;

/** Zod schema for Indian phone number validation */
export const PhoneSchema = z
  .string()
  .transform((val) => val.replace(/[\s()-]/g, ''))
  .refine((val) => INDIAN_PHONE_REGEX.test(val), {
    message: 'Invalid Indian phone number. Must be 10 digits starting with 6-9',
  });

/**
 * Validate and normalize an Indian phone number.
 * @param phone - The phone string to validate (with or without +91)
 */
export function validatePhone(phone: string): {
  valid: boolean;
  normalized: string;
  withCountryCode: string;
  error: string | null;
} {
  const cleaned = phone.replace(/[\s()-]/g, '');
  const result = PhoneSchema.safeParse(cleaned);

  if (!result.success) {
    return {
      valid: false,
      normalized: cleaned,
      withCountryCode: '',
      error: result.error.issues[0]?.message ?? 'Invalid phone number',
    };
  }

  const digits = cleaned.startsWith('+91') ? cleaned.substring(3) : cleaned;
  return {
    valid: true,
    normalized: digits,
    withCountryCode: `+91${digits}`,
    error: null,
  };
}

// ---------------------------------------------------------------------------
// IFSC Code (Indian Financial System Code) — 11 characters
// Format: ABCD0123456 (4 alpha + 0 + 6 alphanumeric)
// ---------------------------------------------------------------------------

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Zod schema for IFSC code validation */
export const IFSCSchema = z
  .string()
  .length(11, 'IFSC must be exactly 11 characters')
  .toUpperCase()
  .refine((val) => IFSC_REGEX.test(val), {
    message: 'Invalid IFSC format. Expected pattern: ABCD0XXXXXX',
  });

/**
 * Validate an IFSC code and extract the bank code.
 * @param ifsc - The IFSC code to validate
 */
export function validateIFSC(ifsc: string): {
  valid: boolean;
  normalized: string;
  bankCode: string | null;
  branchCode: string | null;
  error: string | null;
} {
  const normalized = ifsc.trim().toUpperCase();
  const result = IFSCSchema.safeParse(normalized);

  if (!result.success) {
    return {
      valid: false,
      normalized,
      bankCode: null,
      branchCode: null,
      error: result.error.issues[0]?.message ?? 'Invalid IFSC',
    };
  }

  return {
    valid: true,
    normalized: result.data,
    bankCode: normalized.substring(0, 4),
    branchCode: normalized.substring(5),
    error: null,
  };
}
