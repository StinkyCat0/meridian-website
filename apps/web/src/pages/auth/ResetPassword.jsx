// src/pages/auth/ResetPassword.jsx - Robust Password Reset UI
import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Lock,
  ArrowRight,
  AlertCircle,
  CheckCircle,
  Loader,
} from "lucide-react";
import { apiUrl } from "../../lib/api";
import AuthShell from "./AuthShell";

const FIELD_CLASS =
  "w-full rounded-2xl border border-white/5 bg-black/20 py-4 pl-12 pr-12 text-white placeholder:text-slate-700 font-medium transition-all focus:outline-none focus:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-400/60";

const PRIMARY_BUTTON =
  "w-full bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase tracking-widest text-xs py-5 rounded-2xl shadow-xl shadow-indigo-600/20 transition-all flex items-center justify-center gap-3 group active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020617]";

export default function ResetPassword() {
  const navigate = useNavigate();
  const location = useLocation();
  const [formData, setFormData] = useState({
    newPassword: "",
    confirmPassword: "",
  });
  const [initialParams] = useState(() => {
    try {
      // Extract token and email from URL query params
      const params = new URLSearchParams(location.search);
      const urlToken = params.get("token");
      const urlEmail = params.get("email");

      if (!urlToken || !urlEmail) {
        return {
          token: "",
          email: "",
          status: "error",
          message:
            "Invalid or expired reset link. Please request a new password reset.",
        };
      }

      return { token: urlToken, email: urlEmail, status: "idle", message: "" };
    } catch (err) {
      console.error("ResetPassword init error:", err);
      return {
        token: "",
        email: "",
        status: "error",
        message: "An error occurred. Please try again.",
      };
    }
  });
  const { token, email } = initialParams;
  const [status, setStatus] = useState(initialParams.status); // loading, idle, success, error
  const [message, setMessage] = useState(initialParams.message);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("loading");
    setMessage("");

    // Validate passwords match
    if (formData.newPassword !== formData.confirmPassword) {
      setStatus("error");
      setMessage("Passwords do not match");
      return;
    }

    // Validate password strength
    if (formData.newPassword.length < 8) {
      setStatus("error");
      setMessage("Password must be at least 8 characters");
      return;
    }

    try {
      const res = await fetch(apiUrl("/auth/reset-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          email,
          newPassword: formData.newPassword,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setStatus("success");
        setMessage("Password reset successfully! Redirecting to login...");
        // Redirect to login after 3 seconds
        setTimeout(() => navigate("/login"), 3000);
      } else {
        setStatus("error");
        setMessage(
          data.message || "Failed to reset password. Link may have expired.",
        );
      }
    } catch (err) {
      console.error("Reset password error:", err);
      setStatus("error");
      setMessage("Network error. Please check your connection and try again.");
    }
  };

  // Show loading state while extracting params
  if (status === "loading" && !token && !email) {
    return (
      <AuthShell
        eyebrow="Account recovery"
        title="Reset password"
        description="Checking the details in your email link."
      >
        <div className="text-center py-8">
          <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-slate-400 text-sm uppercase tracking-widest">
            Validating reset link...
          </p>
        </div>
      </AuthShell>
    );
  }

  // Show error if token/email missing
  if (status === "error" && !token && !email) {
    return (
      <AuthShell
        eyebrow="Account recovery"
        title="Invalid link"
        description="This password reset link can no longer be used."
        footer={
          <div className="mt-8 text-center">
            <p className="text-slate-600 text-[10px] uppercase font-black tracking-widest">
              Secure • Encrypted • Meridian Studios
            </p>
          </div>
        }
      >
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-slate-900/40 backdrop-blur-2xl border border-white/5 p-6 sm:p-10 rounded-[2.5rem] shadow-2xl max-w-md w-full text-center"
        >
          <div className="w-16 h-16 bg-red-600/20 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertCircle className="text-red-400" size={32} />
          </div>
          <p className="text-slate-400 mb-6">{message}</p>
          <button
            onClick={() => navigate("/login")}
            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase tracking-widest text-xs py-4 rounded-2xl transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020617]"
          >
            Back to Login
          </button>
        </motion.div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title={status === "success" ? "Password updated" : "Reset password"}
      description={
        status === "success"
          ? "Your new password is ready to use."
          : "Choose a new password for your Meridian account."
      }
      footer={
        <div className="mt-8 text-center">
          <p className="text-slate-600 text-[10px] uppercase font-black tracking-widest">
            Secure • Encrypted • Meridian Studios
          </p>
        </div>
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="bg-slate-900/40 backdrop-blur-2xl border border-white/5 p-6 sm:p-10 rounded-[2.5rem] shadow-2xl">
          {status === "success" ? (
            /* SUCCESS STATE */
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center py-8"
            >
              <div className="w-16 h-16 bg-emerald-600/20 rounded-full flex items-center justify-center mx-auto mb-6">
                <CheckCircle className="text-emerald-400" size={32} />
              </div>
              <p className="text-slate-400 mb-6">{message}</p>
              <p className="text-slate-500 text-xs">
                Redirecting to login in 3 seconds...
              </p>
            </motion.div>
          ) : (
            /* RESET FORM */
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <label
                  htmlFor="reset-new-password"
                  className="block text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 ml-1"
                >
                  New Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
                    size={18}
                  />
                  <input
                    id="reset-new-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    className={FIELD_CLASS}
                    value={formData.newPassword}
                    onChange={(e) =>
                      setFormData({ ...formData, newPassword: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                  >
                    {showPassword ? "🙈" : "👁️"}
                  </button>
                </div>
                <p className="text-[9px] text-slate-600 ml-1">
                  Minimum 8 characters
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 ml-1"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
                    size={18}
                  />
                  <input
                    id="reset-confirm-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    placeholder="••••••••"
                    className={`${FIELD_CLASS} pr-4`}
                    value={formData.confirmPassword}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        confirmPassword: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              {status === "error" && message && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  role="alert"
                  className="text-red-400 text-xs font-bold text-center bg-red-500/10 py-3 rounded-xl border border-red-500/20 flex items-center justify-center gap-2"
                >
                  <AlertCircle size={14} /> {message}
                </motion.p>
              )}

              <button
                type="submit"
                disabled={status === "loading" || status === "success"}
                className={PRIMARY_BUTTON}
              >
                {status === "loading" ? (
                  <>
                    <Loader size={16} className="animate-spin" /> Resetting...
                  </>
                ) : (
                  <>
                    Reset Password{" "}
                    <ArrowRight
                      size={16}
                      className="group-hover:translate-x-1 transition-transform"
                    />
                  </>
                )}
              </button>

              <div className="text-center pt-4">
                <button
                  type="button"
                  onClick={() => navigate("/login")}
                  className="rounded text-[10px] text-slate-400 hover:text-white font-bold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
                >
                  ← Back to Login
                </button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </AuthShell>
  );
}
