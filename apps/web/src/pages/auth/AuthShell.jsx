// src/pages/auth/AuthShell.jsx - Shared visual shell for Meridian auth pages.
// Renders the brand panel, background glows, mobile brand header, and the form
// column. Pages supply their own eyebrow, title, description, form, and footer.
import React from "react";
import { motion } from "framer-motion";
import { Lock, ShieldCheck, Sparkles } from "lucide-react";

export default function AuthShell({
  eyebrow,
  title,
  description,
  children,
  footer,
}) {
  return (
    <div className="min-h-screen bg-[#020617] text-white font-sans lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      {/* Left / brand panel */}
      <div className="relative hidden min-h-screen flex-col justify-between overflow-hidden border-r border-white/5 px-12 py-10 lg:flex">
        <div className="pointer-events-none absolute -left-40 top-1/4 h-[36rem] w-[36rem] rounded-full bg-indigo-600/10 blur-[120px]" />
        <div className="pointer-events-none absolute -right-32 bottom-0 h-[28rem] w-[28rem] rounded-full bg-cyan-500/10 blur-[120px]" />

        <motion.a
          href="/"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative flex items-center gap-3"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 shadow-[0_0_28px_rgba(34,211,238,0.25)]">
            <span className="h-5 w-px rotate-45 bg-white" />
          </span>
          <span className="text-lg font-bold tracking-tight">
            meridian <span className="font-light text-stone-500">studios</span>
          </span>
        </motion.a>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="relative max-w-lg"
        >
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-indigo-400">
            Studio command center
          </p>
          <h1 className="mt-5 text-5xl font-black leading-[0.95] tracking-tighter">
            One sign-in.
            <br />
            <span className="font-light italic text-stone-300">
              Every surface.
            </span>
          </h1>
          <p className="mt-6 max-w-md text-sm leading-relaxed text-stone-400">
            The public website, customer accounts, live chat, and the staff CRM
            share one verified Meridian identity. Staff with CRM access are
            handed over securely after sign-in.
          </p>
          <div className="mt-8 h-px w-24 bg-gradient-to-r from-cyan-400 to-indigo-500" />
          <ul className="mt-8 space-y-3 text-sm text-stone-400">
            <li className="flex items-center gap-3">
              <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-400" />
              MongoDB-backed customer identity
            </li>
            <li className="flex items-center gap-3">
              <Lock className="h-4 w-4 shrink-0 text-cyan-400" />
              bcrypt passwords and short-lived JWTs
            </li>
            <li className="flex items-center gap-3">
              <Sparkles className="h-4 w-4 shrink-0 text-cyan-400" />
              One-time CRM handoff, never a shared session
            </li>
          </ul>
        </motion.div>

        <p className="relative text-[10px] font-black uppercase tracking-[0.2em] text-stone-600">
          Meridian Studios · Authorized personnel only
        </p>
      </div>

      {/* Right / form panel */}
      <div className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full min-w-0 max-w-md"
        >
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <a href="/" className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600">
                <span className="h-4 w-px rotate-45 bg-white" />
              </span>
              <span className="font-bold tracking-tight">
                meridian{" "}
                <span className="font-light text-stone-500">studios</span>
              </span>
            </a>
          </div>

          <div className="mb-8 min-w-0">
            {eyebrow && (
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-indigo-400">
                {eyebrow}
              </p>
            )}
            {title && (
              <h2 className="mt-2 break-words text-3xl font-light tracking-tight">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-2 text-sm leading-relaxed text-stone-400">
                {description}
              </p>
            )}
          </div>

          {children}

          {footer}
        </motion.div>
      </div>
    </div>
  );
}
