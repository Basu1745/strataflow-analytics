"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Lock, Mail, Shield, User as UserIcon } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const DEMO_ACCOUNTS = [
  { label: "Admin", email: "admin@aetherlytics.io", pass: "Admin@12345", desc: "Full RBAC, Users, Audit & Data" },
  { label: "Analyst", email: "analyst@aetherlytics.io", pass: "Analyst@12345", desc: "Upload, SQL, ML & Dashboards" },
  { label: "Viewer", email: "viewer@aetherlytics.io", pass: "Viewer@12345", desc: "Read-only Dashboards & Queries" },
];

export default function LoginPage() {
  const { login, register } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [animating, setAnimating] = useState(false);
  const [wavePath, setWavePath] = useState("");
  const animRef = useRef<number | null>(null);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const triggerLiquidSwitch = (targetMode: "login" | "register") => {
    if (targetMode === mode || animating) return;
    setError("");
    setAnimating(true);

    const duration = 720;
    const start = performance.now();
    const goingToRegister = targetMode === "register";

    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      if (t >= 0.48 && mode !== targetMode) {
        setMode(targetMode);
      }

      const amplitude = Math.sin(t * Math.PI) * 14;
      const edgeX = goingToRegister ? -20 + ease * 140 : 120 - ease * 140;

      const points: string[] = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const y = (i / steps) * 100;
        const wave = Math.sin((y / 100) * Math.PI * 2.5 + t * 8) * amplitude;
        const x = edgeX + wave;
        points.push(`${x.toFixed(2)},${y.toFixed(2)}`);
      }

      const d = goingToRegister
        ? `M 0,0 L ${points.join(" L ")} L 0,100 Z`
        : `M 100,0 L ${points.join(" L ")} L 100,100 Z`;

      setWavePath(d);

      if (t < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        setMode(targetMode);
        setAnimating(false);
        setWavePath("");
      }
    };

    animRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, fullName, password);
      }
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPass: string) => {
    setError("");
    setSubmitting(true);
    try {
      await login(demoEmail, demoPass);
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "Demo login failed");
    } finally {
      setSubmitting(false);
    }
  };

  const isLogin = mode === "login";

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#eef4ff] px-4 py-10 relative overflow-hidden">
      <div className="absolute -top-40 left-1/3 w-[520px] h-[360px] bg-blue-500/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 right-1/4 w-[420px] h-[320px] bg-sky-400/15 rounded-full blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-[900px] min-h-[540px] rounded-3xl overflow-hidden bg-white shadow-[0_25px_70px_-15px_rgba(37,99,235,0.35)] border border-slate-200/20 grid grid-cols-1 md:grid-cols-2">
        {animating && wavePath && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full z-30 pointer-events-none"
          >
            <defs>
              <linearGradient id="liquidGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1d4ed8" />
                <stop offset="50%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1e40af" />
              </linearGradient>
            </defs>
            <path d={wavePath} fill="url(#liquidGrad)" />
          </svg>
        )}

        <div
          className={`relative overflow-hidden bg-gradient-to-br from-[#2563eb] via-[#1d4ed8] to-[#1e3a8a] text-white p-9 flex flex-col justify-between transition-all duration-300 ${
            isLogin ? "md:order-1" : "md:order-2"
          }`}
        >
          <div
            className={`absolute -bottom-12 w-56 h-56 rounded-full pointer-events-none opacity-90 transition-all duration-500 ${
              isLogin ? "-left-10" : "-right-10"
            }`}
            style={{
              background:
                "radial-gradient(circle at 32% 28%, #93c5fd 0%, #3b82f6 38%, #1d4ed8 72%, #0f172a 100%)",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.7)",
            }}
          />
          <div
            className={`absolute top-16 w-20 h-20 rounded-full pointer-events-none opacity-55 ${
              isLogin ? "right-8" : "left-8"
            }`}
            style={{
              background:
                "radial-gradient(circle at 35% 30%, #bfdbfe 0%, #3b82f6 55%, #1e3a8a 100%)",
            }}
          />

          <div className="relative z-10 flex items-center gap-2.5">
            <img
              src="/logo.jpg"
              alt="Strataflow Analytics"
              className="w-8 h-8 rounded-xl object-cover border border-white/30 bg-white shadow-sm"
            />
            <span className="font-semibold text-sm tracking-tight">Strataflow Analytics</span>
          </div>

          <div className="relative z-10 my-auto py-8">
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-200 mb-2">
              Enterprise BI & Analytics
            </div>
            <h2 className="text-3xl font-bold tracking-tight leading-tight">
              {isLogin ? "WELCOME BACK" : "HELLO, FRIEND"}
            </h2>
            <p className="mt-2.5 text-sm text-blue-100/85 max-w-xs leading-relaxed">
              {isLogin
                ? "Your team's datasets, DuckDB SQL studio, and ML insights—all in one place."
                : "Create your enterprise analyst account and unlock real-time dashboards & forecasting."}
            </p>
          </div>

          <div className="relative z-10 text-[11px] text-blue-200/75">
            JWT + RBAC Secured · DuckDB + ML Engine
          </div>
        </div>

        <div
          className={`bg-white text-slate-900 p-8 sm:p-10 flex flex-col justify-center ${
            isLogin ? "md:order-2" : "md:order-1"
          }`}
        >
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {isLogin ? "Sign in" : "Create account"}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {isLogin
                ? "Enter your workspace credentials to continue"
                : "Register a new analyst account in seconds"}
            </p>
          </div>

          {error && (
            <div className="mb-4 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-600">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {!isLogin && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || animating}
              className="w-full py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer"
            >
              {submitting
                ? "Authenticating..."
                : isLogin
                ? "Sign in"
                : "Create account"}
            </button>
          </form>

          <div className="mt-4 text-center text-xs text-slate-500">
            {isLogin ? (
              <>
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => triggerLiquidSwitch("register")}
                  className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => triggerLiquidSwitch("login")}
                  className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              <Shield className="w-3.5 h-3.5 text-blue-600" />
              Instant RBAC Demo Access
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.label}
                  type="button"
                  disabled={submitting}
                  onClick={() => quickLogin(acc.email, acc.pass)}
                  title={acc.desc}
                  className="px-2 py-2 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-center transition-all cursor-pointer"
                >
                  <div className="text-xs font-semibold text-blue-700">{acc.label}</div>
                  <div className="text-[10px] text-slate-400">One-click</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
