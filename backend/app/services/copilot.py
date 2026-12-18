import re
from typing import Any, Dict, List, Optional

from app.models.models import Dataset
from app.services.data_engine import execute_sql_on_datasets


def _pick_columns(ds: Dataset, question: str) -> Dict[str, Any]:
    cols = ds.profile_json.get("columns", [])
    q_low = question.lower()

    numeric_cols = [c["name"] for c in cols if c.get("inferred_type") == "numeric"]
    cat_cols = [c["name"] for c in cols if c.get("inferred_type") == "categorical"]
    date_cols = [
        c["name"]
        for c in cols
        if c.get("inferred_type") == "datetime"
        or any(k in c["name"].lower() for k in ("date", "month", "year", "time"))
    ]

    mentioned_num = [c for c in numeric_cols if c.lower().replace("_", " ") in q_low or c.lower() in q_low]
    mentioned_cat = [c for c in cat_cols if c.lower().replace("_", " ") in q_low or c.lower() in q_low]
    mentioned_date = [c for c in date_cols if c.lower().replace("_", " ") in q_low or c.lower() in q_low]

    target_num = mentioned_num[0] if mentioned_num else (numeric_cols[0] if numeric_cols else None)
    group_col = None
    if mentioned_cat:
        group_col = mentioned_cat[0]
    elif mentioned_date or any(w in q_low for w in ("trend", "over time", "monthly", "daily", "timeline", "growth")):
        group_col = date_cols[0] if date_cols else (cat_cols[0] if cat_cols else None)
    elif any(w in q_low for w in ("by ", "per ", "compare", "breakdown", "each", "top ", "region", "segment", "service")):
        group_col = cat_cols[0] if cat_cols else (date_cols[0] if date_cols else None)

    agg_fn = "SUM"
    if any(w in q_low for w in ("average", "avg", "mean")):
        agg_fn = "AVG"
    elif any(w in q_low for w in ("count", "how many")):
        agg_fn = "COUNT"
    elif any(w in q_low for w in ("max", "highest", "peak")):
        agg_fn = "MAX"
    elif any(w in q_low for w in ("min", "lowest")):
        agg_fn = "MIN"

    limit_match = re.search(r"\btop\s+(\d+)\b", q_low)
    limit_n = int(limit_match.group(1)) if limit_match else 50

    return {
        "target_num": target_num,
        "group_col": group_col,
        "agg_fn": agg_fn,
        "limit_n": limit_n,
        "is_time": group_col in date_cols if group_col else False,
    }


def ask_copilot(
    question: str,
    datasets: List[Dataset],
    primary_dataset: Dataset,
    rls_filters: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    plan = _pick_columns(primary_dataset, question)
    tbl = primary_dataset.table_name
    target = plan["target_num"]
    group_col = plan["group_col"]
    agg = plan["agg_fn"]

    if group_col and target:
        alias = f"{agg.lower()}_{target}"
        order_clause = f"ORDER BY {group_col} ASC" if plan["is_time"] else f"ORDER BY {alias} DESC"
        sql = (
            f"SELECT {group_col}, ROUND({agg}({target}), 2) AS {alias} "
            f"FROM {tbl} GROUP BY {group_col} {order_clause} LIMIT {plan['limit_n']}"
        )
        chart_type = "area" if plan["is_time"] else "bar"
        x_key, y_key = group_col, alias
    elif target and any(w in question.lower() for w in ("total", "sum", "average", "avg", "max", "min", "how many")):
        alias = f"{agg.lower()}_{target}"
        sql = f"SELECT ROUND({agg}({target}), 2) AS {alias} FROM {tbl}"
        chart_type = "kpi"
        x_key, y_key = alias, alias
    else:
        sql = f"SELECT * FROM {tbl} LIMIT 25"
        chart_type = "table"
        x_key, y_key = "", ""

    result = execute_sql_on_datasets(
        sql=sql,
        datasets=datasets,
        primary_dataset_id=primary_dataset.id,
        limit=200,
        rls_filters=rls_filters,
    )

    rows = result["rows"]
    if chart_type == "kpi" and rows:
        val = rows[0].get(y_key)
        summary = f"The {agg.lower()} of `{target}` in **{primary_dataset.name}** is **{val:,}**." if isinstance(val, (int, float)) else f"Computed `{y_key}` = {val}."
    elif chart_type in ("bar", "area") and rows:
        top_row = max(rows, key=lambda r: float(r.get(y_key) or 0))
        summary = (
            f"Analyzed **{len(rows)}** `{group_col}` groups in **{primary_dataset.name}**. "
            f"Highest `{y_key}` is **{top_row.get(x_key)}** at **{top_row.get(y_key)}** ({result['execution_ms']} ms)."
        )
    else:
        summary = f"Returned **{result['row_count']}** rows from **{primary_dataset.name}** in {result['execution_ms']} ms."

    return {
        "question": question,
        "dataset_name": primary_dataset.name,
        "sql": sql,
        "chart_type": chart_type,
        "x_key": x_key,
        "y_key": y_key,
        "summary": summary,
        "result": result,
    }
