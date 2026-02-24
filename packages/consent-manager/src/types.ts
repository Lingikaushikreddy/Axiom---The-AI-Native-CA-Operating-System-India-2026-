/**
 * @module @axiom/consent-manager/types
 * Type definitions for DPDP Act 2023 consent management.
 * Covers consent artifacts, purposes, data access logging, and compliance reports.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Consent Artifact
// ---------------------------------------------------------------------------

/** Consent artifact status */
export type ConsentArtifactStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'PENDING';

/** Data principal category (who the data belongs to) */
export type DataPrincipalCategory = 'INDIVIDUAL' | 'BUSINESS' | 'MINOR';

/** Consent artifact as per DPDP Act 2023 */
export interface DPDPConsentArtifact {
  /** Unique consent ID */
  readonly consentId: string;
  /** Version of the consent artifact schema */
  readonly version: string;
  /** Current status */
  readonly status: ConsentArtifactStatus;
  /** Data principal (individual whose data is being processed) */
  readonly dataPrincipal: {
    readonly id: string;
    readonly name: string;
    readonly category: DataPrincipalCategory;
    readonly identifierType: 'PAN' | 'AADHAAR_MASKED' | 'EMAIL' | 'PHONE';
    readonly identifier: string;
  };
  /** Data fiduciary (organization processing the data) */
  readonly dataFiduciary: {
    readonly id: string;
    readonly name: string;
    readonly registrationNumber: string;
  };
  /** Purpose(s) for which consent is given */
  readonly purposes: readonly ConsentPurposeRef[];
  /** Data types covered by this consent */
  readonly dataTypes: readonly DataTypeRef[];
  /** Consent validity period */
  readonly validity: {
    readonly startDate: string;
    readonly endDate: string;
  };
  /** Data retention policy */
  readonly retention: {
    /** Maximum retention period */
    readonly period: string;
    /** Unit: days, months, years */
    readonly unit: 'DAYS' | 'MONTHS' | 'YEARS';
    /** Action on expiry: DELETE or ANONYMIZE */
    readonly onExpiry: 'DELETE' | 'ANONYMIZE';
  };
  /** Digital signature on the consent */
  readonly signature: string | null;
  /** Creation timestamp */
  readonly createdAt: string;
  /** Last updated timestamp */
  readonly updatedAt: string;
  /** Revocation details, if revoked */
  readonly revocation: ConsentRevocation | null;
}

/** Reference to a registered purpose */
export interface ConsentPurposeRef {
  /** Purpose code from the registry */
  readonly purposeCode: string;
  /** Purpose name */
  readonly purposeName: string;
  /** Whether this specific purpose is consented to */
  readonly consented: boolean;
}

/** Reference to a data type */
export interface DataTypeRef {
  /** Data type code */
  readonly typeCode: string;
  /** Human-readable name */
  readonly name: string;
  /** Category (personal, sensitive, financial) */
  readonly category: 'PERSONAL' | 'SENSITIVE' | 'FINANCIAL';
}

/** Consent revocation details */
export interface ConsentRevocation {
  /** Revocation timestamp */
  readonly revokedAt: string;
  /** Reason for revocation */
  readonly reason: string;
  /** Initiated by: data principal or data fiduciary */
  readonly initiatedBy: 'DATA_PRINCIPAL' | 'DATA_FIDUCIARY';
  /** Data deletion cascade status */
  readonly dataDeletionStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
}

// ---------------------------------------------------------------------------
// Purpose Registry
// ---------------------------------------------------------------------------

/** A registered data access purpose */
export interface Purpose {
  /** Unique purpose code */
  readonly code: string;
  /** Human-readable name */
  readonly name: string;
  /** Detailed description */
  readonly description: string;
  /** Legal basis under DPDP Act */
  readonly legalBasis: 'CONSENT' | 'LEGITIMATE_USE' | 'COMPLIANCE';
  /** Data types required for this purpose */
  readonly requiredDataTypes: readonly string[];
  /** Optional data types that enhance the purpose */
  readonly optionalDataTypes: readonly string[];
  /** Default retention period */
  readonly defaultRetention: {
    readonly period: number;
    readonly unit: 'DAYS' | 'MONTHS' | 'YEARS';
  };
  /** Whether the purpose is currently active */
  readonly isActive: boolean;
}

// ---------------------------------------------------------------------------
// Data Access Log
// ---------------------------------------------------------------------------

/** A data access event logged for consent compliance */
export interface DataAccessLog {
  /** Unique log entry ID */
  readonly logId: string;
  /** Consent ID that authorized this access */
  readonly consentId: string;
  /** Purpose code under which data was accessed */
  readonly purposeCode: string;
  /** Data types accessed */
  readonly dataTypesAccessed: readonly string[];
  /** Data principal ID */
  readonly dataPrincipalId: string;
  /** Actor who accessed the data */
  readonly accessedBy: {
    readonly userId: string;
    readonly userName: string;
    readonly role: string;
  };
  /** Timestamp of access */
  readonly accessedAt: string;
  /** Duration of access in seconds (for time-bound access) */
  readonly accessDurationSeconds: number | null;
  /** Action performed */
  readonly action: 'READ' | 'PROCESS' | 'SHARE' | 'DELETE' | 'ANONYMIZE';
  /** Whether access was within consent scope */
  readonly withinScope: boolean;
  /** Reason if access was out of scope */
  readonly outOfScopeReason: string | null;
  /** IP address of the accessor */
  readonly ipAddress: string;
  /** User agent string */
  readonly userAgent: string;
}

// ---------------------------------------------------------------------------
// Compliance Report
// ---------------------------------------------------------------------------

/** DPDP compliance report for auditors */
export interface DPDPComplianceReport {
  /** Report ID */
  readonly reportId: string;
  /** Reporting period */
  readonly period: {
    readonly from: string;
    readonly to: string;
  };
  /** Data fiduciary details */
  readonly dataFiduciary: {
    readonly id: string;
    readonly name: string;
  };
  /** Report generation timestamp */
  readonly generatedAt: string;
  /** Consent statistics */
  readonly consentStats: {
    readonly totalActive: number;
    readonly totalRevoked: number;
    readonly totalExpired: number;
    readonly averageRetentionDays: number;
  };
  /** Data access statistics */
  readonly accessStats: {
    readonly totalAccesses: number;
    readonly withinScopeAccesses: number;
    readonly outOfScopeAccesses: number;
    readonly complianceRate: number;
  };
  /** Data deletion statistics */
  readonly deletionStats: {
    readonly deletionRequestsReceived: number;
    readonly deletionsCompleted: number;
    readonly deletionsPending: number;
    readonly averageDeletionTimeHours: number;
  };
  /** Flagged incidents */
  readonly incidents: readonly ComplianceIncident[];
  /** Overall compliance score (0-100) */
  readonly complianceScore: number;
  /** Recommendations */
  readonly recommendations: readonly string[];
}

/** A compliance incident */
export interface ComplianceIncident {
  /** Incident ID */
  readonly incidentId: string;
  /** Severity */
  readonly severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  /** Description */
  readonly description: string;
  /** Related consent ID */
  readonly consentId: string | null;
  /** Timestamp */
  readonly timestamp: string;
  /** Resolution status */
  readonly status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'CLOSED';
}

// ---------------------------------------------------------------------------
// Input Schemas
// ---------------------------------------------------------------------------

export const CreateConsentArtifactSchema = z.object({
  dataPrincipalId: z.string().min(1),
  dataPrincipalName: z.string().min(1),
  dataPrincipalCategory: z.enum(['INDIVIDUAL', 'BUSINESS', 'MINOR']),
  identifierType: z.enum(['PAN', 'AADHAAR_MASKED', 'EMAIL', 'PHONE']),
  identifier: z.string().min(1),
  purposes: z.array(z.string()).min(1),
  dataTypes: z.array(z.string()).min(1),
  validityEndDate: z.string().datetime(),
  retentionPeriod: z.number().positive(),
  retentionUnit: z.enum(['DAYS', 'MONTHS', 'YEARS']),
  retentionOnExpiry: z.enum(['DELETE', 'ANONYMIZE']),
});

export type CreateConsentArtifactInput = z.infer<typeof CreateConsentArtifactSchema>;
