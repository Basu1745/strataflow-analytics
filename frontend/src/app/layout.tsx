import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";

export const metadata: Metadata = {
  title: "Strataflow Analytics | Enterprise Data & BI Platform",
  description:
    "Enterprise data analysis platform with RBAC authentication, DuckDB SQL workbench, automated profiling, ML anomaly detection, forecasting, and audit governance.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#f4f7fb] text-slate-900">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
