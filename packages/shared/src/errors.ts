/**
 * @module @axiom/shared/errors
 * Custom error hierarchy for the Axiom platform.
 * All errors extend AxiomError and carry structured metadata
 * for logging, telemetry, and user-facing messages.
 */

/** Severity levels for error classification */
export type ErrorSeverity = 'low' | 'medium' | 'high' | 'critical';

/** Error category for routing and handling */
export type ErrorCategory =
  | 'validation'
  | 'consent'
  | 'compliance'
  | 'authentication'
  | 'authorization'
  | 'integration'
  | 'computation'
  | 'blockchain'
  | 'rate_limit'
  | 'internal';

/**
 * Base error class for all Axiom platform errors.
 * Provides structured metadata for observability and error handling.
 */
export class AxiomError extends Error {
  /** Machine-readable error code (e.g., "TAX_COMPUTATION_OVERFLOW") */
  public readonly code: string;

  /** Error severity for alerting and prioritization */
  public readonly severity: ErrorSeverity;

  /** Error category for routing */
  public readonly category: ErrorCategory;

  /** ISO timestamp of when the error occurred */
  public readonly timestamp: string;

  /** Optional correlation ID for distributed tracing */
  public readonly correlationId: string | undefined;

  /** Optional structured metadata for debugging */
  public readonly metadata: Record<string, unknown>;

  constructor(
    message: string,
    options: {
      code: string;
      severity?: ErrorSeverity;
      category?: ErrorCategory;
      correlationId?: string;
      metadata?: Record<string, unknown>;
      cause?: Error;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = 'AxiomError';
    this.code = options.code;
    this.severity = options.severity ?? 'medium';
    this.category = options.category ?? 'internal';
    this.timestamp = new Date().toISOString();
    this.correlationId = options.correlationId;
    this.metadata = options.metadata ?? {};

    // Maintain proper prototype chain
    Object.setPrototypeOf(this, new.target.prototype);
  }

  /**
   * Serialize the error to a structured JSON object for logging.
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      severity: this.severity,
      category: this.category,
      timestamp: this.timestamp,
      correlationId: this.correlationId,
      metadata: this.metadata,
      stack: this.stack,
      cause: this.cause instanceof Error ? this.cause.message : undefined,
    };
  }
}

/**
 * Validation error for input/schema validation failures.
 * Used when user-supplied data fails Zod or business rule validation.
 */
export class ValidationError extends AxiomError {
  /** The field(s) that failed validation */
  public readonly fields: ReadonlyArray<{
    field: string;
    message: string;
    received: unknown;
  }>;

  constructor(
    message: string,
    fields: ReadonlyArray<{ field: string; message: string; received: unknown }>,
    options?: {
      correlationId?: string;
      metadata?: Record<string, unknown>;
      cause?: Error;
    },
  ) {
    super(message, {
      code: 'VALIDATION_ERROR',
      severity: 'low',
      category: 'validation',
      ...options,
      metadata: {
        ...options?.metadata,
        fieldCount: fields.length,
        fieldNames: fields.map((f) => f.field),
      },
    });
    this.name = 'ValidationError';
    this.fields = fields;
  }
}

/**
 * Consent error for DPDP Act compliance violations.
 * Raised when data access occurs without valid consent or when consent is revoked.
 */
export class ConsentError extends AxiomError {
  /** The consent artifact ID involved, if available */
  public readonly consentId: string | undefined;

  /** The purpose for which consent was sought */
  public readonly purpose: string;

  /** The data types involved in the consent violation */
  public readonly dataTypes: readonly string[];

  constructor(
    message: string,
    options: {
      consentId?: string;
      purpose: string;
      dataTypes: readonly string[];
      correlationId?: string;
      metadata?: Record<string, unknown>;
      cause?: Error;
    },
  ) {
    super(message, {
      code: 'CONSENT_VIOLATION',
      severity: 'critical',
      category: 'consent',
      correlationId: options.correlationId,
      cause: options.cause,
      metadata: {
        ...options.metadata,
        consentId: options.consentId,
        purpose: options.purpose,
        dataTypes: options.dataTypes,
      },
    });
    this.name = 'ConsentError';
    this.consentId = options.consentId;
    this.purpose = options.purpose;
    this.dataTypes = options.dataTypes;
  }
}

/**
 * Compliance error for regulatory compliance failures.
 * Covers GST filing, income tax, BRSR, and other regulatory obligations.
 */
export class ComplianceError extends AxiomError {
  /** The regulation or act being violated */
  public readonly regulation: string;

  /** The specific section or rule reference */
  public readonly sectionReference: string;

  /** Deadline associated with the compliance requirement, if applicable */
  public readonly deadline: Date | undefined;

  /** Potential penalty amount in INR, if calculable */
  public readonly potentialPenalty: number | undefined;

  constructor(
    message: string,
    options: {
      regulation: string;
      sectionReference: string;
      deadline?: Date;
      potentialPenalty?: number;
      correlationId?: string;
      metadata?: Record<string, unknown>;
      cause?: Error;
    },
  ) {
    super(message, {
      code: 'COMPLIANCE_VIOLATION',
      severity: 'high',
      category: 'compliance',
      correlationId: options.correlationId,
      cause: options.cause,
      metadata: {
        ...options.metadata,
        regulation: options.regulation,
        sectionReference: options.sectionReference,
        deadline: options.deadline?.toISOString(),
        potentialPenalty: options.potentialPenalty,
      },
    });
    this.name = 'ComplianceError';
    this.regulation = options.regulation;
    this.sectionReference = options.sectionReference;
    this.deadline = options.deadline;
    this.potentialPenalty = options.potentialPenalty;
  }
}

/**
 * Integration error for failures communicating with external services.
 * Covers AA endpoints, GST portal, blockchain nodes, ULI, etc.
 */
export class IntegrationError extends AxiomError {
  /** The external service that failed */
  public readonly service: string;

  /** The endpoint or API that was called */
  public readonly endpoint: string;

  /** HTTP status code if applicable */
  public readonly httpStatus: number | undefined;

  /** Whether the error is retryable */
  public readonly retryable: boolean;

  /** Suggested retry delay in milliseconds */
  public readonly retryAfterMs: number | undefined;

  constructor(
    message: string,
    options: {
      service: string;
      endpoint: string;
      httpStatus?: number;
      retryable?: boolean;
      retryAfterMs?: number;
      correlationId?: string;
      metadata?: Record<string, unknown>;
      cause?: Error;
    },
  ) {
    super(message, {
      code: 'INTEGRATION_ERROR',
      severity: 'high',
      category: 'integration',
      correlationId: options.correlationId,
      cause: options.cause,
      metadata: {
        ...options.metadata,
        service: options.service,
        endpoint: options.endpoint,
        httpStatus: options.httpStatus,
      },
    });
    this.name = 'IntegrationError';
    this.service = options.service;
    this.endpoint = options.endpoint;
    this.httpStatus = options.httpStatus;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs;
  }
}

/**
 * Authentication error for identity verification failures.
 */
export class AuthenticationError extends AxiomError {
  constructor(
    message: string,
    options?: {
      correlationId?: string;
      metadata?: Record<string, unknown>;
      cause?: Error;
    },
  ) {
    super(message, {
      code: 'AUTHENTICATION_FAILED',
      severity: 'high',
      category: 'authentication',
      ...options,
    });
    this.name = 'AuthenticationError';
  }
}

/**
 * Authorization error for insufficient permissions.
 */
export class AuthorizationError extends AxiomError {
  /** The action that was denied */
  public readonly action: string;

  /** The resource that was being accessed */
  public readonly resource: string;

  constructor(
    message: string,
    options: {
      action: string;
      resource: string;
      correlationId?: string;
      metadata?: Record<string, unknown>;
      cause?: Error;
    },
  ) {
    super(message, {
      code: 'AUTHORIZATION_DENIED',
      severity: 'high',
      category: 'authorization',
      correlationId: options.correlationId,
      cause: options.cause,
      metadata: {
        ...options.metadata,
        action: options.action,
        resource: options.resource,
      },
    });
    this.name = 'AuthorizationError';
    this.action = options.action;
    this.resource = options.resource;
  }
}

/**
 * Type guard to check if an unknown error is an AxiomError.
 */
export function isAxiomError(error: unknown): error is AxiomError {
  return error instanceof AxiomError;
}

/**
 * Type guard to check if an error is of a specific category.
 */
export function isErrorCategory(error: unknown, category: ErrorCategory): boolean {
  return isAxiomError(error) && error.category === category;
}
