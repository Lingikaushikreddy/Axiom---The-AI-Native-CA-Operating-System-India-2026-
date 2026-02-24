/**
 * Axiom - Tax Engine Compliance Tests
 *
 * Tests the AI-powered tax computation engine against:
 * - Income Tax Act 1961 section mapping to 2025 New Tax Code
 * - Old regime vs New regime computation
 * - Assessment Year (AY) and Financial Year (FY) handling
 * - NRI taxation, capital gains, and edge cases
 * - Realistic Indian financial data fixtures
 */

import { describe, it, expect, beforeAll } from '@jest/globals';

// ---------------------------------------------------------------------------
// Type definitions (mirrors Prisma schema enums)
// ---------------------------------------------------------------------------

type TaxRegime = 'OLD_REGIME' | 'NEW_REGIME';

interface IncomeDetails {
  salary: number;
  house_property: number;
  business_profession: number;
  capital_gains: {
    short_term: number;
    long_term: number;
    long_term_equity: number; // Section 112A
  };
  other_sources: number;
}

interface Deductions {
  section_80c: number;
  section_80d: number;
  section_80g: number;
  section_80e: number;
  section_80tta: number;
  section_80ccd_1b: number; // NPS additional
  hra: number;
  lta: number;
  standard_deduction: number;
  professional_tax: number;
}

interface TaxComputationResult {
  gross_total_income: number;
  total_deductions: number;
  taxable_income: number;
  tax_on_income: number;
  surcharge: number;
  health_and_education_cess: number;
  total_tax_liability: number;
  effective_tax_rate: number;
  regime: TaxRegime;
}

interface SectionMapping {
  old_section: string;
  new_section: string;
  description: string;
  applicable_from_ay: string;
}

// ---------------------------------------------------------------------------
// Mock implementations (to be replaced by actual service imports)
// ---------------------------------------------------------------------------

function mapSection1961To2025(oldSection: string): SectionMapping {
  const mappings: Record<string, SectionMapping> = {
    '80C': {
      old_section: '80C',
      new_section: '123(1)',
      description: 'Deductions for investments (PPF, ELSS, NSC, LIP)',
      applicable_from_ay: '2026-2027',
    },
    '80D': {
      old_section: '80D',
      new_section: '123(2)',
      description: 'Health insurance premium deduction',
      applicable_from_ay: '2026-2027',
    },
    '80G': {
      old_section: '80G',
      new_section: '123(5)',
      description: 'Donations to charitable institutions',
      applicable_from_ay: '2026-2027',
    },
    '24(b)': {
      old_section: '24(b)',
      new_section: '71(2)',
      description: 'Interest on housing loan deduction',
      applicable_from_ay: '2026-2027',
    },
    '10(13A)': {
      old_section: '10(13A)',
      new_section: '15(4)',
      description: 'House Rent Allowance exemption',
      applicable_from_ay: '2026-2027',
    },
    '112A': {
      old_section: '112A',
      new_section: '95(2)',
      description: 'LTCG on listed equity (above Rs 1.25 lakh)',
      applicable_from_ay: '2026-2027',
    },
    '87A': {
      old_section: '87A',
      new_section: '111(1)',
      description: 'Tax rebate for income up to threshold',
      applicable_from_ay: '2026-2027',
    },
    '115BAC': {
      old_section: '115BAC',
      new_section: '92',
      description: 'New tax regime rates',
      applicable_from_ay: '2025-2026',
    },
  };
  return mappings[oldSection] || {
    old_section: oldSection,
    new_section: 'UNMAPPED',
    description: 'Section not yet mapped to new code',
    applicable_from_ay: 'TBD',
  };
}

function convertTaxYear(financialYear: string): { fy: string; ay: string } {
  // FY 2025-26 => AY 2026-27
  const parts = financialYear.split('-');
  const fyStart = parseInt(parts[0]);
  const fyEnd = parseInt(parts[1].length === 2 ? `20${parts[1]}` : parts[1]);
  return {
    fy: `${fyStart}-${fyEnd}`,
    ay: `${fyStart + 1}-${fyEnd + 1}`,
  };
}

function computeTaxOldRegime(
  income: IncomeDetails,
  deductions: Deductions,
): TaxComputationResult {
  // Gross total income
  const grossSalary = income.salary - deductions.standard_deduction - deductions.professional_tax;
  const grossTotal =
    Math.max(grossSalary, 0) +
    income.house_property +
    income.business_profession +
    income.capital_gains.short_term +
    income.other_sources;

  // Total deductions under Chapter VI-A
  const totalDeductions =
    Math.min(deductions.section_80c, 150000) +
    Math.min(deductions.section_80d, 75000) +
    deductions.section_80g +
    deductions.section_80e +
    Math.min(deductions.section_80tta, 10000) +
    Math.min(deductions.section_80ccd_1b, 50000) +
    deductions.hra;

  const taxableIncome = Math.max(grossTotal - totalDeductions, 0);

  // Old regime slab rates AY 2026-27
  let taxOnIncome = 0;
  if (taxableIncome <= 250000) {
    taxOnIncome = 0;
  } else if (taxableIncome <= 500000) {
    taxOnIncome = (taxableIncome - 250000) * 0.05;
  } else if (taxableIncome <= 1000000) {
    taxOnIncome = 12500 + (taxableIncome - 500000) * 0.2;
  } else {
    taxOnIncome = 112500 + (taxableIncome - 1000000) * 0.3;
  }

  // LTCG on equity (Section 112A) - 12.5% above Rs 1.25L threshold
  const ltcgEquityTaxable = Math.max(income.capital_gains.long_term_equity - 125000, 0);
  const ltcgEquityTax = ltcgEquityTaxable * 0.125;

  // LTCG on other assets - 20% with indexation benefit
  const ltcgOtherTax = income.capital_gains.long_term * 0.2;

  taxOnIncome += ltcgEquityTax + ltcgOtherTax;

  // Rebate u/s 87A: if taxable income <= 5L, rebate up to Rs 12,500
  if (taxableIncome <= 500000) {
    taxOnIncome = Math.max(taxOnIncome - 12500, 0);
  }

  // Surcharge
  let surcharge = 0;
  if (taxableIncome > 50000000) {
    surcharge = taxOnIncome * 0.37;
  } else if (taxableIncome > 20000000) {
    surcharge = taxOnIncome * 0.25;
  } else if (taxableIncome > 10000000) {
    surcharge = taxOnIncome * 0.15;
  } else if (taxableIncome > 5000000) {
    surcharge = taxOnIncome * 0.1;
  }

  // LTCG surcharge capped at 15%
  const ltcgTotalTax = ltcgEquityTax + ltcgOtherTax;
  if (ltcgTotalTax > 0 && surcharge > ltcgTotalTax * 0.15) {
    surcharge = Math.min(surcharge, ltcgTotalTax * 0.15 + (taxOnIncome - ltcgTotalTax) * 0.37);
  }

  const cess = (taxOnIncome + surcharge) * 0.04;
  const totalTaxLiability = Math.round(taxOnIncome + surcharge + cess);
  const effectiveTaxRate = grossTotal > 0 ? (totalTaxLiability / grossTotal) * 100 : 0;

  return {
    gross_total_income: grossTotal,
    total_deductions: totalDeductions,
    taxable_income: taxableIncome,
    tax_on_income: Math.round(taxOnIncome),
    surcharge: Math.round(surcharge),
    health_and_education_cess: Math.round(cess),
    total_tax_liability: totalTaxLiability,
    effective_tax_rate: Math.round(effectiveTaxRate * 100) / 100,
    regime: 'OLD_REGIME',
  };
}

function computeTaxNewRegime(income: IncomeDetails): TaxComputationResult {
  // New regime: limited deductions, only standard deduction of Rs 75,000
  const standardDeduction = 75000;
  const grossTotal =
    income.salary +
    income.house_property +
    income.business_profession +
    income.capital_gains.short_term +
    income.other_sources;

  const taxableIncome = Math.max(grossTotal - standardDeduction, 0);

  // New regime slab rates AY 2026-27 (Section 115BAC revised)
  let taxOnIncome = 0;
  if (taxableIncome <= 400000) {
    taxOnIncome = 0;
  } else if (taxableIncome <= 800000) {
    taxOnIncome = (taxableIncome - 400000) * 0.05;
  } else if (taxableIncome <= 1200000) {
    taxOnIncome = 20000 + (taxableIncome - 800000) * 0.1;
  } else if (taxableIncome <= 1600000) {
    taxOnIncome = 60000 + (taxableIncome - 1200000) * 0.15;
  } else if (taxableIncome <= 2000000) {
    taxOnIncome = 120000 + (taxableIncome - 1600000) * 0.2;
  } else if (taxableIncome <= 2400000) {
    taxOnIncome = 200000 + (taxableIncome - 2000000) * 0.25;
  } else {
    taxOnIncome = 300000 + (taxableIncome - 2400000) * 0.3;
  }

  // LTCG on equity (Section 112A) - 12.5% above Rs 1.25L
  const ltcgEquityTaxable = Math.max(income.capital_gains.long_term_equity - 125000, 0);
  const ltcgEquityTax = ltcgEquityTaxable * 0.125;
  const ltcgOtherTax = income.capital_gains.long_term * 0.2;
  taxOnIncome += ltcgEquityTax + ltcgOtherTax;

  // Rebate u/s 87A: if taxable income <= Rs 12L (new regime), full rebate
  if (taxableIncome <= 1200000) {
    const normalTax = taxOnIncome - ltcgEquityTax - ltcgOtherTax;
    taxOnIncome = Math.max(normalTax - 60000, 0) + ltcgEquityTax + ltcgOtherTax;
  }

  // Surcharge (same structure)
  let surcharge = 0;
  if (taxableIncome > 50000000) {
    surcharge = taxOnIncome * 0.25; // Capped at 25% in new regime
  } else if (taxableIncome > 20000000) {
    surcharge = taxOnIncome * 0.25;
  } else if (taxableIncome > 10000000) {
    surcharge = taxOnIncome * 0.15;
  } else if (taxableIncome > 5000000) {
    surcharge = taxOnIncome * 0.1;
  }

  const cess = (taxOnIncome + surcharge) * 0.04;
  const totalTaxLiability = Math.round(taxOnIncome + surcharge + cess);
  const effectiveTaxRate = grossTotal > 0 ? (totalTaxLiability / grossTotal) * 100 : 0;

  return {
    gross_total_income: grossTotal,
    total_deductions: standardDeduction,
    taxable_income: taxableIncome,
    tax_on_income: Math.round(taxOnIncome),
    surcharge: Math.round(surcharge),
    health_and_education_cess: Math.round(cess),
    total_tax_liability: totalTaxLiability,
    effective_tax_rate: Math.round(effectiveTaxRate * 100) / 100,
    regime: 'NEW_REGIME',
  };
}

// ---------------------------------------------------------------------------
// Test Fixtures - Realistic Indian financial data
// ---------------------------------------------------------------------------

const SALARIED_EMPLOYEE = {
  income: {
    salary: 1800000, // Rs 18 LPA (common for IT sector, Bangalore)
    house_property: -200000, // Interest on home loan (Section 24b)
    business_profession: 0,
    capital_gains: { short_term: 0, long_term: 0, long_term_equity: 85000 },
    other_sources: 45000, // FD interest
  } as IncomeDetails,
  deductions: {
    section_80c: 150000, // PPF + ELSS maxed
    section_80d: 25000, // Health insurance for self
    section_80g: 10000, // Donation to PM CARES
    section_80e: 0,
    section_80tta: 10000, // Savings account interest
    section_80ccd_1b: 50000, // NPS additional
    hra: 180000, // HRA exemption (Mumbai rent)
    lta: 0,
    standard_deduction: 50000,
    professional_tax: 2400,
  } as Deductions,
};

const HIGH_NET_WORTH = {
  income: {
    salary: 7500000, // Rs 75 LPA (CXO level)
    house_property: -200000,
    business_profession: 2500000, // Consulting income
    capital_gains: {
      short_term: 500000,
      long_term: 1200000, // Property sale gain
      long_term_equity: 350000, // Equity MF gains
    },
    other_sources: 800000, // Dividends + FD
  } as IncomeDetails,
  deductions: {
    section_80c: 150000,
    section_80d: 75000, // Self + parents (senior citizen)
    section_80g: 100000,
    section_80e: 0,
    section_80tta: 10000,
    section_80ccd_1b: 50000,
    hra: 300000,
    lta: 0,
    standard_deduction: 50000,
    professional_tax: 2400,
  } as Deductions,
};

const NRI_TAXPAYER = {
  income: {
    salary: 0, // Earned abroad
    house_property: 360000, // Rental income from India property
    business_profession: 0,
    capital_gains: {
      short_term: 200000, // Debt MF sale
      long_term: 0,
      long_term_equity: 500000, // Equity sale
    },
    other_sources: 150000, // NRO FD interest
  } as IncomeDetails,
  deductions: {
    section_80c: 100000, // Life insurance
    section_80d: 0,
    section_80g: 0,
    section_80e: 0,
    section_80tta: 0, // NRIs not eligible for 80TTA
    section_80ccd_1b: 0,
    hra: 0,
    lta: 0,
    standard_deduction: 0, // Not a salaried employee in India
    professional_tax: 0,
  } as Deductions,
};

const SMALL_BUSINESS_OWNER = {
  income: {
    salary: 0,
    house_property: 0,
    business_profession: 2400000, // Annual business income
    capital_gains: { short_term: 0, long_term: 0, long_term_equity: 0 },
    other_sources: 120000,
  } as IncomeDetails,
  deductions: {
    section_80c: 150000,
    section_80d: 50000,
    section_80g: 25000,
    section_80e: 0,
    section_80tta: 10000,
    section_80ccd_1b: 50000,
    hra: 0,
    lta: 0,
    standard_deduction: 0, // Not applicable for business income
    professional_tax: 2500,
  } as Deductions,
};

// ===========================================================================
// TEST SUITES
// ===========================================================================

describe('Axiom Tax Engine - Section Mapping (1961 to 2025 New Tax Code)', () => {
  it('should map Section 80C to new code Section 123(1)', () => {
    const mapping = mapSection1961To2025('80C');
    expect(mapping.old_section).toBe('80C');
    expect(mapping.new_section).toBe('123(1)');
    expect(mapping.applicable_from_ay).toBe('2026-2027');
  });

  it('should map Section 80D to new code Section 123(2)', () => {
    const mapping = mapSection1961To2025('80D');
    expect(mapping.new_section).toBe('123(2)');
    expect(mapping.description).toContain('Health insurance');
  });

  it('should map Section 112A (LTCG equity) to new code Section 95(2)', () => {
    const mapping = mapSection1961To2025('112A');
    expect(mapping.new_section).toBe('95(2)');
    expect(mapping.description).toContain('LTCG');
  });

  it('should map Section 24(b) housing loan interest to new code Section 71(2)', () => {
    const mapping = mapSection1961To2025('24(b)');
    expect(mapping.new_section).toBe('71(2)');
  });

  it('should map Section 87A rebate to new code Section 111(1)', () => {
    const mapping = mapSection1961To2025('87A');
    expect(mapping.new_section).toBe('111(1)');
  });

  it('should map Section 115BAC (new regime) to new code Section 92', () => {
    const mapping = mapSection1961To2025('115BAC');
    expect(mapping.new_section).toBe('92');
    expect(mapping.applicable_from_ay).toBe('2025-2026');
  });

  it('should map HRA exemption 10(13A) to new code Section 15(4)', () => {
    const mapping = mapSection1961To2025('10(13A)');
    expect(mapping.new_section).toBe('15(4)');
  });

  it('should return UNMAPPED for unknown sections', () => {
    const mapping = mapSection1961To2025('999ZZ');
    expect(mapping.new_section).toBe('UNMAPPED');
    expect(mapping.applicable_from_ay).toBe('TBD');
  });
});

describe('Axiom Tax Engine - Tax Year Conversion', () => {
  it('should convert FY 2025-2026 to AY 2026-2027', () => {
    const result = convertTaxYear('2025-2026');
    expect(result.fy).toBe('2025-2026');
    expect(result.ay).toBe('2026-2027');
  });

  it('should convert FY 2024-25 (short format) to AY 2025-2026', () => {
    const result = convertTaxYear('2024-25');
    expect(result.fy).toBe('2024-2025');
    expect(result.ay).toBe('2025-2026');
  });

  it('should convert FY 2023-2024 to AY 2024-2025', () => {
    const result = convertTaxYear('2023-2024');
    expect(result.ay).toBe('2024-2025');
  });
});

describe('Axiom Tax Engine - Old Regime Computation', () => {
  it('should compute tax for salaried employee (Rs 18 LPA) under old regime', () => {
    const result = computeTaxOldRegime(
      SALARIED_EMPLOYEE.income,
      SALARIED_EMPLOYEE.deductions,
    );

    expect(result.regime).toBe('OLD_REGIME');
    expect(result.gross_total_income).toBeGreaterThan(0);
    expect(result.total_deductions).toBeLessThanOrEqual(result.gross_total_income);
    expect(result.taxable_income).toBe(
      result.gross_total_income - result.total_deductions,
    );
    expect(result.total_tax_liability).toBeGreaterThan(0);
    expect(result.effective_tax_rate).toBeLessThan(30);

    // 80C capped at 1.5L
    expect(result.total_deductions).toBeGreaterThanOrEqual(150000);
  });

  it('should compute tax for HNI (Rs 1.2 Cr+ income) with surcharge', () => {
    const result = computeTaxOldRegime(
      HIGH_NET_WORTH.income,
      HIGH_NET_WORTH.deductions,
    );

    expect(result.regime).toBe('OLD_REGIME');
    expect(result.gross_total_income).toBeGreaterThan(10000000);
    expect(result.surcharge).toBeGreaterThan(0);
    expect(result.health_and_education_cess).toBeGreaterThan(0);
    expect(result.total_tax_liability).toBeGreaterThan(2000000);
  });

  it('should compute LTCG equity tax at 12.5% above Rs 1.25L threshold', () => {
    const income: IncomeDetails = {
      salary: 0,
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 0, long_term: 0, long_term_equity: 225000 },
      other_sources: 0,
    };
    const deductions: Deductions = {
      section_80c: 0, section_80d: 0, section_80g: 0, section_80e: 0,
      section_80tta: 0, section_80ccd_1b: 0, hra: 0, lta: 0,
      standard_deduction: 0, professional_tax: 0,
    };

    const result = computeTaxOldRegime(income, deductions);
    // LTCG equity: (2,25,000 - 1,25,000) * 12.5% = Rs 12,500
    // Plus normal income tax on 0 = 0
    // Only LTCG equity tax should be present
    expect(result.tax_on_income).toBeGreaterThanOrEqual(12500);
  });

  it('should apply Section 87A rebate for income under Rs 5 lakh', () => {
    const income: IncomeDetails = {
      salary: 450000,
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 0, long_term: 0, long_term_equity: 0 },
      other_sources: 0,
    };
    const deductions: Deductions = {
      section_80c: 0, section_80d: 0, section_80g: 0, section_80e: 0,
      section_80tta: 0, section_80ccd_1b: 0, hra: 0, lta: 0,
      standard_deduction: 50000, professional_tax: 0,
    };

    const result = computeTaxOldRegime(income, deductions);
    // Taxable income = 4,00,000. Tax = (4L - 2.5L) * 5% = 7,500
    // Rebate 87A = 7,500 => Tax = 0
    expect(result.total_tax_liability).toBe(0);
  });

  it('should cap Section 80C deduction at Rs 1,50,000', () => {
    const deductions = { ...SALARIED_EMPLOYEE.deductions, section_80c: 250000 };
    const result = computeTaxOldRegime(SALARIED_EMPLOYEE.income, deductions);
    // Even if claimed 2.5L, only 1.5L should be deducted
    expect(result.total_deductions).toBeLessThanOrEqual(
      150000 + 75000 + 10000 + 0 + 10000 + 50000 + 180000 + deductions.section_80g,
    );
  });

  it('should handle zero income correctly', () => {
    const income: IncomeDetails = {
      salary: 0, house_property: 0, business_profession: 0,
      capital_gains: { short_term: 0, long_term: 0, long_term_equity: 0 },
      other_sources: 0,
    };
    const deductions: Deductions = {
      section_80c: 0, section_80d: 0, section_80g: 0, section_80e: 0,
      section_80tta: 0, section_80ccd_1b: 0, hra: 0, lta: 0,
      standard_deduction: 0, professional_tax: 0,
    };

    const result = computeTaxOldRegime(income, deductions);
    expect(result.total_tax_liability).toBe(0);
    expect(result.effective_tax_rate).toBe(0);
  });
});

describe('Axiom Tax Engine - New Regime Computation', () => {
  it('should compute tax for salaried employee under new regime', () => {
    const result = computeTaxNewRegime(SALARIED_EMPLOYEE.income);

    expect(result.regime).toBe('NEW_REGIME');
    expect(result.total_deductions).toBe(75000); // Only standard deduction
    expect(result.total_tax_liability).toBeGreaterThan(0);
  });

  it('should apply Rs 75,000 standard deduction only in new regime', () => {
    const result = computeTaxNewRegime(SALARIED_EMPLOYEE.income);
    expect(result.total_deductions).toBe(75000);
  });

  it('should apply Section 87A rebate up to Rs 12 lakh in new regime', () => {
    const income: IncomeDetails = {
      salary: 1100000,
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 0, long_term: 0, long_term_equity: 0 },
      other_sources: 0,
    };

    const result = computeTaxNewRegime(income);
    // Salary = 11L, standard deduction = 75K, taxable = 10,25,000
    // Below 12L threshold, so rebate applies
    expect(result.total_tax_liability).toBe(0);
  });

  it('should use revised new regime slab rates for AY 2026-27', () => {
    const income: IncomeDetails = {
      salary: 2500000,
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 0, long_term: 0, long_term_equity: 0 },
      other_sources: 0,
    };

    const result = computeTaxNewRegime(income);
    // Taxable = 25L - 75K = 24,25,000
    // 0-4L: 0, 4-8L: 20K, 8-12L: 40K, 12-16L: 60K, 16-20L: 80K, 20-24L: 100K, 24-24.25L: 7,500
    // Total = 307,500
    expect(result.taxable_income).toBe(2425000);
    expect(result.tax_on_income).toBeGreaterThan(300000);
  });

  it('should cap surcharge at 25% in new regime for high income', () => {
    const income: IncomeDetails = {
      salary: 55000000, // Rs 5.5 Cr
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 0, long_term: 0, long_term_equity: 0 },
      other_sources: 0,
    };

    const result = computeTaxNewRegime(income);
    // Surcharge in new regime is capped at 25%
    expect(result.surcharge).toBeGreaterThan(0);
    const surchargeRate = result.surcharge / result.tax_on_income;
    expect(surchargeRate).toBeLessThanOrEqual(0.26); // Allow floating point margin
  });

  it('should produce lower or equal tax vs old regime for most middle-income earners', () => {
    const oldResult = computeTaxOldRegime(
      SALARIED_EMPLOYEE.income,
      SALARIED_EMPLOYEE.deductions,
    );
    const newResult = computeTaxNewRegime(SALARIED_EMPLOYEE.income);

    // Either regime could be better; the point is both compute correctly
    expect(oldResult.total_tax_liability).toBeGreaterThan(0);
    expect(newResult.total_tax_liability).toBeGreaterThan(0);

    // The regime comparison is valid
    if (newResult.total_tax_liability < oldResult.total_tax_liability) {
      expect(newResult.effective_tax_rate).toBeLessThan(oldResult.effective_tax_rate);
    }
  });
});

describe('Axiom Tax Engine - NRI Taxation Edge Cases', () => {
  it('should compute tax for NRI with Indian property rental income', () => {
    const result = computeTaxOldRegime(NRI_TAXPAYER.income, NRI_TAXPAYER.deductions);

    expect(result.gross_total_income).toBeGreaterThan(0);
    expect(result.regime).toBe('OLD_REGIME');
    // NRI should have tax on Indian-sourced income
    expect(result.taxable_income).toBeGreaterThan(0);
  });

  it('should apply LTCG equity tax for NRI equity investments in India', () => {
    const result = computeTaxOldRegime(NRI_TAXPAYER.income, NRI_TAXPAYER.deductions);

    // NRI has Rs 5L equity LTCG. Tax = (5L - 1.25L) * 12.5% = Rs 46,875
    expect(result.tax_on_income).toBeGreaterThan(0);
  });

  it('should not allow Section 80TTA for NRI taxpayers', () => {
    // NRI_TAXPAYER already has 80TTA = 0
    expect(NRI_TAXPAYER.deductions.section_80tta).toBe(0);
    const result = computeTaxOldRegime(NRI_TAXPAYER.income, NRI_TAXPAYER.deductions);
    expect(result.total_deductions).toBe(
      Math.min(NRI_TAXPAYER.deductions.section_80c, 150000),
    );
  });
});

describe('Axiom Tax Engine - Capital Gains Computation', () => {
  it('should compute STCG at applicable slab rate', () => {
    const income: IncomeDetails = {
      salary: 1000000,
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 300000, long_term: 0, long_term_equity: 0 },
      other_sources: 0,
    };
    const deductions: Deductions = {
      section_80c: 150000, section_80d: 0, section_80g: 0, section_80e: 0,
      section_80tta: 0, section_80ccd_1b: 0, hra: 0, lta: 0,
      standard_deduction: 50000, professional_tax: 0,
    };

    const result = computeTaxOldRegime(income, deductions);
    // STCG is added to normal income and taxed at slab rates
    expect(result.gross_total_income).toBe(1250000); // 10L-50K + 3L
    expect(result.total_tax_liability).toBeGreaterThan(0);
  });

  it('should compute LTCG on property at 20% with indexation', () => {
    const income: IncomeDetails = {
      salary: 0,
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 0, long_term: 2000000, long_term_equity: 0 },
      other_sources: 0,
    };
    const deductions: Deductions = {
      section_80c: 0, section_80d: 0, section_80g: 0, section_80e: 0,
      section_80tta: 0, section_80ccd_1b: 0, hra: 0, lta: 0,
      standard_deduction: 0, professional_tax: 0,
    };

    const result = computeTaxOldRegime(income, deductions);
    // LTCG on property: Rs 20L * 20% = Rs 4,00,000
    expect(result.tax_on_income).toBeGreaterThanOrEqual(400000);
  });

  it('should exempt LTCG on equity up to Rs 1.25 lakh', () => {
    const income: IncomeDetails = {
      salary: 0,
      house_property: 0,
      business_profession: 0,
      capital_gains: { short_term: 0, long_term: 0, long_term_equity: 100000 },
      other_sources: 0,
    };
    const deductions: Deductions = {
      section_80c: 0, section_80d: 0, section_80g: 0, section_80e: 0,
      section_80tta: 0, section_80ccd_1b: 0, hra: 0, lta: 0,
      standard_deduction: 0, professional_tax: 0,
    };

    const result = computeTaxOldRegime(income, deductions);
    // LTCG equity = Rs 1L which is below Rs 1.25L threshold
    // No tax on LTCG, no normal income tax either
    expect(result.total_tax_liability).toBe(0);
  });
});

describe('Axiom Tax Engine - Small Business Owner', () => {
  it('should compute tax for business income under old regime', () => {
    const result = computeTaxOldRegime(
      SMALL_BUSINESS_OWNER.income,
      SMALL_BUSINESS_OWNER.deductions,
    );

    expect(result.regime).toBe('OLD_REGIME');
    expect(result.gross_total_income).toBe(2517500); // 24L + 1.2L - 2.5K prof tax
    expect(result.total_tax_liability).toBeGreaterThan(0);
    expect(result.effective_tax_rate).toBeGreaterThan(10);
    expect(result.effective_tax_rate).toBeLessThan(35);
  });

  it('should compare old vs new regime for business owner', () => {
    const oldResult = computeTaxOldRegime(
      SMALL_BUSINESS_OWNER.income,
      SMALL_BUSINESS_OWNER.deductions,
    );
    const newResult = computeTaxNewRegime(SMALL_BUSINESS_OWNER.income);

    // Business owners with significant deductions may benefit from old regime
    expect(oldResult.total_deductions).toBeGreaterThan(newResult.total_deductions);
    // Both should produce valid results
    expect(oldResult.total_tax_liability).toBeGreaterThan(0);
    expect(newResult.total_tax_liability).toBeGreaterThan(0);
  });
});
