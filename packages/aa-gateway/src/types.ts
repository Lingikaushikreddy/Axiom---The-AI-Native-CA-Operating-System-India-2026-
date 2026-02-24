/**
 * @module @axiom/aa-gateway/types
 * Type definitions for the Account Aggregator framework.
 * Aligned with ReBIT (Reserve Bank Information Technology) AA specifications v2.0.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Consent Artifact
// ---------------------------------------------------------------------------

/** Consent status lifecycle states as per AA specification */
export type ConsentStatus = 'ACTIVE' | 'PAUSED' | 'REVOKED' | 'EXPIRED';

/** Consent mode: VIEW = read-only, STORE = can cache, QUERY = can compute */
export type ConsentMode = 'VIEW' | 'STORE' | 'QUERY';

/** Data fetch type: ONETIME or PERIODIC */
export type FetchType = 'ONETIME' | 'PERIODIC';

/** Financial Information types supported in the AA ecosystem */
export type FIType =
  | 'DEPOSIT'
  | 'TERM_DEPOSIT'
  | 'RECURRING_DEPOSIT'
  | 'SIP'
  | 'CP'
  | 'GOVT_SECURITIES'
  | 'EQUITIES'
  | 'BONDS'
  | 'DEBENTURES'
  | 'MUTUAL_FUNDS'
  | 'ETF'
  | 'INSURANCE_POLICIES'
  | 'NPS'
  | 'GSTR1_3B'
  | 'GST_PROFILE'
  | 'EPF'
  | 'PPF';

/** Purpose code for data access (aligned with ReBIT purpose codes) */
export interface ConsentPurpose {
  /** Purpose code from the ReBIT registry */
  readonly code: string;
  /** Category of purpose */
  readonly category: {
    readonly type: string;
  };
  /** Human-readable description of the purpose */
  readonly text: string;
  /** Reference URL for the purpose definition */
  readonly refUri: string;
}

/** Data filter for specifying the scope of financial data */
export interface DataFilter {
  /** Type of data to fetch */
  readonly type: string;
  /** Operator for filtering (e.g., ">=", "<=", "=") */
  readonly operator: string;
  /** Filter value */
  readonly value: string;
}

/** Date range for data access */
export interface FIDataRange {
  /** Start date (ISO 8601) */
  readonly from: string;
  /** End date (ISO 8601) */
  readonly to: string;
}

/** Frequency of data access for periodic consent */
export interface ConsentFrequency {
  /** Measurement unit */
  readonly unit: 'HOUR' | 'DAY' | 'MONTH' | 'YEAR';
  /** Number of units between fetches */
  readonly value: number;
}

/** Data life: how long fetched data can be stored */
export interface DataLife {
  /** Measurement unit */
  readonly unit: 'MONTH' | 'YEAR' | 'INF';
  /** Number of units */
  readonly value: number;
}

/**
 * Complete consent artifact as per ReBIT AA specification.
 * This is the core data structure signed by the AA and shared with FIPs.
 */
export interface ConsentArtifact {
  /** Unique consent artifact ID (UUID) */
  readonly consentId: string;
  /** Consent handle from the AA */
  readonly consentHandle: string;
  /** Current lifecycle status */
  readonly status: ConsentStatus;
  /** Creation timestamp (ISO 8601) */
  readonly createTimestamp: string;
  /** Start of consent validity */
  readonly consentStart: string;
  /** End of consent validity */
  readonly consentExpiry: string;
  /** Consent mode */
  readonly consentMode: ConsentMode;
  /** Fetch type */
  readonly fetchType: FetchType;
  /** Data access purpose */
  readonly purpose: ConsentPurpose;
  /** FI types included in this consent */
  readonly fiTypes: readonly FIType[];
  /** Date range for data access */
  readonly dataRange: FIDataRange;
  /** Data life specification */
  readonly dataLife: DataLife;
  /** Frequency for periodic consent */
  readonly frequency: ConsentFrequency;
  /** Data filters */
  readonly dataFilter: readonly DataFilter[];
  /** Customer identifier (masked) */
  readonly customer: {
    readonly id: string;
  };
  /** FIU (Financial Information User) details */
  readonly fiu: {
    readonly id: string;
    readonly name: string;
  };
  /** AA (Account Aggregator) details */
  readonly aa: {
    readonly id: string;
    readonly name: string;
  };
  /** JWS signature on the consent artifact */
  readonly signature: string | null;
}

/** Input schema for creating a new consent artifact */
export const CreateConsentInputSchema = z.object({
  customerId: z.string().min(1),
  fiuId: z.string().min(1),
  fiuName: z.string().min(1),
  aaId: z.string().min(1),
  aaName: z.string().min(1),
  purposeCode: z.string().min(1),
  purposeText: z.string().min(1),
  fiTypes: z.array(z.string()).min(1),
  consentMode: z.enum(['VIEW', 'STORE', 'QUERY']),
  fetchType: z.enum(['ONETIME', 'PERIODIC']),
  dataRangeFrom: z.string().datetime(),
  dataRangeTo: z.string().datetime(),
  consentExpiry: z.string().datetime(),
  frequencyUnit: z.enum(['HOUR', 'DAY', 'MONTH', 'YEAR']).default('MONTH'),
  frequencyValue: z.number().int().positive().default(1),
  dataLifeUnit: z.enum(['MONTH', 'YEAR', 'INF']).default('YEAR'),
  dataLifeValue: z.number().int().min(0).default(1),
});

export type CreateConsentInput = z.infer<typeof CreateConsentInputSchema>;

// ---------------------------------------------------------------------------
// FI Request / Response
// ---------------------------------------------------------------------------

/** Financial information request to FIP(s) */
export interface FIRequest {
  /** Unique session ID for this FI fetch */
  readonly sessionId: string;
  /** Consent ID authorizing this request */
  readonly consentId: string;
  /** Date range for data requested */
  readonly dataRange: FIDataRange;
  /** FI types requested */
  readonly fiTypes: readonly FIType[];
  /** Diffie-Hellman key material for encryption */
  readonly keyMaterial: {
    /** DH public key (base64) */
    readonly dhPublicKey: string;
    /** Nonce (base64) */
    readonly nonce: string;
  };
  /** Timestamp of the request */
  readonly timestamp: string;
}

/** Response from a single FIP */
export interface FIResponse {
  /** Session ID (matching the request) */
  readonly sessionId: string;
  /** FIP identifier */
  readonly fipId: string;
  /** Status of the FI fetch */
  readonly status: 'READY' | 'PENDING' | 'DENIED' | 'TIMEOUT';
  /** Encrypted FI data (base64) */
  readonly encryptedData: string | null;
  /** FIP's DH public key for decryption (base64) */
  readonly fipKeyMaterial: {
    readonly dhPublicKey: string;
    readonly nonce: string;
  } | null;
  /** Decrypted and parsed accounts (populated after decryption) */
  readonly accounts: readonly FIAccount[] | null;
  /** Error message if status is not READY */
  readonly errorMessage: string | null;
  /** Timestamp */
  readonly timestamp: string;
}

/** A single financial account in the FI response */
export interface FIAccount {
  /** Account type (maps to FIType) */
  readonly type: FIType;
  /** Account identifier (masked) */
  readonly maskedAccountNumber: string;
  /** FIP-assigned link reference ID */
  readonly linkRefNumber: string;
  /** Account data (varies by type) */
  readonly data: BankStatement | DepositAccount | InvestmentAccount;
}

// ---------------------------------------------------------------------------
// Parsed Financial Data Structures
// ---------------------------------------------------------------------------

/** Bank account statement (DEPOSIT type) */
export interface BankStatement {
  readonly accountType: 'SAVINGS' | 'CURRENT';
  readonly branch: string;
  readonly ifscCode: string;
  readonly openingBalance: number;
  readonly closingBalance: number;
  readonly currency: string;
  readonly transactions: readonly Transaction[];
  readonly summary: {
    readonly totalCredits: number;
    readonly totalDebits: number;
    readonly transactionCount: number;
    readonly averageBalance: number;
  };
}

/** A single bank transaction */
export interface Transaction {
  /** Transaction ID */
  readonly txnId: string;
  /** Transaction type */
  readonly type: 'CREDIT' | 'DEBIT';
  /** Transaction mode */
  readonly mode: 'UPI' | 'NEFT' | 'RTGS' | 'IMPS' | 'CASH' | 'ATM' | 'CHEQUE' | 'OTHER';
  /** Transaction amount */
  readonly amount: number;
  /** Running balance after transaction */
  readonly balance: number;
  /** Transaction date (ISO 8601) */
  readonly transactionDate: string;
  /** Value date */
  readonly valueDate: string;
  /** Narration / description */
  readonly narration: string;
  /** Reference number */
  readonly reference: string;
}

/** Fixed/recurring deposit account */
export interface DepositAccount {
  readonly depositType: 'FIXED' | 'RECURRING';
  readonly accountNumber: string;
  readonly principalAmount: number;
  readonly interestRate: number;
  readonly maturityAmount: number;
  readonly maturityDate: string;
  readonly openingDate: string;
  readonly tenureDays: number;
  readonly interestCompounding: 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY';
}

/** Investment account (mutual funds, equities, etc.) */
export interface InvestmentAccount {
  readonly investmentType: string;
  readonly holdings: readonly {
    readonly name: string;
    readonly isin: string;
    readonly units: number;
    readonly nav: number;
    readonly currentValue: number;
    readonly investedValue: number;
  }[];
  readonly totalCurrentValue: number;
  readonly totalInvestedValue: number;
}
