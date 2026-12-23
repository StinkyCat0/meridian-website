// src/pages/auth/Dashboard/index.jsx - Customer dashboard.
// Session state still comes from localStorage (set during login); staff with
// CRM access can hand off into the operations workspace.
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  CreditCard,
  ExternalLink,
  LogOut,
  Mail,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { CRM_URL, requestCrmHandoff } from "../../../lib/api";

const ACCENTS = {
  indigo: {
    icon: "bg-indigo-500/15 text-indigo-300",
    hover: "hover:border-indigo-400/40",
  },
  emerald: {
    icon: "bg-emerald-500/15 text-emerald-300",
    hover: "hover:border-emerald-400/40",
  },
  purple: {
    icon: "bg-purple-500/15 text-purple-300",
    hover: "hover:border-purple-400/40",
  },
  slate: {
    icon: "bg-slate-500/15 text-slate-300",
    hover: "hover:border-white/15",
  },
};

function ActionCard({
  icon: Icon,
  title,
  description,
  accent = "slate",
  onClick,
  busy = false,
  badge,
  highlight = false,
}) {
  const tone = ACCENTS[accent] ?? ACCENTS.slate;

  const body = (
    <>
      <div
        className={`mb-4 flex h-12 w-12 flex-none items-center justify-center rounded-2xl ${tone.icon}`}
      >
        <Icon size={22} />
      </div>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <h3 className="text-sm font-black uppercase tracking-[0.14em] text-white">
          {title}
        </h3>
        {badge}
      </div>
      <p className="mt-2 break-words text-sm leading-relaxed text-stone-400">
        {description}
      </p>
    </>
  );

  if (!onClick) {
    return (
      <div
        aria-disabled="true"
        className="flex min-w-0 flex-col rounded-3xl border border-white/5 bg-slate-900/40 p-6 opacity-60"
      >
        {body}
      </div>
    );
  }

  return (
    <motion.button
      type="button"
      whileHover={{ y: -3 }}
      onClick={onClick}
      disabled={busy}
      className={`flex min-w-0 flex-col rounded-3xl border p-6 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 disabled:cursor-wait disabled:opacity-60 ${
        highlight
          ? "border-cyan-400/30 bg-gradient-to-br from-cyan-500/10 via-slate-900/40 to-indigo-600/10 shadow-[0_0_40px_rgba(34,211,238,0.08)] hover:border-cyan-300/60"
          : `border-white/10 bg-slate-900/40 ${tone.hover}`
      }`}
    >
      {body}
    </motion.button>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [{ user, loading, shouldRedirect }] = useState(() => {
    // Get user from localStorage (set during login)
    const storedUser = localStorage.getItem("meridian_user");
    const token = localStorage.getItem("meridian_token");

    if (!token || !storedUser) {
      // Not authenticated, redirect to login
      return { user: null, loading: true, shouldRedirect: true };
    }

    try {
      return { user: JSON.parse(storedUser), loading: false, shouldRedirect: false };
    } catch (err) {
      console.error("Failed to parse user:", err);
      return { user: null, loading: false, shouldRedirect: true };
    }
  });
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmError, setCrmError] = useState("");

  useEffect(() => {
    if (shouldRedirect) {
      navigate("/login");
    }
  }, [navigate, shouldRedirect]);

  const handleLogout = () => {
    localStorage.removeItem("meridian_token");
    localStorage.removeItem("meridian_user");
    navigate("/login");
  };

  const canUseCrm = user?.access?.canAccessCrm === true;

  const handleOpenCrm = async () => {
    if (crmLoading) return;
    setCrmError("");
    setCrmLoading(true);

    try {
      const { url } = await requestCrmHandoff();
      window.location.assign(url);
      return;
    } catch (err) {
      setCrmError(err?.message || "Unable to start the CRM handoff.");
    } finally {
      setCrmLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#020617]">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
          <p className="text-sm uppercase tracking-widest text-slate-400">
            Loading Dashboard...
          </p>
        </div>
      </div>
    );
  }

  const firstCrm = Boolean(CRM_URL && canUseCrm);
  const accountRole = user?.role || "member";
  const displayName = user?.name || user?.email || "there";

  // Static colour classes (Tailwind cannot build `text-${color}-400` at runtime).
  const stats = [
    { label: "Active Sessions", value: "1", tone: "text-indigo-300" },
    { label: "Last Login", value: "Just now", tone: "text-emerald-300" },
    { label: "Account Status", value: "Active", tone: "text-purple-300" },
  ];

  return (
    <div className="min-h-screen bg-[#020617] font-sans text-white">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-white/5 bg-[#020617]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 shadow-[0_0_28px_rgba(34,211,238,0.25)]">
              <span className="h-5 w-px rotate-45 bg-white" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight">
                meridian{" "}
                <span className="font-light text-stone-500">studios</span>
              </p>
              <p className="hidden text-[10px] font-black uppercase tracking-[0.24em] text-stone-600 sm:block">
                Customer dashboard
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <div className="hidden min-w-0 max-w-[14rem] text-right md:block">
              <p className="truncate text-sm font-semibold leading-tight">
                {user?.name}
              </p>
              <p className="truncate text-[10px] font-black uppercase tracking-[0.2em] text-stone-500">
                {accountRole}
                {user?.email ? ` · ${user.email}` : ""}
              </p>
            </div>

            {firstCrm && (
              <button
                type="button"
                onClick={handleOpenCrm}
                disabled={crmLoading}
                aria-label="Open Meridian CRM"
                className="flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-cyan-200 transition-colors hover:border-cyan-300/60 hover:text-white disabled:cursor-wait disabled:opacity-50"
              >
                <ExternalLink size={14} className="flex-none" />
                <span className="hidden sm:inline">
                  {crmLoading ? "Opening…" : "Open CRM"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-stone-400 transition-colors hover:border-white/20 hover:text-white"
            >
              <LogOut size={14} className="flex-none" /> Logout
            </button>
          </div>
        </div>

        {crmError && (
          <div className="border-t border-rose-500/20 bg-rose-500/5">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
              <p
                role="alert"
                className="break-words text-[10px] font-black uppercase tracking-widest text-rose-300"
              >
                {crmError}
              </p>
              <a
                href={`${CRM_URL}/`}
                className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-indigo-400 transition-colors hover:text-indigo-300"
              >
                <ExternalLink size={12} /> Continue to CRM
              </a>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-8"
        >
          {/* Welcome Card */}
          <div className="rounded-3xl border border-white/10 bg-slate-900/40 p-6 backdrop-blur-xl sm:p-8">
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-indigo-400">
              Studio command center
            </p>
            <h2 className="mt-3 break-words text-2xl font-black uppercase leading-tight tracking-tighter sm:text-3xl">
              Welcome back, {displayName?.split(" ")[0]}! 👋
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-stone-400">
              You're logged in as{" "}
              <span className="font-bold text-indigo-400">{user?.role}</span>.
              Select an action below to get started.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/5 pt-4 text-[10px] font-black uppercase tracking-[0.2em] text-stone-500">
              <span className="truncate">{user?.name}</span>
              {user?.email && (
                <span className="truncate normal-case tracking-normal text-stone-500">
                  {user.email}
                </span>
              )}
            </div>
          </div>

          {/* Action Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* 🏢 CRM Card - staff-only handoff into the operations workspace */}
            {firstCrm && (
              <ActionCard
                icon={ExternalLink}
                accent="slate"
                highlight
                busy={crmLoading}
                onClick={handleOpenCrm}
                title="Meridian CRM"
                description="Open the staff operations workspace with a one-time secure link."
                badge={
                  <span className="flex-none rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-cyan-200">
                    Staff
                  </span>
                }
              />
            )}

            {/* 🔐 Password Reset Card */}
            <ActionCard
              icon={Mail}
              accent="indigo"
              onClick={() => navigate("/dashboard?tab=password-reset")}
              title="Password Reset"
              description="Send password reset emails via antonio@meridianstudios.org"
            />

            {/* 💳 Billing & Subscription Card */}
            <ActionCard
              icon={CreditCard}
              accent="emerald"
              onClick={() => navigate("/dashboard/billing")}
              title="Billing & Subscription"
              description="Review your plan, status, and billing details"
            />

            {/* 💬 Chat Card */}
            <ActionCard
              icon={MessageSquare}
              accent="purple"
              onClick={() => navigate("/dashboard/chat")}
              title="Team Chat"
              description="Discord-style real-time messaging with Socket.io"
            />

            {/* ⚙️ Settings Card */}
            <ActionCard
              icon={ShieldCheck}
              accent="slate"
              title="Account Settings"
              description="Manage your profile, security, and preferences"
            />
          </div>

          {/* Quick Stats */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="min-w-0 rounded-2xl border border-white/10 bg-slate-900/40 p-4 backdrop-blur-xl"
              >
                <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">
                  {stat.label}
                </p>
                <p className={`truncate text-lg font-bold ${stat.tone}`}>
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        </motion.div>
      </main>
    </div>
  );
}
