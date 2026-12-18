# Strataflow Analytics — Enterprise Data & BI Platform

An enterprise-grade data analysis platform built with **Next.js (TypeScript + Tailwind CSS)** and **FastAPI (Python 3.11 + DuckDB + scikit-learn + SQLAlchemy)**.

## Core Capabilities
- **Enterprise Authentication & RBAC**: JWT Access + Refresh tokens, bcrypt password hashing, and Role-Based Access Control (`admin`, `analyst`, `viewer`).
- **Multi-Tenant Workspaces**: Isolated workspaces with team membership and role assignments.
- **Dataset Ingestion & Automated Profiling**: Upload CSV, Excel (`.xlsx`), Parquet, or JSON files with automatic schema inference, quality scoring, null/uniqueness stats, and sample previews.
- **DuckDB SQL Workbench**: High-speed, read-only guarded analytical SQL execution across workspace datasets, query history, and CSV export.
- **ML & Statistical Insights**:
  - Isolation Forest Anomaly Detection
  - Time-Series Linear Trend Forecasting
  - Pearson Correlation Discovery
- **Interactive Executive Dashboards**: SQL-powered KPI cards and Recharts visualizations (Area, Bar, Line, Pie).
- **Governance & Compliance**: Immutable audit logs, scheduled report pipelines, and admin user management.

## Demo Accounts (Seeded Automatically)
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@aetherlytics.io` | `Admin@12345` |
| **Analyst** | `analyst@aetherlytics.io` | `Analyst@12345` |
| **Viewer** | `viewer@aetherlytics.io` | `Viewer@12345` |

## Local Development

### 1. Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
API Docs: `http://localhost:8000/docs`

### 2. Frontend (Next.js)
```powershell
cd frontend
npm run dev
```
Web App: `http://localhost:3000`

## Production Deployment (Global / World-Ready)
Use `docker-compose.yml` to run **PostgreSQL 16 + Redis 7 + FastAPI + Next.js** behind your domain's TLS reverse proxy (Caddy, Nginx, Cloudflare, AWS ALB, or Fly.io/Render/Railway):
```bash
SECRET_KEY=$(openssl rand -hex 32) NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api/v1 docker compose up -d --build
```
