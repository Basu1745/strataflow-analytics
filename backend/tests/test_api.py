import io
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

# Use an isolated temporary database for tests
_tmp_dir = tempfile.mkdtemp(prefix="aether_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_tmp_dir, 'test.db')}"
os.environ["UPLOAD_DIR"] = os.path.join(_tmp_dir, "uploads")
os.environ["SECRET_KEY"] = "test-secret-key-for-enterprise-ci-only"

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, email: str, password: str) -> dict:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()


def test_health(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"


def test_auth_rbac_and_registration(client: TestClient):
    # Admin login
    admin_data = _login(client, "admin@aetherlytics.io", "Admin@12345")
    admin_headers = {"Authorization": f"Bearer {admin_data['access_token']}"}
    assert admin_data["user"]["role"] == "admin"

    # Viewer login & RBAC check
    viewer_data = _login(client, "viewer@aetherlytics.io", "Viewer@12345")
    viewer_headers = {"Authorization": f"Bearer {viewer_data['access_token']}"}

    # Viewer cannot list all users (admin only)
    res_users = client.get("/api/v1/users", headers=viewer_headers)
    assert res_users.status_code == 403

    # Admin can list all users
    res_users_admin = client.get("/api/v1/users", headers=admin_headers)
    assert res_users_admin.status_code == 200
    assert len(res_users_admin.json()) >= 3

    # Register new user
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "new.analyst@corp.io", "full_name": "New Analyst", "password": "Password@123"},
    )
    assert reg.status_code == 201
    assert reg.json()["user"]["role"] == "analyst"

    # Refresh token works
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": reg.json()["refresh_token"]})
    assert ref.status_code == 200
    assert "access_token" in ref.json()


def test_datasets_sql_ml_and_dashboards(client: TestClient):
    admin_data = _login(client, "admin@aetherlytics.io", "Admin@12345")
    headers = {"Authorization": f"Bearer {admin_data['access_token']}"}

    ws_list = client.get("/api/v1/workspaces", headers=headers).json()
    assert len(ws_list) >= 1
    ws_id = ws_list[0]["id"]

    # Seeded datasets exist
    datasets = client.get(f"/api/v1/datasets?workspace_id={ws_id}", headers=headers).json()
    assert len(datasets) >= 2
    rev_ds = next(d for d in datasets if d["table_name"] == "saas_revenue_metrics")
    tel_ds = next(d for d in datasets if d["table_name"] == "cloud_telemetry")

    # Upload a custom CSV dataset
    csv_bytes = b"region,sales,units\nUS,1000,10\nEU,2500,22\nAPAC,1800,15\n"
    up = client.post(
        "/api/v1/datasets/upload",
        headers=headers,
        data={"workspace_id": ws_id, "name": "Regional Sales", "description": "Test upload"},
        files={"file": ("regional_sales.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up.status_code == 201, up.text
    assert up.json()["row_count"] == 3
    assert up.json()["quality_score"] == 100.0

    # Execute SQL Workbench query
    sql_res = client.post(
        "/api/v1/sql/execute",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "sql": "SELECT region, ROUND(SUM(mrr), 2) AS total_mrr FROM saas_revenue_metrics GROUP BY region ORDER BY total_mrr DESC",
        },
    )
    assert sql_res.status_code == 200, sql_res.text
    assert sql_res.json()["row_count"] == 4

    # Read-only SQL guard rejects DROP
    bad_sql = client.post(
        "/api/v1/sql/execute",
        headers=headers,
        json={"workspace_id": ws_id, "sql": "DROP TABLE saas_revenue_metrics"},
    )
    assert bad_sql.status_code == 400

    # ML Anomaly Detection on cloud_telemetry
    anom = client.post(
        "/api/v1/ml/anomalies",
        headers=headers,
        json={
            "dataset_id": tel_ds["id"],
            "feature_columns": ["latency_ms", "error_rate_pct", "cpu_pct"],
            "contamination": 0.05,
        },
    )
    assert anom.status_code == 200, anom.text
    assert anom.json()["anomaly_count"] >= 1

    # ML Forecast on saas_revenue_metrics
    fc = client.post(
        "/api/v1/ml/forecast",
        headers=headers,
        json={
            "dataset_id": rev_ds["id"],
            "date_column": "month",
            "target_column": "mrr",
            "periods": 4,
        },
    )
    assert fc.status_code == 200, fc.text
    assert len(fc.json()["series"]) > 18

    # Execute auto-generated & seeded Executive Dashboards
    dashes = client.get(f"/api/v1/dashboards?workspace_id={ws_id}", headers=headers).json()
    assert len(dashes) >= 2
    auto_dash = next(d for d in dashes if "Auto Insights" in d["name"])
    exec_auto = client.get(f"/api/v1/dashboards/{auto_dash['id']}/execute", headers=headers)
    assert exec_auto.status_code == 200
    assert len(exec_auto.json()["widgets"]) >= 5

    seeded_dash = next(d for d in dashes if d["name"] == "Executive Revenue & Operations")
    exec_dash = client.get(f"/api/v1/dashboards/{seeded_dash['id']}/execute", headers=headers)
    assert exec_dash.status_code == 200
    assert len(exec_dash.json()["widgets"]) == 5

    # Audit logs recorded
    audits = client.get("/api/v1/governance/audit-logs", headers=headers)
    assert audits.status_code == 200
    assert len(audits.json()) > 0


def test_copilot_autoclean_simulator_connectors_alerts_rls_and_share(client: TestClient):
    admin_data = _login(client, "admin@aetherlytics.io", "Admin@12345")
    headers = {"Authorization": f"Bearer {admin_data['access_token']}"}
    ws_id = client.get("/api/v1/workspaces", headers=headers).json()[0]["id"]
    datasets = client.get(f"/api/v1/datasets?workspace_id={ws_id}", headers=headers).json()
    rev_ds = next(d for d in datasets if d["table_name"] == "saas_revenue_metrics")
    tel_ds = next(d for d in datasets if d["table_name"] == "cloud_telemetry")

    # 1. AI Copilot NL-to-SQL
    cop = client.post(
        "/api/v1/copilot/ask",
        headers=headers,
        json={"workspace_id": ws_id, "dataset_id": rev_ds["id"], "question": "Compare total mrr by region"},
    )
    assert cop.status_code == 200, cop.text
    assert cop.json()["chart_type"] == "bar"
    assert len(cop.json()["result"]["rows"]) == 4

    # 2. One-Click Auto-Clean on dirty CSV
    dirty_csv = b"region,sales\nUS,100\nUS,100\nEU,\n"
    up = client.post(
        "/api/v1/datasets/upload",
        headers=headers,
        data={"workspace_id": ws_id, "name": "Dirty Sales"},
        files={"file": ("dirty.csv", io.BytesIO(dirty_csv), "text/csv")},
    )
    assert up.status_code == 201
    dirty_id = up.json()["id"]
    clean_res = client.post(f"/api/v1/datasets/{dirty_id}/auto-clean", headers=headers)
    assert clean_res.status_code == 200, clean_res.text
    assert clean_res.json()["report"]["duplicates_removed"] == 1
    assert clean_res.json()["report"]["nulls_filled"] == 1
    assert clean_res.json()["report"]["quality_after"] == 100.0

    # 3. What-If Scenario Simulator
    sim = client.post(
        "/api/v1/ml/simulate",
        headers=headers,
        json={
            "dataset_id": rev_ds["id"],
            "date_column": "month",
            "target_column": "mrr",
            "growth_delta_pct": 3.0,
            "churn_delta_pct": -1.0,
            "months": 6,
        },
    )
    assert sim.status_code == 200, sim.text
    assert len(sim.json()["projection"]) == 6
    assert sim.json()["net_impact"] > 0

    # 4. External Connector + Sync
    conn = client.post(
        "/api/v1/connectors",
        headers=headers,
        json={"workspace_id": ws_id, "name": "Prod Billing", "connector_type": "stripe"},
    )
    assert conn.status_code == 201
    sync = client.post(f"/api/v1/connectors/{conn.json()['id']}/sync", headers=headers)
    assert sync.status_code == 200
    assert sync.json()["rows"] == 4

    # 5. Proactive Anomaly Alert Rule + Test Dispatch
    alert = client.post(
        "/api/v1/alerts",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "dataset_id": tel_ds["id"],
            "name": "Latency Spike Alert",
            "feature_columns": ["latency_ms", "error_rate_pct"],
            "channel": "email",
            "target": "ops@aetherlytics.io",
        },
    )
    assert alert.status_code == 201
    test_alert = client.post(f"/api/v1/alerts/{alert.json()['id']}/test", headers=headers)
    assert test_alert.status_code == 200
    assert test_alert.json()["anomaly_count"] >= 1

    # 6. Row-Level Security (RLS) enforcement for viewer
    rls = client.post(
        "/api/v1/governance/rls",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "dataset_id": rev_ds["id"],
            "user_email": "viewer@aetherlytics.io",
            "filter_column": "region",
            "filter_value": "Europe",
        },
    )
    assert rls.status_code == 201
    viewer_data = _login(client, "viewer@aetherlytics.io", "Viewer@12345")
    v_headers = {"Authorization": f"Bearer {viewer_data['access_token']}"}
    v_sql = client.post(
        "/api/v1/sql/execute",
        headers=v_headers,
        json={"workspace_id": ws_id, "sql": "SELECT DISTINCT region FROM saas_revenue_metrics"},
    )
    assert v_sql.status_code == 200
    assert v_sql.json()["rows"] == [{"region": "Europe"}]

    # 7. Branded Public Share Link with RLS
    dashes = client.get(f"/api/v1/dashboards?workspace_id={ws_id}", headers=headers).json()
    share = client.post(
        f"/api/v1/dashboards/{dashes[0]['id']}/share",
        headers=headers,
        json={"label": "Europe Board Portal", "rls_filter_column": "region", "rls_filter_value": "Europe"},
    )
    assert share.status_code == 201
    pub = client.get(f"/api/v1/dashboards/public/{share.json()['token']}")
    assert pub.status_code == 200
    assert pub.json()["rls_scope"] == "region = Europe"


def test_isolated_owner_console(client: TestClient):
    # Normal admin token cannot access owner console
    admin_data = _login(client, "admin@aetherlytics.io", "Admin@12345")
    admin_headers = {"Authorization": f"Bearer {admin_data['access_token']}"}
    denied = client.get("/api/v1/owner/overview", headers=admin_headers)
    assert denied.status_code == 401

    # Owner login succeeds with dedicated credentials
    owner_login = client.post(
        "/api/v1/owner/login",
        json={"email": "owner@strataflow.io", "password": "OwnerMaster@2026"},
    )
    assert owner_login.status_code == 200, owner_login.text
    owner_headers = {"Authorization": f"Bearer {owner_login.json()['owner_token']}"}

    ov = client.get("/api/v1/owner/overview", headers=owner_headers)
    assert ov.status_code == 200
    assert ov.json()["summary"]["total_users"] >= 3
    assert len(ov.json()["workspaces"]) >= 1
