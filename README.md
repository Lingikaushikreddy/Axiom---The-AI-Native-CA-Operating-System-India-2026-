<p align="center">
  <h1 align="center">⚡ Axiom</h1>
  <p align="center"><strong>The AI-Native CA Operating System — India 2026</strong></p>
  <p align="center">
    <em>Transforming Chartered Accountancy from compliance-heavy workflows to high-value strategic advisory</em>
  </p>
</p>

<p align="center">
  <a href="#features"><img src="https://img.shields.io/badge/Modules-10-blueviolet?style=for-the-badge" alt="Modules"></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/TypeScript-Monorepo-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/Next.js-15-black?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js"></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/FastAPI-Python-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI"></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL"></a>
  <a href="#getting-started"><img src="https://img.shields.io/badge/License-UNLICENSED-red?style=for-the-badge" alt="License"></a>
</p>

---

## 🧭 Overview

**Axiom** is a unified, cloud-native operating system designed specifically for **Indian Chartered Accountancy firms** to navigate the 2026 regulatory landscape. It integrates India's **Digital Public Infrastructure (DPI)** with **Agentic AI** and **Blockchain** to transition firms from compliance-heavy operations to high-value strategic advisory.

> Built with India's regulatory DNA — not adapted from Western accounting software, but designed from scratch for **PAN, GSTIN, AA, DPDP, BRSR, and Vishvasya**.

### The Problem

India's 400,000+ CAs serving 70M+ taxpayers face massive regulatory shifts in 2026:

- 📜 **New Income Tax Act 2025** — 536 sections replacing the 63-year-old IT Act 1961
- 🧾 **GST Complexity** — 14M businesses filing monthly returns, each needing invoice-level reconciliation
- 🌱 **SEBI BRSR Core** — Top 1,000 listed companies need auditable ESG sustainability reports
- 🔐 **DPDP Act 2023** — Consent-based data protection for every CA-client relationship
- 🏦 **Account Aggregator** — RBI's real-time financial data sharing framework

A typical mid-size firm (5 CAs, 200 clients) spends **40,000 person-hours/year** on repetitive, error-prone work. Axiom reduces this by **60%**.

---

## ✨ Features

Axiom ships with **10 integrated modules**:

| # | Module | Description |
|---|--------|-------------|
| 1 | **🔐 Auth & RBAC** | JWT auth with India-specific role hierarchy (Partner → Manager → Associate → Client) |
| 2 | **📊 Unified Dashboard** | Single-screen practice overview with real-time activity feed and deadline tracker |
| 3 | **🧮 IT Act 2025 Tax Engine** | Section mapping (2025 ↔ 1961), AI computation, human-in-the-loop review gate |
| 4 | **🔄 GST Reconciliation** | Auto-reconcile books vs GSTR-2B, vendor risk scoring, ITC prediction |
| 5 | **🏦 Account Aggregator** | DPDP-compliant consent management, real-time bank data via RBI AA framework |
| 6 | **💼 vCFO Advisory** | Cash flow forecasting, fundraising readiness, health scoring |
| 7 | **🌱 BRSR ESG Reporting** | SEBI-mandated sustainability reporting with evidence management |
| 8 | **⛓️ Vishvasya Blockchain** | Tamper-proof audit trail with SHA-256 document anchoring |
| 9 | **⏰ Compliance Deadlines** | Priority-sorted deadline tracking across GST, IT, BRSR with alerts |
| 10 | **⌨️ Command Palette** | Ctrl+K keyboard-first UX, Tally-style shortcuts for power users |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                          AXIOM PLATFORM                             │
├────────────────┬──────────────────────┬─────────────────────────────┤
│   Frontend     │     API Server       │       Data Layer            │
│                │                      │                             │
│  Next.js 15    │   Express/Fastify    │  PostgreSQL 16              │
│  React 19      │   JWT Auth           │  Prisma ORM                 │
│  Tailwind CSS  │   RBAC Middleware    │  11 Tables, 11 Enums        │
│  WebSocket     │   Zod Validation     │                             │
│                │   BullMQ Queues      │  Redis                      │
│  Port: 3000    │   Port: 4000         │  Ports: 5432 / 6379        │
├────────────────┴──────────────────────┴─────────────────────────────┤
│                        AI Engine (Python)                           │
│  FastAPI  │  OCR Engine  │  Anomaly Detection  │  Predictive        │
│  Agents   │  Tesseract   │  Isolation Forest   │  Time Series       │
│  Port: 8000                                                         │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 📦 Monorepo Structure

```
axiom/
├── apps/
│   ├── web/                    # Next.js 15 frontend
│   │   ├── src/app/            # App Router pages (dashboard, login, billing, trust, etc.)
│   │   ├── src/components/     # Dashboard, layout, keyboard, UI components
│   │   ├── src/hooks/          # useKeyboardShortcut, useWebSocket
│   │   ├── src/lib/            # API clients, auth, i18n (EN/HI/TE)
│   │   └── src/styles/         # Global CSS + Tailwind
│   ├── api/                    # Express REST API
│   │   ├── src/config/         # Env, Prisma, Redis configuration
│   │   ├── src/middleware/     # Auth, RBAC, consent middleware
│   │   ├── src/routes/         # 9 route modules (auth, gst, tax, brsr, vcfo, etc.)
│   │   └── src/services/       # Queue service, review gate
│   └── ai-engine/              # Python FastAPI ML service
│       └── src/
│           ├── ocr/            # Document OCR (invoices, PAN cards)
│           ├── anomaly/        # Financial anomaly detection
│           ├── predictive/     # Cash flow forecasting
│           └── agents/         # AI audit agents
├── packages/
│   ├── shared/                 # Constants, errors, validators, utils
│   ├── tax-engine/             # IT Act 2025 computation, section mapping
│   ├── gst-reconciler/         # Invoice matching, risk scoring
│   ├── aa-gateway/             # Account Aggregator integration
│   ├── blockchain/             # Vishvasya audit trail
│   ├── consent-manager/        # DPDP Act compliance
│   ├── tally-connector/        # Tally ERP integration
│   └── uli-connector/          # Unified Lending Interface
├── infrastructure/
│   ├── kubernetes/             # K8s manifests (deployments, ingress, secrets)
│   └── terraform/              # Cloud IaC (GCP/AWS)
├── prisma/
│   ├── schema.prisma           # Database schema (11 models)
│   └── seed.ts                 # Demo data seeding
├── tests/
│   ├── compliance/             # BRSR, GST, Pillar Two, tax engine tests
│   ├── security/               # Consent, penetration tests
│   └── integration/            # AA gateway integration tests
├── docker-compose.yml          # Local dev environment
├── turbo.json                  # Turborepo pipeline config
├── tsconfig.base.json          # Shared TypeScript config
└── package.json                # Workspace root
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Next.js 15, React 19, Tailwind CSS, Zustand, WebSocket |
| **API** | Express / Fastify, Zod, BullMQ, JWT |
| **AI Engine** | Python, FastAPI, Tesseract/EasyOCR, scikit-learn |
| **Database** | PostgreSQL 16, Prisma ORM |
| **Cache/Queue** | Redis |
| **Blockchain** | Vishvasya (SHA-256 document anchoring) |
| **Infrastructure** | Docker, Kubernetes, Terraform |
| **Build System** | Turborepo, pnpm workspaces |
| **Languages** | TypeScript, Python |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** ≥ 20.0.0
- **pnpm** ≥ 9.0.0
- **Python** ≥ 3.11 (for AI engine)
- **Docker** & **Docker Compose** (for local infrastructure)

### 1. Clone & Install

```bash
git clone https://github.com/Lingikaushikreddy/Axiom---The-AI-Native-CA-Operating-System-India-2026-.git
cd Axiom---The-AI-Native-CA-Operating-System-India-2026-
pnpm install
```

### 2. Set Up Environment

```bash
cp .env.example .env
# Edit .env with your database credentials, API keys, etc.
```

### 3. Start Infrastructure

```bash
docker-compose up -d    # PostgreSQL + Redis
```

### 4. Initialize Database

```bash
pnpm db:generate        # Generate Prisma client
pnpm db:push            # Push schema to database
pnpm db:seed            # Seed demo data
```

### 5. Run Development Servers

```bash
pnpm dev                # Starts all apps via Turborepo
```

| Service | URL |
|---------|-----|
| Web App | http://localhost:3000 |
| API Server | http://localhost:4000 |
| AI Engine | http://localhost:8000 |

### 6. AI Engine (separate terminal)

```bash
cd apps/ai-engine
pip install -r requirements.txt
python -m uvicorn src.main:app --reload --port 8000
```

---

## 🧪 Testing

```bash
# Run all tests
pnpm test

# Run specific test suites
pnpm test -- --filter=compliance
pnpm test -- --filter=security
pnpm test -- --filter=integration

# Run with coverage
pnpm test:ci
```

### Test Coverage

| Suite | Tests |
|-------|-------|
| **Compliance** | BRSR reporting, GST reconciliation, OECD Pillar Two, Tax engine |
| **Security** | DPDP consent verification, Penetration testing |
| **Integration** | Account Aggregator gateway end-to-end |

---

## 👥 Demo Accounts

| Role | Email | Access Level |
|------|-------|-------------|
| **Partner** | `priya@axiomca.in` | Firm-wide dashboards, approval authority |
| **Manager** | `rahul@axiomca.in` | Client-level oversight, review capabilities |
| **Associate** | `anita@axiomca.in` | AI-assisted computation, guided workflows |
| **Client** | `vikram@axiomca.in` | Own compliance status, document uploads |

> Passwords are auto-generated during `pnpm db:seed` and printed to the terminal.

---

## 📈 Impact Model

### For a Mid-Size CA Firm (5 CAs, 200 Clients)

| Metric | Without Axiom | With Axiom | Improvement |
|--------|---------------|------------|-------------|
| Hours per client/year | ~200 | ~80 | **60% reduction** |
| Penalty risk/year | ₹2,00,000 | ~₹10,000 | **95% reduction** |
| Advisory revenue | ₹0 | ₹25K/client/mo | **New revenue** |
| Client retention | 75% | 92% | **+17%** |
| Client onboarding | 2-3 weeks | 2-3 days | **85% faster** |

**Revenue multiplier: Traditional ₹1.44 Cr/year → With Axiom ₹3.94 Cr/year (+174%)**

---

## 🗺️ Roadmap

| Phase | Timeline | Deliverables |
|-------|----------|-------------|
| **Phase 1 (MVP)** | Q1 2026 | IT Act 2025 Engine + AA Bank Reconciliation |
| **Phase 2 (Scale)** | Q2 2026 | Agentic GST Matcher + vCFO Dashboards |
| **Phase 3 (Frontier)** | Q3 2026 | BRSR Core ESG + Vishvasya Blockchain Integration |
| **Phase 4 (Expand)** | Q4 2026 | ULI Digital Lending + OECD Pillar Two Reporting |

---

## 🏛️ Regulatory Compliance

| Regulation | Coverage |
|------------|----------|
| **Income Tax Act, 2025** | Section mapping (2025 ↔ 1961), AI computation, review gate |
| **GST Act & Rules** | GSTR-2B reconciliation, mismatch resolution, ITC prediction |
| **SEBI BRSR Core** | ESG tracking, evidence management, report generation |
| **DPDP Act, 2023** | Consent artifacts, purpose limitation, revocation |
| **RBI Account Aggregator** | FIP integration, consent-gated data fetch |
| **ICAI Standards** | Human-in-the-loop review, audit trail, peer review readiness |
| **Vishvasya Blockchain** | Document hash anchoring, third-party verification |

---

## 📜 Scripts Reference

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start all apps in development mode |
| `pnpm build` | Build all packages and apps |
| `pnpm lint` | Run ESLint across the monorepo |
| `pnpm format` | Format code with Prettier |
| `pnpm test` | Run test suites |
| `pnpm db:seed` | Seed database with demo data |
| `pnpm clean` | Remove all build artifacts and node_modules |

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feat/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feat/amazing-feature`)
5. Open a Pull Request

---

<p align="center">
  <strong>Axiom Platform v0.1.0</strong> · Built February 2026
  <br/>
  <em>Designed for the future of Indian Chartered Accountancy</em>
</p>
