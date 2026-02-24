/**
 * Axiom - BRSR (Business Responsibility and Sustainability Report) Module Tests
 *
 * Tests SEBI-mandated BRSR compliance reporting:
 * - All 9 ESG attribute tracking per SEBI Circular SEBI/HO/CFD/CMD-2/P/CIR/2021/562
 * - Evidence chain integrity for audit assurance
 * - Report generation format and completeness
 * - Assurance status lifecycle
 */

import { describe, it, expect, beforeAll } from '@jest/globals';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ESGAttribute {
  principle_number: number;
  principle_name: string;
  essential_indicators: IndicatorData[];
  leadership_indicators: IndicatorData[];
  score: number; // 0-100
  evidence_count: number;
  data_quality: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT';
}

interface IndicatorData {
  indicator_id: string;
  description: string;
  value: number | string;
  unit: string;
  reporting_period: string;
  evidence_ref?: string;
  verified: boolean;
}

interface BRSRReport {
  company_id: string;
  company_name: string;
  cin: string; // Corporate Identity Number
  reporting_year: string;
  attributes: ESGAttribute[];
  overall_score: number;
  evidence_refs: string[];
  assurance_status: 'DRAFT' | 'SELF_ASSESSED' | 'LIMITED_ASSURANCE' | 'REASONABLE_ASSURANCE';
  section_a_general: SectionAGeneral;
  generated_at: string;
}

interface SectionAGeneral {
  company_name: string;
  cin: string;
  year_of_incorporation: number;
  registered_office: string;
  sector: string;
  turnover_inr: number;
  net_worth_inr: number;
  employees_permanent: number;
  employees_contract: number;
}

interface EvidenceChainEntry {
  evidence_id: string;
  document_uri: string;
  document_hash: string; // SHA-256
  uploaded_by: string;
  uploaded_at: string;
  linked_indicators: string[];
  verification_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
}

// ---------------------------------------------------------------------------
// BRSR Module (Mock implementation)
// ---------------------------------------------------------------------------

const BRSR_PRINCIPLES = [
  { number: 1, name: 'Governance, Leadership and Oversight' },
  { number: 2, name: 'Strategy and Risk Management' },
  { number: 3, name: 'Stakeholder Engagement' },
  { number: 4, name: 'Environmental Stewardship' },
  { number: 5, name: 'Social Responsibility' },
  { number: 6, name: 'Human Rights' },
  { number: 7, name: 'Responsible Business Conduct' },
  { number: 8, name: 'Inclusive Growth and Equitable Development' },
  { number: 9, name: 'Transparency and Disclosures' },
];

function createBRSRReport(
  companyData: SectionAGeneral,
  reportingYear: string,
  attributes: ESGAttribute[],
  evidenceChain: EvidenceChainEntry[],
): BRSRReport {
  if (attributes.length !== 9) {
    throw new Error('BRSR report requires exactly 9 ESG attribute principles');
  }

  for (let i = 0; i < attributes.length; i++) {
    if (attributes[i].principle_number !== i + 1) {
      throw new Error(
        `Attribute at index ${i} should be Principle ${i + 1}, got Principle ${attributes[i].principle_number}`,
      );
    }
  }

  const overallScore =
    attributes.reduce((sum, a) => sum + a.score, 0) / attributes.length;

  const evidenceRefs = evidenceChain
    .filter((e) => e.verification_status === 'VERIFIED')
    .map((e) => e.document_uri);

  let assuranceStatus: BRSRReport['assurance_status'] = 'DRAFT';
  const allComplete = attributes.every((a) => a.data_quality === 'COMPLETE');
  const allHaveEvidence = attributes.every((a) => a.evidence_count > 0);
  const verifiedEvidenceCount = evidenceChain.filter(
    (e) => e.verification_status === 'VERIFIED',
  ).length;

  if (allComplete && allHaveEvidence && verifiedEvidenceCount >= 18) {
    assuranceStatus = 'REASONABLE_ASSURANCE';
  } else if (allComplete && allHaveEvidence) {
    assuranceStatus = 'LIMITED_ASSURANCE';
  } else if (allComplete) {
    assuranceStatus = 'SELF_ASSESSED';
  }

  return {
    company_id: companyData.cin,
    company_name: companyData.company_name,
    cin: companyData.cin,
    reporting_year: reportingYear,
    attributes: attributes,
    overall_score: Math.round(overallScore * 100) / 100,
    evidence_refs: evidenceRefs,
    assurance_status: assuranceStatus,
    section_a_general: companyData,
    generated_at: new Date().toISOString(),
  };
}

function validateEvidenceChain(entries: EvidenceChainEntry[]): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const hashSet = new Set<string>();

  for (const entry of entries) {
    // Check hash uniqueness
    if (hashSet.has(entry.document_hash)) {
      errors.push(`Duplicate document hash: ${entry.document_hash}`);
    }
    hashSet.add(entry.document_hash);

    // Validate hash format (SHA-256 = 64 hex chars)
    if (!/^[a-f0-9]{64}$/.test(entry.document_hash)) {
      errors.push(`Invalid SHA-256 hash format for ${entry.evidence_id}: ${entry.document_hash}`);
    }

    // Ensure linked indicators exist
    if (entry.linked_indicators.length === 0) {
      errors.push(`Evidence ${entry.evidence_id} is not linked to any indicator`);
    }

    // Validate URI format
    if (!entry.document_uri.startsWith('oci://') && !entry.document_uri.startsWith('https://')) {
      errors.push(`Invalid document URI for ${entry.evidence_id}: ${entry.document_uri}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

function generateReportFormat(report: BRSRReport): {
  sections: string[];
  page_count_estimate: number;
  compliance_checklist: { item: string; status: 'PASS' | 'FAIL' | 'PARTIAL' }[];
} {
  const sections = [
    'Section A: General Disclosures',
    'Section B: Management and Process Disclosures',
    'Section C: Principle-wise Performance Disclosure',
    ...report.attributes.map(
      (a) => `  Principle ${a.principle_number}: ${a.principle_name}`,
    ),
    'Annexure: Evidence References',
    'Assurance Statement',
  ];

  const pageEstimate = Math.ceil(
    10 + // Section A/B
    report.attributes.reduce(
      (sum, a) =>
        sum + 2 + a.essential_indicators.length + a.leadership_indicators.length,
      0,
    ) +
    Math.ceil(report.evidence_refs.length / 10),
  );

  const checklist: { item: string; status: 'PASS' | 'FAIL' | 'PARTIAL' }[] = [
    {
      item: 'All 9 BRSR principles reported',
      status: report.attributes.length === 9 ? 'PASS' : 'FAIL',
    },
    {
      item: 'Essential indicators complete',
      status: report.attributes.every(
        (a) => a.essential_indicators.length >= 2,
      )
        ? 'PASS'
        : report.attributes.some((a) => a.essential_indicators.length >= 2)
          ? 'PARTIAL'
          : 'FAIL',
    },
    {
      item: 'Leadership indicators reported',
      status: report.attributes.every(
        (a) => a.leadership_indicators.length >= 1,
      )
        ? 'PASS'
        : 'PARTIAL',
    },
    {
      item: 'Evidence documents attached',
      status: report.evidence_refs.length >= 9 ? 'PASS' : 'PARTIAL',
    },
    {
      item: 'Data quality sufficient',
      status: report.attributes.every((a) => a.data_quality === 'COMPLETE')
        ? 'PASS'
        : report.attributes.some((a) => a.data_quality === 'COMPLETE')
          ? 'PARTIAL'
          : 'FAIL',
    },
    {
      item: 'CIN provided',
      status: report.cin ? 'PASS' : 'FAIL',
    },
    {
      item: 'Turnover and net worth disclosed',
      status:
        report.section_a_general.turnover_inr > 0 &&
        report.section_a_general.net_worth_inr > 0
          ? 'PASS'
          : 'FAIL',
    },
  ];

  return { sections, page_count_estimate: pageEstimate, compliance_checklist: checklist };
}

// ---------------------------------------------------------------------------
// Test Fixtures
// ---------------------------------------------------------------------------

const COMPANY_DATA: SectionAGeneral = {
  company_name: 'Axiom Fintech Solutions Private Limited',
  cin: 'U74120MH2023PTC123456',
  year_of_incorporation: 2023,
  registered_office: '42 BKC Complex, Bandra Kurla Complex, Mumbai, Maharashtra 400051',
  sector: 'Information Technology - Financial Services',
  turnover_inr: 85_00_00_000, // Rs 85 Cr
  net_worth_inr: 42_00_00_000, // Rs 42 Cr
  employees_permanent: 450,
  employees_contract: 120,
};

function createSampleAttributes(): ESGAttribute[] {
  return BRSR_PRINCIPLES.map((p) => ({
    principle_number: p.number,
    principle_name: p.name,
    essential_indicators: [
      {
        indicator_id: `P${p.number}-E1`,
        description: `Essential indicator 1 for ${p.name}`,
        value: Math.round(Math.random() * 100),
        unit: 'percentage',
        reporting_period: '2025-2026',
        evidence_ref: `oci://axiom-docs/brsr/p${p.number}-e1.pdf`,
        verified: true,
      },
      {
        indicator_id: `P${p.number}-E2`,
        description: `Essential indicator 2 for ${p.name}`,
        value: Math.round(Math.random() * 1000),
        unit: 'count',
        reporting_period: '2025-2026',
        evidence_ref: `oci://axiom-docs/brsr/p${p.number}-e2.pdf`,
        verified: true,
      },
    ],
    leadership_indicators: [
      {
        indicator_id: `P${p.number}-L1`,
        description: `Leadership indicator 1 for ${p.name}`,
        value: Math.round(Math.random() * 100),
        unit: 'percentage',
        reporting_period: '2025-2026',
        verified: false,
      },
    ],
    score: Math.round(60 + Math.random() * 40),
    evidence_count: 2,
    data_quality: 'COMPLETE' as const,
  }));
}

function createSampleEvidence(): EvidenceChainEntry[] {
  const entries: EvidenceChainEntry[] = [];
  for (let p = 1; p <= 9; p++) {
    for (let e = 1; e <= 2; e++) {
      entries.push({
        evidence_id: `EVD-P${p}-E${e}`,
        document_uri: `oci://axiom-docs/brsr/p${p}-e${e}.pdf`,
        document_hash: `${String(p * 100 + e).padStart(4, '0')}`.padEnd(64, 'a'),
        uploaded_by: 'user-ca-partner-001',
        uploaded_at: '2026-01-15T10:00:00Z',
        linked_indicators: [`P${p}-E${e}`],
        verification_status: 'VERIFIED',
      });
    }
  }
  return entries;
}

// ===========================================================================
// TEST SUITES
// ===========================================================================

describe('Axiom BRSR Module - 9 ESG Attribute Tracking', () => {
  it('should require exactly 9 ESG principles in a BRSR report', () => {
    const attributes = createSampleAttributes();
    const evidence = createSampleEvidence();

    const report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
    expect(report.attributes.length).toBe(9);
  });

  it('should reject reports with fewer than 9 principles', () => {
    const attributes = createSampleAttributes().slice(0, 8);
    const evidence = createSampleEvidence();

    expect(() => {
      createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
    }).toThrow('BRSR report requires exactly 9 ESG attribute principles');
  });

  it('should enforce correct principle numbering (1-9)', () => {
    const attributes = createSampleAttributes();
    attributes[4].principle_number = 99; // Invalid

    const evidence = createSampleEvidence();

    expect(() => {
      createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
    }).toThrow('Attribute at index 4 should be Principle 5, got Principle 99');
  });

  it('should track all 9 BRSR principles correctly', () => {
    const attributes = createSampleAttributes();
    const expectedPrinciples = [
      'Governance, Leadership and Oversight',
      'Strategy and Risk Management',
      'Stakeholder Engagement',
      'Environmental Stewardship',
      'Social Responsibility',
      'Human Rights',
      'Responsible Business Conduct',
      'Inclusive Growth and Equitable Development',
      'Transparency and Disclosures',
    ];

    for (let i = 0; i < 9; i++) {
      expect(attributes[i].principle_number).toBe(i + 1);
      expect(attributes[i].principle_name).toBe(expectedPrinciples[i]);
    }
  });

  it('should compute overall ESG score as average of 9 principles', () => {
    const attributes = createSampleAttributes();
    const evidence = createSampleEvidence();
    const report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);

    const expectedAvg =
      attributes.reduce((sum, a) => sum + a.score, 0) / 9;
    expect(report.overall_score).toBeCloseTo(expectedAvg, 1);
    expect(report.overall_score).toBeGreaterThanOrEqual(0);
    expect(report.overall_score).toBeLessThanOrEqual(100);
  });

  it('should track essential and leadership indicators per principle', () => {
    const attributes = createSampleAttributes();
    for (const attr of attributes) {
      expect(attr.essential_indicators.length).toBeGreaterThanOrEqual(2);
      expect(attr.leadership_indicators.length).toBeGreaterThanOrEqual(1);

      for (const indicator of attr.essential_indicators) {
        expect(indicator.indicator_id).toMatch(/^P\d+-E\d+$/);
        expect(indicator.reporting_period).toBe('2025-2026');
      }
    }
  });

  it('should classify data quality for each attribute', () => {
    const attributes = createSampleAttributes();
    for (const attr of attributes) {
      expect(['COMPLETE', 'PARTIAL', 'INSUFFICIENT']).toContain(attr.data_quality);
    }
  });
});

describe('Axiom BRSR Module - Evidence Chain Integrity', () => {
  it('should validate SHA-256 hash format for all evidence', () => {
    const evidence = createSampleEvidence();
    const validation = validateEvidenceChain(evidence);
    expect(validation.valid).toBe(true);
    expect(validation.errors.length).toBe(0);
  });

  it('should detect duplicate document hashes', () => {
    const evidence = createSampleEvidence();
    evidence[1].document_hash = evidence[0].document_hash; // Duplicate

    const validation = validateEvidenceChain(evidence);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes('Duplicate document hash'))).toBe(true);
  });

  it('should reject invalid SHA-256 hash format', () => {
    const evidence: EvidenceChainEntry[] = [
      {
        evidence_id: 'EVD-001',
        document_uri: 'oci://axiom-docs/test.pdf',
        document_hash: 'invalid-hash',
        uploaded_by: 'user-001',
        uploaded_at: '2026-01-15T10:00:00Z',
        linked_indicators: ['P1-E1'],
        verification_status: 'VERIFIED',
      },
    ];

    const validation = validateEvidenceChain(evidence);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes('Invalid SHA-256'))).toBe(true);
  });

  it('should require each evidence to be linked to at least one indicator', () => {
    const evidence: EvidenceChainEntry[] = [
      {
        evidence_id: 'EVD-ORPHAN',
        document_uri: 'oci://axiom-docs/orphan.pdf',
        document_hash: 'a'.repeat(64),
        uploaded_by: 'user-001',
        uploaded_at: '2026-01-15T10:00:00Z',
        linked_indicators: [], // No linked indicators
        verification_status: 'VERIFIED',
      },
    ];

    const validation = validateEvidenceChain(evidence);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes('not linked to any indicator'))).toBe(true);
  });

  it('should validate document URI format (oci:// or https://)', () => {
    const evidence: EvidenceChainEntry[] = [
      {
        evidence_id: 'EVD-BAD-URI',
        document_uri: 'file:///local/path/doc.pdf',
        document_hash: 'b'.repeat(64),
        uploaded_by: 'user-001',
        uploaded_at: '2026-01-15T10:00:00Z',
        linked_indicators: ['P1-E1'],
        verification_status: 'VERIFIED',
      },
    ];

    const validation = validateEvidenceChain(evidence);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes('Invalid document URI'))).toBe(true);
  });

  it('should count only verified evidence in report references', () => {
    const evidence = createSampleEvidence();
    evidence[0].verification_status = 'PENDING';
    evidence[1].verification_status = 'REJECTED';

    const attributes = createSampleAttributes();
    const report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);

    // Two evidence entries not verified, so refs should exclude them
    expect(report.evidence_refs.length).toBe(evidence.length - 2);
  });
});

describe('Axiom BRSR Module - Report Generation Format', () => {
  let report: BRSRReport;

  beforeAll(() => {
    const attributes = createSampleAttributes();
    const evidence = createSampleEvidence();
    report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
  });

  it('should include Section A general disclosures', () => {
    expect(report.section_a_general.company_name).toBe(
      'Axiom Fintech Solutions Private Limited',
    );
    expect(report.section_a_general.cin).toBe('U74120MH2023PTC123456');
    expect(report.section_a_general.turnover_inr).toBeGreaterThan(0);
    expect(report.section_a_general.net_worth_inr).toBeGreaterThan(0);
  });

  it('should generate report with all required sections', () => {
    const format = generateReportFormat(report);

    expect(format.sections).toContain('Section A: General Disclosures');
    expect(format.sections).toContain(
      'Section B: Management and Process Disclosures',
    );
    expect(format.sections).toContain(
      'Section C: Principle-wise Performance Disclosure',
    );
    expect(format.sections).toContain('Annexure: Evidence References');
    expect(format.sections).toContain('Assurance Statement');
  });

  it('should include all 9 principles in Section C', () => {
    const format = generateReportFormat(report);
    const principleSections = format.sections.filter((s) =>
      s.trim().startsWith('Principle'),
    );
    expect(principleSections.length).toBe(9);
  });

  it('should estimate reasonable page count', () => {
    const format = generateReportFormat(report);
    expect(format.page_count_estimate).toBeGreaterThan(10);
    expect(format.page_count_estimate).toBeLessThan(200);
  });

  it('should generate compliance checklist', () => {
    const format = generateReportFormat(report);
    expect(format.compliance_checklist.length).toBeGreaterThan(0);

    for (const item of format.compliance_checklist) {
      expect(['PASS', 'FAIL', 'PARTIAL']).toContain(item.status);
    }
  });

  it('should pass CIN and turnover checklist items for valid company data', () => {
    const format = generateReportFormat(report);

    const cinCheck = format.compliance_checklist.find(
      (c) => c.item === 'CIN provided',
    );
    expect(cinCheck).toBeDefined();
    expect(cinCheck!.status).toBe('PASS');

    const turnoverCheck = format.compliance_checklist.find(
      (c) => c.item === 'Turnover and net worth disclosed',
    );
    expect(turnoverCheck).toBeDefined();
    expect(turnoverCheck!.status).toBe('PASS');
  });
});

describe('Axiom BRSR Module - Assurance Status Lifecycle', () => {
  it('should default to DRAFT when data quality is insufficient', () => {
    const attributes = createSampleAttributes();
    attributes[0].data_quality = 'INSUFFICIENT';
    const evidence = createSampleEvidence();

    const report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
    expect(report.assurance_status).toBe('DRAFT');
  });

  it('should upgrade to SELF_ASSESSED when all data is complete', () => {
    const attributes = createSampleAttributes();
    // All data quality = COMPLETE but no evidence
    for (const attr of attributes) {
      attr.evidence_count = 0;
    }
    const evidence: EvidenceChainEntry[] = [];

    const report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
    expect(report.assurance_status).toBe('SELF_ASSESSED');
  });

  it('should upgrade to LIMITED_ASSURANCE when all have evidence', () => {
    const attributes = createSampleAttributes();
    // Only 10 verified evidence (less than 18 threshold for reasonable)
    const evidence = createSampleEvidence().slice(0, 10);

    const report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
    expect(report.assurance_status).toBe('LIMITED_ASSURANCE');
  });

  it('should upgrade to REASONABLE_ASSURANCE with complete evidence chain', () => {
    const attributes = createSampleAttributes();
    const evidence = createSampleEvidence(); // 18 verified entries

    const report = createBRSRReport(COMPANY_DATA, '2025-2026', attributes, evidence);
    expect(report.assurance_status).toBe('REASONABLE_ASSURANCE');
  });
});
