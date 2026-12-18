from pathlib import Path
import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.models import (
    AuditLog,
    Dashboard,
    Dataset,
    User,
    Widget,
    Workspace,
    WorkspaceMember,
)
from app.services.data_engine import profile_dataframe


def seed_initial_data(db: Session) -> None:
    if db.query(User).first() is not None:
        return

    settings = get_settings()
    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)

    # 1. Seed Users (Admin, Analyst, Viewer)
    admin = User(
        email="admin@aetherlytics.io",
        full_name="Elena Vance (Admin)",
        hashed_password=hash_password("Admin@12345"),
        role="admin",
        auth_provider="local",
    )
    analyst = User(
        email="analyst@aetherlytics.io",
        full_name="Marcus Chen (Analyst)",
        hashed_password=hash_password("Analyst@12345"),
        role="analyst",
        auth_provider="local",
    )
    viewer = User(
        email="viewer@aetherlytics.io",
        full_name="Sophia Patel (Viewer)",
        hashed_password=hash_password("Viewer@12345"),
        role="viewer",
        auth_provider="local",
    )
    db.add_all([admin, analyst, viewer])
    db.flush()

    # 2. Default Workspace
    workspace = Workspace(
        name="Global Enterprise Analytics",
        slug="global-enterprise",
        description="Primary corporate analytics workspace for revenue, product telemetry, and ML forecasting.",
        owner_id=admin.id,
    )
    db.add(workspace)
    db.flush()

    for u in (admin, analyst, viewer):
        db.add(WorkspaceMember(workspace_id=workspace.id, user_id=u.id, role=u.role))

    # 3. Sample Dataset 1: SaaS Revenue Metrics
    rng = np.random.default_rng(42)
    months = pd.date_range("2025-07-01", periods=18, freq="MS")
    regions = ["North America", "Europe", "APAC", "LATAM"]
    segments = ["Enterprise", "Mid-Market"]
    rows = []
    for idx, m in enumerate(months):
        for r_idx, reg in enumerate(regions):
            base_mrr = (180000 - r_idx * 32000) * (1 + idx * 0.032) + rng.normal(0, 6500)
            mrr = round(max(base_mrr, 25000), 2)
            rows.append({
                "month": m.strftime("%Y-%m-%d"),
                "region": reg,
                "segment": segments[(idx + r_idx) % 2],
                "mrr": mrr,
                "arr": round(mrr * 12, 2),
                "new_customers": int(max(5, 42 - r_idx * 6 + idx * 1.4 + rng.integers(-4, 6))),
                "churn_rate_pct": round(max(0.8, 3.1 - idx * 0.05 + rng.normal(0, 0.25)), 2),
                "cac": round(max(450, 1250 - r_idx * 110 + rng.normal(0, 65)), 2),
                "ltv": round(max(4000, 18500 + idx * 240 + rng.normal(0, 600)), 2),
            })

    df_rev = pd.DataFrame(rows)
    rev_path = upload_dir / "saas_revenue_metrics.csv"
    df_rev.to_csv(rev_path, index=False)
    q_rev, p_rev = profile_dataframe(df_rev)

    ds_rev = Dataset(
        workspace_id=workspace.id,
        name="Global SaaS Revenue Metrics",
        table_name="saas_revenue_metrics",
        description="Monthly recurring revenue, ARR, customer acquisition cost, and churn across global regions.",
        file_path=str(rev_path),
        file_format="csv",
        file_size_bytes=rev_path.stat().st_size,
        row_count=len(df_rev),
        column_count=len(df_rev.columns),
        quality_score=q_rev,
        profile_json=p_rev,
        created_by_id=admin.id,
    )

    # 4. Sample Dataset 2: Cloud Telemetry & Anomalies
    ts_range = pd.date_range("2026-11-01", periods=60, freq="D")
    services = ["auth-gateway", "query-engine", "ml-scorer"]
    tel_rows = []
    for i, ts in enumerate(ts_range):
        lat = 42.0 + rng.normal(0, 4.5)
        err = 0.35 + abs(rng.normal(0, 0.12))
        cpu = 48.0 + rng.normal(0, 6.0)
        rpm = 12400 + int(rng.normal(0, 800))
        # Inject realistic incident spikes
        if i in (18, 44):
            lat *= 5.8
            err = 8.4
            cpu = 96.5
            rpm = 29500
        tel_rows.append({
            "date": ts.strftime("%Y-%m-%d"),
            "service": services[i % len(services)],
            "requests_per_min": rpm,
            "latency_ms": round(lat, 2),
            "error_rate_pct": round(err, 2),
            "cpu_pct": round(min(99.9, max(5.0, cpu)), 2),
        })

    df_tel = pd.DataFrame(tel_rows)
    tel_path = upload_dir / "cloud_telemetry.csv"
    df_tel.to_csv(tel_path, index=False)
    q_tel, p_tel = profile_dataframe(df_tel)

    ds_tel = Dataset(
        workspace_id=workspace.id,
        name="Cloud Infrastructure Telemetry",
        table_name="cloud_telemetry",
        description="Daily microservice latency, throughput, CPU utilization, and error rates with incident spikes.",
        file_path=str(tel_path),
        file_format="csv",
        file_size_bytes=tel_path.stat().st_size,
        row_count=len(df_tel),
        column_count=len(df_tel.columns),
        quality_score=q_tel,
        profile_json=p_tel,
        created_by_id=admin.id,
    )
    db.add_all([ds_rev, ds_tel])
    db.flush()

    # 5. Executive Dashboard
    dashboard = Dashboard(
        workspace_id=workspace.id,
        name="Executive Revenue & Operations",
        description="Live KPIs, regional MRR breakdown, and monthly growth trajectory.",
        is_public=True,
        created_by_id=admin.id,
    )
    db.add(dashboard)
    db.flush()

    widgets = [
        Widget(
            dashboard_id=dashboard.id,
            title="Latest Monthly Recurring Revenue",
            widget_type="kpi",
            dataset_id=ds_rev.id,
            sql_query="SELECT ROUND(SUM(mrr), 0) AS value FROM saas_revenue_metrics WHERE month = (SELECT MAX(month) FROM saas_revenue_metrics)",
            config_json={"prefix": "$", "subtitle": "Latest closed month across all regions"},
            position_order=1,
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Average Churn Rate (%)",
            widget_type="kpi",
            dataset_id=ds_rev.id,
            sql_query="SELECT ROUND(AVG(churn_rate_pct), 2) AS value FROM saas_revenue_metrics",
            config_json={"suffix": "%", "subtitle": "18-month rolling average"},
            position_order=2,
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Monthly MRR Growth Trajectory",
            widget_type="area",
            dataset_id=ds_rev.id,
            sql_query="SELECT month, ROUND(SUM(mrr), 0) AS total_mrr, SUM(new_customers) AS new_customers FROM saas_revenue_metrics GROUP BY month ORDER BY month",
            config_json={"xKey": "month", "yKey": "total_mrr"},
            position_order=3,
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Revenue by Region",
            widget_type="bar",
            dataset_id=ds_rev.id,
            sql_query="SELECT region, ROUND(SUM(mrr), 0) AS total_mrr, ROUND(AVG(ltv), 0) AS avg_ltv FROM saas_revenue_metrics GROUP BY region ORDER BY total_mrr DESC",
            config_json={"xKey": "region", "yKey": "total_mrr"},
            position_order=4,
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Customer Acquisition by Segment",
            widget_type="pie",
            dataset_id=ds_rev.id,
            sql_query="SELECT segment AS name, SUM(new_customers) AS value FROM saas_revenue_metrics GROUP BY segment",
            config_json={"nameKey": "name", "valueKey": "value"},
            position_order=5,
        ),
    ]
    db.add_all(widgets)

    db.add(AuditLog(
        user_id=admin.id,
        user_email=admin.email,
        action="system.seed",
        resource_type="workspace",
        resource_id=workspace.id,
        details_json={"datasets": 2, "dashboards": 1},
    ))
    db.commit()
