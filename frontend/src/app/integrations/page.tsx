"use client";

import { useEffect, useState } from "react";
import { BellRing, DatabaseZap, Play, RefreshCw } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function IntegrationsPage() {
  const { activeWorkspace, user } = useAuth();
  const [connectors, setConnectors] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [datasets, setDatasets] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState("");

  // Connector form
  const [cName, setCName] = useState("");
  const [cType, setCType] = useState("stripe");
  const [cHost, setCHost] = useState("");

  // Alert form
  const [aName, setAName] = useState("");
  const [aDatasetId, setADatasetId] = useState("");
  const [aChannel, setAChannel] = useState("slack");
  const [aTarget, setATarget] = useState("https://hooks.slack.com/services/...");

  const loadAll = async () => {
    if (!activeWorkspace) return;
    const [conns, alts, ds] = await Promise.all([
      apiFetch<any[]>(`/connectors?workspace_id=${activeWorkspace.id}`),
      apiFetch<any[]>(`/alerts?workspace_id=${activeWorkspace.id}`),
      apiFetch<any[]>(`/datasets?workspace_id=${activeWorkspace.id}`),
    ]);
    setConnectors(conns);
    setAlerts(alts);
    setDatasets(ds);
    if (ds.length > 0 && !aDatasetId) setADatasetId(ds[0].id);
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace?.id]);

  const createConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await apiFetch("/connectors", {
      method: "POST",
      body: JSON.stringify({
        workspace_id: activeWorkspace.id,
        name: cName,
        connector_type: cType,
        config_json: cHost ? { connection_uri: cHost } : {},
      }),
    });
    setCName("");
    setCHost("");
    await loadAll();
  };

  const syncConnector = async (id: string) => {
    const res = await apiFetch<any>(`/connectors/${id}/sync`, { method: "POST" });
    setStatusMsg(`Synced ${res.rows} rows into SQL table "${res.table_name}".`);
    await loadAll();
  };

  const createAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !aDatasetId) return;
    const ds = datasets.find((d) => d.id === aDatasetId);
    const numCols = (ds?.profile_json?.columns || [])
      .filter((c: any) => c.inferred_type === "numeric")
      .map((c: any) => c.name)
      .slice(0, 3);

    await apiFetch("/alerts", {
      method: "POST",
      body: JSON.stringify({
        workspace_id: activeWorkspace.id,
        dataset_id: aDatasetId,
        name: aName,
        feature_columns: numCols.length > 0 ? numCols : ["mrr"],
        channel: aChannel,
        target: aTarget,
      }),
    });
    setAName("");
    await loadAll();
  };

  const testAlert = async (id: string) => {
    const res = await apiFetch<any>(`/alerts/${id}/test`, { method: "POST" });
    setStatusMsg(
      `Alert evaluated: found ${res.anomaly_count} anomalies (${res.anomaly_rate_pct}%). Channel: ${res.channel.toUpperCase()}.`
    );
    await loadAll();
  };

  const canWrite = user?.role === "admin" || user?.role === "analyst";

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Live Connectors & Proactive Alerts
          </h1>
          <p className="text-sm text-slate-500">
            Sync external databases/SaaS APIs and dispatch real-time Isolation Forest anomaly alerts
          </p>
        </div>

        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-medium text-blue-800">
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* External Connectors */}
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <DatabaseZap className="w-4 h-4 text-blue-600" />
              External Data Connectors
            </div>

            {canWrite && (
              <form onSubmit={createConnector} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  required
                  placeholder="Connector Name"
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                />
                <select
                  value={cType}
                  onChange={(e) => setCType(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                >
                  <option value="stripe">Stripe Billing</option>
                  <option value="postgresql">PostgreSQL</option>
                  <option value="bigquery">Google BigQuery</option>
                  <option value="google_sheets">Google Sheets</option>
                  <option value="mysql">MySQL</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white shadow-md shadow-blue-600/20 cursor-pointer"
                >
                  Add Connector
                </button>
              </form>
            )}

            <div className="space-y-2.5">
              {connectors.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{c.name}</div>
                    <div className="text-[11px] text-slate-500 uppercase">
                      {c.connector_type} · {c.status}
                      {c.last_synced_at
                        ? ` · Synced ${new Date(c.last_synced_at).toLocaleTimeString()}`
                        : ""}
                    </div>
                  </div>
                  {canWrite && (
                    <button
                      onClick={() => syncConnector(c.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Sync Now
                    </button>
                  )}
                </div>
              ))}
              {connectors.length === 0 && (
                <div className="text-xs text-slate-400">No external connectors configured yet.</div>
              )}
            </div>
          </div>

          {/* Proactive Anomaly Alerts */}
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BellRing className="w-4 h-4 text-blue-600" />
              Proactive Anomaly Alert Rules
            </div>

            {canWrite && (
              <form onSubmit={createAlert} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Alert Rule Name"
                  value={aName}
                  onChange={(e) => setAName(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                />
                <select
                  value={aDatasetId}
                  onChange={(e) => setADatasetId(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                >
                  {datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={aChannel}
                  onChange={(e) => setAChannel(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                >
                  <option value="slack">Slack Webhook</option>
                  <option value="teams">Microsoft Teams</option>
                  <option value="email">Email</option>
                  <option value="webhook">Custom Webhook</option>
                </select>
                <div className="flex gap-2">
                  <input
                    required
                    placeholder="Webhook URL or Email"
                    value={aTarget}
                    onChange={(e) => setATarget(e.target.value)}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white cursor-pointer"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {alerts.map((a) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{a.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {a.channel.toUpperCase()} · last anomalies: {a.last_anomaly_count}
                    </div>
                  </div>
                  {canWrite && (
                    <button
                      onClick={() => testAlert(a.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Test & Dispatch
                    </button>
                  )}
                </div>
              ))}
              {alerts.length === 0 && (
                <div className="text-xs text-slate-400">No anomaly alert rules configured yet.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
