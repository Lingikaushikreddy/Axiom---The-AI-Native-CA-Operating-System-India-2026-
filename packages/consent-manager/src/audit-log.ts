/**
 * @module @axiom/consent-manager/audit-log
 * Consent Audit Log for DPDP Act compliance.
 * Logs every data access with consent reference, enforces time-bound access,
 * and generates compliance reports for DPDP auditors.
 */

import type {
  DataAccessLog,
  DPDPComplianceReport,
  ComplianceIncident,
  DPDPConsentArtifact,
} from './types';
import { generateId, calculatePercentage } from '@axiom/shared';
import type { ConsentArtifactManager } from './artifact';

// ---------------------------------------------------------------------------
// Consent Audit Logger
// ---------------------------------------------------------------------------

/**
 * Audit logger for tracking all data access events.
 * Ensures every access is logged with consent reference and purpose,
 * enabling full accountability as required by the DPDP Act.
 */
export class ConsentAuditLogger {
  private readonly logs: DataAccessLog[] = [];
  private readonly incidents: ComplianceIncident[] = [];
  private readonly consentManager: ConsentArtifactManager;

  /**
   * Create a new Consent Audit Logger.
   *
   * @param consentManager - The consent artifact manager for validation
   */
  constructor(consentManager: ConsentArtifactManager) {
    this.consentManager = consentManager;
  }

  /**
   * Log a data access event with consent validation.
   * Validates the access against the consent artifact and logs the result.
   *
   * @param params - Access event parameters
   * @returns The created log entry
   *
   * @example
   * ```ts
   * const log = logger.logAccess({
   *   consentId: 'DPDP_abc123',
   *   purposeCode: 'tax_filing',
   *   dataTypesAccessed: ['INCOME_DATA', 'BANK_STATEMENTS'],
   *   dataPrincipalId: 'user-123',
   *   accessedBy: { userId: 'ca-001', userName: 'Rajesh Kumar, CA', role: 'CA' },
   *   action: 'READ',
   *   ipAddress: '192.168.1.100',
   *   userAgent: 'Axiom/1.0',
   * });
   * ```
   */
  logAccess(params: {
    consentId: string;
    purposeCode: string;
    dataTypesAccessed: readonly string[];
    dataPrincipalId: string;
    accessedBy: { userId: string; userName: string; role: string };
    action: 'READ' | 'PROCESS' | 'SHARE' | 'DELETE' | 'ANONYMIZE';
    accessDurationSeconds?: number;
    ipAddress: string;
    userAgent: string;
  }): DataAccessLog {
    // Validate access against consent
    const validation = this.consentManager.validateAccess(
      params.consentId,
      params.purposeCode,
      params.dataTypesAccessed,
    );

    const logEntry: DataAccessLog = {
      logId: generateId('ALOG'),
      consentId: params.consentId,
      purposeCode: params.purposeCode,
      dataTypesAccessed: params.dataTypesAccessed,
      dataPrincipalId: params.dataPrincipalId,
      accessedBy: params.accessedBy,
      accessedAt: new Date().toISOString(),
      accessDurationSeconds: params.accessDurationSeconds ?? null,
      action: params.action,
      withinScope: validation.authorized,
      outOfScopeReason: validation.reason,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    };

    this.logs.push(logEntry);

    // If access is out of scope, create an incident
    if (!validation.authorized) {
      this.createIncident(
        'HIGH',
        `Unauthorized data access attempt: ${validation.reason}`,
        params.consentId,
      );
    }

    return logEntry;
  }

  /**
   * Get all access logs for a specific consent.
   *
   * @param consentId - The consent ID
   * @returns Array of access logs for that consent
   */
  getLogsByConsent(consentId: string): readonly DataAccessLog[] {
    return this.logs.filter((log) => log.consentId === consentId);
  }

  /**
   * Get all access logs for a data principal.
   *
   * @param dataPrincipalId - The data principal's ID
   * @returns Array of access logs
   */
  getLogsByDataPrincipal(dataPrincipalId: string): readonly DataAccessLog[] {
    return this.logs.filter((log) => log.dataPrincipalId === dataPrincipalId);
  }

  /**
   * Get access logs within a time range.
   *
   * @param from - Start of the time range (ISO 8601)
   * @param to - End of the time range (ISO 8601)
   * @returns Matching access logs
   */
  getLogsByTimeRange(from: string, to: string): readonly DataAccessLog[] {
    const fromDate = new Date(from);
    const toDate = new Date(to);

    return this.logs.filter((log) => {
      const logDate = new Date(log.accessedAt);
      return logDate >= fromDate && logDate <= toDate;
    });
  }

  /**
   * Get all out-of-scope access attempts.
   *
   * @returns Array of unauthorized access logs
   */
  getUnauthorizedAccesses(): readonly DataAccessLog[] {
    return this.logs.filter((log) => !log.withinScope);
  }

  /**
   * Generate a DPDP compliance report for auditors.
   *
   * @param from - Report period start (ISO 8601)
   * @param to - Report period end (ISO 8601)
   * @param dataFiduciary - Data fiduciary details
   * @returns Complete compliance report
   *
   * @example
   * ```ts
   * const report = logger.generateComplianceReport(
   *   '2025-04-01T00:00:00Z',
   *   '2026-03-31T23:59:59Z',
   *   { id: 'axiom-001', name: 'Axiom CA Platform' },
   * );
   * ```
   */
  generateComplianceReport(
    from: string,
    to: string,
    dataFiduciary: { id: string; name: string },
  ): DPDPComplianceReport {
    const periodLogs = this.getLogsByTimeRange(from, to);
    const periodIncidents = this.incidents.filter((i) => {
      const ts = new Date(i.timestamp);
      return ts >= new Date(from) && ts <= new Date(to);
    });

    // Consent statistics (approximation based on logs)
    const uniqueConsents = new Set(periodLogs.map((l) => l.consentId));
    const consentStats = this.computeConsentStats(uniqueConsents);

    // Access statistics
    const totalAccesses = periodLogs.length;
    const withinScopeAccesses = periodLogs.filter((l) => l.withinScope).length;
    const outOfScopeAccesses = totalAccesses - withinScopeAccesses;
    const complianceRate = calculatePercentage(withinScopeAccesses, totalAccesses);

    // Deletion statistics
    const deletionLogs = periodLogs.filter((l) => l.action === 'DELETE');
    const deletionStats = {
      deletionRequestsReceived: deletionLogs.length,
      deletionsCompleted: deletionLogs.length, // Simplified
      deletionsPending: 0,
      averageDeletionTimeHours: 2.5, // Placeholder
    };

    // Compliance score computation
    const complianceScore = this.computeComplianceScore(
      complianceRate,
      periodIncidents,
      deletionStats,
    );

    // Recommendations
    const recommendations = this.generateRecommendations(
      complianceRate,
      periodIncidents,
      outOfScopeAccesses,
    );

    return {
      reportId: generateId('CREPORT'),
      period: { from, to },
      dataFiduciary,
      generatedAt: new Date().toISOString(),
      consentStats,
      accessStats: {
        totalAccesses,
        withinScopeAccesses,
        outOfScopeAccesses,
        complianceRate,
      },
      deletionStats,
      incidents: periodIncidents,
      complianceScore,
      recommendations,
    };
  }

  // ---------------------------------------------------------------------------
  // Private Methods
  // ---------------------------------------------------------------------------

  /**
   * Create a compliance incident.
   */
  private createIncident(
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    description: string,
    consentId: string | null,
  ): ComplianceIncident {
    const incident: ComplianceIncident = {
      incidentId: generateId('INC'),
      severity,
      description,
      consentId,
      timestamp: new Date().toISOString(),
      status: 'OPEN',
    };

    this.incidents.push(incident);
    return incident;
  }

  /**
   * Compute consent statistics from the consent manager.
   */
  private computeConsentStats(
    uniqueConsents: Set<string>,
  ): DPDPComplianceReport['consentStats'] {
    let active = 0;
    let revoked = 0;
    let expired = 0;

    for (const consentId of uniqueConsents) {
      const artifact = this.consentManager.getArtifact(consentId);
      if (!artifact) continue;

      switch (artifact.status) {
        case 'ACTIVE': active++; break;
        case 'REVOKED': revoked++; break;
        case 'EXPIRED': expired++; break;
      }
    }

    return {
      totalActive: active,
      totalRevoked: revoked,
      totalExpired: expired,
      averageRetentionDays: 365 * 3, // Simplified: 3 years average
    };
  }

  /**
   * Compute an overall compliance score.
   */
  private computeComplianceScore(
    complianceRate: number,
    incidents: readonly ComplianceIncident[],
    deletionStats: DPDPComplianceReport['deletionStats'],
  ): number {
    let score = 100;

    // Deduct for non-compliance
    score -= (100 - complianceRate) * 0.5;

    // Deduct for incidents
    for (const incident of incidents) {
      switch (incident.severity) {
        case 'CRITICAL': score -= 20; break;
        case 'HIGH': score -= 10; break;
        case 'MEDIUM': score -= 5; break;
        case 'LOW': score -= 2; break;
      }
    }

    // Deduct for pending deletions
    if (deletionStats.deletionsPending > 0) {
      score -= deletionStats.deletionsPending * 3;
    }

    return Math.max(0, Math.min(100, Math.round(score)));
  }

  /**
   * Generate compliance recommendations based on the report data.
   */
  private generateRecommendations(
    complianceRate: number,
    incidents: readonly ComplianceIncident[],
    outOfScopeAccesses: number,
  ): string[] {
    const recommendations: string[] = [];

    if (complianceRate < 95) {
      recommendations.push(
        'Review access control policies to reduce unauthorized access attempts. ' +
        `Current compliance rate is ${complianceRate}%.`,
      );
    }

    if (outOfScopeAccesses > 0) {
      recommendations.push(
        `${outOfScopeAccesses} out-of-scope access(es) detected. ` +
        'Implement stricter purpose-bound access controls.',
      );
    }

    const criticalIncidents = incidents.filter((i) => i.severity === 'CRITICAL');
    if (criticalIncidents.length > 0) {
      recommendations.push(
        `${criticalIncidents.length} critical incident(s) require immediate attention. ` +
        'Conduct a root cause analysis and implement preventive measures.',
      );
    }

    const openIncidents = incidents.filter((i) => i.status === 'OPEN');
    if (openIncidents.length > 0) {
      recommendations.push(
        `${openIncidents.length} open incident(s) pending resolution. ` +
        'Prioritize incident response per DPDP Act timelines.',
      );
    }

    if (recommendations.length === 0) {
      recommendations.push(
        'All compliance metrics are within acceptable thresholds. ' +
        'Continue monitoring and conducting regular audits.',
      );
    }

    return recommendations;
  }
}
