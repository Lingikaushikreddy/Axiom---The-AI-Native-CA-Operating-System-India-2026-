// =============================================================================
// Axiom - The AI-Native CA Operating System
// Comprehensive Database Seed Script
// =============================================================================

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('=== Axiom Seed Script Starting ===\n');

  // ---------------------------------------------------------------------------
  // 0. Clean up existing data (reverse dependency order for FK safety)
  // ---------------------------------------------------------------------------
  console.log('Cleaning existing data...');
  await prisma.auditTrailEntry.deleteMany();
  await prisma.bRSRReport.deleteMany();
  await prisma.bankStatement.deleteMany();
  await prisma.consentArtifact.deleteMany();
  await prisma.gSTMismatch.deleteMany();
  await prisma.gSTReconciliation.deleteMany();
  await prisma.reviewDecision.deleteMany();
  await prisma.taxComputation.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.client.deleteMany();
  await prisma.user.deleteMany();
  await prisma.firm.deleteMany();
  console.log('Existing data cleaned.\n');

  // ---------------------------------------------------------------------------
  // 1. Generate unique strong passwords per user and hash them
  // ---------------------------------------------------------------------------
  const passwords: Record<string, string> = {
    'priya@axiomca.in': 'Axiom@Partner2026',
    'rahul@axiomca.in': 'Axiom@Manager2026',
    'anita@axiomca.in': 'Axiom@Associate2026',
    'vikram@axiomca.in': 'Axiom@Client2026',
  };

  const hashes: Record<string, string> = {};
  for (const [email, pw] of Object.entries(passwords)) {
    hashes[email] = await bcrypt.hash(pw, 12);
  }

  // ---------------------------------------------------------------------------
  // 2. Create Firm
  // ---------------------------------------------------------------------------
  console.log('Creating firm...');
  const firm = await prisma.firm.create({
    data: {
      name: 'Axiom CA Associates',
      gstin: '27AABCA1234F1ZP',   // Maharashtra, valid format
      pan: 'AABCA1234F',
      address: '14th Floor, Express Towers, Nariman Point, Mumbai, Maharashtra 400021',
      subscription_tier: 'ENTERPRISE',
    },
  });
  console.log(`  Firm created: ${firm.name} (${firm.id})\n`);

  // ---------------------------------------------------------------------------
  // 3. Create Users
  // ---------------------------------------------------------------------------
  console.log('Creating users...');
  const priya = await prisma.user.create({
    data: {
      email: 'priya@axiomca.in',
      name: 'Priya Sharma',
      password_hash: hashes['priya@axiomca.in'],
      role: 'PARTNER',
      firm_id: firm.id,
    },
  });
  console.log(`  User: ${priya.name} (${priya.role})`);

  const rahul = await prisma.user.create({
    data: {
      email: 'rahul@axiomca.in',
      name: 'Rahul Mehta',
      password_hash: hashes['rahul@axiomca.in'],
      role: 'MANAGER',
      firm_id: firm.id,
    },
  });
  console.log(`  User: ${rahul.name} (${rahul.role})`);

  const anita = await prisma.user.create({
    data: {
      email: 'anita@axiomca.in',
      name: 'Anita Desai',
      password_hash: hashes['anita@axiomca.in'],
      role: 'ASSOCIATE',
      firm_id: firm.id,
    },
  });
  console.log(`  User: ${anita.name} (${anita.role})`);

  const vikram = await prisma.user.create({
    data: {
      email: 'vikram@axiomca.in',
      name: 'Vikram Patel',
      password_hash: hashes['vikram@axiomca.in'],
      role: 'CLIENT',
      firm_id: firm.id,
    },
  });
  console.log(`  User: ${vikram.name} (${vikram.role})\n`);

  // Print credentials to terminal only (NOT stored in code or UI)
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║              GENERATED DEMO CREDENTIALS                    ║');
  console.log('║  Save these now — they are NOT stored anywhere else        ║');
  console.log('╠══════════════════════════════════════════════════════════════╣');
  for (const [email, pw] of Object.entries(passwords)) {
    console.log(`║  ${email.padEnd(24)} │ ${pw.padEnd(20)} ║`);
  }
  console.log('╚══════════════════════════════════════════════════════════════╝\n');

  // ---------------------------------------------------------------------------
  // 4. Create Clients (5 clients with realistic Indian business data)
  // ---------------------------------------------------------------------------
  console.log('Creating clients...');

  const clientTechNova = await prisma.client.create({
    data: {
      name: 'TechNova Solutions Pvt. Ltd.',
      pan: 'AABCT5678K',
      gstin: '27AABCT5678K1ZQ',
      firm_id: firm.id,
      type: 'COMPANY',
    },
  });
  console.log(`  Client: ${clientTechNova.name} (${clientTechNova.type})`);

  const clientGreenLeaf = await prisma.client.create({
    data: {
      name: 'GreenLeaf Agro Industries LLP',
      pan: 'AADLG9012M',
      gstin: '24AADLG9012M1Z3',
      firm_id: firm.id,
      type: 'LLP',
    },
  });
  console.log(`  Client: ${clientGreenLeaf.name} (${clientGreenLeaf.type})`);

  const clientVikramInd = await prisma.client.create({
    data: {
      name: 'Vikram Patel (Individual)',
      pan: 'BKLPP4321A',
      gstin: null,
      firm_id: firm.id,
      type: 'INDIVIDUAL',
    },
  });
  console.log(`  Client: ${clientVikramInd.name} (${clientVikramInd.type})`);

  const clientSaraswati = await prisma.client.create({
    data: {
      name: 'Saraswati Textiles Pvt. Ltd.',
      pan: 'AACCS7890L',
      gstin: '29AACCS7890L1Z5',
      firm_id: firm.id,
      type: 'COMPANY',
    },
  });
  console.log(`  Client: ${clientSaraswati.name} (${clientSaraswati.type})`);

  const clientBharatForge = await prisma.client.create({
    data: {
      name: 'Bharat Forge & Fittings LLP',
      pan: 'AAELB2345N',
      gstin: '06AAELB2345N1Z8',
      firm_id: firm.id,
      type: 'LLP',
    },
  });
  console.log(`  Client: ${clientBharatForge.name} (${clientBharatForge.type})\n`);

  // ---------------------------------------------------------------------------
  // 5. Create Tax Computations (3 for different clients)
  // ---------------------------------------------------------------------------
  console.log('Creating tax computations...');

  // Tax Computation 1 - DRAFT for Vikram (Individual, New Regime)
  const taxDraft = await prisma.taxComputation.create({
    data: {
      client_id: clientVikramInd.id,
      tax_year: '2025-2026',
      regime_choice: 'NEW_REGIME',
      income_details: {
        salary: 1850000,
        house_property: 0,
        business: 0,
        capital_gains: {
          short_term: 45000,
          long_term: 120000,
        },
        other_sources: {
          interest_income: 68000,
          dividend_income: 32000,
        },
      },
      deductions: {
        standard_deduction: 75000,
        section_80ccd_2: 92500,   // NPS employer contribution
      },
      tax_liability: 198900.00,
      status: 'DRAFT',
      reviewed_by: null,
    },
  });
  console.log(`  TaxComp (DRAFT): ${clientVikramInd.name} - AY 2025-2026`);

  // Tax Computation 2 - AI_COMPUTED for TechNova (Company, Old Regime)
  const taxAiComputed = await prisma.taxComputation.create({
    data: {
      client_id: clientTechNova.id,
      tax_year: '2025-2026',
      regime_choice: 'OLD_REGIME',
      income_details: {
        salary: 0,
        house_property: -200000,   // Loss from house property
        business: {
          gross_receipts: 42500000,
          net_profit: 6800000,
          depreciation: 1250000,
        },
        capital_gains: {
          short_term: 350000,
          long_term: 0,
        },
        other_sources: {
          interest_income: 480000,
          dividend_income: 150000,
        },
      },
      deductions: {
        section_80c: 150000,
        section_80d: 75000,
        section_80g: 200000,
        section_80jjaa: 450000,    // Deduction for new employees
      },
      tax_liability: 1762500.00,
      status: 'AI_COMPUTED',
      reviewed_by: null,
    },
  });
  console.log(`  TaxComp (AI_COMPUTED): ${clientTechNova.name} - AY 2025-2026`);

  // Tax Computation 3 - CA_APPROVED for GreenLeaf (LLP, Old Regime)
  const taxApproved = await prisma.taxComputation.create({
    data: {
      client_id: clientGreenLeaf.id,
      tax_year: '2025-2026',
      regime_choice: 'OLD_REGIME',
      income_details: {
        salary: 0,
        house_property: 0,
        business: {
          gross_receipts: 18500000,
          net_profit: 3250000,
          depreciation: 680000,
          remuneration_to_partners: 1200000,
          interest_on_capital: 360000,
        },
        capital_gains: {
          short_term: 0,
          long_term: 225000,
        },
        other_sources: {
          interest_income: 195000,
        },
      },
      deductions: {
        section_80c: 150000,
        section_80d: 50000,
        section_80g: 100000,
      },
      tax_liability: 892400.00,
      status: 'CA_APPROVED',
      reviewed_by: priya.id,
    },
  });
  console.log(`  TaxComp (CA_APPROVED): ${clientGreenLeaf.name} - AY 2025-2026\n`);

  // ---------------------------------------------------------------------------
  // 6. Create Review Decisions (for the approved computation)
  // ---------------------------------------------------------------------------
  console.log('Creating review decisions...');

  await prisma.reviewDecision.create({
    data: {
      computation_id: taxApproved.id,
      reviewer_id: rahul.id,
      decision: 'NEEDS_CHANGES',
      comments:
        'Partner remuneration computation needs correction per Section 40(b). ' +
        'The allowable limit for book profit above Rs 3,00,000 is 60%, not 70%. ' +
        'Please recompute and resubmit.',
    },
  });
  console.log('  ReviewDecision: NEEDS_CHANGES by Rahul Mehta');

  await prisma.reviewDecision.create({
    data: {
      computation_id: taxApproved.id,
      reviewer_id: priya.id,
      decision: 'APPROVED',
      comments:
        'Verified all income heads, cross-checked 26AS and AIS data. ' +
        'Partner remuneration within Section 40(b) limits after correction. ' +
        'Tax liability confirmed at Rs 8,92,400. Cleared for filing.',
    },
  });
  console.log('  ReviewDecision: APPROVED by Priya Sharma\n');

  // ---------------------------------------------------------------------------
  // 7. Create GST Reconciliations (2) with Mismatches (6 total)
  // ---------------------------------------------------------------------------
  console.log('Creating GST reconciliations and mismatches...');

  // Reconciliation 1 - TechNova (COMPLETED, mostly matched)
  const gstRecon1 = await prisma.gSTReconciliation.create({
    data: {
      client_id: clientTechNova.id,
      period: '2025-12',
      total_invoices: 142,
      matched: 138,
      mismatched: 4,
      match_rate: 97.18,
      status: 'COMPLETED',
    },
  });
  console.log(`  GSTRecon (COMPLETED): ${clientTechNova.name} - Dec 2025`);

  // Mismatches for Reconciliation 1
  await prisma.gSTMismatch.createMany({
    data: [
      {
        reconciliation_id: gstRecon1.id,
        invoice_number: 'TNS/2025-26/1087',
        vendor_gstin: '27AABCR5678K1ZP',
        vendor_name: 'Rajesh Chemicals Pvt Ltd',
        book_amount: 245000.00,
        gstr2b_amount: 240000.00,
        difference: 5000.00,
        action: 'RESOLVED',
        lapse_reason: 'AMOUNT_MISMATCH',
        responsibility: 'SUPPLIER',
        itc_impact: 900.00,
        recommended_action: 'Request credit note from supplier for Rs 5,000 difference',
        auto_resolves: false,
      },
      {
        reconciliation_id: gstRecon1.id,
        invoice_number: 'TNS/2025-26/1103',
        vendor_gstin: '29AALCS4321M1Z9',
        vendor_name: 'Sri Lakshmi Computers',
        book_amount: 89500.00,
        gstr2b_amount: 89500.00,    // Amount matches but QRMP timing mismatch
        difference: 0.00,
        action: 'ACCEPTED',
        lapse_reason: 'PERIOD_MISMATCH',
        responsibility: 'SYSTEM',
        itc_impact: 0.00,
        recommended_action: 'Auto-resolves next quarter — supplier on QRMP scheme',
        auto_resolves: true,
      },
      {
        reconciliation_id: gstRecon1.id,
        invoice_number: 'TNS/2025-26/1125',
        vendor_gstin: '07AAACM9876L1Z3',
        vendor_name: 'Metro Infra Solutions',
        book_amount: 178000.00,
        gstr2b_amount: 172500.00,
        difference: 5500.00,
        action: 'DISPUTED',
        lapse_reason: 'TAX_HEAD_MISMATCH',
        responsibility: 'SUPPLIER',
        itc_impact: 990.00,
        recommended_action: 'Supplier to amend GSTR-1 Place of Supply — IGST vs CGST+SGST split incorrect',
        auto_resolves: false,
      },
      {
        reconciliation_id: gstRecon1.id,
        invoice_number: 'TNS/2025-26/1131',
        vendor_gstin: '33AABPR2345K1ZY',
        vendor_name: 'Prakash Raw Materials',
        book_amount: 52000.00,
        gstr2b_amount: 0.00,         // Missing in GSTR-2B entirely
        difference: 52000.00,
        action: 'PENDING',
        lapse_reason: 'SUPPLIER_NOT_FILED',
        responsibility: 'SUPPLIER',
        itc_impact: 9360.00,
        recommended_action: 'Follow up with supplier via WhatsApp — GSTR-1 not filed for Dec 2025',
        auto_resolves: false,
      },
    ],
  });
  console.log('    4 mismatches created for TechNova recon');

  // Reconciliation 2 - Saraswati Textiles (FLAGGED, low match rate)
  const gstRecon2 = await prisma.gSTReconciliation.create({
    data: {
      client_id: clientSaraswati.id,
      period: '2025-11',
      total_invoices: 87,
      matched: 78,
      mismatched: 9,
      match_rate: 89.66,
      status: 'FLAGGED',
    },
  });
  console.log(`  GSTRecon (FLAGGED): ${clientSaraswati.name} - Nov 2025`);

  // Mismatches for Reconciliation 2
  await prisma.gSTMismatch.createMany({
    data: [
      {
        reconciliation_id: gstRecon2.id,
        invoice_number: 'STPL/2025-26/0456',
        vendor_gstin: '27AAFCD6789K1Z2',
        vendor_name: 'Deccan Dyes & Chemicals',
        book_amount: 1250000.00,
        gstr2b_amount: 1200000.00,
        difference: 50000.00,
        action: 'PENDING',
        lapse_reason: 'AMOUNT_MISMATCH',
        responsibility: 'SUPPLIER',
        itc_impact: 9000.00,
        recommended_action: 'Verify physical invoice copy, request credit note from supplier',
        auto_resolves: false,
      },
      {
        reconciliation_id: gstRecon2.id,
        invoice_number: 'STPL/2025-26/0478',
        vendor_gstin: '24AAPCB1234M1ZQ',
        vendor_name: 'Bharat Cotton Bales',
        book_amount: 675000.00,
        gstr2b_amount: 0.00,
        difference: 675000.00,
        action: 'PENDING',
        lapse_reason: 'CANCELLED_GSTIN',
        responsibility: 'SUPPLIER',
        itc_impact: 121500.00,
        recommended_action: 'CRITICAL: Reverse ITC immediately — supplier GSTIN cancelled. Find alternative supplier.',
        auto_resolves: false,
      },
    ],
  });
  console.log('    2 mismatches created for Saraswati recon\n');

  // ---------------------------------------------------------------------------
  // 8. Create Consent Artifacts (2) and Bank Statement (1)
  // ---------------------------------------------------------------------------
  console.log('Creating consent artifacts and bank statements...');

  // Consent 1 - ACTIVE for Vikram Patel (individual tax computation)
  const consentActive = await prisma.consentArtifact.create({
    data: {
      client_id: clientVikramInd.id,
      purpose: 'TAX_COMPUTATION',
      fi_types: ['DEPOSIT', 'MUTUAL_FUND', 'INSURANCE', 'EQUITIES'],
      date_range_from: new Date('2025-04-01'),
      date_range_to: new Date('2026-03-31'),
      frequency: 'MONTHLY',
      status: 'ACTIVE',
      expires_at: new Date('2026-09-30'),
    },
  });
  console.log(`  Consent (ACTIVE): ${clientVikramInd.name} - TAX_COMPUTATION`);

  // Consent 2 - EXPIRED for GreenLeaf (audit verification - previous year)
  const consentExpired = await prisma.consentArtifact.create({
    data: {
      client_id: clientGreenLeaf.id,
      purpose: 'AUDIT_VERIFICATION',
      fi_types: ['DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT'],
      date_range_from: new Date('2024-04-01'),
      date_range_to: new Date('2025-03-31'),
      frequency: 'ONETIME',
      status: 'EXPIRED',
      expires_at: new Date('2025-06-30'),
    },
  });
  console.log(`  Consent (EXPIRED): ${clientGreenLeaf.name} - AUDIT_VERIFICATION`);

  // Bank Statement - tied to the active consent for Vikram
  await prisma.bankStatement.create({
    data: {
      client_id: clientVikramInd.id,
      consent_id: consentActive.id,
      fip_id: 'SBIN0001234',        // SBI FIP identifier
      account_number: 'ENC:AES256:xK9mP2qR5tV8wZ1a...', // Encrypted
      transactions: {
        account_type: 'SAVINGS',
        bank_name: 'State Bank of India',
        branch: 'Andheri West, Mumbai',
        summary: {
          opening_balance: 542000.00,
          closing_balance: 687500.00,
          total_credits: 2450000.00,
          total_debits: 2304500.00,
        },
        entries: [
          {
            date: '2025-12-01',
            narration: 'NEFT-TECHNOVASOL-SAL DEC 25',
            amount: 154167.00,
            type: 'CREDIT',
            balance: 696167.00,
          },
          {
            date: '2025-12-05',
            narration: 'UPI/425678901/RENT DEC',
            amount: 35000.00,
            type: 'DEBIT',
            balance: 661167.00,
          },
          {
            date: '2025-12-10',
            narration: 'SIP-HDFC MIDCAP OPP-REG',
            amount: 15000.00,
            type: 'DEBIT',
            balance: 646167.00,
          },
          {
            date: '2025-12-15',
            narration: 'INT CREDIT Q3 FY26',
            amount: 4500.00,
            type: 'CREDIT',
            balance: 650667.00,
          },
          {
            date: '2025-12-20',
            narration: 'NACH-LIC JEEVAN ANAND PREM',
            amount: 12500.00,
            type: 'DEBIT',
            balance: 638167.00,
          },
          {
            date: '2025-12-28',
            narration: 'DIV-RELIANCE IND LTD',
            amount: 8400.00,
            type: 'CREDIT',
            balance: 646567.00,
          },
        ],
      },
      fetched_at: new Date('2026-01-05T10:30:00Z'),
    },
  });
  console.log(`  BankStatement: SBI account for ${clientVikramInd.name}\n`);

  // ---------------------------------------------------------------------------
  // 9. Create BRSR Report (1 with all 9 ESG attributes)
  // ---------------------------------------------------------------------------
  console.log('Creating BRSR report...');

  await prisma.bRSRReport.create({
    data: {
      company_id: clientTechNova.id,
      reporting_year: '2025-2026',
      attributes: {
        governance_leadership_oversight: {
          board_composition: {
            total_directors: 7,
            independent_directors: 3,
            women_directors: 2,
            executive_directors: 2,
          },
          esg_committee_exists: true,
          esg_committee_meetings_held: 4,
          csr_policy_adopted: true,
          csr_spend_percentage: 2.1,
          whistleblower_policy: true,
          code_of_conduct_compliance: 100,
          score: 88,
        },
        strategy_risk_management: {
          esg_risks_identified: [
            'Data privacy regulatory changes',
            'Carbon emission reporting requirements',
            'Supply chain labor practices',
          ],
          mitigation_measures: [
            'DPDP Act compliance program',
            'Carbon neutrality roadmap 2028',
            'Vendor code of conduct enforcement',
          ],
          business_continuity_plan: true,
          climate_risk_assessment_done: true,
          score: 82,
        },
        stakeholder_engagement: {
          key_stakeholders: ['Employees', 'Clients', 'Investors', 'Local Community', 'Regulators'],
          engagement_mechanisms: {
            employees: 'Town halls, surveys, grievance portal',
            clients: 'QBRs, NPS surveys, advisory board',
            investors: 'Annual report, quarterly calls, ESG disclosures',
            community: 'CSR programs, volunteering, skill development',
          },
          grievance_redressal_mechanism: true,
          material_issues_identified: 8,
          score: 79,
        },
        environmental_stewardship: {
          total_energy_consumption_gj: 4850,
          renewable_energy_percentage: 35,
          ghg_emissions_scope1_tco2e: 120,
          ghg_emissions_scope2_tco2e: 890,
          ghg_emissions_scope3_tco2e: 2400,
          water_consumption_kl: 12500,
          waste_generated_mt: 45,
          waste_recycled_percentage: 72,
          biodiversity_impact_assessment: false,
          score: 71,
        },
        social_responsibility: {
          total_employees: 340,
          women_employees_percentage: 38,
          differently_abled_employees: 6,
          median_salary_male: 1200000,
          median_salary_female: 1150000,
          health_insurance_coverage_percentage: 100,
          safety_incidents: 0,
          employee_turnover_percentage: 14.2,
          training_hours_per_employee: 48,
          score: 85,
        },
        human_rights: {
          human_rights_policy_exists: true,
          child_labor_incidents: 0,
          forced_labor_incidents: 0,
          discrimination_complaints: 0,
          sexual_harassment_cases: 0,
          posh_committee_constituted: true,
          human_rights_training_provided: true,
          supply_chain_human_rights_assessment: true,
          score: 95,
        },
        responsible_business_conduct: {
          anti_corruption_policy: true,
          bribery_incidents: 0,
          anti_competitive_proceedings: 0,
          data_privacy_breaches: 0,
          product_recalls: 0,
          customer_complaints_received: 23,
          customer_complaints_resolved: 21,
          advertising_code_compliance: true,
          score: 91,
        },
        inclusive_growth: {
          csr_expenditure_inr: 4200000,
          csr_projects: [
            { name: 'Digital Literacy Mission', beneficiaries: 1500, location: 'Pune' },
            { name: 'Women in Tech Scholarship', beneficiaries: 50, location: 'Pan India' },
            { name: 'Village Skill Development', beneficiaries: 300, location: 'Satara District' },
          ],
          local_sourcing_percentage: 62,
          msme_vendor_percentage: 45,
          input_material_from_recycled: 12,
          score: 76,
        },
        transparency_disclosures: {
          sustainability_report_published: true,
          gri_standards_followed: true,
          external_assurance_obtained: false,
          sdg_mapping: ['SDG 4', 'SDG 5', 'SDG 8', 'SDG 12', 'SDG 13'],
          regulatory_fines: 0,
          pending_litigations_environment: 0,
          data_published_on_website: true,
          score: 84,
        },
      },
      evidence_refs: [
        'https://axiomca.in/docs/brsr/technova/governance-charter-2025.pdf',
        'https://axiomca.in/docs/brsr/technova/csr-annual-report-2025.pdf',
        'https://axiomca.in/docs/brsr/technova/energy-audit-certificate-2025.pdf',
        'https://axiomca.in/docs/brsr/technova/posh-compliance-report-2025.pdf',
        'https://axiomca.in/docs/brsr/technova/ghg-inventory-scope123-2025.pdf',
        'https://axiomca.in/docs/brsr/technova/employee-diversity-report-2025.pdf',
      ],
      assurance_status: 'LIMITED_ASSURANCE',
    },
  });
  console.log(`  BRSR Report: ${clientTechNova.name} - FY 2025-2026 (LIMITED_ASSURANCE)\n`);

  // ---------------------------------------------------------------------------
  // 9b. Create Invoices, Payments, and Notifications
  // ---------------------------------------------------------------------------
  console.log('Creating invoices...');

  const inv1 = await prisma.invoice.create({
    data: {
      client_id: clientTechNova.id,
      firm_id: firm.id,
      amount: 50000,
      gst_amount: 9000,
      description: 'Annual Tax Filing - AY 2025-26',
      due_date: new Date('2026-03-15'),
      status: 'SENT',
      invoice_number: 'AX-202602-0001',
    },
  });
  console.log(`  Invoice (SENT): ${clientTechNova.name} - Rs 50,000`);

  const inv2 = await prisma.invoice.create({
    data: {
      client_id: clientGreenLeaf.id,
      firm_id: firm.id,
      amount: 35000,
      gst_amount: 6300,
      description: 'GST Reconciliation & Filing - Q3 FY26',
      due_date: new Date('2026-01-31'),
      status: 'PAID',
      invoice_number: 'AX-202601-0002',
    },
  });
  console.log(`  Invoice (PAID): ${clientGreenLeaf.name} - Rs 35,000`);

  const inv3 = await prisma.invoice.create({
    data: {
      client_id: clientVikramInd.id,
      firm_id: firm.id,
      amount: 15000,
      gst_amount: 2700,
      description: 'ITR Filing - AY 2025-26',
      due_date: new Date('2026-04-30'),
      status: 'DRAFT',
      invoice_number: 'AX-202602-0003',
    },
  });
  console.log(`  Invoice (DRAFT): ${clientVikramInd.name} - Rs 15,000`);

  const inv4 = await prisma.invoice.create({
    data: {
      client_id: clientSaraswati.id,
      firm_id: firm.id,
      amount: 75000,
      gst_amount: 13500,
      description: 'Annual Audit & Tax Compliance Package',
      due_date: new Date('2026-01-15'),
      status: 'OVERDUE',
      invoice_number: 'AX-202601-0004',
    },
  });
  console.log(`  Invoice (OVERDUE): ${clientSaraswati.name} - Rs 75,000`);

  const inv5 = await prisma.invoice.create({
    data: {
      client_id: clientBharatForge.id,
      firm_id: firm.id,
      amount: 25000,
      gst_amount: 4500,
      description: 'BRSR Compliance Advisory',
      due_date: new Date('2026-03-31'),
      status: 'SENT',
      invoice_number: 'AX-202602-0005',
    },
  });
  console.log(`  Invoice (SENT): ${clientBharatForge.name} - Rs 25,000\n`);

  // Payments
  console.log('Creating payments...');

  await prisma.payment.create({
    data: {
      invoice_id: inv2.id,
      amount: 41300,
      method: 'NEFT',
      reference: 'SBIN0001234/NEFT/2026012900142',
      payment_date: new Date('2026-01-29'),
      notes: 'Full payment received via NEFT',
    },
  });
  console.log(`  Payment (NEFT): Rs 41,300 for ${clientGreenLeaf.name}`);

  await prisma.payment.create({
    data: {
      invoice_id: inv4.id,
      amount: 30000,
      method: 'UPI',
      reference: 'UPI/426789012345/SARASWATI',
      payment_date: new Date('2026-02-10'),
      notes: 'Partial payment via UPI',
    },
  });
  console.log(`  Payment (UPI): Rs 30,000 partial for ${clientSaraswati.name}\n`);

  // Notifications
  console.log('Creating notification records...');

  await prisma.notification.create({
    data: {
      client_id: clientTechNova.id,
      user_id: priya.id,
      firm_id: firm.id,
      type: 'WHATSAPP',
      template: 'gst_reminder',
      message: 'Dear TechNova Solutions, your GST return for Q3 FY26 is due on 20th Jan 2026. Please share your purchase and sales registers. — Axiom CA Associates',
      status: 'DELIVERED',
      sent_at: new Date('2026-01-10T09:30:00Z'),
    },
  });
  console.log('  Notification (WHATSAPP/DELIVERED): GST reminder to TechNova');

  await prisma.notification.create({
    data: {
      client_id: clientVikramInd.id,
      user_id: rahul.id,
      firm_id: firm.id,
      type: 'SMS',
      template: 'itr_reminder',
      message: 'Dear Vikram Patel, the last date for filing ITR for AY 2025-26 is 31st Jul 2026. Kindly submit your Form 16 and bank statements. — Axiom CA',
      status: 'SENT',
      sent_at: new Date('2026-02-15T14:00:00Z'),
    },
  });
  console.log('  Notification (SMS/SENT): ITR reminder to Vikram');

  await prisma.notification.create({
    data: {
      client_id: clientSaraswati.id,
      user_id: priya.id,
      firm_id: firm.id,
      type: 'WHATSAPP',
      template: 'invoice_reminder',
      message: 'Dear Saraswati Textiles, a friendly reminder that invoice AX-202601-0004 of Rs 88,500 is overdue. Please arrange payment at the earliest. — Axiom CA',
      status: 'DELIVERED',
      sent_at: new Date('2026-02-18T10:00:00Z'),
    },
  });
  console.log('  Notification (WHATSAPP/DELIVERED): Invoice reminder to Saraswati');

  await prisma.notification.create({
    data: {
      client_id: clientBharatForge.id,
      user_id: rahul.id,
      firm_id: firm.id,
      type: 'EMAIL',
      template: 'document_request',
      message: 'Dear Bharat Forge, we require the following documents for your BRSR filing: energy audit certificate, employee diversity report, and CSR spend details. — Axiom CA',
      status: 'FAILED',
      sent_at: null,
    },
  });
  console.log('  Notification (EMAIL/FAILED): Doc request to Bharat Forge\n');

  // ---------------------------------------------------------------------------
  // 10. Create Audit Trail Entries (5)
  // ---------------------------------------------------------------------------
  console.log('Creating audit trail entries...');

  await prisma.auditTrailEntry.create({
    data: {
      document_id: taxApproved.id,
      document_type: 'TAX_COMPUTATION',
      action: 'CREATED',
      actor_id: anita.id,
      blockchain_hash: '0xa3f1b2c4d5e6f7890123456789abcdef0123456789abcdef0123456789abcdef',
      blockchain_tx_id: '0xb7e2c3d4f5a6b7890123456789abcdef0123456789abcdef0123456789abcde1',
      metadata: {
        ip_address: '103.21.58.192',
        user_agent: 'Axiom/2.1.0 (Web; Chrome/120)',
        source: 'AI_ENGINE_V3',
        computation_time_ms: 2340,
      },
    },
  });
  console.log('  AuditTrail: TAX_COMPUTATION CREATED by Anita Desai');

  await prisma.auditTrailEntry.create({
    data: {
      document_id: taxApproved.id,
      document_type: 'TAX_COMPUTATION',
      action: 'REVIEWED',
      actor_id: rahul.id,
      blockchain_hash: '0xc4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4',
      blockchain_tx_id: '0xd5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c5d2',
      metadata: {
        ip_address: '103.21.58.195',
        user_agent: 'Axiom/2.1.0 (Web; Firefox/121)',
        review_duration_seconds: 1800,
        changes_requested: true,
      },
    },
  });
  console.log('  AuditTrail: TAX_COMPUTATION REVIEWED by Rahul Mehta');

  await prisma.auditTrailEntry.create({
    data: {
      document_id: taxApproved.id,
      document_type: 'TAX_COMPUTATION',
      action: 'APPROVED',
      actor_id: priya.id,
      blockchain_hash: '0xe6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6',
      blockchain_tx_id: '0xf7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f3',
      metadata: {
        ip_address: '103.21.58.200',
        user_agent: 'Axiom/2.1.0 (Web; Chrome/120)',
        digital_signature: 'DSC:PRIYA_SHARMA:CLASS3:2025',
        review_duration_seconds: 2700,
      },
    },
  });
  console.log('  AuditTrail: TAX_COMPUTATION APPROVED by Priya Sharma');

  await prisma.auditTrailEntry.create({
    data: {
      document_id: gstRecon1.id,
      document_type: 'GST_RECONCILIATION',
      action: 'COMPLETED',
      actor_id: anita.id,
      blockchain_hash: '0x1234abcd5678ef90a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4',
      blockchain_tx_id: '0x2345bcde6789f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a4',
      metadata: {
        ip_address: '103.21.58.192',
        user_agent: 'Axiom/2.1.0 (Web; Chrome/120)',
        total_invoices_processed: 142,
        match_rate: 97.18,
        processing_time_ms: 8450,
      },
    },
  });
  console.log('  AuditTrail: GST_RECONCILIATION COMPLETED by Anita Desai');

  await prisma.auditTrailEntry.create({
    data: {
      document_id: consentActive.id,
      document_type: 'CONSENT_ARTIFACT',
      action: 'CREATED',
      actor_id: vikram.id,
      blockchain_hash: '0x5678ef90abcd1234e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8',
      blockchain_tx_id: '0x6789f0a1bcde2345f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e5',
      metadata: {
        ip_address: '49.207.120.88',
        user_agent: 'Axiom/2.1.0 (Mobile; Android 14)',
        consent_purpose: 'TAX_COMPUTATION',
        fi_types: ['DEPOSIT', 'MUTUAL_FUND', 'INSURANCE', 'EQUITIES'],
        dpdp_notice_version: '1.2',
        aadhaar_e_sign: true,
      },
    },
  });
  console.log('  AuditTrail: CONSENT_ARTIFACT CREATED by Vikram Patel\n');

  // ---------------------------------------------------------------------------
  // Summary
  // ---------------------------------------------------------------------------
  const counts = {
    firms: await prisma.firm.count(),
    users: await prisma.user.count(),
    clients: await prisma.client.count(),
    taxComputations: await prisma.taxComputation.count(),
    reviewDecisions: await prisma.reviewDecision.count(),
    gstReconciliations: await prisma.gSTReconciliation.count(),
    gstMismatches: await prisma.gSTMismatch.count(),
    consentArtifacts: await prisma.consentArtifact.count(),
    bankStatements: await prisma.bankStatement.count(),
    brsrReports: await prisma.bRSRReport.count(),
    auditTrailEntries: await prisma.auditTrailEntry.count(),
    invoices: await prisma.invoice.count(),
    payments: await prisma.payment.count(),
    notifications: await prisma.notification.count(),
  };

  console.log('=== Seed Summary ===');
  console.log(`  Firms:              ${counts.firms}`);
  console.log(`  Users:              ${counts.users}`);
  console.log(`  Clients:            ${counts.clients}`);
  console.log(`  Tax Computations:   ${counts.taxComputations}`);
  console.log(`  Review Decisions:   ${counts.reviewDecisions}`);
  console.log(`  GST Reconciliations:${counts.gstReconciliations}`);
  console.log(`  GST Mismatches:     ${counts.gstMismatches}`);
  console.log(`  Consent Artifacts:  ${counts.consentArtifacts}`);
  console.log(`  Bank Statements:    ${counts.bankStatements}`);
  console.log(`  BRSR Reports:       ${counts.brsrReports}`);
  console.log(`  Audit Trail Entries:${counts.auditTrailEntries}`);
  console.log(`  Invoices:           ${counts.invoices}`);
  console.log(`  Payments:           ${counts.payments}`);
  console.log(`  Notifications:      ${counts.notifications}`);
  console.log('\n=== Axiom Seed Script Completed Successfully ===');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
