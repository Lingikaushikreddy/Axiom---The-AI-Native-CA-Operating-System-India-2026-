"use client";

import React, { useState } from "react";
import {
  Check,
  X,
  Star,
  Zap,
  Shield,
  Users,
  ArrowRight,
  IndianRupee,
  Gift,
  Calculator,
  Receipt,
  Leaf,
  Briefcase,
  Database,
  FileStack,
  MessageSquare,
  Crown,
  Sparkles,
  Building2,
} from "lucide-react";
import clsx from "clsx";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface PricingTier {
  id: string;
  name: string;
  icon: React.ElementType;
  price: number;
  originalPrice?: number;
  period: string;
  tagline: string;
  highlight?: boolean;
  badge?: string;
  clientLimit: string;
  features: FeatureEntry[];
  cta: string;
  ctaVariant: "primary" | "secondary" | "outline";
}

interface FeatureEntry {
  label: string;
  included: boolean;
  note?: string;
}

interface AddOn {
  label: string;
  price: string;
  icon: React.ElementType;
  desc: string;
}

// ─── Pricing Data ───────────────────────────────────────────────────────────────

const TIERS: PricingTier[] = [
  {
    id: "free",
    name: "Free Forever",
    icon: Gift,
    price: 0,
    period: "forever",
    tagline: "Perfect for solo CAs starting their digital journey",
    clientLimit: "Up to 5 clients",
    cta: "Get Started Free",
    ctaVariant: "outline",
    features: [
      { label: "GST reconciliation (GSTR-2B)", included: true },
      { label: "Tax computation (New Regime)", included: true },
      { label: "3 ITR filings per season", included: true },
      { label: "Tally integration (basic sync)", included: true },
      { label: "Hindi & Telugu interface", included: true },
      { label: "Email notifications", included: true },
      { label: "AI tax computation", included: false },
      { label: "WhatsApp reminders", included: false },
      { label: "vCFO dashboard", included: false },
      { label: "BRSR / ESG reporting", included: false },
      { label: "Blockchain audit trail", included: false },
      { label: "Priority support", included: false },
    ],
  },
  {
    id: "starter",
    name: "Starter",
    icon: Zap,
    price: 499,
    originalPrice: 999,
    period: "/month",
    tagline: "For growing practices managing 25+ clients",
    clientLimit: "Up to 50 clients",
    cta: "Start 14-Day Trial",
    ctaVariant: "secondary",
    features: [
      { label: "GST reconciliation (GSTR-2B)", included: true },
      { label: "Tax computation (Both Regimes)", included: true },
      { label: "Unlimited ITR filings", included: true },
      { label: "Tally integration (full sync)", included: true },
      { label: "Hindi & Telugu interface", included: true },
      { label: "Email + SMS notifications", included: true },
      { label: "AI tax computation", included: true },
      { label: "WhatsApp reminders", included: true, note: "100/mo" },
      { label: "vCFO dashboard", included: false },
      { label: "BRSR / ESG reporting", included: false },
      { label: "Blockchain audit trail", included: false },
      { label: "Priority support", included: false },
    ],
  },
  {
    id: "professional",
    name: "Professional",
    icon: Crown,
    price: 999,
    originalPrice: 2999,
    period: "/month",
    tagline: "For established firms managing 100+ clients",
    highlight: true,
    badge: "Most Popular",
    clientLimit: "Up to 200 clients",
    cta: "Start 14-Day Trial",
    ctaVariant: "primary",
    features: [
      { label: "GST reconciliation (GSTR-2B)", included: true },
      { label: "Tax computation (Both Regimes)", included: true },
      { label: "Unlimited ITR filings", included: true },
      { label: "Tally integration (full + scheduled)", included: true },
      { label: "All 3 languages", included: true },
      { label: "WhatsApp + Email + SMS", included: true, note: "500/mo" },
      { label: "AI tax computation", included: true },
      { label: "WhatsApp reminders", included: true },
      { label: "vCFO dashboard", included: true },
      { label: "BRSR / ESG reporting", included: true },
      { label: "Blockchain audit trail", included: true },
      { label: "Email support", included: true },
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    icon: Building2,
    price: 2499,
    period: "/month",
    tagline: "For multi-partner firms with 200+ clients",
    clientLimit: "Unlimited clients",
    cta: "Contact Sales",
    ctaVariant: "outline",
    features: [
      { label: "Everything in Professional", included: true },
      { label: "Unlimited ITR filings", included: true },
      { label: "White-label branding", included: true },
      { label: "Tally + Zoho + Busy integration", included: true },
      { label: "Custom language support", included: true },
      { label: "Unlimited WhatsApp/SMS", included: true },
      { label: "AI with custom training", included: true },
      { label: "Dedicated account manager", included: true },
      { label: "Multi-branch management", included: true },
      { label: "Advanced analytics", included: true },
      { label: "On-premise deployment option", included: true },
      { label: "24/7 priority support", included: true },
    ],
  },
];

const ADD_ONS: AddOn[] = [
  {
    label: "Pay-Per-Filing",
    price: "Rs 49/ITR",
    icon: Calculator,
    desc: "File ITRs without a monthly plan. Only pay when you file.",
  },
  {
    label: "Seasonal Pass",
    price: "Rs 1,499/season",
    icon: FileStack,
    desc: "3-month pass (Jul-Sep) with unlimited filings. Perfect for ITR season.",
  },
  {
    label: "WhatsApp Pack",
    price: "Rs 199/500 msgs",
    icon: MessageSquare,
    desc: "Additional WhatsApp reminders beyond your plan's monthly limit.",
  },
  {
    label: "BRSR Report",
    price: "Rs 999/report",
    icon: Leaf,
    desc: "One-time BRSR Core ESG report for listed company clients.",
  },
];

// ─── Component ──────────────────────────────────────────────────────────────────

export default function PricingPage() {
  const [annual, setAnnual] = useState(false);

  return (
    <div className="max-w-7xl mx-auto space-y-10">
      {/* Header */}
      <div className="text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-axiom-primary-50 dark:bg-axiom-primary-950/40 text-axiom-primary-600 text-xs font-medium mb-4">
          <Sparkles className="w-3.5 h-3.5" />
          Launch pricing — introductory rates
        </div>
        <h1 className="text-3xl font-bold text-[var(--color-text)]">
          Simple pricing for every CA practice
        </h1>
        <p className="text-[var(--color-text-secondary)] mt-2 max-w-xl mx-auto">
          Start free. Scale as you grow. No hidden fees. Cancel anytime.
          <br />
          <span className="text-xs">Eligible for Digital MSME Scheme subsidy (up to Rs 1,00,000)</span>
        </p>

        {/* Annual toggle */}
        <div className="flex items-center justify-center gap-3 mt-6">
          <span className={clsx("text-sm", !annual ? "font-semibold text-[var(--color-text)]" : "text-[var(--color-text-secondary)]")}>
            Monthly
          </span>
          <button
            onClick={() => setAnnual(!annual)}
            className={clsx(
              "relative w-12 h-6 rounded-full transition-colors",
              annual ? "bg-axiom-primary-500" : "bg-gray-300 dark:bg-gray-600"
            )}
          >
            <div className={clsx(
              "absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow",
              annual ? "translate-x-6" : "translate-x-0.5"
            )} />
          </button>
          <span className={clsx("text-sm", annual ? "font-semibold text-[var(--color-text)]" : "text-[var(--color-text-secondary)]")}>
            Annual
            <span className="ml-1 text-xs text-green-600 font-medium">(Save 20%)</span>
          </span>
        </div>
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {TIERS.map((tier) => {
          const Icon = tier.icon;
          const displayPrice = annual && tier.price > 0
            ? Math.round(tier.price * 0.8)
            : tier.price;

          return (
            <div
              key={tier.id}
              className={clsx(
                "card p-5 flex flex-col relative",
                tier.highlight && "ring-2 ring-axiom-primary-500 shadow-lg"
              )}
            >
              {tier.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="px-3 py-1 bg-axiom-primary-500 text-white text-xs font-bold rounded-full">
                    {tier.badge}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2 mb-3">
                <div className={clsx(
                  "w-8 h-8 rounded-lg flex items-center justify-center",
                  tier.highlight
                    ? "bg-axiom-primary-100 dark:bg-axiom-primary-900"
                    : "bg-gray-100 dark:bg-gray-800"
                )}>
                  <Icon className={clsx("w-4 h-4", tier.highlight ? "text-axiom-primary-500" : "text-gray-500")} />
                </div>
                <h3 className="font-bold text-[var(--color-text)]">{tier.name}</h3>
              </div>

              <div className="mb-3">
                <div className="flex items-baseline gap-1">
                  {tier.price === 0 ? (
                    <span className="text-3xl font-bold text-[var(--color-text)]">Free</span>
                  ) : (
                    <>
                      <span className="text-xs text-[var(--color-text-secondary)]">Rs</span>
                      <span className="text-3xl font-bold text-[var(--color-text)]">
                        {displayPrice.toLocaleString("en-IN")}
                      </span>
                      <span className="text-sm text-[var(--color-text-secondary)]">{tier.period}</span>
                    </>
                  )}
                </div>
                {tier.originalPrice && tier.price > 0 && (
                  <p className="text-xs text-[var(--color-text-secondary)] line-through mt-0.5">
                    Rs {(annual ? Math.round(tier.originalPrice * 0.8) : tier.originalPrice).toLocaleString("en-IN")}{tier.period}
                  </p>
                )}
              </div>

              <p className="text-xs text-[var(--color-text-secondary)] mb-1">{tier.tagline}</p>
              <p className="text-xs font-semibold text-axiom-primary-600 mb-4">{tier.clientLimit}</p>

              <div className="flex-1 space-y-2 mb-5">
                {tier.features.map((f, i) => (
                  <div key={i} className="flex items-start gap-2">
                    {f.included ? (
                      <Check className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
                    ) : (
                      <X className="w-3.5 h-3.5 text-gray-300 dark:text-gray-600 mt-0.5 shrink-0" />
                    )}
                    <span className={clsx(
                      "text-xs",
                      f.included ? "text-[var(--color-text)]" : "text-[var(--color-text-secondary)]"
                    )}>
                      {f.label}
                      {f.note && <span className="text-[10px] text-axiom-primary-500 ml-1">({f.note})</span>}
                    </span>
                  </div>
                ))}
              </div>

              <button
                className={clsx(
                  "w-full py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2",
                  tier.ctaVariant === "primary" && "bg-axiom-primary-500 text-white hover:bg-axiom-primary-600",
                  tier.ctaVariant === "secondary" && "bg-axiom-primary-50 text-axiom-primary-700 hover:bg-axiom-primary-100 dark:bg-axiom-primary-950/40 dark:hover:bg-axiom-primary-950/60",
                  tier.ctaVariant === "outline" && "border border-[var(--color-border)] text-[var(--color-text)] hover:bg-[var(--color-bg-secondary)]"
                )}
              >
                {tier.cta}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Add-Ons */}
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)] text-center mb-5">
          Flexible Add-Ons
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {ADD_ONS.map((addon) => {
            const Icon = addon.icon;
            return (
              <div key={addon.label} className="card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Icon className="w-4 h-4 text-axiom-accent-500" />
                  <h3 className="text-sm font-semibold text-[var(--color-text)]">{addon.label}</h3>
                </div>
                <p className="text-lg font-bold text-axiom-primary-600 mb-1">{addon.price}</p>
                <p className="text-xs text-[var(--color-text-secondary)]">{addon.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Government Subsidy */}
      <div className="card p-6 bg-gradient-to-r from-green-50 to-blue-50 dark:from-green-950/20 dark:to-blue-950/20 border-green-200 dark:border-green-800">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-green-100 dark:bg-green-900 flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6 text-green-600" />
          </div>
          <div>
            <h3 className="font-bold text-[var(--color-text)] mb-1">
              Digital MSME Scheme — Up to Rs 1,00,000 Subsidy
            </h3>
            <p className="text-sm text-[var(--color-text-secondary)] mb-2">
              CA firms registered as MSMEs can claim up to Rs 1,00,000 subsidy under the Government of India&apos;s
              Digital MSME Scheme for adopting cloud-based software. Axiom is a pre-approved vendor.
            </p>
            <div className="flex flex-wrap gap-2">
              <span className="px-2 py-0.5 bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300 rounded text-xs font-medium">
                MSME Udyam Registration
              </span>
              <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 rounded text-xs font-medium">
                50% cost reimbursement
              </span>
              <span className="px-2 py-0.5 bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300 rounded text-xs font-medium">
                3-year coverage
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Trust Signals */}
      <div className="text-center space-y-3 pb-8">
        <div className="flex items-center justify-center gap-6 text-xs text-[var(--color-text-secondary)]">
          <span className="flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-green-500" />
            ISO 27001 Certified
          </span>
          <span className="flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-blue-500" />
            AWS Mumbai (ap-south-1)
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-purple-500" />
            ICAI CMP Partner
          </span>
        </div>
        <p className="text-xs text-[var(--color-text-secondary)]">
          All prices exclusive of GST (18%). Annual plans billed yearly.
        </p>
      </div>
    </div>
  );
}
