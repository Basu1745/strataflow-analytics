from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from pydantic import BaseModel, Field

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import Dataset, User
from app.schemas.schemas import AnomalyRequest, CorrelationRequest, ForecastRequest
from app.services.audit import record_audit
from app.services.data_engine import load_dataframe
from app.services.ml_engine import (
    compute_correlations,
    detect_anomalies,
    forecast_time_series,
    simulate_what_if,
)


class SimulateRequest(BaseModel):
    dataset_id: str
    date_column: str
    target_column: str
    growth_delta_pct: float = Field(default=0.0, ge=-20.0, le=30.0)
    churn_delta_pct: float = Field(default=0.0, ge=-10.0, le=20.0)
    efficiency_delta_pct: float = Field(default=0.0, ge=-20.0, le=30.0)
    months: int = Field(default=12, ge=3, le=36)

router = APIRouter(prefix="/ml", tags=["ML & Statistical Insights"])


def _get_dataset_df(dataset_id: str, db: Session):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return ds, load_dataframe(ds.file_path, ds.file_format)


@router.post("/anomalies")
def run_anomaly_detection(
    payload: AnomalyRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds, df = _get_dataset_df(payload.dataset_id, db)
    try:
        res = detect_anomalies(df, payload.feature_columns, payload.contamination)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    record_audit(
        db,
        "ml.anomaly_detection",
        "dataset",
        ds.id,
        user=current_user,
        details={"anomalies": res["anomaly_count"], "features": payload.feature_columns},
        request=request,
    )
    return res


@router.post("/correlations")
def run_correlations(
    payload: CorrelationRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    _, df = _get_dataset_df(payload.dataset_id, db)
    try:
        return compute_correlations(df, payload.columns)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/forecast")
def run_forecast(
    payload: ForecastRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds, df = _get_dataset_df(payload.dataset_id, db)
    try:
        res = forecast_time_series(df, payload.date_column, payload.target_column, payload.periods)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    record_audit(
        db,
        "ml.forecast",
        "dataset",
        ds.id,
        user=current_user,
        details={"target": payload.target_column, "periods": payload.periods},
        request=request,
    )
    return res


@router.post("/simulate")
def run_what_if_simulation(
    payload: SimulateRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    _, df = _get_dataset_df(payload.dataset_id, db)
    try:
        return simulate_what_if(
            df=df,
            date_column=payload.date_column,
            target_column=payload.target_column,
            growth_delta_pct=payload.growth_delta_pct,
            churn_delta_pct=payload.churn_delta_pct,
            efficiency_delta_pct=payload.efficiency_delta_pct,
            months=payload.months,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
