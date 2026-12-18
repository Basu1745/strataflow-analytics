"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Database, FileSpreadsheet, Sparkles, Trash2, UploadCloud } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function DatasetsPage() {
  const { activeWorkspace, user } = useAuth();
  const [datasets, setDatasets] = useState<any[]>([]);
  const [selected, setSelected] = useState<any | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [cleanReport, setCleanReport] = useState<any | null>(null);

  const loadDatasets = async () => {
    if (!activeWorkspace) return;
    const list = await apiFetch<any[]>(`/datasets?workspace_id=${activeWorkspace.id}`);
    setDatasets(list);
    if (list.length > 0 && !selected) setSelected(list[0]);
  };

  useEffect(() => {
    loadDatasets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace?.id]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !activeWorkspace) return;
    setError("");
    setUploading(true);
    try {
      const form = new FormData();
      form.append("workspace_id", activeWorkspace.id);
      if (name.trim()) form.append("name", name.trim());
      form.append("file", file);

      const created = await apiFetch<any>("/datasets/upload", {
        method: "POST",
        body: form,
      });
      setFile(null);
      setName("");
      await loadDatasets();
      setSelected(created);
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/datasets/${id}`, { method: "DELETE" });
    if (selected?.id === id) setSelected(null);
    await loadDatasets();
  };

  const handleAutoClean = async (id: string) => {
    const res = await apiFetch<{ dataset: any; report: any }>(`/datasets/${id}/auto-clean`, {
      method: "POST",
    });
    setCleanReport(res.report);
    setSelected(res.dataset);
    await loadDatasets();
  };

  const canWrite = user?.role === "admin" || user?.role === "analyst";

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Datasets & Automated Profiling
          </h1>
          <p className="text-sm text-slate-500">
            Ingest CSV, Excel, Parquet, or JSON files with instant schema inference and quality scoring
          </p>
        </div>

        {canWrite && (
          <form
            onSubmit={handleUpload}
            className="glass-card rounded-2xl p-5 flex flex-wrap items-end gap-4"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Dataset Name (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Q4 Enterprise Sales"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
            <div className="flex-1 min-w-[240px]">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Data File (.csv, .xlsx, .parquet, .json)
              </label>
              <input
                type="file"
                required
                accept=".csv,.xlsx,.xls,.parquet,.json"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold hover:file:bg-blue-100"
              />
            </div>
            <button
              type="submit"
              disabled={uploading || !file}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              {uploading ? "Profiling..." : "Upload & Profile"}
            </button>
            {error && <div className="w-full text-xs text-rose-600">{error}</div>}
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="glass-card rounded-2xl p-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-1">
              Workspace Tables ({datasets.length})
            </div>
            {datasets.map((ds) => (
              <div
                key={ds.id}
                onClick={() => setSelected(ds)}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selected?.id === ds.id
                    ? "bg-blue-50/90 border-blue-300 shadow-xs"
                    : "bg-slate-50/60 border-slate-200 hover:border-blue-200"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 truncate">{ds.name}</span>
                  </div>
                  {canWrite && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(ds.id);
                      }}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                  <span className="font-mono text-blue-600 font-medium">{ds.table_name}</span>
                  <span>{ds.row_count.toLocaleString()} rows</span>
                  <span>{ds.column_count} cols</span>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-2 space-y-5">
            {selected ? (
              <>
                <div className="glass-card rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{selected.name}</h2>
                      <p className="text-xs text-slate-500">
                        SQL Table: <code className="text-blue-600 font-semibold">{selected.table_name}</code> · Format:{" "}
                        {selected.file_format.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold tabular-nums">
                        <CheckCircle2 className="w-4 h-4" />
                        Quality Score: {selected.quality_score}%
                      </div>
                      {canWrite && (
                        <button
                          onClick={() => handleAutoClean(selected.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-semibold text-white shadow-md shadow-blue-600/20 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Auto-Clean
                        </button>
                      )}
                    </div>
                  </div>
                  {cleanReport && (
                    <div className="mb-4 p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
                      Auto-Cleaned: removed <strong>{cleanReport.duplicates_removed}</strong> duplicates, filled{" "}
                      <strong>{cleanReport.nulls_filled}</strong> missing values · Quality:{" "}
                      <strong>{cleanReport.quality_before}% → {cleanReport.quality_after}%</strong>
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3">Column</th>
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Null %</th>
                          <th className="py-2 pr-3">Unique</th>
                          <th className="py-2">Summary Stats</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(selected.profile_json?.columns || []).map((col: any) => (
                          <tr key={col.name}>
                            <td className="py-2 pr-3 font-mono font-medium text-slate-900">{col.name}</td>
                            <td className="py-2 pr-3">
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-100 text-blue-700 font-medium">
                                {col.inferred_type}
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-slate-600 tabular-nums">{col.null_pct}%</td>
                            <td className="py-2 pr-3 text-slate-600 tabular-nums">{col.unique_count}</td>
                            <td className="py-2 text-slate-500 tabular-nums">
                              {col.inferred_type === "numeric"
                                ? `min=${col.min}, max=${col.max}, mean=${col.mean}`
                                : col.top_values?.[0]
                                ? `top="${col.top_values[0].value}" (${col.top_values[0].count})`
                                : col.dtype}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="glass-card rounded-2xl p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                    <Database className="w-3.5 h-3.5 text-blue-600" />
                    Sample Preview (First 15 Rows)
                  </div>
                  <div className="overflow-x-auto max-h-72">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          {(selected.profile_json?.columns || []).map((c: any) => (
                            <th key={c.name} className="py-2 pr-4 font-mono">
                              {c.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(selected.profile_json?.sample_rows || []).map((row: any, idx: number) => (
                          <tr key={idx}>
                            {(selected.profile_json?.columns || []).map((c: any) => (
                              <td key={c.name} className="py-1.5 pr-4 text-slate-700 whitespace-nowrap tabular-nums">
                                {row[c.name] === null ? (
                                  <span className="text-slate-400 italic">null</span>
                                ) : (
                                  String(row[c.name])
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <div className="glass-card rounded-2xl p-10 text-center text-sm text-slate-500">
                Select a dataset or upload a new file to inspect its automated profile.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
