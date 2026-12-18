import math
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import duckdb
import numpy as np
import pandas as pd

from app.models.models import Dataset

FORBIDDEN_SQL_PATTERN = re.compile(
    r"\b(DROP|DELETE|UPDATE|INSERT|ALTER|CREATE|REPLACE|TRUNCATE|ATTACH|DETACH|COPY|PRAGMA|INSTALL|LOAD)\b",
    re.IGNORECASE,
)


def sanitize_table_name(name: str) -> str:
    stem = Path(name).stem.lower()
    cleaned = re.sub(r"[^a-z0-9_]+", "_", stem).strip("_")
    if not cleaned or cleaned[0].isdigit():
        cleaned = f"ds_{cleaned}"
    return cleaned[:64]


def _json_safe_value(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating, float)):
        if math.isnan(val) or math.isinf(val):
            return None
        return round(float(val), 6)
    if isinstance(val, (np.bool_, bool)):
        return bool(val)
    if isinstance(val, (pd.Timestamp,)):
        return val.isoformat()
    if pd.isna(val):
        return None
    return val


def dataframe_to_records(df: pd.DataFrame) -> List[Dict[str, Any]]:
    records = df.to_dict(orient="records")
    return [{k: _json_safe_value(v) for k, v in row.items()} for row in records]


def load_dataframe(file_path: str, file_format: str) -> pd.DataFrame:
    fmt = file_format.lower().lstrip(".")
    if fmt == "csv":
        return pd.read_csv(file_path)
    if fmt in ("xlsx", "xls"):
        return pd.read_excel(file_path)
    if fmt == "parquet":
        return pd.read_parquet(file_path)
    if fmt == "json":
        return pd.read_json(file_path)
    raise ValueError(f"Unsupported file format: {file_format}")


def profile_dataframe(df: pd.DataFrame) -> Tuple[float, Dict[str, Any]]:
    row_count = int(len(df))
    col_count = int(len(df.columns))
    duplicate_rows = int(df.duplicated().sum()) if row_count > 0 else 0
    total_cells = max(row_count * col_count, 1)
    total_nulls = int(df.isna().sum().sum()) if row_count > 0 else 0

    completeness = 1.0 - (total_nulls / total_cells)
    uniqueness_penalty = (duplicate_rows / max(row_count, 1)) * 0.25
    quality_score = round(max(0.0, min(100.0, (completeness - uniqueness_penalty) * 100.0)), 2)

    columns_profile: List[Dict[str, Any]] = []
    for col in df.columns:
        series = df[col]
        null_count = int(series.isna().sum())
        null_pct = round((null_count / max(row_count, 1)) * 100.0, 2)
        unique_count = int(series.nunique(dropna=True))

        col_info: Dict[str, Any] = {
            "name": str(col),
            "dtype": str(series.dtype),
            "null_count": null_count,
            "null_pct": null_pct,
            "unique_count": unique_count,
        }

        if pd.api.types.is_bool_dtype(series):
            col_info["inferred_type"] = "boolean"
        elif pd.api.types.is_numeric_dtype(series):
            col_info["inferred_type"] = "numeric"
            non_null = series.dropna()
            if len(non_null) > 0:
                col_info["min"] = _json_safe_value(non_null.min())
                col_info["max"] = _json_safe_value(non_null.max())
                col_info["mean"] = _json_safe_value(non_null.mean())
                col_info["std"] = _json_safe_value(non_null.std())
                col_info["median"] = _json_safe_value(non_null.median())
        elif pd.api.types.is_datetime64_any_dtype(series):
            col_info["inferred_type"] = "datetime"
            non_null = series.dropna()
            if len(non_null) > 0:
                col_info["min"] = _json_safe_value(non_null.min())
                col_info["max"] = _json_safe_value(non_null.max())
        else:
            col_info["inferred_type"] = "categorical"
            top_vc = series.dropna().astype(str).value_counts().head(5)
            col_info["top_values"] = [
                {"value": str(idx), "count": int(cnt)} for idx, cnt in top_vc.items()
            ]

        columns_profile.append(col_info)

    profile = {
        "row_count": row_count,
        "column_count": col_count,
        "duplicate_rows": duplicate_rows,
        "total_nulls": total_nulls,
        "quality_score": quality_score,
        "columns": columns_profile,
        "sample_rows": dataframe_to_records(df.head(15)),
    }
    return quality_score, profile


def auto_clean_dataframe(df: pd.DataFrame) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    rows_before = int(len(df))
    nulls_before = int(df.isna().sum().sum())
    dups_before = int(df.duplicated().sum()) if rows_before > 0 else 0

    cleaned = df.copy()
    # Trim string whitespace
    for col in cleaned.select_dtypes(include=["object", "string"]).columns:
        cleaned[col] = cleaned[col].apply(lambda x: x.strip() if isinstance(x, str) else x)

    # Drop exact duplicates
    cleaned = cleaned.drop_duplicates().reset_index(drop=True)

    # Fill missing values: median for numeric, mode/'Unknown' for categorical
    nulls_filled = 0
    for col in cleaned.columns:
        col_nulls = int(cleaned[col].isna().sum())
        if col_nulls == 0:
            continue
        if pd.api.types.is_numeric_dtype(cleaned[col]):
            median_val = cleaned[col].median()
            fill_val = 0 if pd.isna(median_val) else median_val
            cleaned[col] = cleaned[col].fillna(fill_val)
        else:
            mode_series = cleaned[col].dropna().mode()
            fill_val = mode_series.iloc[0] if len(mode_series) > 0 else "Unknown"
            cleaned[col] = cleaned[col].fillna(fill_val)
        nulls_filled += col_nulls

    rows_after = int(len(cleaned))
    report = {
        "rows_before": rows_before,
        "rows_after": rows_after,
        "duplicates_removed": dups_before,
        "nulls_before": nulls_before,
        "nulls_filled": nulls_filled,
    }
    return cleaned, report


def execute_sql_on_datasets(
    sql: str,
    datasets: List[Dataset],
    primary_dataset_id: Optional[str] = None,
    limit: int = 500,
    rls_filters: Optional[Dict[str, Tuple[str, str]]] = None,
) -> Dict[str, Any]:
    cleaned_sql = sql.strip().rstrip(";")
    if not cleaned_sql:
        raise ValueError("SQL query cannot be empty")
    if FORBIDDEN_SQL_PATTERN.search(cleaned_sql):
        raise ValueError("Only read-only SELECT / WITH / DESCRIBE / SHOW queries are permitted")

    start = time.perf_counter()
    con = duckdb.connect(database=":memory:")
    try:
        for ds in datasets:
            df = load_dataframe(ds.file_path, ds.file_format)
            if rls_filters and ds.id in rls_filters:
                f_col, f_val = rls_filters[ds.id]
                if f_col in df.columns:
                    df = df[df[f_col].astype(str) == str(f_val)]
            con.register(ds.table_name, df)
            if primary_dataset_id and ds.id == primary_dataset_id:
                con.register("dataset", df)

        if not primary_dataset_id and len(datasets) == 1:
            df_single = load_dataframe(datasets[0].file_path, datasets[0].file_format)
            if rls_filters and datasets[0].id in rls_filters:
                f_col, f_val = rls_filters[datasets[0].id]
                if f_col in df_single.columns:
                    df_single = df_single[df_single[f_col].astype(str) == str(f_val)]
            con.register("dataset", df_single)

        result_df = con.execute(cleaned_sql).fetchdf()
        total_rows = len(result_df)
        truncated = total_rows > limit
        if truncated:
            result_df = result_df.head(limit)

        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
        return {
            "columns": [str(c) for c in result_df.columns],
            "rows": dataframe_to_records(result_df),
            "row_count": total_rows,
            "execution_ms": elapsed_ms,
            "truncated": truncated,
        }
    finally:
        con.close()
