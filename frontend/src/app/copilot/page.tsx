"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Send, Sparkles, Terminal } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const SAMPLE_QUESTIONS = [
  "Compare total mrr by region",
  "Show mrr growth trend over time",
  "What is the average churn_rate_pct by segment?",
  "Show average latency_ms by service",
];

export default function CopilotPage() {
  const { activeWorkspace } = useAuth();
  const [datasets, setDatasets] = useState<any[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState<any | null>(null);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiFetch<any[]>(`/datasets?workspace_id=${activeWorkspace.id}`).then((list) => {
      setDatasets(list);
      if (list.length > 0) setDatasetId(list[0].id);
    });
  }, [activeWorkspace?.id]);

  const ask = async (qText?: string) => {
    const query = (qText ?? question).trim();
    if (!query || !activeWorkspace || !datasetId) return;
    if (qText) setQuestion(qText);
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch("/copilot/ask", {
        method: "POST",
        body: JSON.stringify({
          workspace_id: activeWorkspace.id,
          dataset_id: datasetId,
          question: query,
        }),
      });
      setAnswer(res);
    } catch (err: any) {
      setError(err.message || "Copilot request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-600 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              Natural Language → DuckDB SQL + Auto-Chart
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              AI Data Copilot
            </h1>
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

        {/* Ask Bar */}
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything about your data in plain English..."
              className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {loading ? "Analyzing..." : "Ask Copilot"}
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {SAMPLE_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => ask(q)}
                className="px-3 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-medium text-blue-700 transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-600">
            {error}
          </div>
        )}

        {answer && (
          <div className="space-y-5">
            {/* Executive Summary + Generated SQL */}
            <div className="glass-card rounded-2xl p-5 space-y-3">
              <div className="text-sm font-semibold text-slate-900">Executive Insight</div>
              <p className="text-sm text-slate-700 leading-relaxed">{answer.summary}</p>
              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  <Terminal className="w-3.5 h-3.5 text-blue-600" />
                  Generated DuckDB SQL ({answer.result.execution_ms} ms)
                </div>
                <pre className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-blue-700 overflow-x-auto">
                  {answer.sql}
                </pre>
              </div>
            </div>

            {/* Auto-Selected Visualization */}
            {answer.chart_type === "bar" || answer.chart_type === "area" ? (
              <div className="glass-card rounded-2xl p-5">
                <h3 className="text-sm font-semibold text-slate-900 mb-4">
                  Auto-Generated Visualization ({answer.chart_type.toUpperCase()})
                </h3>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {answer.chart_type === "area" ? (
                      <AreaChart data={answer.result.rows}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey={answer.x_key} stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey={answer.y_key}
                          stroke="#2563eb"
                          fill="#2563eb"
                          fillOpacity={0.2}
                        />
                      </AreaChart>
                    ) : (
                      <BarChart data={answer.result.rows}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey={answer.x_key} stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} />
                        <Tooltip />
                        <Bar dataKey={answer.y_key} fill="#2563eb" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
