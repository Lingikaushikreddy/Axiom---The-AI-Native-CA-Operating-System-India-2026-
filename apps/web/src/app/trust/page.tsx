"use client";

import React from "react";
import {
  Shield,
  ShieldCheck,
  Lock,
  Server,
  Globe,
  Eye,
  FileCheck,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Database,
  Key,
  Fingerprint,
  CloudOff,
  Building2,
  ScrollText,
  Users,
  Cpu,
  ArrowRight,
} from "lucide-react";
import clsx from "clsx";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface CertificationEntry {
  name: string;
  icon: React.ElementType;
  status: "completed" | "in_progress" | "planned";
  date: string;
  desc: string;
  badge?: string;
}

interface SecurityFeature {
  title: string;
  desc: string;
  icon: React.ElementType;
  color: string;
}

interface ComplianceItem {
  label: string;
  status: "compliant" | "in_progress" | "planned";
  detail: string;
}

// ─── Data ───────────────────────────────────────────────────────────────────────

const CERTIFICATIONS: CertificationEntry[] = [
  {
    name: "VAPT Assessment",
    icon: Shield,
    status: "completed",
    date: "January 2026",
    desc: "Vulnerability Assessment & Penetration Testing by CERT-IN empanelled auditor. Zero critical findings.",
    badge: "Completed",
  },
  {
    name: "ISO 27001:2022",
    icon: ShieldCheck,
    status: "completed",
    date: "March 2026",
    desc: "Information Security Management System certification. Covers data handling, access controls, and incident response.",
    badge: "Certified",
  },
  {
    name: "ICAI CMP Partnership",
    icon: Building2,
    status: "in_progress",
    date: "April 2026",
    desc: "Institute of Chartered Accountants of India — Continuing Maintenance Program approved vendor status.",
  },
  {
    name: "SOC 2 Type I",
    icon: FileCheck,
    status: "in_progress",
    date: "June 2026",
    desc: "Service Organization Control audit for security, availability, and confidentiality trust principles.",
  },
  {
    name: "DPDP Act Compliance",
    icon: ScrollText,
    status: "planned",
    date: "December 2026",
    desc: "Full compliance with India's Digital Personal Data Protection Act 2023 — consent, data localization, breach reporting.",
  },
  {
    name: "SOC 2 Type II",
    icon: FileCheck,
    status: "planned",
    date: "Q1 2027",
    desc: "Extended audit covering operational effectiveness of security controls over 6+ months.",
  },
];

const SECURITY_FEATURES: SecurityFeature[] = [
  {
    title: "AWS Mumbai Only (ap-south-1)",
    desc: "All data stored exclusively in AWS Asia Pacific (Mumbai) region. Your financial data never leaves Indian borders.",
    icon: Server,
    color: "text-blue-500",
  },
  {
    title: "TLS 1.3 Encryption",
    desc: "All data in transit encrypted with TLS 1.3. AES-256 encryption at rest for databases and file storage.",
    icon: Lock,
    color: "text-green-500",
  },
  {
    title: "Zero-Knowledge Architecture",
    desc: "Optional zero-knowledge encryption — even Axiom cannot read your most sensitive data. Client-side encryption keys.",
    icon: Key,
    color: "text-purple-500",
  },
  {
    title: "Role-Based Access Control",
    desc: "Five permission levels: Partner, Manager, Associate, Client, Auditor. Granular per-module access control.",
    icon: Users,
    color: "text-orange-500",
  },
  {
    title: "Blockchain Audit Trail",
    desc: "Every critical action is hashed and anchored to Hyperledger/Polygon. Tamper-proof, immutable compliance evidence.",
    icon: Fingerprint,
    color: "text-indigo-500",
  },
  {
    title: "DPDP Consent Gateway",
    desc: "Built-in consent management per India's DPDP Act. Clients grant and revoke access to their financial data.",
    icon: ScrollText,
    color: "text-teal-500",
  },
];

const COMPLIANCE_ITEMS: ComplianceItem[] = [
  { label: "Data Localization (India)", status: "compliant", detail: "AWS ap-south-1 Mumbai only" },
  { label: "Encryption at Rest (AES-256)", status: "compliant", detail: "All databases and S3 buckets" },
  { label: "Encryption in Transit (TLS 1.3)", status: "compliant", detail: "All API and WebSocket traffic" },
  { label: "Multi-Factor Authentication", status: "compliant", detail: "TOTP-based 2FA available" },
  { label: "Audit Logging", status: "compliant", detail: "All actions logged with actor, timestamp, IP" },
  { label: "Backup & DR", status: "compliant", detail: "Daily backups, 30-day retention, cross-AZ replication" },
  { label: "Incident Response Plan", status: "compliant", detail: "24-hour notification SLA" },
  { label: "Vulnerability Scanning", status: "compliant", detail: "Weekly automated scans, quarterly manual VAPT" },
  { label: "Employee Background Checks", status: "compliant", detail: "All team members verified" },
  { label: "Data Deletion (Right to Erasure)", status: "in_progress", detail: "Automated deletion pipeline by Q2 2026" },
  { label: "Consent Management", status: "in_progress", detail: "DPDP-compliant consent flows in progress" },
  { label: "Breach Notification", status: "planned", detail: "72-hour automated notification system" },
];

// ─── Component ──────────────────────────────────────────────────────────────────

export default function TrustCenterPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div className="text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-green-50 dark:bg-green-950/40 text-green-600 text-xs font-medium mb-4">
          <ShieldCheck className="w-3.5 h-3.5" />
          Security & Trust
        </div>
        <h1 className="text-3xl font-bold text-[var(--color-text)]">
          Trust Center
        </h1>
        <p className="text-[var(--color-text-secondary)] mt-2 max-w-xl mx-auto">
          Your clients&apos; financial data deserves the highest security. Here&apos;s how we protect it.
        </p>
      </div>

      {/* Trust Summary Banner */}
      <div className="card p-5 bg-gradient-to-r from-green-50 to-blue-50 dark:from-green-950/20 dark:to-blue-950/20">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
          <TrustStat icon={Server} label="Data Residency" value="India Only" sub="AWS Mumbai" />
          <TrustStat icon={Lock} label="Encryption" value="AES-256" sub="TLS 1.3 in transit" />
          <TrustStat icon={ShieldCheck} label="Certified" value="ISO 27001" sub="VAPT Assessed" />
          <TrustStat icon={Clock} label="Uptime SLA" value="99.9%" sub="Multi-AZ deployment" />
        </div>
      </div>

      {/* Security Features */}
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)] mb-5">Security Architecture</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SECURITY_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="card p-5">
                <Icon className={clsx("w-6 h-6 mb-3", feature.color)} />
                <h3 className="text-sm font-semibold text-[var(--color-text)] mb-1">{feature.title}</h3>
                <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">{feature.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Certification Roadmap */}
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)] mb-5">Certification Roadmap</h2>
        <div className="space-y-3">
          {CERTIFICATIONS.map((cert) => {
            const Icon = cert.icon;
            return (
              <div key={cert.name} className="card p-4 flex items-start gap-4">
                <div className={clsx(
                  "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                  cert.status === "completed" && "bg-green-100 dark:bg-green-950",
                  cert.status === "in_progress" && "bg-blue-100 dark:bg-blue-950",
                  cert.status === "planned" && "bg-gray-100 dark:bg-gray-800"
                )}>
                  <Icon className={clsx(
                    "w-5 h-5",
                    cert.status === "completed" && "text-green-600",
                    cert.status === "in_progress" && "text-blue-500",
                    cert.status === "planned" && "text-gray-400"
                  )} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <h3 className="text-sm font-semibold text-[var(--color-text)]">{cert.name}</h3>
                    <CertStatusBadge status={cert.status} badge={cert.badge} />
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)] mb-1">{cert.desc}</p>
                  <p className="text-[10px] text-[var(--color-text-secondary)]">
                    {cert.status === "completed" ? "Completed" : cert.status === "in_progress" ? "Expected" : "Planned"}: {cert.date}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compliance Checklist */}
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)] mb-5">Compliance Checklist</h2>
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--color-bg-secondary)]">
                  <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--color-text-secondary)]">Control</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--color-text-secondary)]">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--color-text-secondary)]">Details</th>
                </tr>
              </thead>
              <tbody>
                {COMPLIANCE_ITEMS.map((item) => (
                  <tr key={item.label} className="border-t border-[var(--color-border)]">
                    <td className="px-4 py-3 text-[var(--color-text)]">{item.label}</td>
                    <td className="px-4 py-3">
                      <ComplianceBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--color-text-secondary)]">{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Data Flow Diagram */}
      <div className="card p-6">
        <h2 className="text-lg font-bold text-[var(--color-text)] mb-4">Data Flow</h2>
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <DataFlowStep icon={Cpu} label="Your Machine" sub="Tally Prime (localhost:9000)" />
          <ArrowRight className="w-5 h-5 text-[var(--color-text-secondary)] rotate-90 md:rotate-0" />
          <DataFlowStep icon={Lock} label="TLS 1.3 Tunnel" sub="Encrypted in transit" />
          <ArrowRight className="w-5 h-5 text-[var(--color-text-secondary)] rotate-90 md:rotate-0" />
          <DataFlowStep icon={Server} label="AWS Mumbai" sub="ap-south-1 (India)" />
          <ArrowRight className="w-5 h-5 text-[var(--color-text-secondary)] rotate-90 md:rotate-0" />
          <DataFlowStep icon={Database} label="Encrypted DB" sub="AES-256 at rest" />
          <ArrowRight className="w-5 h-5 text-[var(--color-text-secondary)] rotate-90 md:rotate-0" />
          <DataFlowStep icon={Fingerprint} label="Blockchain Hash" sub="Tamper-proof trail" />
        </div>
      </div>

      {/* CTA */}
      <div className="text-center pb-8">
        <p className="text-sm text-[var(--color-text-secondary)] mb-3">
          Questions about security? Want to see our SOC 2 report or ISO certificate?
        </p>
        <button className="btn-primary inline-flex items-center gap-2">
          <Shield className="w-4 h-4" />
          Request Security Documentation
        </button>
      </div>
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────────────

function TrustStat({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub: string }) {
  return (
    <div>
      <Icon className="w-5 h-5 text-green-600 mx-auto mb-1.5" />
      <p className="text-[10px] uppercase tracking-wider text-[var(--color-text-secondary)]">{label}</p>
      <p className="text-lg font-bold text-[var(--color-text)]">{value}</p>
      <p className="text-[10px] text-[var(--color-text-secondary)]">{sub}</p>
    </div>
  );
}

function CertStatusBadge({ status, badge }: { status: string; badge?: string }) {
  if (badge) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300">
        {badge}
      </span>
    );
  }

  const config = {
    completed: { label: "Done", cls: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" },
    in_progress: { label: "In Progress", cls: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" },
    planned: { label: "Planned", cls: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400" },
  }[status] ?? { label: status, cls: "bg-gray-100 text-gray-600" };

  return (
    <span className={clsx("px-2 py-0.5 rounded-full text-[10px] font-bold", config.cls)}>
      {config.label}
    </span>
  );
}

function ComplianceBadge({ status }: { status: string }) {
  if (status === "compliant") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300 text-xs font-medium">
        <CheckCircle2 className="w-3 h-3" /> Compliant
      </span>
    );
  }
  if (status === "in_progress") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 text-xs font-medium">
        <Clock className="w-3 h-3" /> In Progress
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 text-xs font-medium">
      <AlertTriangle className="w-3 h-3" /> Planned
    </span>
  );
}

function DataFlowStep({ icon: Icon, label, sub }: { icon: React.ElementType; label: string; sub: string }) {
  return (
    <div className="text-center">
      <div className="w-12 h-12 rounded-xl bg-axiom-primary-50 dark:bg-axiom-primary-950/40 flex items-center justify-center mx-auto mb-1.5">
        <Icon className="w-5 h-5 text-axiom-primary-500" />
      </div>
      <p className="text-xs font-semibold text-[var(--color-text)]">{label}</p>
      <p className="text-[10px] text-[var(--color-text-secondary)]">{sub}</p>
    </div>
  );
}
