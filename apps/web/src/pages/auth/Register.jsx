// src/pages/auth/Register.jsx - Meridian Studios account registration.
// Creates a website account via POST /api/auth/register. The API returns the
// user as unverified, so no token is stored here; the customer verifies their
// email before signing in.
import React, { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle,
  Loader,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { Link } from "react-router-dom";
import { registerAccount } from "../../lib/api";
import AuthShell from "./AuthShell";

const FIELD_CLASS =
  "w-full rounded-2xl border border-white/10 bg-black/20 py-4 pl-12 pr-4 text-sm text-white placeholder:text-slate-600 transition-colors focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus-visible:ring-2 focus-visible:ring-indigo-400/60";

const LINK_FOCUS =
  "rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60";

const PRIMARY_BUTTON =
  "flex w-full items-center justify-center gap-3 rounded-2xl bg-indigo-600 py-4 text-[11px] font-black uppercase tracking-widest text-white shadow-xl shadow-indigo-600/20 transition-all hover:bg-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020617]";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Register() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const validate = () => {
    const name = form.name.trim();
    if (!name) return "Please enter your full name.";
    if (name.length > 100) return "Name must be 100 characters or fewer.";
    if (!form.email.trim()) return "Please enter your email address.";
    if (form.email.trim().length > 254)
      return "Email must be 254 characters or fewer.";
    if (!EMAIL_PATTERN.test(form.email.trim()))
      return "Please enter a valid email address.";
    if (form.password.length < 8 || form.password.length > 128)
      return "Password must be between 8 and 128 characters.";
    if (form.password !== form.confirmPassword)
      return "Passwords do not match.";
    return "";
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError("");
    setLoading(true);

    try {
      const data = await registerAccount({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      setSuccessMessage(
        data?.message ||
          "Registration successful. Verify your email to open your new CRM workspace, then sign in to get started.",
      );
      setSuccess(true);
    } catch (err) {
      if (err instanceof TypeError) {
        setError("Cannot connect to the website API. Is the backend running?");
      } else if (err?.status === 429) {
        setError("Too many attempts. Please try again later.");
      } else {
        setError(
          err?.message || "Unable to create your account. Please try again.",
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Create account"
      title="Get started"
      description="Create your Meridian website account. After you verify your email, your new CRM workspace is created and the next sign-in opens it."
      footer={
        <p className="mt-8 text-center text-xs text-stone-500">
          Already have an account?{" "}
          <Link
            to="/login"
            className={`font-medium text-stone-300 underline decoration-white/20 underline-offset-4 transition-colors hover:text-white ${LINK_FOCUS}`}
          >
            Sign in
          </Link>
        </p>
      }
    >
      {success ? (
        <div className="space-y-5 text-center">
          <CheckCircle className="mx-auto h-12 w-12 text-green-400" />
          <p className="text-sm text-stone-300">{successMessage}</p>
          <Link to="/login" className={PRIMARY_BUTTON}>
            Go to sign in
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <form onSubmit={handleRegister} className="space-y-5" noValidate>
          <div className="space-y-2">
            <label
              htmlFor="register-name"
              className="ml-1 block text-[10px] font-black uppercase tracking-[0.2em] text-stone-500"
            >
              Full name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-600" />
              <input
                id="register-name"
                type="text"
                required
                autoComplete="name"
                placeholder="Your full name"
                className={FIELD_CLASS}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="register-email"
              className="ml-1 block text-[10px] font-black uppercase tracking-[0.2em] text-stone-500"
            >
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-600" />
              <input
                id="register-email"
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
              htmlFor="register-password"
              className="ml-1 block text-[10px] font-black uppercase tracking-[0.2em] text-stone-500"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-600" />
              <input
                id="register-password"
                type="password"
                required
                autoComplete="new-password"
                placeholder="At least 8 characters"
                className={FIELD_CLASS}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="register-confirm-password"
              className="ml-1 block text-[10px] font-black uppercase tracking-[0.2em] text-stone-500"
            >
              Confirm password
            </label>
            <div className="relative">
              <ShieldCheck className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-600" />
              <input
                id="register-confirm-password"
                type="password"
                required
                autoComplete="new-password"
                placeholder="Repeat your password"
                className={FIELD_CLASS}
                value={form.confirmPassword}
                onChange={(e) =>
                  setForm({ ...form, confirmPassword: e.target.value })
                }
              />
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="flex items-center justify-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 py-3 text-center text-xs font-bold text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className={PRIMARY_BUTTON}>
            {loading ? (
              <>
                <Loader className="h-4 w-4 animate-spin" />
                Creating account…
              </>
            ) : (
              <>
                Create account
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
