// src/pages/auth/Dashboard/Billing.jsx - Subscription overview.
// The backend exposes no Stripe endpoints yet, so plans are read-only and
// changes are handled manually by Meridian Studios.
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { apiUrl, getToken } from "../../../lib/api";
import { ArrowLeft, Check, CreditCard, Info, Shield } from "lucide-react";

const PLAN_STYLES = {
  slate: {
    card: "border-white/10 hover:border-white/15",
  },
  indigo: {
    card: "border-white/10 hover:border-indigo-400/40",
  },
  purple: {
    card: "border-purple-500/50 shadow-[0_0_30px_rgba(168,85,247,0.2)]",
  },
};

const READ_ONLY_NOTICE =
  "Billing checkout is not connected yet. Contact Meridian Studios to change your plan.";

export default function Billing() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = getToken();
    if (!token) {
      navigate("/login");
      return;
    }

    // Fetch user profile
    fetch(apiUrl("/auth/me"), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (res.status === 401 || res.status === 403) return null;
        if (!res.ok) throw new Error("Unable to load profile");
        return res.json();
      })
      .then((data) => {
        if (data === null) {
          navigate("/login");
          return;
        }
        if (data._id) {
          setUser(data);
        } else {
          navigate("/login");
        }
      })
      .catch(() =>
        setError(
          "We could not load your billing details. Please refresh the page.",
        ),
      )
      .finally(() => setLoading(false));
  }, [navigate]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#020617]">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
          <p className="text-sm uppercase tracking-widest text-slate-400">
            Loading Billing...
          </p>
        </div>
      </div>
    );
  }

  const plans = [
    {
      id: "free",
      name: "Free",
      price: "$0",
      period: "/month",
      features: [
        "Basic dashboard access",
        "Community chat rooms",
        "Email support",
        "1 project limit",
      ],
      cta: "Current Plan",
      disabled: user?.subscription?.plan === "free",
      color: "slate",
      popular: false,
    },
    {
      id: "basic",
      name: "Basic",
      price: "$9",
      period: "/month",
      features: [
        "Everything in Free",
        "Priority email support",
        "Advanced analytics dashboard",
        "Custom branding options",
        "5 projects",
      ],
      cta: "Upgrade to Basic",
      disabled: user?.subscription?.plan === "basic",
      color: "indigo",
      popular: false,
    },
    {
      id: "pro",
      name: "Pro",
      price: "$29",
      period: "/month",
      features: [
        "Everything in Basic",
        "Real-time Discord-style chat",
        "Full API access",
        "Team collaboration tools",
        "Advanced security features",
        "Unlimited projects",
      ],
      cta: "Upgrade to Pro",
      disabled: user?.subscription?.plan === "pro",
      color: "purple",
      popular: true,
    },
  ];

  return (
    <div className="min-h-screen bg-[#020617] font-sans text-white">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-white/5 bg-[#020617]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              aria-label="Back to dashboard"
              className="flex h-9 w-9 flex-none items-center justify-center rounded-full border border-white/10 text-stone-400 transition-colors hover:border-white/20 hover:text-white"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-black uppercase tracking-tight sm:text-base">
                Billing &amp; Subscription
              </h1>
              <p className="hidden text-[10px] font-black uppercase tracking-[0.24em] text-stone-600 sm:block">
                Plan and billing details
              </p>
            </div>
          </div>

          {user?.subscription?.status === "active" && (
            <span className="flex-none rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-300">
              {user.subscription.plan?.toUpperCase()} Plan
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {error && (
          <p
            role="alert"
            className="mb-8 flex items-center justify-center gap-2 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-center text-xs font-bold text-red-300"
          >
            <Info size={16} className="flex-none" /> {error}
          </p>
        )}

        {/* Current Subscription Status */}
        {user?.subscription?.status && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 rounded-3xl border border-white/10 bg-slate-900/40 p-6 backdrop-blur-xl sm:mb-12 sm:p-8"
          >
            <h2 className="mb-6 text-xl font-black uppercase tracking-tighter sm:text-2xl">
              Current Subscription
            </h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="min-w-0">
                <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">
                  Plan
                </p>
                <p className="truncate text-lg font-bold capitalize">
                  {user.subscription.plan || "Free"}
                </p>
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">
                  Status
                </p>
                <p
                  className={`truncate text-lg font-bold capitalize ${
                    user.subscription.status === "active"
                      ? "text-emerald-400"
                      : "text-amber-400"
                  }`}
                >
                  {user.subscription.status}
                </p>
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">
                  Renews
                </p>
                <p className="truncate text-lg font-bold">
                  {user.subscription.currentPeriodEnd
                    ? new Date(
                        user.subscription.currentPeriodEnd,
                      ).toLocaleDateString()
                    : "N/A"}
                </p>
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">
                  Customer ID
                </p>
                <p className="max-w-full truncate font-mono text-sm text-slate-400">
                  {user.subscription.stripeCustomerId?.slice(-8) ||
                    "Not connected"}
                </p>
              </div>
            </div>
            {user.subscription.stripeCustomerId && (
              <button
                type="button"
                disabled
                title={READ_ONLY_NOTICE}
                className="mt-6 flex cursor-not-allowed items-center gap-2 rounded-full border border-white/10 bg-white/5 px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500"
              >
                <CreditCard size={14} /> Manage Subscription
              </button>
            )}
          </motion.div>
        )}

        {/* Read-only notice */}
        <div
          role="note"
          className="mb-10 flex items-start gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-4 text-sm leading-relaxed text-amber-200"
        >
          <Info size={18} className="mt-0.5 flex-none" />
          <p className="min-w-0 break-words">{READ_ONLY_NOTICE}</p>
        </div>

        {/* Pricing Plans */}
        <h2 className="mb-2 text-center text-2xl font-black uppercase tracking-tighter sm:text-3xl">
          Choose Your Plan
        </h2>
        <p className="mx-auto mb-10 max-w-2xl text-center text-sm text-stone-400 sm:mb-12">
          Plans are shown for reference. Meridian Studios applies plan changes
          manually on request.
        </p>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan, i) => {
            const style = PLAN_STYLES[plan.color] ?? PLAN_STYLES.slate;

            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 }}
                className={`relative flex min-w-0 flex-col rounded-3xl border bg-slate-900/40 p-6 backdrop-blur-xl transition-all sm:p-8 ${style.card}`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-purple-600 px-3 py-1 text-[9px] font-black uppercase tracking-wider text-white shadow-lg">
                    Most Popular
                  </span>
                )}

                <h3 className="mb-2 text-xl font-bold uppercase tracking-tight">
                  {plan.name}
                </h3>
                <div className="mb-6">
                  <span className="text-4xl font-black">{plan.price}</span>
                  <span className="text-slate-400">{plan.period}</span>
                </div>

                <ul className="mb-8 space-y-3">
                  {plan.features.map((feature, j) => (
                    <li key={j} className="flex items-start gap-2 text-sm">
                      <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-400" />
                      <span className="min-w-0 break-words text-slate-300">
                        {feature}
                      </span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  disabled
                  title={READ_ONLY_NOTICE}
                  className="mt-auto flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-full bg-slate-700/50 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400"
                >
                  {plan.disabled ? "Current Plan" : plan.cta}
                </button>
              </motion.div>
            );
          })}
        </div>

        {/* Account notice */}
        <div className="mt-16 border-t border-white/5 pt-8 text-center text-sm text-slate-500">
          <div className="mb-3 flex items-center justify-center gap-2">
            <Shield className="h-4 w-4 text-cyan-400" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-cyan-400">
              Billed by Meridian Studios
            </span>
          </div>
          <p className="mx-auto max-w-md">
            Plan changes, invoices, and payment questions are handled directly
            by the Meridian Studios team. No card details are stored on this
            site.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[10px] uppercase tracking-wider text-slate-600">
            <span>Contact antonio@meridianstudios.org</span>
            <span aria-hidden="true">•</span>
            <span>Account secured with JWT</span>
          </div>
        </div>
      </main>
    </div>
  );
}
