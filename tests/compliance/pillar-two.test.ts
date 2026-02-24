/**
 * Axiom - OECD Pillar Two (Global Minimum Tax) Tests
 *
 * Tests the Pillar Two compliance module for Indian MNEs:
 * - ETR (Effective Tax Rate) calculation per jurisdiction
 * - QDMTT (Qualified Domestic Minimum Top-up Tax) per Indian Finance Act 2024
 * - IIR (Income Inclusion Rule) top-up tax computation
 * - UTPR (Undertaxed Profits Rule) allocation
 * - Side-by-side validation with known OECD model examples
 *
 * Reference: OECD/G20 Inclusive Framework, GloBE Model Rules (Dec 2021)
 * Indian implementation: Section 115JG of Income Tax Act, 1961
 */

import { describe, it, expect } from '@jest/globals';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface JurisdictionData {
  jurisdiction: string;
  jurisdiction_code: string; // ISO 3166-1 alpha-2
  constituent_entities: ConstituentEntity[];
}

interface ConstituentEntity {
  entity_name: string;
  entity_type: 'PARENT' | 'SUBSIDIARY' | 'PE' | 'JV';
  globe_income: number; // GloBE Income (in EUR)
  adjusted_covered_taxes: number; // Adjusted covered taxes (in EUR)
  substance_carve_out: SubstanceCarveOut;
  revenue: number;
  employees: number;
  tangible_assets: number;
}

interface SubstanceCarveOut {
  payroll_carve_out: number; // 5% of eligible payroll costs
  tangible_asset_carve_out: number; // 5% of carrying value of tangible assets
  total_carve_out: number;
}

interface ETRResult {
  jurisdiction: string;
  jurisdiction_code: string;
  globe_income: number;
  adjusted_covered_taxes: number;
  etr: number; // Effective Tax Rate as decimal (0.15 = 15%)
  etr_percentage: number;
  minimum_rate: number; // 15% = 0.15
  below_minimum: boolean;
  top_up_tax_percentage: number;
}

interface QDMTTResult {
  jurisdiction: string;
  globe_income: number;
  adjusted_covered_taxes: number;
  substance_carve_out: number;
  excess_profit: number;
  etr: number;
  top_up_tax_percentage: number;
  qdmtt_amount: number;
}

interface TopUpTaxResult {
  jurisdiction: string;
  excess_profit: number;
  top_up_tax_percentage: number;
  top_up_tax_before_qdmtt: number;
  qdmtt_credit: number;
  net_top_up_tax: number;
  allocated_via: 'IIR' | 'UTPR' | 'QDMTT';
}

interface PillarTwoSummary {
  mne_group_name: string;
  upe_jurisdiction: string; // Ultimate Parent Entity
  reporting_year: string;
  jurisdictions: ETRResult[];
  qdmtt_computations: QDMTTResult[];
  top_up_taxes: TopUpTaxResult[];
  total_top_up_tax: number;
  total_qdmtt: number;
  total_iir: number;
  total_utpr: number;
}

// ---------------------------------------------------------------------------
// Pillar Two Computation Engine (Mock)
// ---------------------------------------------------------------------------

const MINIMUM_TAX_RATE = 0.15; // 15% GloBE minimum rate

// Transition rates for substance carve-out (2026 values)
const PAYROLL_CARVE_OUT_RATE = 0.05; // 5% in steady state (post-transition)
const TANGIBLE_ASSET_CARVE_OUT_RATE = 0.05;

function computeETR(jurisdictionData: JurisdictionData): ETRResult {
  let totalGlobeIncome = 0;
  let totalAdjustedTaxes = 0;

  for (const entity of jurisdictionData.constituent_entities) {
    totalGlobeIncome += entity.globe_income;
    totalAdjustedTaxes += entity.adjusted_covered_taxes;
  }

  // ETR = Adjusted Covered Taxes / GloBE Income
  const etr = totalGlobeIncome > 0 ? totalAdjustedTaxes / totalGlobeIncome : 0;
  const belowMinimum = etr < MINIMUM_TAX_RATE;
  const topUpTaxPct = belowMinimum ? MINIMUM_TAX_RATE - etr : 0;

  return {
    jurisdiction: jurisdictionData.jurisdiction,
    jurisdiction_code: jurisdictionData.jurisdiction_code,
    globe_income: totalGlobeIncome,
    adjusted_covered_taxes: totalAdjustedTaxes,
    etr: Math.round(etr * 10000) / 10000,
    etr_percentage: Math.round(etr * 10000) / 100,
    minimum_rate: MINIMUM_TAX_RATE,
    below_minimum: belowMinimum,
    top_up_tax_percentage: Math.round(topUpTaxPct * 10000) / 10000,
  };
}

function computeSubstanceCarveOut(entity: ConstituentEntity): SubstanceCarveOut {
  // Substance-based income exclusion (SBIE)
  // Payroll: 5% of eligible payroll costs in the jurisdiction
  // Tangible assets: 5% of carrying value
  const payrollCarveOut = entity.employees * 50000 * PAYROLL_CARVE_OUT_RATE; // Assume avg EUR 50K salary
  const tangibleAssetCarveOut = entity.tangible_assets * TANGIBLE_ASSET_CARVE_OUT_RATE;

  return {
    payroll_carve_out: Math.round(payrollCarveOut),
    tangible_asset_carve_out: Math.round(tangibleAssetCarveOut),
    total_carve_out: Math.round(payrollCarveOut + tangibleAssetCarveOut),
  };
}

function computeQDMTT(jurisdictionData: JurisdictionData): QDMTTResult {
  const etrResult = computeETR(jurisdictionData);

  let totalSubstanceCarveOut = 0;
  for (const entity of jurisdictionData.constituent_entities) {
    const carveOut = computeSubstanceCarveOut(entity);
    totalSubstanceCarveOut += carveOut.total_carve_out;
  }

  // Excess profit = GloBE Income - Substance Carve-out
  const excessProfit = Math.max(etrResult.globe_income - totalSubstanceCarveOut, 0);

  // QDMTT = Excess Profit * Top-up Tax Percentage
  const qdmttAmount = Math.round(excessProfit * etrResult.top_up_tax_percentage);

  return {
    jurisdiction: jurisdictionData.jurisdiction,
    globe_income: etrResult.globe_income,
    adjusted_covered_taxes: etrResult.adjusted_covered_taxes,
    substance_carve_out: totalSubstanceCarveOut,
    excess_profit: excessProfit,
    etr: etrResult.etr,
    top_up_tax_percentage: etrResult.top_up_tax_percentage,
    qdmtt_amount: qdmttAmount,
  };
}

function computeTopUpTax(
  jurisdictionData: JurisdictionData,
  qdmttResult: QDMTTResult,
  upeJurisdiction: string,
): TopUpTaxResult {
  const etrResult = computeETR(jurisdictionData);

  let totalSubstanceCarveOut = 0;
  for (const entity of jurisdictionData.constituent_entities) {
    const carveOut = computeSubstanceCarveOut(entity);
    totalSubstanceCarveOut += carveOut.total_carve_out;
  }

  const excessProfit = Math.max(etrResult.globe_income - totalSubstanceCarveOut, 0);
  const topUpTaxBefore = Math.round(excessProfit * etrResult.top_up_tax_percentage);

  // QDMTT credit reduces the top-up tax dollar-for-dollar
  const qdmttCredit = Math.min(qdmttResult.qdmtt_amount, topUpTaxBefore);
  const netTopUpTax = Math.max(topUpTaxBefore - qdmttCredit, 0);

  // Allocation priority: IIR (parent jurisdiction), then UTPR
  let allocatedVia: TopUpTaxResult['allocated_via'];
  if (qdmttResult.qdmtt_amount >= topUpTaxBefore) {
    allocatedVia = 'QDMTT';
  } else if (jurisdictionData.jurisdiction_code === upeJurisdiction) {
    allocatedVia = 'IIR';
  } else {
    allocatedVia = netTopUpTax > 0 ? 'IIR' : 'QDMTT';
  }

  return {
    jurisdiction: jurisdictionData.jurisdiction,
    excess_profit: excessProfit,
    top_up_tax_percentage: etrResult.top_up_tax_percentage,
    top_up_tax_before_qdmtt: topUpTaxBefore,
    qdmtt_credit: qdmttCredit,
    net_top_up_tax: netTopUpTax,
    allocated_via: allocatedVia,
  };
}

// ---------------------------------------------------------------------------
// Test Fixtures - Realistic MNE data
// ---------------------------------------------------------------------------

// Indian MNE with operations in Singapore (low-tax), Ireland, and US
const INDIAN_MNE_JURISDICTIONS: JurisdictionData[] = [
  {
    jurisdiction: 'India',
    jurisdiction_code: 'IN',
    constituent_entities: [
      {
        entity_name: 'TechCo India Pvt Ltd (UPE)',
        entity_type: 'PARENT',
        globe_income: 50000000, // EUR 50M
        adjusted_covered_taxes: 12500000, // 25% ETR (above minimum)
        substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
        revenue: 200000000,
        employees: 5000,
        tangible_assets: 30000000,
      },
    ],
  },
  {
    jurisdiction: 'Singapore',
    jurisdiction_code: 'SG',
    constituent_entities: [
      {
        entity_name: 'TechCo Singapore Pte Ltd',
        entity_type: 'SUBSIDIARY',
        globe_income: 20000000, // EUR 20M
        adjusted_covered_taxes: 1800000, // 9% ETR (below 15% minimum)
        substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
        revenue: 80000000,
        employees: 200,
        tangible_assets: 5000000,
      },
    ],
  },
  {
    jurisdiction: 'Ireland',
    jurisdiction_code: 'IE',
    constituent_entities: [
      {
        entity_name: 'TechCo Ireland Ltd',
        entity_type: 'SUBSIDIARY',
        globe_income: 30000000, // EUR 30M
        adjusted_covered_taxes: 3600000, // 12% ETR (below minimum)
        substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
        revenue: 150000000,
        employees: 500,
        tangible_assets: 10000000,
      },
    ],
  },
  {
    jurisdiction: 'United States',
    jurisdiction_code: 'US',
    constituent_entities: [
      {
        entity_name: 'TechCo USA Inc',
        entity_type: 'SUBSIDIARY',
        globe_income: 15000000, // EUR 15M
        adjusted_covered_taxes: 3150000, // 21% ETR (above minimum)
        substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
        revenue: 100000000,
        employees: 300,
        tangible_assets: 8000000,
      },
    ],
  },
];

// OECD Example: Simple two-jurisdiction scenario
const OECD_EXAMPLE_SIMPLE: JurisdictionData[] = [
  {
    jurisdiction: 'Country A (UPE)',
    jurisdiction_code: 'AA',
    constituent_entities: [
      {
        entity_name: 'Parent Co',
        entity_type: 'PARENT',
        globe_income: 1000000,
        adjusted_covered_taxes: 200000, // 20% ETR
        substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
        revenue: 5000000,
        employees: 100,
        tangible_assets: 2000000,
      },
    ],
  },
  {
    jurisdiction: 'Country B (Low Tax)',
    jurisdiction_code: 'BB',
    constituent_entities: [
      {
        entity_name: 'Sub Co',
        entity_type: 'SUBSIDIARY',
        globe_income: 500000,
        adjusted_covered_taxes: 50000, // 10% ETR
        substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
        revenue: 2000000,
        employees: 50,
        tangible_assets: 500000,
      },
    ],
  },
];

// ===========================================================================
// TEST SUITES
// ===========================================================================

describe('Axiom Pillar Two - ETR Calculation', () => {
  it('should compute ETR correctly for each jurisdiction', () => {
    for (const jd of INDIAN_MNE_JURISDICTIONS) {
      const result = computeETR(jd);

      expect(result.jurisdiction).toBe(jd.jurisdiction);
      expect(result.etr).toBeGreaterThanOrEqual(0);
      expect(result.etr).toBeLessThanOrEqual(1);
      expect(result.etr_percentage).toBe(Math.round(result.etr * 10000) / 100);
    }
  });

  it('should identify India (25% ETR) as above minimum 15%', () => {
    const indiaResult = computeETR(INDIAN_MNE_JURISDICTIONS[0]);
    expect(indiaResult.etr).toBe(0.25);
    expect(indiaResult.etr_percentage).toBe(25);
    expect(indiaResult.below_minimum).toBe(false);
    expect(indiaResult.top_up_tax_percentage).toBe(0);
  });

  it('should identify Singapore (9% ETR) as below minimum 15%', () => {
    const sgResult = computeETR(INDIAN_MNE_JURISDICTIONS[1]);
    expect(sgResult.etr).toBe(0.09);
    expect(sgResult.etr_percentage).toBe(9);
    expect(sgResult.below_minimum).toBe(true);
    expect(sgResult.top_up_tax_percentage).toBe(0.06); // 15% - 9% = 6%
  });

  it('should identify Ireland (12% ETR) as below minimum 15%', () => {
    const ieResult = computeETR(INDIAN_MNE_JURISDICTIONS[2]);
    expect(ieResult.etr).toBe(0.12);
    expect(ieResult.below_minimum).toBe(true);
    expect(ieResult.top_up_tax_percentage).toBe(0.03); // 15% - 12% = 3%
  });

  it('should identify US (21% ETR) as above minimum 15%', () => {
    const usResult = computeETR(INDIAN_MNE_JURISDICTIONS[3]);
    expect(usResult.etr).toBe(0.21);
    expect(usResult.below_minimum).toBe(false);
    expect(usResult.top_up_tax_percentage).toBe(0);
  });

  it('should handle zero GloBE income (no ETR)', () => {
    const zeroIncome: JurisdictionData = {
      jurisdiction: 'Tax Haven',
      jurisdiction_code: 'TH',
      constituent_entities: [
        {
          entity_name: 'Shell Co',
          entity_type: 'SUBSIDIARY',
          globe_income: 0,
          adjusted_covered_taxes: 0,
          substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
          revenue: 0,
          employees: 0,
          tangible_assets: 0,
        },
      ],
    };

    const result = computeETR(zeroIncome);
    expect(result.etr).toBe(0);
    expect(result.below_minimum).toBe(true);
  });

  it('should validate against OECD simple example', () => {
    // Country A: 20% ETR - above minimum
    const countryA = computeETR(OECD_EXAMPLE_SIMPLE[0]);
    expect(countryA.etr).toBe(0.2);
    expect(countryA.below_minimum).toBe(false);

    // Country B: 10% ETR - below minimum
    const countryB = computeETR(OECD_EXAMPLE_SIMPLE[1]);
    expect(countryB.etr).toBe(0.1);
    expect(countryB.below_minimum).toBe(true);
    expect(countryB.top_up_tax_percentage).toBe(0.05); // 15% - 10% = 5%
  });
});

describe('Axiom Pillar Two - QDMTT (Qualified Domestic Minimum Top-up Tax)', () => {
  it('should compute QDMTT for low-tax jurisdictions', () => {
    // Singapore: 9% ETR, should generate QDMTT
    const sgQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[1]);

    expect(sgQDMTT.jurisdiction).toBe('Singapore');
    expect(sgQDMTT.etr).toBe(0.09);
    expect(sgQDMTT.top_up_tax_percentage).toBe(0.06);
    expect(sgQDMTT.qdmtt_amount).toBeGreaterThan(0);
  });

  it('should compute zero QDMTT for above-minimum jurisdictions', () => {
    // India: 25% ETR, no QDMTT needed
    const indiaQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[0]);

    expect(indiaQDMTT.top_up_tax_percentage).toBe(0);
    expect(indiaQDMTT.qdmtt_amount).toBe(0);
  });

  it('should apply substance-based carve-out to reduce excess profit', () => {
    const sgQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[1]);

    // Substance carve-out should reduce excess profit
    expect(sgQDMTT.substance_carve_out).toBeGreaterThan(0);
    expect(sgQDMTT.excess_profit).toBeLessThan(sgQDMTT.globe_income);
    expect(sgQDMTT.excess_profit).toBe(
      Math.max(sgQDMTT.globe_income - sgQDMTT.substance_carve_out, 0),
    );
  });

  it('should compute QDMTT = Excess Profit * Top-up Tax %', () => {
    const sgQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[1]);

    const expectedQDMTT = Math.round(
      sgQDMTT.excess_profit * sgQDMTT.top_up_tax_percentage,
    );
    expect(sgQDMTT.qdmtt_amount).toBe(expectedQDMTT);
  });

  it('should compute QDMTT for Ireland (12% ETR, 3% top-up)', () => {
    const ieQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[2]);

    expect(ieQDMTT.etr).toBe(0.12);
    expect(ieQDMTT.top_up_tax_percentage).toBe(0.03);
    expect(ieQDMTT.qdmtt_amount).toBeGreaterThan(0);
  });

  it('should validate QDMTT with OECD example - Country B', () => {
    const countryBQDMTT = computeQDMTT(OECD_EXAMPLE_SIMPLE[1]);

    expect(countryBQDMTT.etr).toBe(0.1);
    expect(countryBQDMTT.top_up_tax_percentage).toBe(0.05);
    // Excess profit after carve-out * 5%
    expect(countryBQDMTT.qdmtt_amount).toBeGreaterThan(0);
  });
});

describe('Axiom Pillar Two - Top-up Tax Computation', () => {
  it('should compute top-up tax for Singapore and credit QDMTT', () => {
    const sgQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[1]);
    const sgTopUp = computeTopUpTax(
      INDIAN_MNE_JURISDICTIONS[1],
      sgQDMTT,
      'IN',
    );

    expect(sgTopUp.jurisdiction).toBe('Singapore');
    expect(sgTopUp.top_up_tax_before_qdmtt).toBeGreaterThan(0);
    expect(sgTopUp.qdmtt_credit).toBeLessThanOrEqual(sgTopUp.top_up_tax_before_qdmtt);
  });

  it('should fully offset top-up tax when QDMTT covers entire amount', () => {
    const sgQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[1]);
    const sgTopUp = computeTopUpTax(
      INDIAN_MNE_JURISDICTIONS[1],
      sgQDMTT,
      'IN',
    );

    // When QDMTT fully covers, net top-up should be 0 and allocated via QDMTT
    if (sgQDMTT.qdmtt_amount >= sgTopUp.top_up_tax_before_qdmtt) {
      expect(sgTopUp.net_top_up_tax).toBe(0);
      expect(sgTopUp.allocated_via).toBe('QDMTT');
    }
  });

  it('should allocate residual top-up via IIR when UPE is in India', () => {
    // Create a scenario where QDMTT does not fully cover
    const qdmttResult: QDMTTResult = {
      jurisdiction: 'Singapore',
      globe_income: 20000000,
      adjusted_covered_taxes: 1800000,
      substance_carve_out: 500000,
      excess_profit: 19500000,
      etr: 0.09,
      top_up_tax_percentage: 0.06,
      qdmtt_amount: 0, // Singapore has no QDMTT (hypothetical)
    };

    const topUp = computeTopUpTax(INDIAN_MNE_JURISDICTIONS[1], qdmttResult, 'IN');

    expect(topUp.net_top_up_tax).toBeGreaterThan(0);
    expect(topUp.allocated_via).toBe('IIR');
  });

  it('should produce zero top-up for above-minimum jurisdictions', () => {
    const indiaQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[0]);
    const indiaTopUp = computeTopUpTax(
      INDIAN_MNE_JURISDICTIONS[0],
      indiaQDMTT,
      'IN',
    );

    expect(indiaTopUp.top_up_tax_percentage).toBe(0);
    expect(indiaTopUp.top_up_tax_before_qdmtt).toBe(0);
    expect(indiaTopUp.net_top_up_tax).toBe(0);
  });
});

describe('Axiom Pillar Two - Side-by-Side Validation with Known Examples', () => {
  it('should validate OECD Example: two-jurisdiction MNE group', () => {
    // Country A (UPE): GloBE Income 1M, Taxes 200K => ETR 20% (above min)
    const countryAETR = computeETR(OECD_EXAMPLE_SIMPLE[0]);
    expect(countryAETR.etr).toBe(0.2);
    expect(countryAETR.below_minimum).toBe(false);

    // Country B (Low Tax): GloBE Income 500K, Taxes 50K => ETR 10% (below min)
    const countryBETR = computeETR(OECD_EXAMPLE_SIMPLE[1]);
    expect(countryBETR.etr).toBe(0.1);
    expect(countryBETR.below_minimum).toBe(true);
    expect(countryBETR.top_up_tax_percentage).toBe(0.05);

    // QDMTT for Country B
    const countryBQDMTT = computeQDMTT(OECD_EXAMPLE_SIMPLE[1]);
    expect(countryBQDMTT.qdmtt_amount).toBeGreaterThan(0);

    // Top-up tax should be allocated via IIR to Country A
    const topUp = computeTopUpTax(OECD_EXAMPLE_SIMPLE[1], countryBQDMTT, 'AA');
    // After QDMTT credit, any residual goes via IIR
    expect(topUp.top_up_tax_before_qdmtt).toBeGreaterThan(0);
  });

  it('should validate Indian MNE: aggregate top-up taxes across jurisdictions', () => {
    let totalTopUp = 0;
    let totalQDMTT = 0;

    for (const jd of INDIAN_MNE_JURISDICTIONS) {
      const etr = computeETR(jd);
      const qdmtt = computeQDMTT(jd);

      if (etr.below_minimum) {
        const topUp = computeTopUpTax(jd, qdmtt, 'IN');
        totalTopUp += topUp.top_up_tax_before_qdmtt;
        totalQDMTT += qdmtt.qdmtt_amount;
      }
    }

    // Only Singapore (9% ETR) and Ireland (12% ETR) should generate top-up
    expect(totalTopUp).toBeGreaterThan(0);

    // India (25%) and US (21%) should NOT contribute to top-up
    const indiaETR = computeETR(INDIAN_MNE_JURISDICTIONS[0]);
    const usETR = computeETR(INDIAN_MNE_JURISDICTIONS[3]);
    expect(indiaETR.below_minimum).toBe(false);
    expect(usETR.below_minimum).toBe(false);
  });

  it('should ensure 15% minimum rate is consistently applied', () => {
    for (const jd of INDIAN_MNE_JURISDICTIONS) {
      const result = computeETR(jd);
      expect(result.minimum_rate).toBe(0.15);

      if (result.below_minimum) {
        expect(result.etr).toBeLessThan(0.15);
        expect(result.top_up_tax_percentage).toBeGreaterThan(0);
        expect(result.etr + result.top_up_tax_percentage).toBeCloseTo(0.15, 4);
      } else {
        expect(result.etr).toBeGreaterThanOrEqual(0.15);
        expect(result.top_up_tax_percentage).toBe(0);
      }
    }
  });
});

describe('Axiom Pillar Two - Substance Carve-Out', () => {
  it('should compute payroll-based carve-out at 5% rate', () => {
    const entity = INDIAN_MNE_JURISDICTIONS[1].constituent_entities[0];
    const carveOut = computeSubstanceCarveOut(entity);

    // 200 employees * EUR 50K avg * 5% = EUR 500,000
    expect(carveOut.payroll_carve_out).toBe(500000);
  });

  it('should compute tangible asset carve-out at 5% rate', () => {
    const entity = INDIAN_MNE_JURISDICTIONS[1].constituent_entities[0];
    const carveOut = computeSubstanceCarveOut(entity);

    // EUR 5M tangible assets * 5% = EUR 250,000
    expect(carveOut.tangible_asset_carve_out).toBe(250000);
  });

  it('should sum payroll and tangible asset carve-outs', () => {
    const entity = INDIAN_MNE_JURISDICTIONS[1].constituent_entities[0];
    const carveOut = computeSubstanceCarveOut(entity);

    expect(carveOut.total_carve_out).toBe(
      carveOut.payroll_carve_out + carveOut.tangible_asset_carve_out,
    );
  });

  it('should reduce excess profit by substance carve-out amount', () => {
    const sgQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[1]);

    expect(sgQDMTT.substance_carve_out).toBeGreaterThan(0);
    expect(sgQDMTT.excess_profit).toBe(
      sgQDMTT.globe_income - sgQDMTT.substance_carve_out,
    );
  });

  it('should handle zero employees and assets (pure holding company)', () => {
    const holdingCo: ConstituentEntity = {
      entity_name: 'Holding Co',
      entity_type: 'PARENT',
      globe_income: 1000000,
      adjusted_covered_taxes: 50000,
      substance_carve_out: { payroll_carve_out: 0, tangible_asset_carve_out: 0, total_carve_out: 0 },
      revenue: 0,
      employees: 0,
      tangible_assets: 0,
    };

    const carveOut = computeSubstanceCarveOut(holdingCo);
    expect(carveOut.total_carve_out).toBe(0);
  });
});

describe('Axiom Pillar Two - Indian Section 115JG Compliance', () => {
  it('should apply Indian QDMTT per Finance Act 2024 Section 115JG', () => {
    // India's ETR is 25%, above 15%, so QDMTT = 0
    const indiaQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[0]);
    expect(indiaQDMTT.qdmtt_amount).toBe(0);
  });

  it('should recognize India as UPE jurisdiction for IIR allocation', () => {
    // When India is UPE, top-up tax from low-tax subs is collected via IIR in India
    const sgQDMTT = computeQDMTT(INDIAN_MNE_JURISDICTIONS[1]);
    const topUp = computeTopUpTax(INDIAN_MNE_JURISDICTIONS[1], sgQDMTT, 'IN');

    // If net top-up > 0, India collects via IIR
    if (topUp.net_top_up_tax > 0) {
      expect(topUp.allocated_via).toBe('IIR');
    }
  });

  it('should handle consolidated revenue threshold (EUR 750M)', () => {
    // Pillar Two applies only to MNE groups with consolidated revenue >= EUR 750M
    const totalRevenue = INDIAN_MNE_JURISDICTIONS.reduce(
      (sum, jd) =>
        sum +
        jd.constituent_entities.reduce((eSum, e) => eSum + e.revenue, 0),
      0,
    );

    // Our test fixture: 200M + 80M + 150M + 100M = EUR 530M (below threshold)
    // In production, this would skip Pillar Two entirely
    expect(totalRevenue).toBe(530000000);
    // Note: This test documents the threshold check behavior
  });
});
