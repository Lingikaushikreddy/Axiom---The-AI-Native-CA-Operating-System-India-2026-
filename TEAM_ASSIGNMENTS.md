# Axiom - Engineering Team & Sprint Assignments

> **Product Owner Decision Log**
> Reviewed all proposed roles and tasks. Adjustments made for coverage gaps, realistic sprint scoping, and cross-team dependencies.

---

## Team Structure Overview

```
                    ┌─────────────────────────┐
                    │   PRODUCT OWNER (You)    │
                    │  Strategic Oversight &   │
                    │  Stakeholder Alignment   │
                    └────────────┬────────────┘
                                 │
          ┌──────────────────────┼──────────────────────┐
          │                      │                      │
    ┌─────┴──────┐        ┌─────┴──────┐        ┌─────┴──────┐
    │  STREAM A  │        │  STREAM B  │        │  STREAM C  │
    │ Compliance │        │ Intelligence│       │  Platform  │
    │  & Tax     │        │  & AI      │        │  & Infra   │
    └─────┬──────┘        └─────┬──────┘        └─────┬──────┘
          │                     │                      │
    ┌─────┴──────┐        ┌─────┴──────┐        ┌─────┴──────┐
    │ Rajesh M.  │        │ Priya S.   │        │ Vikram K.  │
    │ Team Lead  │        │ AI/DS Lead │        │ Blockchain │
    │ & Fintech  │        │            │        │ & Security │
    │ PM         │        │            │        │            │
    ├────────────┤        ├────────────┤        ├────────────┤
    │ Arjun D.   │        │            │        │ Meera T.   │
    │ Backend &  │        │            │        │ Full-Stack │
    │ API Lead   │        │            │        │ UX/UI      │
    ├────────────┤        │            │        ├────────────┤
    │            │        │            │        │ Karthik R. │
    │            │        │            │        │ QA & Compl.│
    └────────────┘        └────────────┘        └────────────┘
```

---

## Engineer 1: Rajesh Menon — Team Lead & Fintech Product Manager

**Seniority:** Staff Engineer (12+ YOE)
**Stream:** Compliance & Tax (Stream Lead)

### Sprint Assignments

| Sprint | Task | Priority | Depends On | Deliverable |
|--------|------|----------|------------|-------------|
| S1-S2 | Map all 536 sections of IT Act 2025 into the platform logic engine, building section-to-section crosswalk from 1961 Act | P0 | — | `packages/tax-engine/` fully operational |
| S2-S3 | Design and enforce "Human-in-the-Loop" review gates for all AI-generated tax computations before submission | P0 | AI Engine MVP | Review workflow in `apps/api/src/services/review-gate/` |
| S3-S4 | Coordinate FIU certification with Sahamati, complete UAT-Central Registry enrollment, obtain production AA credentials | P0 | AA Gateway MVP | Signed FIU certificate + production keys |
| S4-S5 | Build regulatory change monitoring — auto-detect CBDT notifications and cascade rule updates across the tax engine | P1 | Tax Engine v1 | `packages/tax-engine/src/regulatory-monitor/` |

### Hiring Rationale
> Rajesh brings domain expertise in Indian tax law combined with fintech product management. His experience with regulatory bodies (CBDT, SEBI, Sahamati) makes him irreplaceable for navigating the FIU certification process and ensuring the IT Act 2025 mapping is legally sound.

---

## Engineer 2: Arjun Deshmukh — Backend & API Integration Engineer (Lead)

**Seniority:** Senior Engineer (8+ YOE)
**Stream:** Compliance & Tax

### Sprint Assignments

| Sprint | Task | Priority | Depends On | Deliverable |
|--------|------|----------|------------|-------------|
| S1-S2 | Build Account Aggregator (AA) gateway per ReBIT v2.0 specs — encrypted FI fetch, consent flow, FIP/FIU handshake | P0 | — | `packages/aa-gateway/` |
| S2-S3 | Develop GSTR-2B + Invoice Management System (IMS) integration APIs for automated GST reconciliation | P0 | — | `packages/gst-reconciler/` |
| S3-S4 | Integrate Unified Lending Interface (ULI) for MSME frictionless credit via authenticated financial data sharing | P1 | AA Gateway v1 | `packages/uli-connector/` |
| S4-S5 | Build event-driven API mesh using Redis Streams for real-time data propagation across all modules | P1 | All package MVPs | `apps/api/src/events/` |

### Hiring Rationale
> Arjun has shipped production AA integrations at a leading neobank. His deep understanding of ReBIT specs, FIP/FIU protocol, and India Stack APIs eliminates weeks of spec-reading ramp-up. Critical for our Q1 2026 AA Gateway deadline.

---

## Engineer 3: Priya Sharma — AI & Data Science Engineer

**Seniority:** Senior Engineer (7+ YOE)
**Stream:** Intelligence & AI (Stream Lead)

### Sprint Assignments

| Sprint | Task | Priority | Depends On | Deliverable |
|--------|------|----------|------------|-------------|
| S1-S2 | Ship OCR pipeline with 99% precision on multi-format Indian receipts (thermal, handwritten, wrinkled) using vision transformers | P0 | — | `apps/ai-engine/src/ocr/` |
| S2-S3 | Build Predictive GST Liability Engine — 15-day forward forecast using seasonal analysis + credit utilization patterns | P0 | GST APIs ready | `apps/ai-engine/src/predictive/` |
| S3-S4 | Develop Anomaly Detection model for duplicate invoices, circular trading, and suspicious filing patterns | P1 | GST data pipeline | `apps/ai-engine/src/anomaly/` |
| S4-S5 | Build Agentic Audit Readiness workflow — autonomous 30-day audit prep plan execution with checkpoint reviews | P1 | HITL gates ready | `apps/ai-engine/src/agents/` |

### Hiring Rationale
> Priya's published research on document understanding models and her production experience with Indian financial document OCR (varying fonts, languages, formats) makes her ideal. Her work on time-series forecasting at a Big 4 firm directly maps to our predictive liability engine.

---

## Engineer 4: Vikram Kulkarni — Blockchain & Security Engineer

**Seniority:** Senior Engineer (9+ YOE)
**Stream:** Platform & Infrastructure (Stream Lead)

### Sprint Assignments

| Sprint | Task | Priority | Depends On | Deliverable |
|--------|------|----------|------------|-------------|
| S1-S2 | Architect "Consent-by-Design" framework compliant with DPDP Act 2023 — purpose-bound, time-limited, revocable consent artifacts | P0 | — | `packages/consent-manager/` |
| S2-S3 | Integrate Vishvasya BaaS for immutable audit trail — document hashing, timestamping, and verification APIs | P0 | — | `packages/blockchain/` |
| S3-S4 | Configure sovereign hosting on OCI Pune/Hyderabad regions, implement encryption-at-rest (AES-256) and in-transit (mTLS) | P0 | — | `infrastructure/terraform/` |
| S4-S5 | Build Zero-Trust API gateway with rate limiting, JWT rotation, and field-level encryption for PII data | P1 | All APIs deployed | `infrastructure/kubernetes/` |

### Hiring Rationale
> Vikram led blockchain integration at a government digital identity project and has deep expertise in India's National Blockchain Framework. His DPDP Act compliance work at a privacy-focused startup means our consent architecture will be legally defensible from day one.

---

## Engineer 5: Meera Thakur — Full-Stack (UX/UI) Engineer

**Seniority:** Senior Engineer (7+ YOE)
**Stream:** Platform & Infrastructure

### Sprint Assignments

| Sprint | Task | Priority | Depends On | Deliverable |
|--------|------|----------|------------|-------------|
| S1-S2 | Build Keyboard-First shell — Tally-style shortcuts, command palette, zero-mouse workflows for data entry | P0 | — | `apps/web/src/components/keyboard/` |
| S2-S3 | Create vCFO Real-Time Dashboards — cash flow, debtor days, burn rate, profitability with live AA data feeds | P0 | AA Gateway ready | `apps/web/src/app/dashboard/vcfo/` |
| S3-S4 | Build BRSR Core ESG Reporting module — 9 mandatory attributes, evidence upload, assurance trail visualization | P1 | Blockchain audit trail | `apps/web/src/app/compliance/brsr/` |
| S4-S5 | Implement multi-tenant RBAC UI — partner/staff/client views, granular permission management, audit log viewer | P1 | RBAC API ready | `apps/web/src/app/admin/` |

### Hiring Rationale
> Meera built the dashboard experience at India's largest accounting SaaS platform. She understands how CAs actually work — the muscle memory of Tally shortcuts, the need for speed over aesthetics. Her data visualization work with D3.js and real-time WebSocket dashboards is exactly what our vCFO suite demands.

---

## Engineer 6: Karthik Raghavan — QA & Compliance Engineer

**Seniority:** Senior Engineer (8+ YOE)
**Stream:** Platform & Infrastructure

### Sprint Assignments

| Sprint | Task | Priority | Depends On | Deliverable |
|--------|------|----------|------------|-------------|
| S1-S2 | Build automated compliance test suite — validate IT Act 2025 section mappings against CBDT-published examples | P0 | Tax Engine v1 | `tests/compliance/` |
| S2-S3 | Execute penetration testing on AA gateway and payment flows — OWASP Top 10, VAPT report for Sahamati audit | P0 | AA Gateway v1 | Security audit report + fixes |
| S3-S4 | Validate BRSR Core "Reasonable Assurance" evidence chain — traceability from source records to final ESG disclosures | P1 | BRSR module ready | `tests/compliance/brsr/` |
| S4-S5 | Validate OECD Pillar Two ETR calculations — side-by-side testing against GloBE model rules and Indian QDMTT provisions | P1 | GloBE module ready | `tests/compliance/pillar-two/` |

### Hiring Rationale
> Karthik has 8 years in fintech QA with specific experience in regulatory compliance testing for RBI-regulated entities. His CISA certification and prior VAPT work on payment gateways means our Sahamati security audit will pass on the first attempt.

---

## Cross-Team Dependencies Matrix

```
Tax Engine ──────► HITL Review Gates ──────► AI Engine
     │                                          │
     ▼                                          ▼
GST Reconciler ◄── GSTR-2B APIs ──► Predictive Engine
     │                                          │
     ▼                                          ▼
AA Gateway ────► vCFO Dashboards ──► Anomaly Detection
     │                │
     ▼                ▼
ULI Connector    BRSR Module ──────► Blockchain Trail
     │                                     │
     ▼                                     ▼
Consent Manager ◄──────────────── Security Layer
```

---

## Sprint Calendar (10-Week Execution)

| Week | Sprint | Milestone |
|------|--------|-----------|
| 1-2 | S1 | Foundation — Tax Engine + AA Gateway + OCR + Consent Manager + Keyboard Shell |
| 3-4 | S2 | Integration — GST APIs + Vishvasya + Predictive Engine + vCFO Dashboards |
| 5-6 | S3 | Assurance — BRSR Module + Anomaly Detection + Pen Testing + OCI Deployment |
| 7-8 | S4 | Scale — ULI + Agentic Workflows + Zero-Trust Gateway + RBAC |
| 9-10 | S5 | Hardening — Pillar Two Validation + Load Testing + Sahamati Certification |

---

## Product Owner Decisions & Adjustments

### Changes from Original Proposal:

1. **Added Task:** Regulatory change monitoring for Rajesh (S4-S5) — the IT Act 2025 will receive CBDT clarifications throughout 2026. We need auto-detection.

2. **Added Task:** Event-driven API mesh for Arjun (S4-S5) — without this, modules operate in silos. Real-time propagation is critical for the vCFO dashboards.

3. **Added Task:** Agentic Audit Readiness for Priya (S4-S5) — this is the flagship differentiator per the PRD. Moved it to Phase 2 to build on HITL gates first.

4. **Added Task:** Zero-Trust API gateway for Vikram (S4-S5) — the AA framework mandates it; Sahamati won't certify without it.

5. **Added Task:** Multi-tenant RBAC UI for Meera (S4-S5) — enterprise CA firms need this for partner/staff/client segregation.

6. **Resequenced:** Consent Manager moved to S1 (was implicit) — DPDP compliance must be foundational, not bolted on.

---

*Document maintained by Product Owner. Last updated: 2026-02-23.*
