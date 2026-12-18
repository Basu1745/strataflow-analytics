"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Database,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  Users,
} from "lucide-react";
import { API_BASE } from "@/lib/api";

const OWNER_TOKEN_KEY = "strataflow_owner_token";

export default function OwnerPortalPage() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<any | null>(null);

  const fetchOverview = async (tok: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/owner/overview`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) {
        localStorage.removeItem(OWNER_TOKEN_KEY);
        setToken(null);
        setOverview(null);
        return;
      }
      setOverview(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem(OWNER_TOKEN_KEY);
    if (saved) {
      setToken(saved);
      fetchOverview(saved);
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/owner/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        throw new Error((await res.json()).detail || "Invalid owner credentials");
      }
      const data = await res.json();
      localStorage.setItem(OWNER_TOKEN_KEY, data.owner_token);
      setToken(data.owner_token);
      await fetchOverview(data.owner_token);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleUserActive = async (u: any) => {
    if (!token) return;
    await fetch(`${API_BASE}/owner/users/${u.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ role: u.role, is_active: !u.is_active }),
    });
    await fetchOverview(token);
  };

  const deleteWorkspace = async (wsId: string) => {
    if (!token) return;
    await fetch(`${API_BASE}/owner/workspaces/${wsId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    await fetchOverview(token);
  };

  if (!token || !overview) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#eef4ff] px-4 py-12">
        <div className="w-full max-w-md glass-card rounded-3xl p-8 space-y-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt="Strataflow Analytics"
              className="w-10 h-10 rounded-xl object-cover border border-blue-200"
            />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-blue-600">
                Platform Owner Console
              </div>
              <h1 className="text-xl font-bold text-slate-900">Strataflow Master Login</h1>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-600">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@strataflow.io"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Master Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-sm font-semibold text-white shadow-lg shadow-blue-600/25 cursor-pointer"
            >
              {loading ? "Verifying Owner..." : "Access Owner Console"}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setEmail("owner@strataflow.io");
              setPassword("OwnerMaster@2026");
            }}
            className="w-full py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 cursor-pointer"
          >
            Fill Default Owner Credentials (Dev)
          </button>
        </div>
      </div>
    );
  }

  const s = overview.summary;

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900 p-6 sm:p-8">
      <div className="max-w-[1400px] mx-auto space-y-6 animate-page-enter">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#2563eb] to-[#1e3a8a] text-white rounded-2xl p-5 shadow-lg shadow-blue-600/20">
          <div className="flex items-center gap-3">
            <img src="/logo.jpg" alt="Strataflow" className="w-9 h-9 rounded-xl object-cover bg-white" />
            <div>
              <div className="text-[10px] uppercase tracking-widest text-blue-200 font-semibold">
                Isolated Backend Telemetry
              </div>
              <h1 className="text-xl font-bold">Strataflow Owner Control Center</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-blue-100 hidden sm:inline">{overview.owner_email}</span>
            <button
              onClick={() => fetchOverview(token)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              onClick={() => {
                localStorage.removeItem(OWNER_TOKEN_KEY);
                setToken(null);
                setOverview(null);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-blue-700 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock Console
            </button>
          </div>
        </div>

        {/* Global KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
          {[
            { label: "Total Users", val: `${s.active_users}/${s.total_users}` },
            { label: "Workspaces", val: s.total_workspaces },
            { label: "Datasets", val: s.total_datasets },
            { label: "Storage (MB)", val: s.total_storage_mb },
            { label: "SQL Queries", val: s.total_queries },
            { label: "Audit Events", val: s.total_audit_events },
          ].map((k) => (
            <div key={k.label} className="glass-card rounded-2xl p-4">
              <div className="text-xs text-slate-500 font-medium">{k.label}</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{k.val}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Client Workspaces Tracker */}
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Building2 className="w-4 h-4 text-blue-600" />
              All Client Workspaces ({overview.workspaces.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Workspace</th>
                    <th className="py-2 pr-3">Owner</th>
                    <th className="py-2 pr-3">Datasets</th>
                    <th className="py-2 pr-3">Members</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.workspaces.map((ws: any) => (
                    <tr key={ws.id}>
                      <td className="py-2 pr-3 font-semibold text-slate-900">{ws.name}</td>
                      <td className="py-2 pr-3 text-slate-500">{ws.owner_email}</td>
                      <td className="py-2 pr-3 tabular-nums">{ws.datasets}</td>
                      <td className="py-2 pr-3 tabular-nums">{ws.members}</td>
                      <td className="py-2 text-right">
                        <button
                          onClick={() => deleteWorkspace(ws.id)}
                          className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* All Users & Last Login Tracker */}
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Users className="w-4 h-4 text-blue-600" />
              User Signups & Activity ({overview.users.length})
            </div>
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">User</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Last Login</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.users.map((u: any) => (
                    <tr key={u.id}>
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        <div className="text-[10px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-2 pr-3 font-mono text-blue-700">{u.role}</td>
                      <td className="py-2 pr-3 text-slate-500 tabular-nums">
                        {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "Never"}
                      </td>
                      <td className="py-2">
                        <button
                          onClick={() => toggleUserActive(u)}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {u.is_active ? "Active" : "Disabled"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Live SQL Query Stream */}
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Terminal className="w-4 h-4 text-blue-600" />
            Cross-Tenant SQL Query Stream
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">SQL</th>
                  <th className="py-2 pr-3">Rows</th>
                  <th className="py-2">Speed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.recent_queries.map((q: any) => (
                  <tr key={q.id}>
                    <td className="py-1.5 pr-3 text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(q.created_at).toLocaleTimeString()}
                    </td>
                    <td className="py-1.5 pr-3 text-slate-700">{q.user_email}</td>
                    <td className="py-1.5 pr-3 font-mono text-blue-700 truncate max-w-md">{q.sql_query}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{q.row_count}</td>
                    <td className="py-1.5 tabular-nums text-slate-500">{q.execution_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Full Audit Trail */}
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldAlert className="w-4 h-4 text-blue-600" />
            Full Platform Security & Audit Trail
          </div>
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Actor</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Resource</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.audit_logs.map((a: any) => (
                  <tr key={a.id}>
                    <td className="py-1.5 pr-3 text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                    <td className="py-1.5 pr-3 text-slate-800 font-medium">{a.user_email}</td>
                    <td className="py-1.5 pr-3 font-mono text-blue-600 font-semibold">{a.action}</td>
                    <td className="py-1.5 pr-3 text-slate-500">{a.resource_type}</td>
                    <td className="py-1.5 font-mono text-slate-400 truncate max-w-xs">
                      {JSON.stringify(a.details_json)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
