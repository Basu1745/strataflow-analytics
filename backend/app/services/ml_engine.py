from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LinearRegression

from app.services.data_engine import _json_safe_value


def detect_anomalies(
    df: pd.DataFrame,
    feature_columns: List[str],
    contamination: float = 0.05,
) -> Dict[str, Any]:
    missing = [c for c in feature_columns if c not in df.columns]
    if missing:
        raise ValueError(f"Columns not found: {', '.join(missing)}")

    work = df[feature_columns].apply(pd.to_numeric, errors="coerce").dropna()
    if len(work) < 10:
        raise ValueError("Need at least 10 valid numeric rows for anomaly detection")

    model = IsolationForest(
        contamination=contamination,
        random_state=42,
        n_estimators=100,
    )
    preds = model.fit_predict(work.values)
    scores = model.decision_function(work.values)

    anomaly_mask = preds == -1
    anomaly_indices = work.index[anomaly_mask].tolist()

    anomalies: List[Dict[str, Any]] = []
    for idx, score in zip(work.index[anomaly_mask], scores[anomaly_mask]):
        row_dict = {col: _json_safe_value(df.loc[idx, col]) for col in df.columns}
        row_dict["_row_index"] = int(idx)
        row_dict["_anomaly_score"] = round(float(-score), 4)
        anomalies.append(row_dict)

    anomalies.sort(key=lambda r: r["_anomaly_score"], reverse=True)

    return {
        "total_evaluated": int(len(work)),
        "anomaly_count": int(len(anomaly_indices)),
        "anomaly_rate_pct": round((len(anomaly_indices) / len(work)) * 100.0, 2),
        "feature_columns": feature_columns,
        "anomalies": anomalies[:50],
    }


def compute_correlations(
    df: pd.DataFrame,
    columns: Optional[List[str]] = None,
) -> Dict[str, Any]:
    if columns:
        missing = [c for c in columns if c not in df.columns]
        if missing:
            raise ValueError(f"Columns not found: {', '.join(missing)}")
        numeric_df = df[columns].select_dtypes(include=[np.number])
    else:
        numeric_df = df.select_dtypes(include=[np.number])

    if numeric_df.shape[1] < 2:
        raise ValueError("Need at least 2 numeric columns to compute correlations")

    corr = numeric_df.corr().fillna(0.0)
    cols = [str(c) for c in corr.columns]
    matrix = [
        [round(float(corr.iloc[i, j]), 4) for j in range(len(cols))]
        for i in range(len(cols))
    ]

    strong_pairs: List[Dict[str, Any]] = []
    for i in range(len(cols)):
        for j in range(i + 1, len(cols)):
            val = matrix[i][j]
            if abs(val) >= 0.4:
                strong_pairs.append({
                    "column_a": cols[i],
                    "column_b": cols[j],
                    "correlation": val,
                    "strength": "strong" if abs(val) >= 0.7 else "moderate",
                })
    strong_pairs.sort(key=lambda x: abs(x["correlation"]), reverse=True)

    return {
        "columns": cols,
        "matrix": matrix,
        "notable_pairs": strong_pairs[:20],
    }


def forecast_time_series(
    df: pd.DataFrame,
    date_column: str,
    target_column: str,
    periods: int = 6,
) -> Dict[str, Any]:
    if date_column not in df.columns or target_column not in df.columns:
        raise ValueError("Specified date_column or target_column not found")

    work = df[[date_column, target_column]].copy()
    work[date_column] = pd.to_datetime(work[date_column], errors="coerce")
    work[target_column] = pd.to_numeric(work[target_column], errors="coerce")
    work = work.dropna().sort_values(date_column)

    if len(work) < 4:
        raise ValueError("Need at least 4 valid time-series points to generate a forecast")

    # Aggregate by date in case there are multiple rows per timestamp
    agg = work.groupby(date_column, as_index=False)[target_column].sum().sort_values(date_column)
    agg["t"] = np.arange(len(agg), dtype=float)

    X = agg[["t"]].values
    y = agg[target_column].values
    reg = LinearRegression().fit(X, y)
    r2 = float(reg.score(X, y))

    # Infer average step delta in days
    if len(agg) >= 2:
        deltas = agg[date_column].diff().dropna()
        avg_step = deltas.median()
    else:
        avg_step = pd.Timedelta(days=30)

    last_date = agg[date_column].iloc[-1]
    last_t = float(agg["t"].iloc[-1])

    history = [
        {
            "date": row[date_column].strftime("%Y-%m-%d"),
            "actual": round(float(row[target_column]), 2),
            "predicted": round(float(reg.predict([[row["t"]]])[0]), 2),
            "is_forecast": False,
        }
        for _, row in agg.iterrows()
    ]

    forecast_points = []
    for step in range(1, periods + 1):
        next_date = last_date + (avg_step * step)
        pred_val = float(reg.predict([[last_t + step]])[0])
        forecast_points.append({
            "date": next_date.strftime("%Y-%m-%d"),
            "actual": None,
            "predicted": round(pred_val, 2),
            "is_forecast": True,
        })

    return {
        "date_column": date_column,
        "target_column": target_column,
        "r2_score": round(r2, 4),
        "slope_per_period": round(float(reg.coef_[0]), 4),
        "series": history + forecast_points,
    }


def simulate_what_if(
    df: pd.DataFrame,
    date_column: str,
    target_column: str,
    growth_delta_pct: float = 0.0,
    churn_delta_pct: float = 0.0,
    efficiency_delta_pct: float = 0.0,
    months: int = 12,
) -> Dict[str, Any]:
    if date_column not in df.columns or target_column not in df.columns:
        raise ValueError("Specified date_column or target_column not found")

    work = df[[date_column, target_column]].copy()
    work[date_column] = pd.to_datetime(work[date_column], errors="coerce")
    work[target_column] = pd.to_numeric(work[target_column], errors="coerce")
    work = work.dropna().sort_values(date_column)
    if len(work) < 2:
        raise ValueError("Need at least 2 valid time-series points for simulation")

    agg = work.groupby(date_column, as_index=False)[target_column].sum().sort_values(date_column)
    latest_val = float(agg[target_column].iloc[-1])
    prev_val = float(agg[target_column].iloc[-2])
    base_monthly_growth = (latest_val - prev_val) / max(abs(prev_val), 1.0)
    base_monthly_growth = max(-0.15, min(0.25, base_monthly_growth))

    # Net monthly rate adjustment from business levers
    sim_monthly_growth = base_monthly_growth + (growth_delta_pct / 100.0) - (churn_delta_pct / 100.0) + (efficiency_delta_pct / 200.0)

    last_date = agg[date_column].iloc[-1]
    projection = []
    b_val = latest_val
    s_val = latest_val

    for m in range(1, months + 1):
        next_dt = last_date + pd.DateOffset(months=m)
        b_val = b_val * (1.0 + base_monthly_growth)
        s_val = max(0.0, s_val * (1.0 + sim_monthly_growth))
        projection.append({
            "period": next_dt.strftime("%Y-%m"),
            "baseline": round(b_val, 2),
            "simulated": round(s_val, 2),
            "delta": round(s_val - b_val, 2),
        })

    baseline_total = round(sum(p["baseline"] for p in projection), 2)
    simulated_total = round(sum(p["simulated"] for p in projection), 2)
    return {
        "starting_value": round(latest_val, 2),
        "baseline_monthly_rate_pct": round(base_monthly_growth * 100, 2),
        "simulated_monthly_rate_pct": round(sim_monthly_growth * 100, 2),
        "baseline_total": baseline_total,
        "simulated_total": simulated_total,
        "net_impact": round(simulated_total - baseline_total, 2),
        "projection": projection,
    }
