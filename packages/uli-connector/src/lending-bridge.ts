/**
 * @module @axiom/uli-connector/lending-bridge
 * ULI Lending Bridge: connects to the Unified Lending Interface
 * for submitting loan applications, tracking status across lenders,
 * and aggregating multi-lender responses.
 */

import type {
  LoanApplication,
  LoanApplicationStatus,
  LenderResponse,
  LoanOffer,
  CreateLoanApplicationInput,
  BorrowerProfile,
} from './types';
import { CreateLoanApplicationSchema } from './types';
import { generateId, IntegrationError } from '@axiom/shared';

// ---------------------------------------------------------------------------
// ULI Configuration
// ---------------------------------------------------------------------------

/** Configuration for the ULI Lending Bridge */
export interface ULIBridgeConfig {
  /** ULI API endpoint */
  readonly endpoint: string;
  /** API key for authentication */
  readonly apiKey: string;
  /** FIU (Financial Information User) ID */
  readonly fiuId: string;
  /** Request timeout in milliseconds */
  readonly timeoutMs: number;
}

const DEFAULT_CONFIG: ULIBridgeConfig = {
  endpoint: 'https://uli.rbi.org.in/api/v1',
  apiKey: '',
  fiuId: '',
  timeoutMs: 30_000,
};

// ---------------------------------------------------------------------------
// Lending Bridge
// ---------------------------------------------------------------------------

/**
 * ULI Lending Bridge.
 * Manages loan applications through the Unified Lending Interface,
 * enabling MSMEs and individuals to receive competitive loan offers
 * from multiple lenders based on their AA-sourced financial data.
 */
export class LendingBridge {
  private readonly config: ULIBridgeConfig;
  private readonly applications: Map<string, LoanApplication> = new Map();
  private connected: boolean = false;

  constructor(config?: Partial<ULIBridgeConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Connect to the ULI endpoint.
   */
  async connect(): Promise<void> {
    this.connected = true;
  }

  /**
   * Create and submit a new loan application through the ULI.
   *
   * @param input - Loan application details
   * @returns The created loan application
   *
   * @example
   * ```ts
   * const application = await bridge.submitApplication({
   *   productType: 'WORKING_CAPITAL',
   *   requestedAmount: 2500000,
   *   requestedTenureMonths: 36,
   *   loanPurpose: 'Working capital for inventory and payables management',
   *   borrowerType: 'COMPANY',
   *   borrowerName: 'ABC Technologies Pvt Ltd',
   *   borrowerPAN: 'AABCA1234B',
   *   borrowerGSTIN: '27AABCA1234B1ZA',
   *   borrowerEmail: 'finance@abc-tech.in',
   *   borrowerPhone: '9876543210',
   *   annualTurnover: 50000000,
   *   businessVintageMonths: 60,
   *   industryCode: '62',
   *   consentId: 'DPDP_consent123',
   *   financialPackageId: 'PKG_fin456',
   * });
   * ```
   */
  async submitApplication(input: CreateLoanApplicationInput): Promise<LoanApplication> {
    this.ensureConnected();

    const validated = CreateLoanApplicationSchema.parse(input);
    const applicationId = generateId('LOAN');
    const now = new Date().toISOString();

    const borrower: BorrowerProfile = {
      type: validated.borrowerType,
      name: validated.borrowerName,
      pan: validated.borrowerPAN,
      gstin: validated.borrowerGSTIN,
      udyamNumber: null,
      cin: null,
      email: validated.borrowerEmail,
      phone: validated.borrowerPhone,
      businessVintageMonths: validated.businessVintageMonths,
      annualTurnover: validated.annualTurnover,
      industryCode: validated.industryCode,
    };

    const application: LoanApplication = {
      applicationId,
      status: 'SUBMITTED',
      productType: validated.productType,
      requestedAmount: validated.requestedAmount,
      requestedTenureMonths: validated.requestedTenureMonths,
      loanPurpose: validated.loanPurpose,
      borrower,
      financialPackageId: validated.financialPackageId,
      consentId: validated.consentId,
      targetLenderIds: validated.targetLenderIds,
      lenderResponses: [],
      submittedAt: now,
      updatedAt: now,
      createdAt: now,
    };

    this.applications.set(applicationId, application);
    return application;
  }

  /**
   * Get the current status of a loan application.
   *
   * @param applicationId - The application ID
   * @returns Current application state, or null if not found
   */
  getApplication(applicationId: string): LoanApplication | null {
    return this.applications.get(applicationId) ?? null;
  }

  /**
   * Track application status across all lenders.
   * Polls the ULI for the latest lender responses and updates local state.
   *
   * @param applicationId - The application ID to track
   * @returns Updated application with latest lender responses
   */
  async trackApplicationStatus(applicationId: string): Promise<LoanApplication> {
    this.ensureConnected();

    const application = this.applications.get(applicationId);
    if (!application) {
      throw new IntegrationError(
        `Application "${applicationId}" not found`,
        { service: 'ULI', endpoint: '/applications/status', retryable: false },
      );
    }

    // In production: poll ULI API for lender responses
    // For now: return current state
    return application;
  }

  /**
   * Record a lender response for an application.
   * This is called when the ULI notifies of a lender's decision.
   *
   * @param applicationId - The application ID
   * @param response - The lender's response
   * @returns Updated application
   */
  recordLenderResponse(
    applicationId: string,
    response: LenderResponse,
  ): LoanApplication {
    const application = this.applications.get(applicationId);
    if (!application) {
      throw new Error(`Application "${applicationId}" not found`);
    }

    // Remove any existing response from the same lender
    const filteredResponses = application.lenderResponses.filter(
      (r) => r.lenderId !== response.lenderId,
    );

    const updatedApplication: LoanApplication = {
      ...application,
      lenderResponses: [...filteredResponses, response],
      status: this.deriveApplicationStatus(application, [...filteredResponses, response]),
      updatedAt: new Date().toISOString(),
    };

    this.applications.set(applicationId, updatedApplication);
    return updatedApplication;
  }

  /**
   * Aggregate and rank loan offers from multiple lenders.
   * Helps the borrower compare offers on key parameters.
   *
   * @param applicationId - The application ID
   * @returns Ranked offers with comparison
   */
  aggregateOffers(applicationId: string): {
    applicationId: string;
    totalResponses: number;
    offersReceived: number;
    declines: number;
    pending: number;
    rankedOffers: readonly {
      rank: number;
      lenderName: string;
      offer: LoanOffer;
      score: number;
      highlights: readonly string[];
    }[];
    bestOffer: {
      lenderName: string;
      offer: LoanOffer;
    } | null;
  } {
    const application = this.applications.get(applicationId);
    if (!application) {
      throw new Error(`Application "${applicationId}" not found`);
    }

    const responses = application.lenderResponses;
    const offers = responses.filter(
      (r): r is LenderResponse & { offer: LoanOffer } =>
        r.status === 'OFFER_MADE' && r.offer !== null,
    );
    const declines = responses.filter((r) => r.status === 'DECLINED').length;
    const pending = responses.filter((r) => r.status === 'PENDING').length;

    // Score and rank offers
    const scored = offers.map((r) => ({
      lenderName: r.lenderName,
      offer: r.offer,
      score: this.scoreOffer(r.offer, application.requestedAmount),
      highlights: this.getOfferHighlights(r.offer, application),
    }));

    scored.sort((a, b) => b.score - a.score);

    const rankedOffers = scored.map((s, i) => ({
      rank: i + 1,
      ...s,
    }));

    return {
      applicationId,
      totalResponses: responses.length,
      offersReceived: offers.length,
      declines,
      pending,
      rankedOffers,
      bestOffer: rankedOffers.length > 0
        ? { lenderName: rankedOffers[0]!.lenderName, offer: rankedOffers[0]!.offer }
        : null,
    };
  }

  /**
   * Cancel a loan application.
   *
   * @param applicationId - The application ID
   * @returns Updated application
   */
  cancelApplication(applicationId: string): LoanApplication {
    const application = this.applications.get(applicationId);
    if (!application) {
      throw new Error(`Application "${applicationId}" not found`);
    }

    if (application.status === 'DISBURSED') {
      throw new Error('Cannot cancel a disbursed loan application');
    }

    const updated: LoanApplication = {
      ...application,
      status: 'CANCELLED',
      updatedAt: new Date().toISOString(),
    };

    this.applications.set(applicationId, updated);
    return updated;
  }

  /**
   * Get all applications for a borrower.
   *
   * @param pan - The borrower's PAN
   * @returns Array of loan applications
   */
  getApplicationsByBorrower(pan: string): readonly LoanApplication[] {
    const results: LoanApplication[] = [];
    for (const app of this.applications.values()) {
      if (app.borrower.pan === pan) {
        results.push(app);
      }
    }
    return results.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  private ensureConnected(): void {
    if (!this.connected) {
      throw new IntegrationError(
        'Not connected to ULI. Call connect() first.',
        { service: 'ULI', endpoint: this.config.endpoint, retryable: false },
      );
    }
  }

  /**
   * Derive the overall application status from lender responses.
   */
  private deriveApplicationStatus(
    application: LoanApplication,
    responses: readonly LenderResponse[],
  ): LoanApplicationStatus {
    if (application.status === 'CANCELLED' || application.status === 'DISBURSED') {
      return application.status;
    }

    const hasOffer = responses.some((r) => r.status === 'OFFER_MADE');
    const allDeclined = responses.length > 0 && responses.every((r) => r.status === 'DECLINED');
    const needsInfo = responses.some((r) => r.additionalInfoRequired.length > 0);

    if (hasOffer) return 'CONDITIONALLY_APPROVED';
    if (allDeclined) return 'REJECTED';
    if (needsInfo) return 'ADDITIONAL_INFO_REQUIRED';

    return 'UNDER_REVIEW';
  }

  /**
   * Score a loan offer for ranking.
   * Higher score = better offer for the borrower.
   */
  private scoreOffer(offer: LoanOffer, requestedAmount: number): number {
    let score = 0;

    // Interest rate scoring (lower is better)
    if (offer.interestRatePercent < 10) score += 40;
    else if (offer.interestRatePercent < 14) score += 30;
    else if (offer.interestRatePercent < 18) score += 20;
    else score += 10;

    // Amount fulfillment (closer to requested is better)
    const fulfillmentRatio = offer.offeredAmount / requestedAmount;
    if (fulfillmentRatio >= 1) score += 25;
    else if (fulfillmentRatio >= 0.8) score += 20;
    else if (fulfillmentRatio >= 0.5) score += 10;

    // Processing fee (lower is better)
    if (offer.processingFeePercent < 1) score += 15;
    else if (offer.processingFeePercent < 2) score += 10;
    else score += 5;

    // No collateral preferred
    if (!offer.collateralRequired) score += 10;

    // Fewer conditions preferred
    if (offer.conditions.length < 3) score += 10;
    else if (offer.conditions.length < 5) score += 5;

    return score;
  }

  /**
   * Generate highlights for an offer.
   */
  private getOfferHighlights(offer: LoanOffer, application: LoanApplication): string[] {
    const highlights: string[] = [];

    if (offer.offeredAmount >= application.requestedAmount) {
      highlights.push('Full amount sanctioned');
    }

    if (offer.interestRatePercent < 12) {
      highlights.push(`Competitive rate: ${offer.interestRatePercent}% p.a.`);
    }

    if (!offer.collateralRequired) {
      highlights.push('No collateral required');
    }

    if (offer.processingFeePercent < 1) {
      highlights.push('Low processing fee');
    }

    if (offer.interestType === 'FIXED') {
      highlights.push('Fixed interest rate — predictable EMIs');
    }

    return highlights;
  }
}
