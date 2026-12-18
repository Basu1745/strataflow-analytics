"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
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
import { Activity, Lock } from "lucide-react";
import { API_BASE } from "@/lib/api";

export default function PublicSharePage() {
  const params = useParams<{ token: string }>();
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!params?.token) return;
    fetch(`${API_BASE}/dashboards/public/${params.token}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).detail || "Invalid share link");
        return res.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [params?.token]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] p-6">
        <div className="glass-card rounded-2xl p-8 max-w-md text-center space-y-2">
          <Lock className="w-8 h-8 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Portal Unavailable</h1>
          <p className="text-xs text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-blue-600 text-sm">
        Loading shared executive portal...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900 p-6 sm:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#2563eb] flex items-center justify-center text-white shadow-md">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">{data.dashboard.name}</h1>
              <p className="text-xs text-slate-500">
                {data.label} · Scope: <span className="font-semibold text-blue-600">{data.rls_scope}</span>
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700">
            Read-Only Client Portal
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.widgets
            .filter((w: any) => w.widget_type === "kpi")
            .map((w: any) => {
              const row = w.data.rows[0] || {};
              const val = row.value ?? Object.values(row)[0] ?? "--";
              return (
                <div key={w.id} className="glass-card rounded-2xl p-5">
                  <div className="text-xs text-slate-500">{w.title}</div>
                  <div className="text-3xl font-bold text-slate-900 mt-2 tabular-nums">
                    {w.config_json.prefix || ""}
                    {typeof val === "number" ? val.toLocaleString() : String(val)}
                    {w.config_json.suffix || ""}
                  </div>
                </div>
              );
            })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {data.widgets
            .filter((w: any) => w.widget_type === "area" || w.widget_type === "bar")
            .map((w: any) => {
              const xKey = w.config_json.xKey || w.data.columns[0];
              const yKey = w.config_json.yKey || w.data.columns[1];
              return (
                <div key={w.id} className="glass-card rounded-2xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 mb-4">{w.title}</h3>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {w.widget_type === "area" ? (
                        <AreaChart data={w.data.rows}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey={xKey} stroke="#64748b" fontSize={11} />
                          <YAxis stroke="#64748b" fontSize={11} />
                          <Tooltip />
                          <Area type="monotone" dataKey={yKey} stroke="#2563eb" fill="#2563eb" fillOpacity={0.2} />
                        </AreaChart>
                      ) : (
                        <BarChart data={w.data.rows}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey={xKey} stroke="#64748b" fontSize={11} />
                          <YAxis stroke="#64748b" fontSize={11} />
                          <Tooltip />
                          <Bar dataKey={yKey} fill="#2563eb" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
