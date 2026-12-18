"use client";

import { useEffect, useState } from "react";
import { Clock, Download, Play, Table as TableIcon } from "lucide-react";
import AppShell from "@/components/AppShell";
import { API_BASE, apiFetch, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function SqlWorkbenchPage() {
  const { activeWorkspace } = useAuth();
  const [datasets, setDatasets] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [sql, setSql] = useState(
    "SELECT region, COUNT(*) AS months, ROUND(SUM(mrr), 2) AS total_mrr, ROUND(AVG(churn_rate_pct), 2) AS avg_churn\nFROM saas_revenue_metrics\nGROUP BY region\nORDER BY total_mrr DESC"
  );
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);

  const loadMeta = async () => {
    if (!activeWorkspace) return;
    const [ds, hist] = await Promise.all([
      apiFetch<any[]>(`/datasets?workspace_id=${activeWorkspace.id}`),
      apiFetch<any[]>(`/sql/history?workspace_id=${activeWorkspace.id}&limit=10`),
    ]);
    setDatasets(ds);
    setHistory(hist);
  };

  useEffect(() => {
    loadMeta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace?.id]);

  const runQuery = async () => {
    if (!activeWorkspace || !sql.trim()) return;
    setError("");
    setRunning(true);
    try {
      const res = await apiFetch<any>("/sql/execute", {
        method: "POST",
        body: JSON.stringify({ workspace_id: activeWorkspace.id, sql }),
      });
      setResult(res);
      await loadMeta();
    } catch (err: any) {
      setError(err.message || "Query execution failed");
    } finally {
      setRunning(false);
    }
  };

  const exportCsv = async () => {
    if (!activeWorkspace) return;
    const token = getAccessToken();
    const res = await fetch(`${API_BASE}/sql/export-csv`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ workspace_id: activeWorkspace.id, sql }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "query_export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              DuckDB SQL Studio
            </h1>
            <p className="text-sm text-slate-500">
              Execute high-speed analytical SQL directly across workspace datasets
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={exportCsv}
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-blue-700 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              onClick={runQuery}
              disabled={running}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? "Running..." : "Run Query"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Available Tables
            </div>
            <div className="space-y-3">
              {datasets.map((ds) => (
                <div key={ds.id} className="space-y-1">
                  <button
                    onClick={() => setSql(`SELECT * FROM ${ds.table_name} LIMIT 100`)}
                    className="flex items-center gap-2 text-xs font-mono font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    <TableIcon className="w-3.5 h-3.5" />
                    {ds.table_name}
                  </button>
                  <div className="pl-5 space-y-0.5">
                    {(ds.profile_json?.columns || []).map((c: any) => (
                      <div key={c.name} className="text-[11px] text-slate-600 flex justify-between">
                        <span className="font-mono">{c.name}</span>
                        <span className="text-slate-400">{c.inferred_type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {history.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="w-3.5 h-3.5" />
                  Recent Queries
                </div>
                {history.slice(0, 5).map((h) => (
                  <button
                    key={h.id}
                    onClick={() => setSql(h.sql_query)}
                    className="w-full text-left p-2 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-[11px] font-mono text-slate-700 truncate cursor-pointer"
                  >
                    {h.sql_query}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-3 space-y-4">
            <textarea
              rows={7}
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              spellCheck={false}
              className="w-full font-mono text-sm bg-white border border-slate-200 focus:border-blue-500 rounded-2xl p-4 text-slate-800 shadow-xs focus:outline-none"
            />

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-600">
                {error}
              </div>
            )}

            {result && (
              <div className="glass-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                  <span>
                    Returned <strong className="text-slate-900">{result.row_count}</strong> rows
                    {result.truncated ? " (showing first 500)" : ""}
                  </span>
                  <span>Execution time: {result.execution_ms} ms</span>
                </div>
                <div className="overflow-x-auto max-h-96">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        {result.columns.map((c: string) => (
                          <th key={c} className="py-2 pr-4 font-mono">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.rows.map((row: any, idx: number) => (
                        <tr key={idx}>
                          {result.columns.map((c: string) => (
                            <td key={c} className="py-1.5 pr-4 text-slate-700 whitespace-nowrap tabular-nums">
                              {row[c] === null ? "null" : String(row[c])}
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
        </div>
      </div>
    </AppShell>
  );
}
