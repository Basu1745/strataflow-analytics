"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight, FileDown, Plus, RefreshCw, Share2, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const CHART_COLORS = ["#2563eb", "#0ea5e9", "#4f46e5", "#10b981", "#f59e0b"];

interface ExecutedWidget {
  id: string;
  title: string;
  widget_type: "kpi" | "line" | "bar" | "area" | "pie" | "table";
  sql_query: string;
  config_json: Record<string, any>;
  data: {
    columns: string[];
    rows: Record<string, any>[];
    row_count: number;
    execution_ms?: number;
    error?: string | null;
  };
}

export default function DashboardPage() {
  const { activeWorkspace, user } = useAuth();
  const [dashboards, setDashboards] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [widgets, setWidgets] = useState<ExecutedWidget[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showSim, setShowSim] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showAutoGen, setShowAutoGen] = useState(false);
  const [autoGenDatasetId, setAutoGenDatasetId] = useState("");
  const [datasets, setDatasets] = useState<any[]>([]);

  // What-If Simulator
  const [simGrowth, setSimGrowth] = useState(2);
  const [simChurn, setSimChurn] = useState(-0.5);
  const [simEff, setSimEff] = useState(1);
  const [simResult, setSimResult] = useState<any | null>(null);

  // Share Link
  const [shareLabel, setShareLabel] = useState("Client Executive Portal");
  const [shareCol, setShareCol] = useState("");
  const [shareVal, setShareVal] = useState("");
  const [shareUrl, setShareUrl] = useState("");

  const [wTitle, setWTitle] = useState("");
  const [wType, setWType] = useState<"bar" | "area" | "line" | "pie" | "kpi">("bar");
  const [wSql, setWSql] = useState(
    "SELECT region, ROUND(SUM(mrr), 0) AS total_mrr FROM saas_revenue_metrics GROUP BY region"
  );
  const [wXKey, setWXKey] = useState("region");
  const [wYKey, setWYKey] = useState("total_mrr");

  const loadDashboards = async () => {
    if (!activeWorkspace) return;
    const [list, dsList] = await Promise.all([
      apiFetch<any[]>(`/dashboards?workspace_id=${activeWorkspace.id}`),
      apiFetch<any[]>(`/datasets?workspace_id=${activeWorkspace.id}`),
    ]);
    setDashboards(list);
    setDatasets(dsList);
    if (dsList.length > 0 && !autoGenDatasetId) {
      setAutoGenDatasetId(dsList[0].id);
    }
    if (list.length > 0) {
      setSelectedId((prev) => prev || list[0].id);
    } else {
      setSelectedId("");
      setWidgets([]);
    }
  };

  const runSimulation = async (g = simGrowth, c = simChurn, eff = simEff) => {
    const revDs = datasets.find((d) => d.table_name === "saas_revenue_metrics") || datasets[0];
    if (!revDs) return;
    const cols = revDs.profile_json?.columns || [];
    const dateCol = cols.find((x: any) => x.inferred_type === "datetime" || x.name === "month" || x.name === "date")?.name || cols[0]?.name;
    const targetCol = cols.find((x: any) => x.inferred_type === "numeric")?.name;
    if (!dateCol || !targetCol) return;
    try {
      const res = await apiFetch("/ml/simulate", {
        method: "POST",
        body: JSON.stringify({
          dataset_id: revDs.id,
          date_column: dateCol,
          target_column: targetCol,
          growth_delta_pct: g,
          churn_delta_pct: c,
          efficiency_delta_pct: eff,
          months: 12,
        }),
      });
      setSimResult(res);
    } catch {
      // ignore if dataset doesn't have time series
    }
  };

  const createShareLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    const res = await apiFetch<{ token: string }>(`/dashboards/${selectedId}/share`, {
      method: "POST",
      body: JSON.stringify({
        label: shareLabel,
        rls_filter_column: shareCol || null,
        rls_filter_value: shareVal || null,
        expires_in_days: 7,
      }),
    });
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    setShareUrl(`${origin}/share/${res.token}`);
  };

  const handleAutoGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoGenDatasetId) return;
    const created = await apiFetch<any>("/dashboards/auto-generate", {
      method: "POST",
      body: JSON.stringify({ dataset_id: autoGenDatasetId }),
    });
    setShowAutoGen(false);
    await loadDashboards();
    setSelectedId(created.id);
  };

  const executeDashboard = async (dashId: string) => {
    if (!dashId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ widgets: ExecutedWidget[] }>(`/dashboards/${dashId}/execute`);
      setWidgets(res.widgets);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace?.id]);

  useEffect(() => {
    if (selectedId) executeDashboard(selectedId);
  }, [selectedId]);

  const handleAddWidget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    await apiFetch(`/dashboards/${selectedId}/widgets`, {
      method: "POST",
      body: JSON.stringify({
        title: wTitle,
        widget_type: wType,
        sql_query: wSql,
        config_json:
          wType === "pie"
            ? { nameKey: wXKey, valueKey: wYKey }
            : { xKey: wXKey, yKey: wYKey },
        position_order: widgets.length + 1,
      }),
    });
    setShowAdd(false);
    setWTitle("");
    await executeDashboard(selectedId);
  };

  const handleDeleteWidget = async (widgetId: string) => {
    await apiFetch(`/dashboards/${selectedId}/widgets/${widgetId}`, { method: "DELETE" });
    await executeDashboard(selectedId);
  };

  const canEdit = user?.role === "admin" || user?.role === "analyst";

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-600 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              Revenue & Product Intelligence
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Executive Dashboards
            </h1>
          </div>
          <div className="flex items-center gap-2.5">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 shadow-xs"
            >
              {dashboards.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => executeDashboard(selectedId)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-blue-700 transition-colors cursor-pointer shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
              Refresh
            </button>
            <button
              onClick={() => {
                const next = !showSim;
                setShowSim(next);
                if (next && !simResult) runSimulation();
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-blue-700 transition-colors cursor-pointer shadow-xs"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              What-If Simulator
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer shadow-xs"
            >
              <FileDown className="w-3.5 h-3.5" />
              Boardroom PDF
            </button>
            {canEdit && selectedId && (
              <>
                <button
                  onClick={() => setShowShare(!showShare)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer shadow-xs"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </button>
                <button
                  onClick={() => setShowAutoGen(!showAutoGen)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 transition-colors cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto-Generate
                </button>
                <button
                  onClick={() => setShowAdd(!showAdd)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Widget
                </button>
              </>
            )}
          </div>
        </div>

        {showAutoGen && (
          <form onSubmit={handleAutoGenerate} className="glass-card rounded-2xl p-5 flex flex-wrap items-center gap-3 border-blue-200">
            <div className="text-xs font-semibold text-slate-900">Generate KPIs & Charts from Dataset:</div>
            <select
              value={autoGenDatasetId}
              onChange={(e) => setAutoGenDatasetId(e.target.value)}
              className="flex-1 min-w-[220px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.table_name})
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white cursor-pointer"
            >
              Build Dashboard
            </button>
          </form>
        )}

        {showShare && (
          <form onSubmit={createShareLink} className="glass-card rounded-2xl p-5 space-y-3 border-blue-200">
            <div className="text-sm font-semibold text-slate-900">Generate Branded Client Share Link (with Optional RLS)</div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                value={shareLabel}
                onChange={(e) => setShareLabel(e.target.value)}
                placeholder="Portal Label"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <input
                value={shareCol}
                onChange={(e) => setShareCol(e.target.value)}
                placeholder="RLS Column (e.g. region)"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <input
                value={shareVal}
                onChange={(e) => setShareVal(e.target.value)}
                placeholder="RLS Value (e.g. Europe)"
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white cursor-pointer"
              >
                Create 7-Day Link
              </button>
            </div>
            {shareUrl && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs flex items-center justify-between gap-3">
                <a href={shareUrl} target="_blank" rel="noreferrer" className="font-mono text-blue-700 underline truncate">
                  {shareUrl}
                </a>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(shareUrl)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-700 font-semibold shrink-0 cursor-pointer"
                >
                  Copy
                </button>
              </div>
            )}
          </form>
        )}

        {showSim && (
          <div className="glass-card rounded-2xl p-5 space-y-4 border-blue-200">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Interactive &ldquo;What-If&rdquo; Revenue Simulator</h2>
                <p className="text-xs text-slate-500">Adjust business levers to model 12-month impact in real time</p>
              </div>
              {simResult && (
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">12-Month Net Impact</div>
                  <div className={`text-lg font-bold tabular-nums ${simResult.net_impact >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {simResult.net_impact >= 0 ? "+" : ""}${simResult.net_impact.toLocaleString()}
                  </div>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                  <span>Acquisition Growth Δ</span>
                  <span className="font-mono text-blue-600">{simGrowth > 0 ? `+${simGrowth}` : simGrowth}% / mo</span>
                </label>
                <input
                  type="range"
                  min={-5}
                  max={10}
                  step={0.5}
                  value={simGrowth}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSimGrowth(v);
                    runSimulation(v, simChurn, simEff);
                  }}
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <label className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                  <span>Churn Rate Δ</span>
                  <span className="font-mono text-blue-600">{simChurn > 0 ? `+${simChurn}` : simChurn}% / mo</span>
                </label>
                <input
                  type="range"
                  min={-5}
                  max={5}
                  step={0.25}
                  value={simChurn}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSimChurn(v);
                    runSimulation(simGrowth, v, simEff);
                  }}
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <label className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                  <span>CAC / Ops Efficiency Δ</span>
                  <span className="font-mono text-blue-600">{simEff > 0 ? `+${simEff}` : simEff}%</span>
                </label>
                <input
                  type="range"
                  min={-10}
                  max={15}
                  step={0.5}
                  value={simEff}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSimEff(v);
                    runSimulation(simGrowth, simChurn, v);
                  }}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>
            {simResult && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={simResult.projection}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip />
                    <Line type="monotone" dataKey="baseline" stroke="#94a3b8" strokeDasharray="4 4" strokeWidth={2} name="Baseline" />
                    <Line type="monotone" dataKey="simulated" stroke="#2563eb" strokeWidth={2.5} name="Simulated" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {showAdd && (
          <form
            onSubmit={handleAddWidget}
            className="glass-card rounded-2xl p-5 space-y-4 border-blue-200"
          >
            <div className="text-sm font-semibold text-slate-900">Create SQL-Backed Widget</div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                required
                placeholder="Widget Title"
                value={wTitle}
                onChange={(e) => setWTitle(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
              />
              <select
                value={wType}
                onChange={(e) => setWType(e.target.value as any)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              >
                <option value="bar">Bar Chart</option>
                <option value="area">Area Chart</option>
                <option value="line">Line Chart</option>
                <option value="pie">Pie Chart</option>
                <option value="kpi">KPI Card</option>
              </select>
              <input
                placeholder="X / Name Key"
                value={wXKey}
                onChange={(e) => setWXKey(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
              <input
                placeholder="Y / Value Key"
                value={wYKey}
                onChange={(e) => setWYKey(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <textarea
              rows={2}
              value={wSql}
              onChange={(e) => setWSql(e.target.value)}
              className="w-full font-mono text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 text-blue-700 focus:outline-none focus:border-blue-500 focus:bg-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white cursor-pointer"
              >
                Save Widget
              </button>
            </div>
          </form>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {widgets
            .filter((w) => w.widget_type === "kpi")
            .map((w) => {
              const firstRow = w.data.rows[0] || {};
              const val = firstRow.value ?? Object.values(firstRow)[0] ?? "--";
              return (
                <div
                  key={w.id}
                  className="glass-card rounded-2xl p-5 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">{w.title}</span>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100 text-[10px] font-semibold">
                      <ArrowUpRight className="w-3 h-3" />
                      LIVE
                    </span>
                  </div>
                  <div className="mt-3 text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                    {w.config_json.prefix || ""}
                    {typeof val === "number" ? val.toLocaleString() : String(val)}
                    {w.config_json.suffix || ""}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{w.config_json.subtitle || "DuckDB metric"}</span>
                    {canEdit && (
                      <button
                        onClick={() => handleDeleteWidget(w.id)}
                        className="text-slate-300 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {widgets
            .filter((w) => w.widget_type !== "kpi")
            .map((w) => {
              const rows = w.data.rows || [];
              const xKey = w.config_json.xKey || w.data.columns[0] || "x";
              const yKey = w.config_json.yKey || w.data.columns[1] || "y";

              return (
                <div key={w.id} className="glass-card rounded-2xl p-5 flex flex-col">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{w.title}</h3>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {w.data.row_count} rows · {w.data.execution_ms ?? 0} ms
                      </span>
                    </div>
                    {canEdit && (
                      <button
                        onClick={() => handleDeleteWidget(w.id)}
                        className="text-slate-300 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {w.data.error ? (
                    <div className="text-xs text-rose-600 bg-rose-50 p-3 rounded-xl">
                      {w.data.error}
                    </div>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        {w.widget_type === "area" ? (
                          <AreaChart data={rows}>
                            <defs>
                              <linearGradient id={`grad-${w.id}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey={xKey} stroke="#64748b" fontSize={11} tickLine={false} />
                            <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: "#ffffff",
                                borderColor: "#cbd5e1",
                                borderRadius: "10px",
                                color: "#0f172a",
                                fontSize: 12,
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey={yKey}
                              stroke="#2563eb"
                              strokeWidth={2.5}
                              fill={`url(#grad-${w.id})`}
                            />
                          </AreaChart>
                        ) : w.widget_type === "bar" ? (
                          <BarChart data={rows}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey={xKey} stroke="#64748b" fontSize={11} tickLine={false} />
                            <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: "#ffffff",
                                borderColor: "#cbd5e1",
                                borderRadius: "10px",
                                color: "#0f172a",
                                fontSize: 12,
                              }}
                            />
                            <Bar dataKey={yKey} fill="#2563eb" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        ) : w.widget_type === "line" ? (
                          <LineChart data={rows}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey={xKey} stroke="#64748b" fontSize={11} tickLine={false} />
                            <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: "#ffffff",
                                borderColor: "#cbd5e1",
                                borderRadius: "10px",
                                color: "#0f172a",
                                fontSize: 12,
                              }}
                            />
                            <Line type="monotone" dataKey={yKey} stroke="#2563eb" strokeWidth={2.5} dot={false} />
                          </LineChart>
                        ) : (
                          <PieChart>
                            <Pie
                              data={rows}
                              dataKey={w.config_json.valueKey || yKey}
                              nameKey={w.config_json.nameKey || xKey}
                              cx="50%"
                              cy="50%"
                              innerRadius={52}
                              outerRadius={84}
                              paddingAngle={3}
                              label
                            >
                              {rows.map((_, idx) => (
                                <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip
                              contentStyle={{
                                backgroundColor: "#ffffff",
                                borderColor: "#cbd5e1",
                                borderRadius: "10px",
                                color: "#0f172a",
                                fontSize: 12,
                              }}
                            />
                          </PieChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </AppShell>
  );
}
