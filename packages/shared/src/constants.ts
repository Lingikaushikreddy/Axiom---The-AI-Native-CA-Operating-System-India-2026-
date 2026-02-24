/**
 * @module @axiom/shared/constants
 * Platform-wide constants for the Axiom CA Operating System.
 * Covers GST rates, income tax slabs, BRSR attributes, and AA FI types.
 */

// ---------------------------------------------------------------------------
// GST Rate Schedule (as of Finance Act 2025)
// ---------------------------------------------------------------------------

/** Standard GST rate tiers applicable in India */
export const GST_RATES = {
  /** Exempt supplies (e.g., fresh food, healthcare) */
  EXEMPT: 0,
  /** Essential goods (e.g., packaged food, footwear under threshold) */
  LOW: 5,
  /** Standard goods (e.g., processed food, electronics components) */
  STANDARD: 12,
  /** Higher-rate goods (e.g., consumer durables, capital goods) */
  HIGH: 18,
  /** Luxury / demerit goods (e.g., automobiles, tobacco, aerated beverages) */
  LUXURY: 28,
} as const;

export type GSTRateKey = keyof typeof GST_RATES;
export type GSTRateValue = (typeof GST_RATES)[GSTRateKey];

/** Compensation cess rates for specific product categories */
export const GST_COMPENSATION_CESS: Record<string, number> = {
  COAL: 400, // INR per tonne
  TOBACCO_CIGARETTES: 36,
  PAN_MASALA: 60,
  AERATED_BEVERAGES: 12,
  MOTOR_VEHICLES_LARGE: 22,
  MOTOR_VEHICLES_SUV: 20,
} as const;

// ---------------------------------------------------------------------------
// Income Tax Slabs — AY 2026-27 (Tax Year 2025-26)
// ---------------------------------------------------------------------------

/** A single slab entry defining the lower bound, upper bound, and applicable rate */
export interface TaxSlab {
  /** Lower bound of the slab (inclusive), in INR */
  readonly lowerBound: number;
  /** Upper bound of the slab (inclusive), in INR. Infinity for the highest slab */
  readonly upperBound: number;
  /** Tax rate as a decimal (e.g., 0.30 = 30%) */
  readonly rate: number;
}

/** New Tax Regime slabs (default regime from AY 2024-25 onwards) */
export const NEW_REGIME_SLABS: readonly TaxSlab[] = [
  { lowerBound: 0, upperBound: 400_000, rate: 0 },
  { lowerBound: 400_001, upperBound: 800_000, rate: 0.05 },
  { lowerBound: 800_001, upperBound: 1_200_000, rate: 0.10 },
  { lowerBound: 1_200_001, upperBound: 1_600_000, rate: 0.15 },
  { lowerBound: 1_600_001, upperBound: 2_000_000, rate: 0.20 },
  { lowerBound: 2_000_001, upperBound: 2_400_000, rate: 0.25 },
  { lowerBound: 2_400_001, upperBound: Infinity, rate: 0.30 },
] as const;

/** Old Tax Regime slabs (for those who opt in) */
export const OLD_REGIME_SLABS: readonly TaxSlab[] = [
  { lowerBound: 0, upperBound: 250_000, rate: 0 },
  { lowerBound: 250_001, upperBound: 500_000, rate: 0.05 },
  { lowerBound: 500_001, upperBound: 1_000_000, rate: 0.20 },
  { lowerBound: 1_000_001, upperBound: Infinity, rate: 0.30 },
] as const;

/** Surcharge tiers on income tax */
export const SURCHARGE_TIERS: readonly { readonly threshold: number; readonly rate: number }[] = [
  { threshold: 5_000_000, rate: 0.10 },
  { threshold: 10_000_000, rate: 0.15 },
  { threshold: 20_000_000, rate: 0.25 },
  { threshold: 50_000_000, rate: 0.37 },
] as const;

/** New regime surcharge cap */
export const NEW_REGIME_MAX_SURCHARGE_RATE = 0.25;

/** Health and Education Cess rate */
export const CESS_RATE = 0.04;

/** Standard deduction for salaried individuals (new regime, AY 2026-27) */
export const STANDARD_DEDUCTION_NEW_REGIME = 75_000;

/** Standard deduction for salaried individuals (old regime) */
export const STANDARD_DEDUCTION_OLD_REGIME = 50_000;

/** Section 87A rebate limit under new regime */
export const REBATE_87A_NEW_REGIME_LIMIT = 700_000;

/** Section 87A rebate amount under new regime */
export const REBATE_87A_NEW_REGIME_AMOUNT = 25_000;

// ---------------------------------------------------------------------------
// BRSR (Business Responsibility and Sustainability Reporting) Attributes
// ---------------------------------------------------------------------------

/** BRSR Core attribute categories as per SEBI circular */
export const BRSR_ATTRIBUTE_CATEGORIES = [
  'GREENHOUSE_GAS_EMISSIONS',
  'WATER_CONSUMPTION',
  'WASTE_MANAGEMENT',
  'ENERGY_CONSUMPTION',
  'EMPLOYEE_WELLBEING',
  'GENDER_DIVERSITY',
  'HUMAN_RIGHTS',
  'COMMUNITY_ENGAGEMENT',
  'ETHICAL_BUSINESS',
  'DATA_PRIVACY',
  'SUPPLY_CHAIN_RESPONSIBILITY',
  'PRODUCT_SAFETY',
] as const;

export type BRSRAttributeCategory = (typeof BRSR_ATTRIBUTE_CATEGORIES)[number];

/** BRSR reporting attributes with descriptions */
export const BRSR_ATTRIBUTES: Record<BRSRAttributeCategory, {
  readonly name: string;
  readonly description: string;
  readonly unit: string;
  readonly mandatory: boolean;
}> = {
  GREENHOUSE_GAS_EMISSIONS: {
    name: 'GHG Emissions',
    description: 'Scope 1 and Scope 2 greenhouse gas emissions',
    unit: 'tCO2e',
    mandatory: true,
  },
  WATER_CONSUMPTION: {
    name: 'Water Consumption',
    description: 'Total water withdrawal and consumption',
    unit: 'kilolitres',
    mandatory: true,
  },
  WASTE_MANAGEMENT: {
    name: 'Waste Generated & Managed',
    description: 'Total waste generated, recycled, and disposed',
    unit: 'metric tonnes',
    mandatory: true,
  },
  ENERGY_CONSUMPTION: {
    name: 'Energy Consumption',
    description: 'Total energy consumed from renewable and non-renewable sources',
    unit: 'GJ',
    mandatory: true,
  },
  EMPLOYEE_WELLBEING: {
    name: 'Employee Well-being',
    description: 'Health insurance, retirement benefits, skill upgradation',
    unit: 'coverage %',
    mandatory: true,
  },
  GENDER_DIVERSITY: {
    name: 'Gender Diversity',
    description: 'Male-to-female ratio across workforce and board',
    unit: 'ratio',
    mandatory: true,
  },
  HUMAN_RIGHTS: {
    name: 'Human Rights',
    description: 'Complaints filed and addressed on human rights issues',
    unit: 'count',
    mandatory: true,
  },
  COMMUNITY_ENGAGEMENT: {
    name: 'Community Engagement',
    description: 'CSR spend and community development initiatives',
    unit: 'INR lakhs',
    mandatory: false,
  },
  ETHICAL_BUSINESS: {
    name: 'Ethical Business Practices',
    description: 'Anti-corruption policies and complaints',
    unit: 'count',
    mandatory: false,
  },
  DATA_PRIVACY: {
    name: 'Data Privacy',
    description: 'Data breaches, cybersecurity incidents, privacy complaints',
    unit: 'count',
    mandatory: true,
  },
  SUPPLY_CHAIN_RESPONSIBILITY: {
    name: 'Supply Chain Assessment',
    description: 'Percentage of suppliers assessed on ESG parameters',
    unit: 'percentage',
    mandatory: false,
  },
  PRODUCT_SAFETY: {
    name: 'Product Safety & Labelling',
    description: 'Product recall incidents and labelling compliance',
    unit: 'count',
    mandatory: false,
  },
} as const;

// ---------------------------------------------------------------------------
// Account Aggregator — Financial Information Types
// ---------------------------------------------------------------------------

/** ReBIT-defined Financial Information (FI) Types for Account Aggregator framework */
export const AA_FI_TYPES = [
  'DEPOSIT',
  'TERM_DEPOSIT',
  'RECURRING_DEPOSIT',
  'SIP',
  'CP',
  'GOVT_SECURITIES',
  'EQUITIES',
  'BONDS',
  'DEBENTURES',
  'MUTUAL_FUNDS',
  'ETF',
  'IDR',
  'CIS',
  'AIF',
  'INSURANCE_POLICIES',
  'NPS',
  'INVIT',
  'REIT',
  'GSTR1_3B',
  'GST_PROFILE',
  'EPF',
  'PPF',
  'OTHER',
] as const;

export type AAFIType = (typeof AA_FI_TYPES)[number];

/** FI Type category groupings for consent purpose classification */
export const AA_FI_TYPE_CATEGORIES: Record<string, readonly AAFIType[]> = {
  BANKING: ['DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT'],
  INVESTMENTS: ['SIP', 'EQUITIES', 'BONDS', 'DEBENTURES', 'MUTUAL_FUNDS', 'ETF', 'AIF', 'INVIT', 'REIT'],
  GOVERNMENT: ['GOVT_SECURITIES', 'NPS', 'EPF', 'PPF'],
  INSURANCE: ['INSURANCE_POLICIES'],
  TAX: ['GSTR1_3B', 'GST_PROFILE'],
  OTHER: ['CP', 'IDR', 'CIS', 'OTHER'],
} as const;

// ---------------------------------------------------------------------------
// Common Platform Constants
// ---------------------------------------------------------------------------

/** Supported Indian states and UTs for GST registration */
export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
} as const;

/** Maximum length constraints for common Indian identifiers */
export const IDENTIFIER_LENGTHS = {
  PAN: 10,
  GSTIN: 15,
  AADHAAR: 12,
  IFSC: 11,
  TAN: 10,
  CIN: 21,
  LLPIN: 8,
  UDYAM: 19,
} as const;

/** Platform-wide date format strings */
export const DATE_FORMATS = {
  /** Indian standard display format */
  DISPLAY: 'dd/MM/yyyy',
  /** ISO 8601 */
  ISO: 'yyyy-MM-dd',
  /** Financial year display (e.g., "2025-26") */
  FINANCIAL_YEAR: 'yyyy',
  /** Timestamp format for audit logs */
  AUDIT_TIMESTAMP: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
} as const;
