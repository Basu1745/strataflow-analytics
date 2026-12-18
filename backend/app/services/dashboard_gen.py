from typing import List

from sqlalchemy.orm import Session

from app.models.models import Dashboard, Dataset, User, Widget


def generate_dashboard_for_dataset(
    db: Session,
    dataset: Dataset,
    user: User,
) -> Dashboard:
    cols = dataset.profile_json.get("columns", [])
    tbl = dataset.table_name

    numeric_cols: List[str] = [c["name"] for c in cols if c.get("inferred_type") == "numeric"]
    cat_cols: List[str] = [
        c["name"]
        for c in cols
        if c.get("inferred_type") == "categorical"
        and not any(k in c["name"].lower() for k in ("date", "month", "year", "time"))
    ]
    date_cols: List[str] = [
        c["name"]
        for c in cols
        if c.get("inferred_type") == "datetime"
        or any(k in c["name"].lower() for k in ("date", "month", "year", "time"))
    ]

    dash = Dashboard(
        workspace_id=dataset.workspace_id,
        name=f"{dataset.name} — Auto Insights",
        description=f"Automatically generated KPIs and charts for {dataset.table_name}.",
        is_public=False,
        created_by_id=user.id,
    )
    db.add(dash)
    db.flush()

    widgets: List[Widget] = []
    pos = 1

    primary_num = numeric_cols[0] if numeric_cols else None
    secondary_num = numeric_cols[1] if len(numeric_cols) > 1 else None

    # 1. KPI Cards
    widgets.append(
        Widget(
            dashboard_id=dash.id,
            title="Total Records",
            widget_type="kpi",
            dataset_id=dataset.id,
            sql_query=f"SELECT COUNT(*) AS value FROM {tbl}",
            config_json={"subtitle": f"Rows in {tbl}"},
            position_order=pos,
        )
    )
    pos += 1

    if primary_num:
        is_currency = any(k in primary_num.lower() for k in ("rev", "mrr", "arr", "sales", "price", "cost", "amount", "usd"))
        widgets.append(
            Widget(
                dashboard_id=dash.id,
                title=f"Total {primary_num.replace('_', ' ').title()}",
                widget_type="kpi",
                dataset_id=dataset.id,
                sql_query=f"SELECT ROUND(SUM({primary_num}), 2) AS value FROM {tbl}",
                config_json={"prefix": "$" if is_currency else "", "subtitle": f"Sum of {primary_num}"},
                position_order=pos,
            )
        )
        pos += 1

        widgets.append(
            Widget(
                dashboard_id=dash.id,
                title=f"Average {primary_num.replace('_', ' ').title()}",
                widget_type="kpi",
                dataset_id=dataset.id,
                sql_query=f"SELECT ROUND(AVG({primary_num}), 2) AS value FROM {tbl}",
                config_json={"prefix": "$" if is_currency else "", "subtitle": f"Mean {primary_num}"},
                position_order=pos,
            )
        )
        pos += 1

    if secondary_num:
        is_curr2 = any(k in secondary_num.lower() for k in ("rev", "mrr", "arr", "sales", "price", "cost", "amount", "usd"))
        widgets.append(
            Widget(
                dashboard_id=dash.id,
                title=f"Total {secondary_num.replace('_', ' ').title()}",
                widget_type="kpi",
                dataset_id=dataset.id,
                sql_query=f"SELECT ROUND(SUM({secondary_num}), 2) AS value FROM {tbl}",
                config_json={"prefix": "$" if is_curr2 else "", "subtitle": f"Sum of {secondary_num}"},
                position_order=pos,
            )
        )
        pos += 1

    # 2. Time-Series Area Chart
    if date_cols and primary_num:
        d_col = date_cols[0]
        widgets.append(
            Widget(
                dashboard_id=dash.id,
                title=f"{primary_num.replace('_', ' ').title()} Over Time",
                widget_type="area",
                dataset_id=dataset.id,
                sql_query=f"SELECT {d_col}, ROUND(SUM({primary_num}), 2) AS total_val FROM {tbl} GROUP BY {d_col} ORDER BY {d_col} ASC LIMIT 120",
                config_json={"xKey": d_col, "yKey": "total_val"},
                position_order=pos,
            )
        )
        pos += 1

    # 3. Categorical Bar Chart
    if cat_cols and primary_num:
        c_col = cat_cols[0]
        widgets.append(
            Widget(
                dashboard_id=dash.id,
                title=f"{primary_num.replace('_', ' ').title()} by {c_col.replace('_', ' ').title()}",
                widget_type="bar",
                dataset_id=dataset.id,
                sql_query=f"SELECT COALESCE(CAST({c_col} AS VARCHAR), 'Unknown') AS {c_col}, ROUND(SUM({primary_num}), 2) AS total_val FROM {tbl} GROUP BY {c_col} ORDER BY total_val DESC LIMIT 12",
                config_json={"xKey": c_col, "yKey": "total_val"},
                position_order=pos,
            )
        )
        pos += 1

    # 4. Categorical Pie Chart
    if len(cat_cols) > 1 and primary_num:
        c2_col = cat_cols[1]
        widgets.append(
            Widget(
                dashboard_id=dash.id,
                title=f"{primary_num.replace('_', ' ').title()} Share by {c2_col.replace('_', ' ').title()}",
                widget_type="pie",
                dataset_id=dataset.id,
                sql_query=f"SELECT COALESCE(CAST({c2_col} AS VARCHAR), 'Unknown') AS name, ROUND(SUM({primary_num}), 2) AS value FROM {tbl} GROUP BY {c2_col} ORDER BY value DESC LIMIT 8",
                config_json={"nameKey": "name", "valueKey": "value"},
                position_order=pos,
            )
        )
        pos += 1
    elif cat_cols:
        c_col = cat_cols[0]
        widgets.append(
            Widget(
                dashboard_id=dash.id,
                title=f"Distribution by {c_col.replace('_', ' ').title()}",
                widget_type="pie",
                dataset_id=dataset.id,
                sql_query=f"SELECT COALESCE(CAST({c_col} AS VARCHAR), 'Unknown') AS name, COUNT(*) AS value FROM {tbl} GROUP BY {c_col} ORDER BY value DESC LIMIT 8",
                config_json={"nameKey": "name", "valueKey": "value"},
                position_order=pos,
            )
        )

    db.add_all(widgets)
    db.commit()
    db.refresh(dash)
    return dash
