// src/pages/auth/Login.jsx - Meridian Studios sign-in.
// One page owns website credentials, inline email MFA, and the CRM handoff.
// Accounts without CRM access continue to the website dashboard; staff with
// CRM access are handed off after MFA without a separate confirmation page.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Copy, Lock, Mail, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  apiUrl,
  clearSession,
  consumeCrmHandoff,
  getToken,
  hasCrmSession,
  requestCrmHandoff,
  verifyCrmMfa,
} from "../../lib/api";
import OtpInput from "../../components/OtpInput";
import AuthShell from "./AuthShell";

// Dev-only convenience. Vite replaces import.meta.env.DEV with false in a
// production build, so this block is not part of the shipped login flow.
const DEV_LOGIN = import.meta.env.DEV
  ? {
      email: import.meta.env.VITE_DEV_LOGIN_EMAIL || "demo@meridian.studio",
      password: import.meta.env.VITE_DEV_LOGIN_PASSWORD || "Meridian2026!",
    }
  : null;

const FIELD_CLASS =
  "w-full rounded-2xl border border-white/10 bg-black/20 py-4 pl-12 pr-4 text-sm text-white placeholder:text-slate-600 transition-colors focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus-visible:ring-2 focus-visible:ring-indigo-400/60";

const LINK_FOCUS =
  "rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60";

const PRIMARY_BUTTON =
  "flex w-full items-center justify-center gap-3 rounded-2xl bg-indigo-600 py-4 text-[11px] font-black uppercase tracking-widest text-white shadow-xl shadow-indigo-600/20 transition-all hover:bg-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020617]";

const SECONDARY_BUTTON =
  "w-full rounded-2xl border border-white/10 py-3 text-[10px] font-black uppercase tracking-widest text-stone-300 transition-colors hover:border-white/20 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 disabled:cursor-not-allowed disabled:opacity-50";

function canUseCrm(user) {
  return user?.access?.canAccessCrm === true;
}

function crmErrorMessage(error) {
  if (error?.status === 429) {
    return "Too many attempts. Wait a moment and retry.";
  }
  if (error?.status >= 500) {
    return "Meridian CRM is temporarily unavailable. Retry in a moment.";
  }
  if (
    error?.name === "TypeError" ||
    (error instanceof TypeError && error.message.includes("fetch"))
  ) {
    return "Could not reach Meridian CRM. Check your connection and retry.";
  }
  if (error?.status === 401 || error?.status === 410) {
    return (
      error.message ||
      "The secure CRM sign-in expired. Retry to get a fresh code."
    );
  }
  return error?.message || "Could not open Meridian CRM. Please retry.";
}

export default function Login() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [loginEmail, setLoginEmail] = useState(() => {
    try {
      const stored = localStorage.getItem("meridian_user");
      return stored ? JSON.parse(stored).email || "" : "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState("");
  const [forgotMode, setForgotMode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mfa, setMfa] = useState(null);
  const [otp, setOtp] = useState("");
  const [mfaError, setMfaError] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffError, setHandoffError] = useState("");
  const navigate = useNavigate();
  const handoffInFlight = useRef(false);
  const verifyInFlight = useRef(false);
  const autoHandoffAttempted = useRef(false);

  const startCrmHandoff = useCallback(async (expectedEmail = "") => {
    if (handoffInFlight.current) return;
    handoffInFlight.current = true;
    setHandoffBusy(true);
    setPhase("Opening Meridian CRM…");
    setError("");
    setHandoffError("");
    setMfaError("");
    setMfa(null);
    setOtp("");

    let crmOrigin = "";
    try {
      const handoff = await requestCrmHandoff();
      crmOrigin = handoff.crmOrigin;
      const result = await consumeCrmHandoff(crmOrigin, handoff.code);

      if (result?.mfaRequired) {
        setMfa({ challengeToken: result.challengeToken, crmOrigin });
        setOtp("");
        return;
      }

      window.location.assign(`${crmOrigin}/app/studio`);
    } catch (err) {
      // A timed-out or interrupted response can still have completed the
      // cross-origin session write. Check for it before forcing another code.
      if (crmOrigin && (await hasCrmSession(crmOrigin, expectedEmail))) {
        window.location.assign(`${crmOrigin}/app/studio`);
        return;
      }
      if (err?.status === 401 && !crmOrigin) {
        clearSession();
        setLoginEmail("");
        setHandoffError("Your session expired. Sign in again.");
      } else {
        setHandoffError(crmErrorMessage(err));
      }
    } finally {
      handoffInFlight.current = false;
      setHandoffBusy(false);
      setPhase("");
    }
  }, []);

  useEffect(() => {
    if (autoHandoffAttempted.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("from") !== "crm") return;

    const token = getToken();
    const stored = localStorage.getItem("meridian_user");
    if (!token || !stored) return;

    let user;
    try {
      user = JSON.parse(stored);
    } catch {
      return;
    }
    if (!canUseCrm(user)) return;

    autoHandoffAttempted.current = true;
    const timer = window.setTimeout(() => {
      void startCrmHandoff(user.email || "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [startCrmHandoff]);

  const submitOtp = useCallback(
    async (code) => {
      if (verifyInFlight.current || !mfa) return;
      if (!/^\d{6}$/.test(code)) {
        setMfaError("Enter the 6-digit code from your email.");
        setOtp("");
        return;
      }

      verifyInFlight.current = true;
      setMfaBusy(true);
      setMfaError("");
      try {
        await verifyCrmMfa(mfa.crmOrigin, mfa.challengeToken, code);
        window.location.assign(`${mfa.crmOrigin}/app/studio`);
      } catch (err) {
        if (
          (err?.status === undefined || err?.status >= 500) &&
          (await hasCrmSession(mfa.crmOrigin, loginEmail || form.email))
        ) {
          window.location.assign(`${mfa.crmOrigin}/app/studio`);
          return;
        }
        setMfaError(crmErrorMessage(err));
        setOtp("");
      } finally {
        verifyInFlight.current = false;
        setMfaBusy(false);
      }
    },
    [form.email, loginEmail, mfa],
  );

  const performLogin = async (email, password) => {
    setLoading(true);
    setError("");
    setHandoffError("");
    setMfa(null);
    setOtp("");
    setMfaError("");
    setPhase("Signing in…");

    try {
      const res = await fetch(apiUrl("/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        credentials: "include",
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.token) {
        setError(data.message || "Invalid email or password");
        return;
      }

      localStorage.setItem("meridian_token", data.token);
      localStorage.setItem("meridian_user", JSON.stringify(data.user));
      setLoginEmail(data.user?.email || email);

      if (canUseCrm(data.user)) {
        await startCrmHandoff(data.user?.email || email);
        return;
      }

      navigate("/dashboard");
    } catch (err) {
      if (err.name === "TypeError" && err.message.includes("fetch")) {
        setError("Cannot connect to the website API. Is the backend running?");
      } else {
        setError("Server connection failed. Please try again.");
      }
    } finally {
      setLoading(false);
      setPhase("");
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    await performLogin(form.email, form.password);
  };

  const handleDevLogin = async () => {
    if (!DEV_LOGIN) return;
    setForm({ email: DEV_LOGIN.email, password: DEV_LOGIN.password });
    await performLogin(DEV_LOGIN.email, DEV_LOGIN.password);
  };

  const copyDevCredentials = async () => {
    if (!DEV_LOGIN) return;
    try {
      await navigator.clipboard.writeText(
        `${DEV_LOGIN.email} / ${DEV_LOGIN.password}`,
      );
      setCopied(true);
    } catch {
      // Clipboard access is optional; the fields are visible anyway.
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch(apiUrl("/auth/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email }),
      });

      const data = await res.json();

      if (res.ok) {
        setError("✅ Password reset link sent! Check your email.");
        setForm({ email: "", password: "" });
      } else {
        setError(data.message || "Failed to send reset link");
      }
    } catch {
      setError("Cannot connect to server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const resetToCredentials = () => {
    clearSession();
    setMfa(null);
    setOtp("");
    setMfaError("");
    setHandoffError("");
    setLoginEmail("");
    setForm({ email: "", password: "" });
  };

  const isMfa = Boolean(mfa);
  const mfaEmail = loginEmail || form.email || "your email";

  return (
    <AuthShell
      eyebrow={
        isMfa
          ? "Email verification"
          : forgotMode
            ? "Account recovery"
            : "Welcome back"
      }
      title={
        isMfa ? "Verify your email" : forgotMode ? "Reset password" : "Sign in"
      }
      description={
        isMfa
          ? `Enter the 6-digit code sent to ${mfaEmail} to open Meridian CRM.`
          : forgotMode
            ? "Enter your email and we will send a reset link."
            : "Use your Meridian account. Customers continue to the dashboard; staff with CRM access continue automatically after email verification."
      }
      footer={
        <p className="mt-8 text-center text-xs text-stone-500">
          New customer?{" "}
          <button
            type="button"
            onClick={() => navigate("/register")}
            className={`font-medium text-stone-300 underline decoration-white/20 underline-offset-4 transition-colors hover:text-white ${LINK_FOCUS}`}
          >
            Create an account
          </button>
        </p>
      }
    >
      {isMfa ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-indigo-400/20 bg-indigo-400/5 p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-300" />
              <p className="text-xs leading-relaxed text-stone-300">
                A one-time code was sent to{" "}
                <span className="font-semibold text-white">{mfaEmail}</span>. It
                expires in 10 minutes; check spam if it does not arrive.
              </p>
            </div>
          </div>

          <OtpInput
            value={otp}
            onChange={setOtp}
            onComplete={submitOtp}
            disabled={mfaBusy}
            invalid={Boolean(mfaError)}
            autoFocus
            ariaLabel="Six-digit email verification code"
          />

          {mfaError && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-3 text-center text-xs font-bold text-red-400"
            >
              {mfaError}
            </p>
          )}

          <button
            type="button"
            disabled={mfaBusy || !otp}
            onClick={() => submitOtp(otp)}
            className={PRIMARY_BUTTON}
          >
            {mfaBusy ? "Verifying…" : "Verify and open Meridian CRM"}
            {!mfaBusy && <ArrowRight className="h-4 w-4" />}
          </button>

          <button
            type="button"
            disabled={handoffBusy || mfaBusy}
            onClick={() => void startCrmHandoff(loginEmail || form.email)}
            className={SECONDARY_BUTTON}
          >
            {handoffBusy ? "Sending a new code…" : "Send a new code"}
          </button>
          <button
            type="button"
            disabled={mfaBusy || handoffBusy}
            onClick={resetToCredentials}
            className={SECONDARY_BUTTON}
          >
            Use another account
          </button>
        </div>
      ) : !forgotMode ? (
        <form onSubmit={handleLogin} className="space-y-5" noValidate>
          <div className="space-y-2">
            <label
              htmlFor="login-email"
              className="ml-1 block text-[10px] font-black uppercase tracking-[0.2em] text-stone-500"
            >
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-600" />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@company.com"
                className={FIELD_CLASS}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="login-password"
              className="ml-1 block text-[10px] font-black uppercase tracking-[0.2em] text-stone-500"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-600" />
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Your password"
                className={FIELD_CLASS}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setForgotMode(true);
                setError("");
                setHandoffError("");
              }}
              className={`text-[10px] font-black uppercase tracking-widest text-indigo-400 transition-colors hover:text-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${LINK_FOCUS}`}
            >
              Forgot password?
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className={`rounded-xl border py-3 text-center text-xs font-bold ${
                error.includes("✅")
                  ? "border-green-500/20 bg-green-500/10 text-green-400"
                  : "border-red-500/20 bg-red-500/10 text-red-400"
              }`}
            >
              {error}
            </p>
          )}

          {handoffError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-xs text-red-300"
            >
              <p className="font-bold text-red-400">{handoffError}</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={handoffBusy}
                  onClick={() => void startCrmHandoff(loginEmail || form.email)}
                  className="flex-1 rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2 font-black uppercase tracking-widest text-red-200 transition-colors hover:bg-red-400/20 disabled:cursor-wait disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
                >
                  {handoffBusy ? "Retrying…" : "Retry CRM handoff"}
                </button>
                <button
                  type="button"
                  disabled={handoffBusy}
                  onClick={resetToCredentials}
                  className="flex-1 rounded-xl border border-white/10 px-3 py-2 font-black uppercase tracking-widest text-stone-300 transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
                >
                  Use another account
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || handoffBusy}
            className={PRIMARY_BUTTON}
          >
            {handoffBusy
              ? "Opening Meridian CRM…"
              : loading
                ? phase || "Signing in…"
                : "Sign in"}
            {!loading && !handoffBusy && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      ) : (
        <form onSubmit={handleForgotPassword} className="space-y-5" noValidate>
          <div className="space-y-2">
            <label
              htmlFor="reset-email"
              className="ml-1 block text-[10px] font-black uppercase tracking-[0.2em] text-stone-500"
            >
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-600" />
              <input
                id="reset-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@company.com"
                className={FIELD_CLASS}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className={`rounded-xl border py-3 text-center text-xs font-bold ${
                error.includes("✅")
                  ? "border-green-500/20 bg-green-500/10 text-green-400"
                  : "border-red-500/20 bg-red-500/10 text-red-400"
              }`}
            >
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className={PRIMARY_BUTTON}>
            {loading ? "Sending…" : "Send reset link"}
            {!loading && <ArrowRight className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setForgotMode(false);
              setError("");
            }}
            className={`w-full py-2 text-[10px] font-black uppercase tracking-widest text-stone-400 transition-colors hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${LINK_FOCUS}`}
          >
            ← Back to sign in
          </button>
        </form>
      )}

      {DEV_LOGIN && !isMfa && (
        <div className="mt-7 rounded-2xl border border-cyan-400/15 bg-cyan-400/[0.04] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[9px] font-black uppercase tracking-[0.2em] text-cyan-400">
                Local dev account
              </p>
              <p className="mt-2 break-all text-xs text-stone-300">
                {DEV_LOGIN.email} / {DEV_LOGIN.password}
              </p>
            </div>
            <button
              type="button"
              onClick={copyDevCredentials}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-cyan-400/20 px-2.5 py-2 text-[9px] font-black uppercase tracking-widest text-cyan-300 hover:bg-cyan-400/10"
              aria-label="Copy local dev credentials"
            >
              <Copy className="h-3 w-3" />
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <button
            type="button"
            onClick={handleDevLogin}
            disabled={loading || handoffBusy}
            className="mt-3 w-full rounded-xl border border-cyan-400/20 py-2.5 text-[10px] font-black uppercase tracking-widest text-cyan-200 hover:bg-cyan-400/10 disabled:opacity-50"
          >
            Sign in as local dev user
          </button>
        </div>
      )}
    </AuthShell>
  );
}
