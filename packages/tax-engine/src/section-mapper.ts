/**
 * @module @axiom/tax-engine/section-mapper
 * Maps sections from the Income Tax Act, 1961 to the new Income Tax Act, 2025.
 * Provides crosswalk functions, schedule format conversion, and unmapped section detection.
 *
 * The Income Tax Act 2025 (effective from AY 2026-27) reorganizes the 1961 Act
 * with a rationalized structure: 536 sections reduced to ~300+ sections across
 * 23 chapters and schedules.
 */

import type { SectionMapping, SectionMappingStatus, CrosswalkResult } from './types';

// ---------------------------------------------------------------------------
// Comprehensive Section Mapping: 1961 Act → 2025 Act
// ---------------------------------------------------------------------------

/**
 * Master mapping table between the 1961 Act and 2025 Act sections.
 * This covers the most frequently used sections by practicing CAs.
 */
const SECTION_MAP: ReadonlyMap<string, SectionMapping> = new Map<string, SectionMapping>([
  // ---- Salary & Employment Income ----
  ['10(10)', {
    oldSection: '10(10)',
    oldTitle: 'Gratuity exemption',
    newSections: ['Sch-I-Para-1'],
    newTitle: 'Exemption for gratuity under First Schedule',
    status: 'mapped',
    notes: 'Gratuity exemption now in First Schedule. Limit enhanced to ₹25 lakhs for government employees.',
    effectiveFrom: '2026-04-01',
    newSchedule: 'First Schedule',
    oldRegimeOnly: false,
  }],
  ['10(10AA)', {
    oldSection: '10(10AA)',
    oldTitle: 'Leave encashment exemption',
    newSections: ['Sch-I-Para-2'],
    newTitle: 'Exemption for leave encashment under First Schedule',
    status: 'mapped',
    notes: 'Leave encashment limit enhanced to ₹25 lakhs for non-government employees.',
    effectiveFrom: '2026-04-01',
    newSchedule: 'First Schedule',
    oldRegimeOnly: false,
  }],
  ['10(10D)', {
    oldSection: '10(10D)',
    oldTitle: 'Life insurance maturity proceeds exemption',
    newSections: ['11(1)(a)'],
    newTitle: 'Exemption for life insurance proceeds',
    status: 'mapped',
    notes: 'Aggregate premium threshold of ₹5 lakhs applies. ULIPs above ₹2.5 lakh premium taxed as capital gains.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['10(13A)', {
    oldSection: '10(13A)',
    oldTitle: 'House Rent Allowance (HRA) exemption',
    newSections: ['Sch-I-Para-5'],
    newTitle: 'HRA exemption under First Schedule',
    status: 'mapped',
    notes: 'Only available under old regime. Computation method unchanged.',
    effectiveFrom: '2026-04-01',
    newSchedule: 'First Schedule',
    oldRegimeOnly: true,
  }],
  ['16(ia)', {
    oldSection: '16(ia)',
    oldTitle: 'Standard deduction for salaried employees',
    newSections: ['19(1)'],
    newTitle: 'Standard deduction',
    status: 'mapped',
    notes: 'Standard deduction ₹75,000 for new regime, ₹50,000 for old regime (AY 2026-27).',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['17(1)', {
    oldSection: '17(1)',
    oldTitle: 'Definition of salary',
    newSections: ['17'],
    newTitle: 'Salary income computation',
    status: 'mapped',
    notes: 'Definition consolidated. Perquisite valuation rules retained with minor modifications.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],

  // ---- House Property ----
  ['24(b)', {
    oldSection: '24(b)',
    oldTitle: 'Deduction for interest on housing loan',
    newSections: ['23(1)(b)'],
    newTitle: 'Deduction for interest on borrowed capital',
    status: 'mapped',
    notes: 'Limit ₹2 lakhs for self-occupied property. Only under old regime; ₹30,000 cap under new regime removed.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],

  // ---- Deductions (Chapter VI-A equivalent) ----
  ['80C', {
    oldSection: '80C',
    oldTitle: 'Deduction for investments (LIC, PPF, ELSS, etc.)',
    newSections: ['123'],
    newTitle: 'Deduction for specified investments and payments',
    status: 'mapped',
    notes: 'Overall limit ₹1.5 lakhs retained. Only available under old regime from AY 2024-25 onwards.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80CCD(1B)', {
    oldSection: '80CCD(1B)',
    oldTitle: 'Additional NPS deduction',
    newSections: ['123A'],
    newTitle: 'Additional deduction for NPS contributions',
    status: 'mapped',
    notes: 'Additional ₹50,000 deduction for NPS. Available in old regime only.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80CCD(2)', {
    oldSection: '80CCD(2)',
    oldTitle: 'Employer NPS contribution deduction',
    newSections: ['19(2)'],
    newTitle: 'Employer NPS contribution deduction',
    status: 'mapped',
    notes: 'Available under both regimes. Limit: 14% of salary for government, 10% for others.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['80D', {
    oldSection: '80D',
    oldTitle: 'Health insurance premium deduction',
    newSections: ['124'],
    newTitle: 'Deduction for health insurance premiums',
    status: 'mapped',
    notes: 'Limits retained: ₹25,000 (self), additional ₹25,000 (parents), ₹50,000 for senior citizens. Old regime only.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80E', {
    oldSection: '80E',
    oldTitle: 'Education loan interest deduction',
    newSections: ['125'],
    newTitle: 'Deduction for interest on education loan',
    status: 'mapped',
    notes: 'No upper limit on deduction. Available for 8 years from start of repayment. Old regime only.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80G', {
    oldSection: '80G',
    oldTitle: 'Donations to charitable institutions',
    newSections: ['126'],
    newTitle: 'Deduction for donations',
    status: 'mapped',
    notes: 'Donation limits and qualifying funds rationalized. Old regime only.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80GGA', {
    oldSection: '80GGA',
    oldTitle: 'Donation for scientific research or rural development',
    newSections: ['126'],
    newTitle: 'Merged into unified donation deduction',
    status: 'merged',
    notes: 'Merged with 80G equivalent. Specific qualifying conditions apply.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80TTA', {
    oldSection: '80TTA',
    oldTitle: 'Interest on savings account (non-senior citizen)',
    newSections: ['127(1)'],
    newTitle: 'Deduction for interest on savings deposits',
    status: 'mapped',
    notes: 'Limit ₹10,000 retained. Old regime only.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80TTB', {
    oldSection: '80TTB',
    oldTitle: 'Interest on deposits (senior citizen)',
    newSections: ['127(2)'],
    newTitle: 'Deduction for interest on deposits for senior citizens',
    status: 'mapped',
    notes: 'Limit ₹50,000 retained. Old regime only.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],

  // ---- Capital Gains ----
  ['111A', {
    oldSection: '111A',
    oldTitle: 'Short-term capital gains on listed equity (STT paid)',
    newSections: ['67(1)'],
    newTitle: 'Tax on short-term capital gains from equity',
    status: 'mapped',
    notes: 'Rate increased to 20% from AY 2025-26 (was 15%). STT-paid equity shares.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['112A', {
    oldSection: '112A',
    oldTitle: 'Long-term capital gains on listed equity/equity MF',
    newSections: ['67(2)'],
    newTitle: 'Tax on long-term capital gains from equity',
    status: 'mapped',
    notes: 'Rate 12.5% (was 10%). Exemption limit ₹1.25 lakhs (was ₹1 lakh). Indexation removed.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['112', {
    oldSection: '112',
    oldTitle: 'Long-term capital gains (other assets)',
    newSections: ['67(3)'],
    newTitle: 'Tax on long-term capital gains from other assets',
    status: 'mapped',
    notes: 'Uniform rate of 12.5%. No indexation benefit from AY 2025-26.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],

  // ---- Business Income ----
  ['44AD', {
    oldSection: '44AD',
    oldTitle: 'Presumptive taxation for small businesses',
    newSections: ['58(1)'],
    newTitle: 'Presumptive income for eligible businesses',
    status: 'mapped',
    notes: 'Turnover limit ₹3 crores (₹2 crores if cash receipts > 5%). Deemed profit 8%/6%.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['44ADA', {
    oldSection: '44ADA',
    oldTitle: 'Presumptive taxation for professionals',
    newSections: ['58(2)'],
    newTitle: 'Presumptive income for eligible professionals',
    status: 'mapped',
    notes: 'Gross receipts limit ₹75 lakhs (₹50 lakhs if cash receipts > 5%). Deemed profit 50%.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],

  // ---- TDS Sections ----
  ['194A', {
    oldSection: '194A',
    oldTitle: 'TDS on interest other than securities',
    newSections: ['393(1)'],
    newTitle: 'TDS on interest income',
    status: 'mapped',
    notes: 'Threshold and rates rationalized. Combined with 194B equivalent in some cases.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['194C', {
    oldSection: '194C',
    oldTitle: 'TDS on contractor payments',
    newSections: ['394'],
    newTitle: 'TDS on payments to contractors',
    status: 'mapped',
    notes: 'Rates: 1% (individual/HUF), 2% (others). Threshold ₹30,000 single / ₹1 lakh aggregate.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['194H', {
    oldSection: '194H',
    oldTitle: 'TDS on commission/brokerage',
    newSections: ['394'],
    newTitle: 'Merged into contractor TDS provisions',
    status: 'merged',
    notes: 'Commission/brokerage TDS merged with contractor provisions for simplification.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['194J', {
    oldSection: '194J',
    oldTitle: 'TDS on professional/technical fees',
    newSections: ['396'],
    newTitle: 'TDS on fees for professional or technical services',
    status: 'mapped',
    notes: 'Rate 10% for professional services, 2% for technical services (previously both had separate provisions).',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['194Q', {
    oldSection: '194Q',
    oldTitle: 'TDS on purchase of goods',
    newSections: ['397A'],
    newTitle: 'TDS on purchase of goods',
    status: 'mapped',
    notes: 'Threshold ₹50 lakhs. Rate 0.1%. Buyer with turnover > ₹10 crores.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],

  // ---- Return Filing ----
  ['139(1)', {
    oldSection: '139(1)',
    oldTitle: 'Filing of return of income',
    newSections: ['263(1)'],
    newTitle: 'Filing of return for tax year',
    status: 'mapped',
    notes: 'Due dates aligned with "Tax Year" concept. July 31 for non-audit, Oct 31 for audit cases.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['139(4)', {
    oldSection: '139(4)',
    oldTitle: 'Belated return',
    newSections: ['263(4)'],
    newTitle: 'Belated return filing',
    status: 'mapped',
    notes: 'Can be filed up to December 31 of the assessment year. Fee u/s 234F applies.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],

  // ---- Penalties and Interest ----
  ['234A', {
    oldSection: '234A',
    oldTitle: 'Interest for default in furnishing return',
    newSections: ['457'],
    newTitle: 'Interest for delay in filing return',
    status: 'mapped',
    notes: 'Rate 1% per month retained. Computed on tax payable after TDS/TCS credits.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['234B', {
    oldSection: '234B',
    oldTitle: 'Interest for default in payment of advance tax',
    newSections: ['458'],
    newTitle: 'Interest for shortfall in advance tax',
    status: 'mapped',
    notes: 'Rate 1% per month. Advance tax threshold ₹10,000 retained.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],
  ['234F', {
    oldSection: '234F',
    oldTitle: 'Fee for default in furnishing return',
    newSections: ['460'],
    newTitle: 'Late filing fee',
    status: 'mapped',
    notes: 'Fee ₹5,000 (₹1,000 if total income ≤ ₹5 lakhs). Same structure retained.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: false,
  }],

  // ---- Deprecated Sections ----
  ['80CCG', {
    oldSection: '80CCG',
    oldTitle: 'Rajiv Gandhi Equity Savings Scheme deduction',
    newSections: [],
    newTitle: 'Discontinued',
    status: 'deprecated',
    notes: 'RGESS deduction was already discontinued from AY 2018-19. No equivalent in new Act.',
    effectiveFrom: 'N/A',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
  ['80U', {
    oldSection: '80U',
    oldTitle: 'Deduction for person with disability',
    newSections: ['128'],
    newTitle: 'Deduction for persons with disability',
    status: 'mapped',
    notes: 'Limits retained: ₹75,000 (disability ≥40%), ₹1,25,000 (severe disability ≥80%). Old regime only.',
    effectiveFrom: '2026-04-01',
    newSchedule: null,
    oldRegimeOnly: true,
  }],
]);

// ---------------------------------------------------------------------------
// Schedule Format Conversion Table
// ---------------------------------------------------------------------------

/** Maps old Act chapter headings to new Act schedule/chapter references */
const SCHEDULE_CONVERSION: ReadonlyMap<string, { newReference: string; description: string }> = new Map([
  ['Chapter IV-A (Deductions)', { newReference: 'Part-C, Chapter-VIII', description: 'Deductions from Gross Total Income' }],
  ['Chapter IV-B (Salary)', { newReference: 'Part-C, Chapter-IV', description: 'Income under the head Salaries' }],
  ['Chapter IV-C (House Property)', { newReference: 'Part-C, Chapter-V', description: 'Income from House Property' }],
  ['Chapter IV-D (Business)', { newReference: 'Part-C, Chapter-VI', description: 'Profits and Gains of Business or Profession' }],
  ['Chapter IV-E (Capital Gains)', { newReference: 'Part-C, Chapter-VII', description: 'Capital Gains' }],
  ['Chapter IV-F (Other Sources)', { newReference: 'Part-C, Chapter-VII-A', description: 'Income from Other Sources' }],
  ['Chapter XVII (TDS)', { newReference: 'Part-H, Chapter-XX', description: 'Collection and Recovery - Tax Deducted at Source' }],
  ['First Schedule (Tax Rates)', { newReference: 'First Schedule', description: 'Tax Rate Schedule' }],
  ['Fourth Schedule (Recognized PF)', { newReference: 'Fourth Schedule', description: 'Recognized Provident Funds' }],
]);

// ---------------------------------------------------------------------------
// Public API Functions
// ---------------------------------------------------------------------------

/**
 * Look up the new Act equivalent of an old Act section.
 * Performs exact match first, then attempts partial match for sub-sections.
 *
 * @param oldSection - Section reference from the 1961 Act (e.g., "80C", "10(10D)")
 * @returns CrosswalkResult with mapping details, warnings, and related sections
 *
 * @example
 * ```ts
 * const result = crosswalkSection('80C');
 * // result.mapping.newSections = ['123']
 * // result.mapping.notes = 'Overall limit ₹1.5 lakhs retained...'
 * ```
 */
export function crosswalkSection(oldSection: string): CrosswalkResult {
  const normalized = oldSection.trim().toUpperCase();
  const warnings: string[] = [];
  const relatedSections: string[] = [];

  // Exact match
  const exactMatch = SECTION_MAP.get(normalized);
  if (exactMatch) {
    if (exactMatch.status === 'deprecated') {
      warnings.push(`Section ${normalized} has been deprecated in the 2025 Act with no replacement.`);
    }
    if (exactMatch.oldRegimeOnly) {
      warnings.push(`This deduction/exemption is only available under the old tax regime.`);
    }

    // Find related sections (same chapter/category)
    for (const [key, mapping] of SECTION_MAP) {
      if (key !== normalized && isSameCategory(normalized, key)) {
        relatedSections.push(key);
      }
    }

    return {
      found: true,
      mapping: exactMatch,
      warnings,
      relatedSections: relatedSections.slice(0, 5),
    };
  }

  // Partial match: try parent section (e.g., "80CCD(1B)" → "80CCD")
  const parentSection = extractParentSection(normalized);
  if (parentSection && parentSection !== normalized) {
    const parentMatch = SECTION_MAP.get(parentSection);
    if (parentMatch) {
      warnings.push(
        `Exact match for "${normalized}" not found. Showing mapping for parent section "${parentSection}".`,
      );
      return {
        found: true,
        mapping: parentMatch,
        warnings,
        relatedSections: [],
      };
    }
  }

  // No match found — flag as unmapped
  warnings.push(
    `Section "${normalized}" from the 1961 Act has no mapping in the current crosswalk table. ` +
    `This may be a rarely used provision or a section not yet mapped. ` +
    `Please consult the official concordance table published by CBDT.`,
  );

  return {
    found: false,
    mapping: null,
    warnings,
    relatedSections: [],
  };
}

/**
 * Get all section mappings for a given status.
 * Useful for bulk analysis (e.g., "show all deprecated sections").
 *
 * @param status - The mapping status to filter by
 * @returns Array of matching SectionMapping entries
 */
export function getSectionsByStatus(status: SectionMappingStatus): readonly SectionMapping[] {
  const results: SectionMapping[] = [];
  for (const mapping of SECTION_MAP.values()) {
    if (mapping.status === status) {
      results.push(mapping);
    }
  }
  return results;
}

/**
 * Get all old regime-only sections.
 * Critical for regime comparison advisory.
 *
 * @returns Array of SectionMapping entries that are only available under the old regime
 */
export function getOldRegimeOnlySections(): readonly SectionMapping[] {
  const results: SectionMapping[] = [];
  for (const mapping of SECTION_MAP.values()) {
    if (mapping.oldRegimeOnly) {
      results.push(mapping);
    }
  }
  return results;
}

/**
 * Convert an old Act chapter/schedule reference to the new Act structure.
 *
 * @param oldReference - Chapter or schedule reference from the 1961 Act
 * @returns New Act reference with description, or null if not found
 */
export function convertScheduleReference(
  oldReference: string,
): { newReference: string; description: string } | null {
  return SCHEDULE_CONVERSION.get(oldReference) ?? null;
}

/**
 * Get the complete mapping table as an array.
 * Useful for rendering comparison tables in the UI.
 *
 * @returns All section mappings as a readonly array
 */
export function getAllMappings(): readonly SectionMapping[] {
  return Array.from(SECTION_MAP.values());
}

/**
 * Search section mappings by keyword in title or notes.
 *
 * @param keyword - Search term
 * @returns Matching section mappings
 */
export function searchMappings(keyword: string): readonly SectionMapping[] {
  const lowerKeyword = keyword.toLowerCase();
  const results: SectionMapping[] = [];

  for (const mapping of SECTION_MAP.values()) {
    if (
      mapping.oldTitle.toLowerCase().includes(lowerKeyword) ||
      mapping.newTitle.toLowerCase().includes(lowerKeyword) ||
      mapping.notes.toLowerCase().includes(lowerKeyword) ||
      mapping.oldSection.toLowerCase().includes(lowerKeyword)
    ) {
      results.push(mapping);
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

/**
 * Extract the parent section from a sub-section reference.
 * E.g., "80CCD(1B)" → "80CCD", "10(10D)" → "10(10D)" (already at parent level)
 */
function extractParentSection(section: string): string | null {
  // Handle patterns like "80CCD(1B)" → "80CCD"
  const match = section.match(/^(\d+[A-Z]*)\(/);
  if (match) {
    return match[1]!;
  }
  return null;
}

/**
 * Determine if two section references are in the same category.
 * Used for finding related sections.
 */
function isSameCategory(section1: string, section2: string): boolean {
  // Extract numeric prefix for grouping
  const prefix1 = section1.match(/^(\d+)/)?.[1] ?? '';
  const prefix2 = section2.match(/^(\d+)/)?.[1] ?? '';

  // Same numeric prefix = same category (e.g., 80C, 80CCD, 80D are all "80" family)
  if (prefix1 === prefix2 && prefix1 !== '') return true;

  // TDS sections (194*)
  if (section1.startsWith('194') && section2.startsWith('194')) return true;

  // Interest/penalty sections (234*)
  if (section1.startsWith('234') && section2.startsWith('234')) return true;

  return false;
}
