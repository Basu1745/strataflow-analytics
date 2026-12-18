"use client";

import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Grid3X3, TrendingUp } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function MlStudioPage() {
  const { activeWorkspace } = useAuth();
  const [datasets, setDatasets] = useState<any[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [selectedDs, setSelectedDs] = useState<any | null>(null);

  const [featureCols, setFeatureCols] = useState<string[]>([]);
  const [anomalyResult, setAnomalyResult] = useState<any | null>(null);

  const [dateCol, setDateCol] = useState("");
  const [targetCol, setTargetCol] = useState("");
  const [periods, setPeriods] = useState(6);
  const [forecastResult, setForecastResult] = useState<any | null>(null);

  const [corrResult, setCorrResult] = useState<any | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!activeWorkspace) return;
    apiFetch<any[]>(`/datasets?workspace_id=${activeWorkspace.id}`).then((list) => {
      setDatasets(list);
      if (list.length > 0) setDatasetId(list[0].id);
    });
  }, [activeWorkspace?.id]);

  useEffect(() => {
    const ds = datasets.find((d) => d.id === datasetId) || null;
    setSelectedDs(ds);
    setAnomalyResult(null);
    setForecastResult(null);
    setCorrResult(null);
    if (ds) {
      const cols = ds.profile_json?.columns || [];
      const nums = cols.filter((c: any) => c.inferred_type === "numeric").map((c: any) => c.name);
      const dates = cols
        .filter((c: any) => c.inferred_type === "datetime" || c.name.includes("date") || c.name.includes("month"))
        .map((c: any) => c.name);
      setFeatureCols(nums.slice(0, 3));
      setDateCol(dates[0] || cols[0]?.name || "");
      setTargetCol(nums[0] || "");
    }
  }, [datasetId, datasets]);

  const runAnomalies = async () => {
    setError("");
    try {
      const res = await apiFetch("/ml/anomalies", {
        method: "POST",
        body: JSON.stringify({
          dataset_id: datasetId,
          feature_columns: featureCols,
          contamination: 0.05,
        }),
      });
      setAnomalyResult(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const runForecast = async () => {
    setError("");
    try {
      const res = await apiFetch("/ml/forecast", {
        method: "POST",
        body: JSON.stringify({
          dataset_id: datasetId,
          date_column: dateCol,
          target_column: targetCol,
          periods,
        }),
      });
      setForecastResult(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const runCorrelations = async () => {
    setError("");
    try {
      const res = await apiFetch("/ml/correlations", {
        method: "POST",
        body: JSON.stringify({ dataset_id: datasetId }),
      });
      setCorrResult(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const numericCols = (selectedDs?.profile_json?.columns || []).filter(
    (c: any) => c.inferred_type === "numeric"
  );
  const allCols = selectedDs?.profile_json?.columns || [];

  const heatStyle = (v: number) => {
    const intensity = Math.min(1, Math.abs(v));
    if (v >= 0) {
      return {
        backgroundColor: `rgba(37, 99, 235, ${0.12 + intensity * 0.78})`,
        color: intensity > 0.5 ? "#ffffff" : "#1e3a8a",
      };
    }
    return {
      backgroundColor: `rgba(244, 63, 94, ${0.12 + intensity * 0.65})`,
      color: intensity > 0.5 ? "#ffffff" : "#9f1239",
    };
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              ML & Statistical Insights
            </h1>
            <p className="text-sm text-slate-500">
              Isolation Forest anomaly detection, time-series forecasting, and correlation matrices
            </p>
          </div>
          <select
            value={datasetId}
            onChange={(e) => setDatasetId(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 shadow-xs"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.table_name})
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-600">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-semibold text-slate-900">Isolation Forest Anomaly Detection</h2>
              </div>
              <button
                onClick={runAnomalies}
                disabled={featureCols.length === 0}
                className="px-3.5 py-1.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white shadow-md shadow-blue-600/20 cursor-pointer"
              >
                Detect Anomalies
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {numericCols.map((c: any) => {
                const active = featureCols.includes(c.name);
                return (
                  <button
                    key={c.name}
                    onClick={() =>
                      setFeatureCols((prev) =>
                        active ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono border cursor-pointer transition-colors ${
                      active
                        ? "bg-blue-50 border-blue-300 text-blue-700 font-semibold"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-200"
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>

            {anomalyResult && (
              <div className="space-y-3">
                <div className="text-xs text-slate-600">
                  Evaluated <strong>{anomalyResult.total_evaluated}</strong> rows · Found{" "}
                  <strong className="text-amber-600">{anomalyResult.anomaly_count}</strong> anomalies (
                  {anomalyResult.anomaly_rate_pct}%)
                </div>
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-1.5 pr-3">Score</th>
                        {featureCols.map((f) => (
                          <th key={f} className="py-1.5 pr-3 font-mono">
                            {f}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {anomalyResult.anomalies.map((row: any, i: number) => (
                        <tr key={i}>
                          <td className="py-1.5 pr-3 text-amber-600 font-semibold tabular-nums">
                            {row._anomaly_score}
                          </td>
                          {featureCols.map((f) => (
                            <td key={f} className="py-1.5 pr-3 text-slate-700 tabular-nums">
                              {String(row[f])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">Time-Series Trend Forecast</h2>
              </div>
              <button
                onClick={runForecast}
                className="px-3.5 py-1.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white shadow-md shadow-blue-600/20 cursor-pointer"
              >
                Run Forecast
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <select
                value={dateCol}
                onChange={(e) => setDateCol(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-xs text-slate-800"
              >
                {allCols.map((c: any) => (
                  <option key={c.name} value={c.name}>
                    Date: {c.name}
                  </option>
                ))}
              </select>
              <select
                value={targetCol}
                onChange={(e) => setTargetCol(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-xs text-slate-800"
              >
                {numericCols.map((c: any) => (
                  <option key={c.name} value={c.name}>
                    Target: {c.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={24}
                value={periods}
                onChange={(e) => setPeriods(Number(e.target.value))}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-xs text-slate-800"
              />
            </div>

            {forecastResult && (
              <div className="space-y-2">
                <div className="text-xs text-slate-500 tabular-nums">
                  R² Fit: <strong className="text-slate-900">{forecastResult.r2_score}</strong> · Trend
                  Slope: <strong className="text-blue-600">{forecastResult.slope_per_period}</strong> / period
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={forecastResult.series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" stroke="#64748b" fontSize={10} />
                      <YAxis stroke="#64748b" fontSize={10} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#ffffff",
                          borderColor: "#cbd5e1",
                          borderRadius: "10px",
                          fontSize: 12,
                        }}
                      />
                      <Legend />
                      <Line type="monotone" dataKey="actual" stroke="#2563eb" strokeWidth={2.5} name="Actual" />
                      <Line
                        type="monotone"
                        dataKey="predicted"
                        stroke="#0ea5e9"
                        strokeDasharray="5 5"
                        strokeWidth={2}
                        name="Trend / Forecast"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Grid3X3 className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Correlation Heatmap Matrix</h2>
            </div>
            <button
              onClick={runCorrelations}
              className="px-3.5 py-1.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white shadow-md shadow-blue-600/20 cursor-pointer"
            >
              Compute Matrix
            </button>
          </div>
          {corrResult && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-slate-400 font-mono" />
                    {corrResult.columns.map((c: string) => (
                      <th key={c} className="p-2 text-center text-slate-600 font-mono">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {corrResult.columns.map((rowCol: string, i: number) => (
                    <tr key={rowCol}>
                      <td className="p-2 font-mono text-slate-700 font-medium">{rowCol}</td>
                      {corrResult.matrix[i].map((val: number, j: number) => (
                        <td
                          key={j}
                          style={heatStyle(val)}
                          className="p-2 text-center font-mono font-semibold tabular-nums border border-white rounded-sm"
                        >
                          {val.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
