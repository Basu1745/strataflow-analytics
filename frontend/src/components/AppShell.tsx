"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Activity,
  BrainCircuit,
  ChevronDown,
  Database,
  LayoutDashboard,
  LogOut,
  PlugZap,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboards", icon: LayoutDashboard },
  { href: "/copilot", label: "AI Copilot", icon: Sparkles },
  { href: "/datasets", label: "Datasets", icon: Database },
  { href: "/sql", label: "SQL Studio", icon: Terminal },
  { href: "/ml", label: "ML & Cohorts", icon: BrainCircuit },
  { href: "/integrations", label: "Connectors & Alerts", icon: PlugZap },
  { href: "/governance", label: "Governance", icon: ShieldCheck, adminOnly: true },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, workspaces, activeWorkspace, setActiveWorkspace, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const tabRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pillStyle, setPillStyle] = useState<{ top: number; height: number; opacity: number }>({
    top: 0,
    height: 0,
    opacity: 0,
  });

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  // Vertical gliding pill indicator matching the Admin Dashboard video
  useEffect(() => {
    const activeEl = tabRefs.current[pathname];
    if (activeEl) {
      setPillStyle({
        top: activeEl.offsetTop,
        height: activeEl.offsetHeight,
        opacity: 1,
      });
    }
  }, [pathname, user]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb]">
        <div className="flex items-center gap-3 text-blue-600">
          <Activity className="w-5 h-5 animate-pulse" />
          <span className="text-sm font-medium tracking-wide">Loading Strataflow Analytics...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#f4f7fb] text-slate-900 relative overflow-x-hidden">
      {/* Floating 3D glossy blue sphere accent */}
      <div
        className="fixed -bottom-24 -right-24 w-72 h-72 rounded-full pointer-events-none opacity-25 animate-float-sphere z-0"
        style={{
          background:
            "radial-gradient(circle at 32% 28%, #93c5fd 0%, #3b82f6 42%, #2563eb 78%, #1e40af 100%)",
          boxShadow: "0 25px 50px -12px rgba(37, 99, 235, 0.35)",
        }}
      />

      {/* Floating Cobalt Blue Left Sidebar (matches video layout + blue/white theme) */}
      <aside className="hidden md:flex w-64 shrink-0 p-3 z-20">
        <div className="w-full rounded-2xl bg-gradient-to-b from-[#2563eb] via-[#1d4ed8] to-[#1e3a8a] text-white shadow-[0_20px_50px_-15px_rgba(37,99,235,0.45)] flex flex-col justify-between p-4 relative overflow-hidden">
          {/* Decorative 3D sphere inside sidebar */}
          <div
            className="absolute -bottom-10 -left-10 w-36 h-36 rounded-full pointer-events-none opacity-45"
            style={{
              background:
                "radial-gradient(circle at 35% 30%, #93c5fd 0%, #3b82f6 45%, #1e3a8a 100%)",
            }}
          />

          <div className="relative z-10 space-y-5">
            {/* Brand */}
            <Link href="/dashboard" className="flex items-center gap-2.5 px-1 pt-1">
              <img
                src="/logo.jpg"
                alt="Strataflow Analytics"
                className="w-8 h-8 rounded-xl object-cover shadow-md border border-white/30 bg-white"
              />
              <div>
                <div className="font-bold text-sm tracking-tight text-white">Strataflow</div>
                <div className="text-[10px] text-blue-200 uppercase tracking-widest">Analytics</div>
              </div>
            </Link>

            {/* Workspace Switcher */}
            <div className="relative">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-blue-200/80 mb-1.5 px-1">
                Workspace
              </label>
              <div className="relative">
                <select
                  value={activeWorkspace?.id || ""}
                  onChange={(e) => {
                    const found = workspaces.find((w) => w.id === e.target.value);
                    if (found) setActiveWorkspace(found);
                  }}
                  className="w-full appearance-none bg-white/12 hover:bg-white/20 border border-white/20 rounded-xl pl-3 pr-7 py-2 text-xs font-medium text-white focus:outline-none cursor-pointer transition-colors"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id} className="text-slate-900">
                      {ws.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-blue-100 absolute right-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>

            {/* Vertical Nav with Gliding Translucent White Pill */}
            <nav className="relative space-y-1">
              <div
                className="absolute left-0 right-0 rounded-xl bg-white/20 backdrop-blur-sm border border-white/25 shadow-sm transition-all duration-300 ease-out pointer-events-none"
                style={{
                  top: pillStyle.top,
                  height: pillStyle.height,
                  opacity: pillStyle.opacity,
                }}
              />
              {NAV_ITEMS.filter((item) => !item.adminOnly || user.role === "admin").map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    ref={(el) => {
                      tabRefs.current[item.href] = el;
                    }}
                    className={`relative z-10 flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      active ? "text-white" : "text-blue-100/75 hover:text-white"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer */}
          <div className="relative z-10 pt-4 border-t border-white/15 px-1">
            <div className="text-[11px] text-blue-200/80 font-medium">Strataflow Analytics</div>
            <div className="text-[10px] text-blue-200/55">Enterprise BI · DuckDB + ML</div>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top-right User Profile & Sign Out Bar (desktop) */}
        <div className="hidden md:flex items-center justify-end px-8 pt-4 pb-1 relative z-20">
          <div className="flex items-center gap-3 bg-white/90 backdrop-blur border border-slate-200 rounded-2xl px-3.5 py-2 shadow-sm">
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-900 leading-tight">{user.full_name}</div>
              <div className="text-[10px] text-slate-500">{user.email}</div>
            </div>
            <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded-md bg-blue-50 border border-blue-200 text-blue-700">
              {user.role}
            </span>
            <button
              onClick={() => {
                logout();
                router.push("/login");
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-blue-700 bg-slate-50 hover:bg-blue-50 border border-slate-200 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
        <header className="md:hidden sticky top-0 z-30 bg-[#2563eb] text-white px-4 py-3 flex items-center justify-between gap-2 shadow-md">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4" />
            <span className="font-bold text-sm">Strataflow Analytics</span>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.filter((item) => !item.adminOnly || user.role === "admin").map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                    active ? "bg-white text-blue-700" : "text-blue-100"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </header>

        {/* Main White/Ice-Blue Content Area */}
        <main
          key={pathname}
          className="relative z-10 flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-8 py-7 animate-page-enter"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
