/**
 * Axiom Platform — Shared TypeScript Types
 *
 * Central type definitions for the entire API surface.
 * These types enforce consistency across routes, services, and middleware.
 */

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

/** Platform roles aligned with CA firm hierarchy (matches Prisma enum casing) */
export enum UserRole {
  PARTNER = 'PARTNER',
  MANAGER = 'MANAGER',
  ASSOCIATE = 'ASSOCIATE',
  CLIENT = 'CLIENT',
  AUDITOR = 'AUDITOR',
}

/** Review gate decision outcomes */
export enum ReviewStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  ESCALATED = 'escalated',
}

/** GST mismatch resolution actions */
export enum MismatchAction {
  ACCEPT_SUPPLIER = 'accept_supplier',
  ACCEPT_BOOKS = 'accept_books',
  RAISE_DISPUTE = 'raise_dispute',
  IGNORE = 'ignore',
}

/** Account Aggregator consent status per ReBIT spec */
export enum ConsentStatus {
  REQUESTED = 'requested',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  REVOKED = 'revoked',
  EXPIRED = 'expired',
}

/** BRSR Core ESG attribute categories (SEBI mandate) */
export enum BRSRAttribute {
  GOVERNANCE = 'governance',
  ENVIRONMENT = 'environment',
  SOCIAL = 'social',
  ENERGY = 'energy',
  WATER = 'water',
  EMISSIONS = 'emissions',
  WASTE = 'waste',
  WORKFORCE = 'workforce',
  COMMUNITY = 'community',
}

// ---------------------------------------------------------------------------
// Core Domain Models
// ---------------------------------------------------------------------------

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  firmId: string;
  /** MFA enabled flag — required for partner/manager roles */
  mfaEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Client {
  id: string;
  name: string;
  pan: string;
  gstin: string | null;
  firmId: string;
  /** Assigned CA managing this client */
  assignedUserId: string;
  sector: string;
  incorporationDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaxComputation {
  id: string;
  clientId: string;
  /** Assessment Year (e.g., "2026-27") */
  assessmentYear: string;
  /** IT Act 2025 section references used */
  sectionsApplied: string[];
  /** Mapped 1961 Act equivalents for backward reference */
  legacy1961Sections: string[];
  grossIncome: number;
  deductions: number;
  taxableIncome: number;
  taxLiability: number;
  /** AI confidence score 0-100 */
  aiConfidence: number;
  /** Human-in-the-loop review status */
  reviewStatus: ReviewStatus;
  reviewedBy: string | null;
  reviewNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface GSTMismatch {
  id: string;
  clientId: string;
  /** GSTR-2B return period (e.g., "202601") */
  returnPeriod: string;
  supplierGstin: string;
  supplierName: string;
  /** Invoice number from supplier filing */
  invoiceNumber: string;
  /** Amount per GSTR-2B (supplier's filing) */
  supplierAmount: number;
  /** Amount per client's books */
  booksAmount: number;
  /** Absolute difference */
  difference: number;
  /** Mismatch category: amount, missing, extra */
  mismatchType: 'amount' | 'missing_in_books' | 'missing_in_2b' | 'extra';
  /** Whether supplier is flagged as risky */
  riskyVendor: boolean;
  /** Resolution action taken */
  action: MismatchAction | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}

export interface ConsentArtifact {
  id: string;
  clientId: string;
  /** AA handle (e.g., "client@finvu") */
  aaHandle: string;
  /** Financial Information Provider ID */
  fipId: string;
  /** Purpose code per ReBIT consent framework */
  purpose: string;
  /** Consent valid from */
  validFrom: Date;
  /** Consent valid until */
  validUntil: Date;
  /** Data fetch frequency */
  frequency: 'one_time' | 'daily' | 'weekly' | 'monthly';
  status: ConsentStatus;
  /** DPDP Act compliance: explicit consent text shown */
  consentText: string;
  /** Digital signature of consent artifact */
  signature: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BRSREvidenceItem {
  id: string;
  companyId: string;
  attribute: BRSRAttribute;
  /** Evidence description */
  description: string;
  /** File URL or reference */
  documentUrl: string;
  /** AI-extracted metric value */
  metricValue: number | null;
  metricUnit: string | null;
  /** Verified by auditor */
  verified: boolean;
  verifiedBy: string | null;
  createdAt: Date;
}

export interface BlockchainRecord {
  id: string;
  documentId: string;
  /** SHA-256 hash of the document */
  hash: string;
  /** Vishvasya blockchain transaction ID */
  txId: string;
  /** Block number on-chain */
  blockNumber: number;
  /** Timestamp of on-chain recording */
  recordedAt: Date;
  /** Entity that recorded the hash */
  recordedBy: string;
  /** Document type for categorization */
  documentType: 'tax_computation' | 'gst_return' | 'audit_report' | 'consent_artifact' | 'brsr_report';
}

// ---------------------------------------------------------------------------
// vCFO Advisory Models
// ---------------------------------------------------------------------------

export interface CashFlowForecast {
  clientId: string;
  periodStart: Date;
  periodEnd: Date;
  inflows: number;
  outflows: number;
  netCashFlow: number;
  runwayMonths: number;
  /** AI confidence 0-100 */
  confidence: number;
}

export interface FinancialMetrics {
  clientId: string;
  debtorDays: number;
  creditorDays: number;
  burnRate: number;
  currentRatio: number;
  debtEquityRatio: number;
  revenueGrowthPct: number;
  /** Months of runway remaining */
  runway: number;
  computedAt: Date;
}

export interface FundraisingReadiness {
  clientId: string;
  /** Overall readiness score 0-100 */
  score: number;
  /** Checklist of requirements met */
  checklist: {
    item: string;
    met: boolean;
    notes: string;
  }[];
  /** Suggested funding options */
  suggestions: string[];
  computedAt: Date;
}

// ---------------------------------------------------------------------------
// API Response Wrappers
// ---------------------------------------------------------------------------

/** Standard success response */
export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

/** Standard error response */
export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

/** Paginated response wrapper */
export interface PaginatedResponse<T> {
  success: true;
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
}

// ---------------------------------------------------------------------------
// Pagination & Query Types
// ---------------------------------------------------------------------------

export interface PaginationParams {
  page: number;
  pageSize: number;
}

export interface SortParams {
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

// ---------------------------------------------------------------------------
// JWT & Auth Types
// ---------------------------------------------------------------------------

export interface JWTPayload {
  sub: string;
  email: string;
  role: UserRole;
  firmId: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  firmId: string;
}

// ---------------------------------------------------------------------------
// Review Gate Types
// ---------------------------------------------------------------------------

export interface ReviewDecision {
  id: string;
  entityType: 'tax_computation' | 'gst_reconciliation' | 'brsr_report';
  entityId: string;
  status: ReviewStatus;
  assignedTo: string;
  decidedBy: string | null;
  decision: 'approved' | 'rejected' | 'escalated' | null;
  notes: string | null;
  /** AI confidence that triggered this review */
  aiConfidence: number;
  createdAt: Date;
  decidedAt: Date | null;
}

// ---------------------------------------------------------------------------
// Queue Job Types
// ---------------------------------------------------------------------------

export interface GSTReconciliationJob {
  clientId: string;
  returnPeriod: string;
  gstin: string;
  triggeredBy: string;
}

export interface AADataFetchJob {
  consentId: string;
  clientId: string;
  fipId: string;
  dateRange: {
    from: string;
    to: string;
  };
}

export interface ReportGenerationJob {
  type: 'tax_computation' | 'gst_summary' | 'brsr_report' | 'vcfo_dashboard';
  entityId: string;
  requestedBy: string;
  format: 'pdf' | 'excel' | 'json';
}
