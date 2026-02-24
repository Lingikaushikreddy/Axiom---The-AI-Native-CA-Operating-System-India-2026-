/**
 * @module @axiom/gst-reconciler/risk-scorer
 * Vendor Risk Scorer for GST compliance assessment.
 * Analyzes filing history, compliance rates, GSTIN verification status,
 * and transaction patterns to categorize vendor risk as GREEN/AMBER/RED.
 */

import type {
  VendorRisk,
  RiskLevel,
  RiskFactor,
  MonthlyFilingStatus,
  Invoice,
} from './types';
import { generateId, calculatePercentage } from '@axiom/shared';

// ---------------------------------------------------------------------------
// Risk Scoring Configuration
// ---------------------------------------------------------------------------

/** Configurable thresholds for risk categorization */
export interface RiskScoringConfig {
  /** Green threshold: score below this is GREEN (default: 30) */
  readonly greenThreshold: number;
  /** Amber threshold: score below this is AMBER, above is RED (default: 60) */
  readonly amberThreshold: number;
  /** Weight for filing compliance in overall score (default: 0.35) */
  readonly filingComplianceWeight: number;
  /** Weight for filing delay in overall score (default: 0.25) */
  readonly filingDelayWeight: number;
  /** Weight for GSTIN status in overall score (default: 0.25) */
  readonly gstinStatusWeight: number;
  /** Weight for transaction concentration in overall score (default: 0.15) */
  readonly concentrationWeight: number;
  /** Minimum filing compliance rate to be considered low risk (default: 90%) */
  readonly minComplianceRate: number;
  /** Maximum average delay days to be considered low risk (default: 5) */
  readonly maxAcceptableDelayDays: number;
}

const DEFAULT_RISK_CONFIG: RiskScoringConfig = {
  greenThreshold: 30,
  amberThreshold: 60,
  filingComplianceWeight: 0.35,
  filingDelayWeight: 0.25,
  gstinStatusWeight: 0.25,
  concentrationWeight: 0.15,
  minComplianceRate: 90,
  maxAcceptableDelayDays: 5,
};

// ---------------------------------------------------------------------------
// Risk Scorer
// ---------------------------------------------------------------------------

/**
 * Vendor Risk Scorer.
 * Evaluates suppliers/vendors based on their GST compliance behavior
 * to determine ITC risk for the buyer.
 */
export class VendorRiskScorer {
  private readonly config: RiskScoringConfig;

  constructor(config?: Partial<RiskScoringConfig>) {
    this.config = { ...DEFAULT_RISK_CONFIG, ...config };
  }

  /**
   * Assess the risk of a single vendor based on their filing history and status.
   *
   * @param gstin - Vendor's GSTIN
   * @param vendorName - Vendor's name
   * @param filingHistory - Monthly filing status for the assessment period
   * @param gstinStatus - Current GSTIN verification status
   * @param invoices - Invoices from this vendor in the period
   * @param totalPurchases - Total purchase value across all vendors (for concentration calc)
   * @returns VendorRisk assessment
   *
   * @example
   * ```ts
   * const risk = scorer.assessVendor(
   *   '27AABCU9603R1ZJ',
   *   'ABC Supplies Pvt Ltd',
   *   filingHistory,
   *   'ACTIVE',
   *   vendorInvoices,
   *   totalPurchaseValue,
   * );
   * // risk.riskLevel = 'GREEN' | 'AMBER' | 'RED'
   * ```
   */
  assessVendor(
    gstin: string,
    vendorName: string,
    filingHistory: readonly MonthlyFilingStatus[],
    gstinStatus: 'ACTIVE' | 'SUSPENDED' | 'CANCELLED' | 'UNVERIFIED',
    invoices: readonly Invoice[],
    totalPurchases: number,
  ): VendorRisk {
    const riskFactors: RiskFactor[] = [];

    // Factor 1: Filing compliance rate
    const complianceScore = this.scoreFilingCompliance(filingHistory, riskFactors);

    // Factor 2: Filing delay analysis
    const delayScore = this.scoreFilingDelay(filingHistory, riskFactors);

    // Factor 3: GSTIN verification status
    const gstinScore = this.scoreGSTINStatus(gstinStatus, riskFactors);

    // Factor 4: Transaction concentration
    const vendorTransactionValue = invoices.reduce((sum, inv) => sum + inv.totalValue, 0);
    const concentrationScore = this.scoreConcentration(
      vendorTransactionValue,
      totalPurchases,
      riskFactors,
    );

    // Calculate overall risk score (0-100)
    const overallScore = Math.round(
      complianceScore * this.config.filingComplianceWeight +
      delayScore * this.config.filingDelayWeight +
      gstinScore * this.config.gstinStatusWeight +
      concentrationScore * this.config.concentrationWeight,
    );

    // Determine risk level
    const riskLevel = this.categorizeRisk(overallScore);

    // Calculate ITC at risk
    const itcAtRisk = this.calculateITCAtRisk(invoices, riskLevel);

    // Calculate filing compliance rate
    const filingComplianceRate = this.calculateFilingComplianceRate(filingHistory);
    const averageFilingDelayDays = this.calculateAverageDelay(filingHistory);

    return {
      gstin,
      vendorName,
      riskLevel,
      riskScore: overallScore,
      filingComplianceRate,
      averageFilingDelayDays,
      gstinStatus,
      filingHistory,
      totalTransactionValue: vendorTransactionValue,
      itcAtRisk,
      riskFactors,
      assessedAt: new Date().toISOString(),
    };
  }

  /**
   * Assess risk for multiple vendors in bulk.
   * Returns vendors sorted by risk score (highest risk first).
   *
   * @param vendors - Array of vendor data
   * @param totalPurchases - Total purchase value across all vendors
   * @returns Array of VendorRisk assessments, sorted by risk (descending)
   */
  assessBulk(
    vendors: readonly {
      gstin: string;
      vendorName: string;
      filingHistory: readonly MonthlyFilingStatus[];
      gstinStatus: 'ACTIVE' | 'SUSPENDED' | 'CANCELLED' | 'UNVERIFIED';
      invoices: readonly Invoice[];
    }[],
    totalPurchases: number,
  ): VendorRisk[] {
    return vendors
      .map((v) =>
        this.assessVendor(
          v.gstin,
          v.vendorName,
          v.filingHistory,
          v.gstinStatus,
          v.invoices,
          totalPurchases,
        ),
      )
      .sort((a, b) => b.riskScore - a.riskScore);
  }

  /**
   * Get the risk distribution summary.
   *
   * @param assessments - Array of vendor risk assessments
   * @returns Distribution of vendors across risk categories
   */
  getRiskDistribution(assessments: readonly VendorRisk[]): {
    green: { count: number; totalValue: number; itcAtRisk: number };
    amber: { count: number; totalValue: number; itcAtRisk: number };
    red: { count: number; totalValue: number; itcAtRisk: number };
  } {
    const distribution = {
      green: { count: 0, totalValue: 0, itcAtRisk: 0 },
      amber: { count: 0, totalValue: 0, itcAtRisk: 0 },
      red: { count: 0, totalValue: 0, itcAtRisk: 0 },
    };

    for (const assessment of assessments) {
      const bucket = assessment.riskLevel.toLowerCase() as 'green' | 'amber' | 'red';
      distribution[bucket].count++;
      distribution[bucket].totalValue += assessment.totalTransactionValue;
      distribution[bucket].itcAtRisk += assessment.itcAtRisk;
    }

    return distribution;
  }

  // ---------------------------------------------------------------------------
  // Private Scoring Methods
  // ---------------------------------------------------------------------------

  /**
   * Score filing compliance (0-100, higher = worse).
   */
  private scoreFilingCompliance(
    history: readonly MonthlyFilingStatus[],
    factors: RiskFactor[],
  ): number {
    if (history.length === 0) {
      factors.push({
        factor: 'No filing history',
        impact: 80,
        description: 'No filing history available. Cannot assess compliance.',
      });
      return 80;
    }

    const totalMonths = history.length;
    const filedMonths = history.filter((h) => h.gstr1Filed && h.gstr3bFiled).length;
    const complianceRate = calculatePercentage(filedMonths, totalMonths);

    let score: number;
    if (complianceRate >= this.config.minComplianceRate) {
      score = 10;
    } else if (complianceRate >= 75) {
      score = 40;
    } else if (complianceRate >= 50) {
      score = 70;
    } else {
      score = 95;
    }

    if (complianceRate < this.config.minComplianceRate) {
      factors.push({
        factor: 'Low filing compliance',
        impact: score,
        description: `Filing compliance rate is ${complianceRate}% (expected ≥${this.config.minComplianceRate}%). Filed ${filedMonths}/${totalMonths} months.`,
      });
    }

    return score;
  }

  /**
   * Score average filing delay (0-100, higher = worse).
   */
  private scoreFilingDelay(
    history: readonly MonthlyFilingStatus[],
    factors: RiskFactor[],
  ): number {
    const avgDelay = this.calculateAverageDelay(history);

    let score: number;
    if (avgDelay <= this.config.maxAcceptableDelayDays) {
      score = 5;
    } else if (avgDelay <= 15) {
      score = 30;
    } else if (avgDelay <= 30) {
      score = 60;
    } else {
      score = 90;
    }

    if (avgDelay > this.config.maxAcceptableDelayDays) {
      factors.push({
        factor: 'Filing delays',
        impact: score,
        description: `Average filing delay is ${avgDelay.toFixed(1)} days (acceptable: ≤${this.config.maxAcceptableDelayDays} days).`,
      });
    }

    return score;
  }

  /**
   * Score GSTIN verification status (0-100, higher = worse).
   */
  private scoreGSTINStatus(
    status: 'ACTIVE' | 'SUSPENDED' | 'CANCELLED' | 'UNVERIFIED',
    factors: RiskFactor[],
  ): number {
    switch (status) {
      case 'ACTIVE':
        return 0;
      case 'SUSPENDED': {
        factors.push({
          factor: 'GSTIN Suspended',
          impact: 80,
          description: 'Vendor GSTIN is currently suspended. ITC claims may be disallowed.',
        });
        return 80;
      }
      case 'CANCELLED': {
        factors.push({
          factor: 'GSTIN Cancelled',
          impact: 100,
          description: 'Vendor GSTIN has been cancelled. No ITC can be claimed on invoices post-cancellation.',
        });
        return 100;
      }
      case 'UNVERIFIED': {
        factors.push({
          factor: 'GSTIN Unverified',
          impact: 50,
          description: 'GSTIN verification pending. Verify on GST portal before claiming ITC.',
        });
        return 50;
      }
    }
  }

  /**
   * Score transaction concentration (0-100, higher = worse).
   */
  private scoreConcentration(
    vendorValue: number,
    totalPurchases: number,
    factors: RiskFactor[],
  ): number {
    if (totalPurchases === 0) return 0;

    const concentration = calculatePercentage(vendorValue, totalPurchases);

    let score: number;
    if (concentration <= 10) {
      score = 5;
    } else if (concentration <= 25) {
      score = 20;
    } else if (concentration <= 50) {
      score = 50;
    } else {
      score = 80;
      factors.push({
        factor: 'High vendor concentration',
        impact: score,
        description: `${concentration}% of total purchases from a single vendor. Diversify supply chain.`,
      });
    }

    return score;
  }

  /**
   * Categorize the overall risk score into a risk level.
   */
  private categorizeRisk(score: number): RiskLevel {
    if (score < this.config.greenThreshold) return 'GREEN';
    if (score < this.config.amberThreshold) return 'AMBER';
    return 'RED';
  }

  /**
   * Calculate ITC at risk based on risk level and invoices.
   */
  private calculateITCAtRisk(invoices: readonly Invoice[], riskLevel: RiskLevel): number {
    const totalITC = invoices.reduce(
      (sum, inv) => sum + inv.cgstAmount + inv.sgstAmount + inv.igstAmount + inv.cessAmount,
      0,
    );

    switch (riskLevel) {
      case 'GREEN': return 0;
      case 'AMBER': return Math.round(totalITC * 0.25); // 25% of ITC at risk
      case 'RED': return totalITC; // 100% of ITC at risk
    }
  }

  /**
   * Calculate overall filing compliance rate.
   */
  private calculateFilingComplianceRate(history: readonly MonthlyFilingStatus[]): number {
    if (history.length === 0) return 0;
    const compliant = history.filter((h) => h.gstr1Filed && h.gstr3bFiled).length;
    return calculatePercentage(compliant, history.length);
  }

  /**
   * Calculate average filing delay in days.
   */
  private calculateAverageDelay(history: readonly MonthlyFilingStatus[]): number {
    if (history.length === 0) return 0;
    const totalDelay = history.reduce((sum, h) => sum + h.daysDelayed, 0);
    return totalDelay / history.length;
  }
}
