"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CalendarClock, Lock, Play, ShieldCheck, Trash2, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function GovernancePage() {
  const { user, activeWorkspace, workspaces, refreshWorkspaces, setActiveWorkspace } = useAuth();
  const router = useRouter();
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<any | null>(null);

  const [repName, setRepName] = useState("");
  const [repSql, setRepSql] = useState("SELECT * FROM saas_revenue_metrics LIMIT 50");
  const [repCron, setRepCron] = useState("0 8 * * 1");

  const [rlsList, setRlsList] = useState<any[]>([]);
  const [datasets, setDatasets] = useState<any[]>([]);
  const [rlsEmail, setRlsEmail] = useState("viewer@aetherlytics.io");
  const [rlsDatasetId, setRlsDatasetId] = useState("");
  const [rlsCol, setRlsCol] = useState("region");
  const [rlsVal, setRlsVal] = useState("Europe");

  // Client Workspaces
  const [wsName, setWsName] = useState("");
  const [wsDesc, setWsDesc] = useState("");
  const [memberWsId, setMemberWsId] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState("analyst");
  const [wsMsg, setWsMsg] = useState("");

  const loadAll = async () => {
    const [logs, reps, met] = await Promise.all([
      apiFetch<any[]>("/governance/audit-logs?limit=50"),
      apiFetch<any[]>(
        `/governance/reports${activeWorkspace ? `?workspace_id=${activeWorkspace.id}` : ""}`
      ),
      apiFetch<any>("/governance/metrics"),
    ]);
    setAuditLogs(logs);
    setReports(reps);
    setMetrics(met);

    if (user?.role === "admin") {
      const [uList, rls, dsList] = await Promise.all([
        apiFetch<any[]>("/users"),
        apiFetch<any[]>(`/governance/rls${activeWorkspace ? `?workspace_id=${activeWorkspace.id}` : ""}`),
        apiFetch<any[]>(`/datasets${activeWorkspace ? `?workspace_id=${activeWorkspace.id}` : ""}`),
      ]);
      setUsers(uList);
      setRlsList(rls);
      setDatasets(dsList);
      if (dsList.length > 0 && !rlsDatasetId) setRlsDatasetId(dsList[0].id);
    }
  };

  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/dashboard");
      return;
    }
    if (user?.role === "admin") {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace?.id, user?.role]);

  const handleRoleChange = async (userId: string, role: string) => {
    await apiFetch(`/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    });
    await loadAll();
  };

  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await apiFetch("/governance/reports", {
      method: "POST",
      body: JSON.stringify({
        workspace_id: activeWorkspace.id,
        name: repName,
        sql_query: repSql,
        schedule_cron: repCron,
        export_format: "csv",
      }),
    });
    setRepName("");
    await loadAll();
  };

  const triggerReport = async (id: string) => {
    await apiFetch(`/governance/reports/${id}/trigger`, { method: "POST" });
    await loadAll();
  };

  const createRls = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !rlsDatasetId) return;
    await apiFetch("/governance/rls", {
      method: "POST",
      body: JSON.stringify({
        workspace_id: activeWorkspace.id,
        dataset_id: rlsDatasetId,
        user_email: rlsEmail,
        filter_column: rlsCol,
        filter_value: rlsVal,
      }),
    });
    await loadAll();
  };

  const deleteRls = async (id: string) => {
    await apiFetch(`/governance/rls/${id}`, { method: "DELETE" });
    await loadAll();
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim()) return;
    const created = await apiFetch<any>("/workspaces", {
      method: "POST",
      body: JSON.stringify({ name: wsName, description: wsDesc }),
    });
    setWsName("");
    setWsDesc("");
    await refreshWorkspaces();
    setActiveWorkspace(created);
    setMemberWsId(created.id);
    setWsMsg(`Created client workspace "${created.name}" and switched to it.`);
    await loadAll();
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetWs = memberWsId || activeWorkspace?.id;
    if (!targetWs || !memberEmail.trim()) return;
    await apiFetch(`/workspaces/${targetWs}/members`, {
      method: "POST",
      body: JSON.stringify({ email: memberEmail, role: memberRole }),
    });
    setWsMsg(`Added ${memberEmail} as ${memberRole} to workspace.`);
    setMemberEmail("");
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Governance, RBAC & Audit
          </h1>
          <p className="text-sm text-slate-500">
            Enterprise access control, immutable audit trail, and scheduled report pipelines
          </p>
        </div>

        {metrics && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              { label: "Users", val: metrics.total_users },
              { label: "Workspaces", val: metrics.total_workspaces },
              { label: "Datasets", val: metrics.total_datasets },
              { label: "SQL Queries", val: metrics.total_queries_executed },
              { label: "Audit Events", val: metrics.total_audit_events },
            ].map((m) => (
              <div key={m.label} className="glass-card rounded-2xl p-4">
                <div className="text-xs text-slate-500 font-medium">{m.label}</div>
                <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{m.val}</div>
              </div>
            ))}
          </div>
        )}

        {user?.role === "admin" && (
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Building2 className="w-4 h-4 text-blue-600" />
              Client Workspaces & Team Access
            </div>
            {wsMsg && (
              <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
                {wsMsg}
              </div>
            )}
            <form onSubmit={handleCreateWorkspace} className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                required
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="New Client Workspace Name (e.g. Acme Corp)"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <input
                value={wsDesc}
                onChange={(e) => setWsDesc(e.target.value)}
                placeholder="Description (optional)"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white cursor-pointer"
              >
                Create Client Workspace
              </button>
            </form>
            <form onSubmit={handleAddMember} className="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
              <select
                value={memberWsId || activeWorkspace?.id || ""}
                onChange={(e) => setMemberWsId(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <input
                required
                type="email"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="Client User Email"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              >
                <option value="analyst">analyst</option>
                <option value="viewer">viewer</option>
                <option value="admin">admin</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 cursor-pointer"
              >
                Assign Client to Workspace
              </button>
            </form>
          </div>
        )}

        {user?.role === "admin" && (
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Users className="w-4 h-4 text-blue-600" />
              User Role Management (Admin Only)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2 pr-4 text-slate-900 font-semibold">{u.full_name}</td>
                      <td className="py-2 pr-4 text-slate-500">{u.email}</td>
                      <td className="py-2 pr-4">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-800"
                        >
                          <option value="admin">admin</option>
                          <option value="analyst">analyst</option>
                          <option value="viewer">viewer</option>
                        </select>
                      </td>
                      <td className="py-2">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
                          {u.is_active ? "Active" : "Disabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {user?.role === "admin" && (
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Lock className="w-4 h-4 text-blue-600" />
              Row-Level Security (RLS) Policies
            </div>
            <form onSubmit={createRls} className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              <input
                required
                value={rlsEmail}
                onChange={(e) => setRlsEmail(e.target.value)}
                placeholder="User Email"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <select
                value={rlsDatasetId}
                onChange={(e) => setRlsDatasetId(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.table_name}
                  </option>
                ))}
              </select>
              <input
                required
                value={rlsCol}
                onChange={(e) => setRlsCol(e.target.value)}
                placeholder="Column (e.g. region)"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900"
              />
              <input
                required
                value={rlsVal}
                onChange={(e) => setRlsVal(e.target.value)}
                placeholder="Allowed Value"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white cursor-pointer"
              >
                Add RLS Policy
              </button>
            </form>
            <div className="space-y-2">
              {rlsList.map((p) => (
                <div key={p.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <div>
                    <strong className="text-slate-900">{p.user_email}</strong> →{" "}
                    <code className="text-blue-700">{p.filter_column} = {p.filter_value}</code>
                  </div>
                  <button onClick={() => deleteRls(p.id)} className="text-slate-400 hover:text-rose-500 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CalendarClock className="w-4 h-4 text-blue-600" />
            Scheduled Report Pipelines
          </div>
          {(user?.role === "admin" || user?.role === "analyst") && (
            <form onSubmit={handleCreateReport} className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                required
                placeholder="Report Name"
                value={repName}
                onChange={(e) => setRepName(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <input
                required
                placeholder="Cron (e.g. 0 8 * * 1)"
                value={repCron}
                onChange={(e) => setRepCron(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900"
              />
              <input
                required
                placeholder="SQL Query"
                value={repSql}
                onChange={(e) => setRepSql(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-blue-700"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white shadow-lg shadow-blue-600/25 cursor-pointer"
              >
                Schedule Report
              </button>
            </form>
          )}
          <div className="space-y-2">
            {reports.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900">{r.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    cron: {r.schedule_cron} · format: {r.export_format.toUpperCase()}
                    {r.last_run_at ? ` · last run: ${new Date(r.last_run_at).toLocaleString()}` : ""}
                  </div>
                </div>
                {(user?.role === "admin" || user?.role === "analyst") && (
                  <button
                    onClick={() => triggerReport(r.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    Run Now
                  </button>
                )}
              </div>
            ))}
            {reports.length === 0 && (
              <div className="text-xs text-slate-400">No scheduled reports configured yet.</div>
            )}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            Immutable Audit Log
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Timestamp</th>
                  <th className="py-2 pr-4">Actor</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Resource</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-1.5 pr-4 text-slate-500 whitespace-nowrap tabular-nums">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="py-1.5 pr-4 text-slate-800 font-medium">{log.user_email}</td>
                    <td className="py-1.5 pr-4 font-mono text-blue-600 font-semibold">{log.action}</td>
                    <td className="py-1.5 pr-4 text-slate-500">{log.resource_type}</td>
                    <td className="py-1.5 text-slate-400 font-mono truncate max-w-xs">
                      {JSON.stringify(log.details_json)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
