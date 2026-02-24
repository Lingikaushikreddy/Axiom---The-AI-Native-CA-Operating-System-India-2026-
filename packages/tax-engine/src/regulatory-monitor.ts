/**
 * @module @axiom/tax-engine/regulatory-monitor
 * Monitors CBDT (Central Board of Direct Taxes) notifications and
 * propagates rule changes through the tax computation system.
 *
 * Provides notification parsing, rule cascade propagation, and
 * version tracking for regulatory changes under the Income Tax Act 2025.
 */

import type {
  CBDTNotification,
  NotificationType,
  RuleVersion,
  RuleCascade,
} from './types';

// ---------------------------------------------------------------------------
// Section Dependency Graph
// ---------------------------------------------------------------------------

/**
 * Dependency graph: when a section changes, which other sections are affected.
 * Key = section being modified, Value = sections that depend on it.
 */
const SECTION_DEPENDENCIES: ReadonlyMap<string, readonly string[]> = new Map([
  // Salary computation changes cascade to TDS sections
  ['17', ['19(1)', '393(1)', '396']],
  ['19(1)', ['263(1)']],

  // Deduction changes cascade to computation and return filing
  ['123', ['263(1)', '457', '458']],
  ['124', ['263(1)']],
  ['125', ['263(1)']],
  ['126', ['263(1)']],

  // Capital gains rate changes cascade to TDS provisions
  ['67(1)', ['394', '263(1)']],
  ['67(2)', ['394', '263(1)']],
  ['67(3)', ['394', '263(1)']],

  // TDS changes cascade to return filing and interest provisions
  ['393(1)', ['263(1)', '457']],
  ['394', ['263(1)', '457']],
  ['396', ['263(1)', '457']],

  // Presumptive taxation changes cascade to audit and return provisions
  ['58(1)', ['263(1)', '457', '458']],
  ['58(2)', ['263(1)', '457', '458']],

  // Late fee/penalty changes are end-of-chain
  ['457', []],
  ['458', []],
  ['460', []],
]);

/**
 * Map sections to computation areas affected.
 */
const SECTION_COMPUTATION_IMPACT: ReadonlyMap<string, readonly string[]> = new Map([
  ['17', ['salary_computation', 'gross_total_income']],
  ['19(1)', ['standard_deduction', 'salary_computation']],
  ['23(1)(b)', ['house_property_computation']],
  ['67(1)', ['capital_gains_tax', 'special_rate_tax']],
  ['67(2)', ['capital_gains_tax', 'special_rate_tax']],
  ['67(3)', ['capital_gains_tax', 'special_rate_tax']],
  ['123', ['deductions', 'taxable_income']],
  ['124', ['deductions', 'taxable_income']],
  ['58(1)', ['business_income', 'presumptive_taxation']],
  ['58(2)', ['professional_income', 'presumptive_taxation']],
  ['393(1)', ['tds_computation']],
  ['394', ['tds_computation']],
  ['396', ['tds_computation']],
  ['457', ['interest_computation']],
  ['458', ['advance_tax_interest']],
  ['460', ['late_fee_computation']],
]);

// ---------------------------------------------------------------------------
// Notification Parser Interface
// ---------------------------------------------------------------------------

/**
 * Interface for parsing CBDT notifications from various source formats.
 * Implementors can parse from HTML, PDF text, or structured API responses.
 */
export interface NotificationParser {
  /**
   * Parse a raw notification source into a structured CBDTNotification.
   * @param source - Raw notification content (HTML, text, or JSON)
   * @param sourceFormat - Format of the source content
   * @returns Parsed notification, or null if parsing fails
   */
  parse(
    source: string,
    sourceFormat: 'html' | 'text' | 'json',
  ): CBDTNotification | null;

  /**
   * Extract affected sections from notification text.
   * @param notificationText - The notification body text
   * @returns Array of section references found in the text
   */
  extractAffectedSections(notificationText: string): string[];
}

// ---------------------------------------------------------------------------
// Default Notification Parser Implementation
// ---------------------------------------------------------------------------

/**
 * Default implementation of the NotificationParser.
 * Uses regex-based extraction for section references from CBDT notifications.
 */
export class DefaultNotificationParser implements NotificationParser {
  /** Regex patterns for identifying section references in notification text */
  private static readonly SECTION_PATTERNS: readonly RegExp[] = [
    /(?:section|sec\.?)\s+(\d+[A-Z]*(?:\(\d+[A-Z]*\))?)/gi,
    /(?:u\/s|under section)\s+(\d+[A-Z]*(?:\(\d+[A-Z]*\))?)/gi,
    /(?:rule|Rule)\s+(\d+[A-Z]*)/gi,
  ];

  /** @inheritdoc */
  parse(source: string, sourceFormat: 'html' | 'text' | 'json'): CBDTNotification | null {
    if (sourceFormat === 'json') {
      return this.parseJSON(source);
    }

    const text = sourceFormat === 'html' ? this.stripHTML(source) : source;
    return this.parseText(text);
  }

  /** @inheritdoc */
  extractAffectedSections(notificationText: string): string[] {
    const sections = new Set<string>();

    for (const pattern of DefaultNotificationParser.SECTION_PATTERNS) {
      // Reset regex state for each iteration
      const regex = new RegExp(pattern.source, pattern.flags);
      let match: RegExpExecArray | null;

      while ((match = regex.exec(notificationText)) !== null) {
        if (match[1]) {
          sections.add(match[1].toUpperCase());
        }
      }
    }

    return Array.from(sections).sort();
  }

  /**
   * Parse a JSON-formatted notification.
   */
  private parseJSON(source: string): CBDTNotification | null {
    try {
      const parsed = JSON.parse(source) as Record<string, unknown>;

      return {
        notificationId: String(parsed['notificationId'] ?? ''),
        type: (parsed['type'] as NotificationType) ?? 'notification',
        number: String(parsed['number'] ?? ''),
        dateIssued: String(parsed['dateIssued'] ?? ''),
        subject: String(parsed['subject'] ?? ''),
        affectedSections: Array.isArray(parsed['affectedSections'])
          ? (parsed['affectedSections'] as string[])
          : [],
        summary: String(parsed['summary'] ?? ''),
        effectiveDate: String(parsed['effectiveDate'] ?? ''),
        sourceUrl: String(parsed['sourceUrl'] ?? ''),
        supersedes: parsed['supersedes'] ? String(parsed['supersedes']) : null,
      };
    } catch {
      return null;
    }
  }

  /**
   * Parse a text-formatted notification.
   * Extracts structured data using pattern matching.
   */
  private parseText(text: string): CBDTNotification | null {
    const notificationNumberMatch = text.match(
      /(?:Notification|Circular)\s+No\.?\s*([\d/]+[-\d]*)/i,
    );
    const dateMatch = text.match(
      /(?:dated?|issued on)\s+(\d{1,2}[./\-]\d{1,2}[./\-]\d{2,4})/i,
    );
    const subjectMatch = text.match(
      /(?:subject|sub|regarding|re)[:.]?\s*(.+?)(?:\n|$)/i,
    );

    if (!notificationNumberMatch) {
      return null;
    }

    const affectedSections = this.extractAffectedSections(text);

    return {
      notificationId: `CBDT-${notificationNumberMatch[1]?.replace(/\//g, '-') ?? 'UNKNOWN'}`,
      type: this.inferNotificationType(text),
      number: notificationNumberMatch[1] ?? '',
      dateIssued: dateMatch?.[1] ?? '',
      subject: subjectMatch?.[1]?.trim() ?? 'Subject not extracted',
      affectedSections,
      summary: text.substring(0, 500),
      effectiveDate: '',
      sourceUrl: '',
      supersedes: null,
    };
  }

  /**
   * Infer the notification type from the text content.
   */
  private inferNotificationType(text: string): NotificationType {
    const lowerText = text.toLowerCase();
    if (lowerText.includes('circular')) return 'circular';
    if (lowerText.includes('press release')) return 'press_release';
    if (lowerText.includes('order')) return 'order';
    if (lowerText.includes('amendment')) return 'amendment';
    return 'notification';
  }

  /**
   * Strip HTML tags from content.
   */
  private stripHTML(html: string): string {
    return html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

// ---------------------------------------------------------------------------
// Rule Cascade Engine
// ---------------------------------------------------------------------------

/**
 * Propagate the impact of a notification that modifies a section.
 * Traverses the dependency graph to find all cascaded effects.
 *
 * @param notification - The CBDT notification causing the change
 * @returns RuleCascade describing all sections and computations affected
 *
 * @example
 * ```ts
 * const cascade = propagateRuleChange(notification);
 * // cascade.cascadedSections = ['263(1)', '457', ...]
 * // cascade.affectedComputations = ['salary_computation', 'gross_total_income']
 * ```
 */
export function propagateRuleChange(notification: CBDTNotification): RuleCascade {
  const primarySections = notification.affectedSections;
  const visited = new Set<string>();
  const cascadedSections = new Set<string>();
  const affectedComputations = new Set<string>();
  const advisoryNotes: string[] = [];

  // BFS traversal of the dependency graph
  const queue: string[] = [...primarySections];

  while (queue.length > 0) {
    const section = queue.shift()!;
    if (visited.has(section)) continue;
    visited.add(section);

    // Add dependents to cascade
    const dependents = SECTION_DEPENDENCIES.get(section);
    if (dependents) {
      for (const dep of dependents) {
        if (!visited.has(dep)) {
          cascadedSections.add(dep);
          queue.push(dep);
        }
      }
    }

    // Add computation impacts
    const impacts = SECTION_COMPUTATION_IMPACT.get(section);
    if (impacts) {
      for (const impact of impacts) {
        affectedComputations.add(impact);
      }
    }
  }

  // Generate advisory notes
  if (affectedComputations.has('salary_computation')) {
    advisoryNotes.push(
      'Salary computation rules have changed. Review all pending salary TDS computations.',
    );
  }
  if (affectedComputations.has('capital_gains_tax')) {
    advisoryNotes.push(
      'Capital gains tax rates or exemptions have been modified. Recompute pending CG assessments.',
    );
  }
  if (affectedComputations.has('tds_computation')) {
    advisoryNotes.push(
      'TDS provisions affected. Update TDS computation worksheets and communicate to deductors.',
    );
  }
  if (affectedComputations.has('deductions')) {
    advisoryNotes.push(
      'Deduction limits or eligibility criteria changed. Review pending regime comparisons.',
    );
  }
  if (affectedComputations.has('presumptive_taxation')) {
    advisoryNotes.push(
      'Presumptive taxation thresholds or rates changed. Review eligible businesses/professionals.',
    );
  }

  return {
    primarySection: primarySections.join(', '),
    cascadedSections: Array.from(cascadedSections),
    affectedComputations: Array.from(affectedComputations),
    advisoryNotes,
  };
}

// ---------------------------------------------------------------------------
// Rule Version Tracker
// ---------------------------------------------------------------------------

/**
 * In-memory rule version tracker.
 * Maintains a versioned history of rule changes for each section.
 */
export class RuleVersionTracker {
  private readonly versions: Map<string, RuleVersion[]> = new Map();

  /**
   * Record a new rule version for a section.
   *
   * @param section - The section being updated
   * @param notificationId - The notification that triggered the update
   * @param ruleContent - The new rule content/interpretation
   * @param effectiveFrom - When the new rule takes effect
   */
  recordVersion(
    section: string,
    notificationId: string,
    ruleContent: string,
    effectiveFrom: string,
  ): RuleVersion {
    const existing = this.versions.get(section) ?? [];

    // Deactivate the current active version
    const updatedExisting = existing.map((v) => {
      if (v.isActive) {
        return { ...v, isActive: false, effectiveUntil: effectiveFrom };
      }
      return v;
    });

    const newVersion: RuleVersion = {
      section,
      version: updatedExisting.length + 1,
      notificationId,
      ruleContent,
      effectiveFrom,
      effectiveUntil: null,
      isActive: true,
    };

    this.versions.set(section, [...updatedExisting, newVersion]);
    return newVersion;
  }

  /**
   * Get the currently active rule version for a section.
   *
   * @param section - The section to look up
   * @returns The active RuleVersion, or null if no version exists
   */
  getActiveVersion(section: string): RuleVersion | null {
    const versions = this.versions.get(section);
    if (!versions) return null;

    return versions.find((v) => v.isActive) ?? null;
  }

  /**
   * Get the complete version history for a section.
   *
   * @param section - The section to look up
   * @returns All versions in chronological order
   */
  getVersionHistory(section: string): readonly RuleVersion[] {
    return this.versions.get(section) ?? [];
  }

  /**
   * Get the rule version that was active on a specific date.
   *
   * @param section - The section to look up
   * @param asOfDate - The date to check
   * @returns The RuleVersion active on that date, or null
   */
  getVersionAsOf(section: string, asOfDate: string): RuleVersion | null {
    const versions = this.versions.get(section);
    if (!versions) return null;

    for (const version of [...versions].reverse()) {
      const effectiveFrom = new Date(version.effectiveFrom);
      const effectiveUntil = version.effectiveUntil ? new Date(version.effectiveUntil) : null;
      const checkDate = new Date(asOfDate);

      if (checkDate >= effectiveFrom && (!effectiveUntil || checkDate < effectiveUntil)) {
        return version;
      }
    }

    return null;
  }

  /**
   * Get all sections that have been modified by a specific notification.
   *
   * @param notificationId - The notification ID to search for
   * @returns Array of section identifiers
   */
  getSectionsByNotification(notificationId: string): string[] {
    const sections: string[] = [];

    for (const [section, versions] of this.versions) {
      if (versions.some((v) => v.notificationId === notificationId)) {
        sections.push(section);
      }
    }

    return sections;
  }

  /**
   * Get all sections that have active rule versions.
   *
   * @returns Map of section to active version
   */
  getAllActiveVersions(): ReadonlyMap<string, RuleVersion> {
    const active = new Map<string, RuleVersion>();

    for (const [section, versions] of this.versions) {
      const activeVersion = versions.find((v) => v.isActive);
      if (activeVersion) {
        active.set(section, activeVersion);
      }
    }

    return active;
  }
}
