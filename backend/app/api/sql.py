import csv
import io
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import Dataset, QueryHistory, RowLevelPolicy, User
from app.schemas.schemas import QueryHistoryOut, SQLQueryRequest, SQLQueryResponse
from app.services.audit import record_audit
from app.services.data_engine import execute_sql_on_datasets

router = APIRouter(prefix="/sql", tags=["SQL Workbench"])


@router.post("/execute", response_model=SQLQueryResponse)
def execute_sql(
    payload: SQLQueryRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    datasets = db.query(Dataset).filter(Dataset.workspace_id == payload.workspace_id).all()
    if not datasets:
        raise HTTPException(status_code=400, detail="No datasets available in this workspace")

    policies = (
        db.query(RowLevelPolicy)
        .filter(
            RowLevelPolicy.workspace_id == payload.workspace_id,
            RowLevelPolicy.user_email == current_user.email.lower(),
        )
        .all()
    )
    rls_filters = {p.dataset_id: (p.filter_column, p.filter_value) for p in policies}

    try:
        result = execute_sql_on_datasets(
            sql=payload.sql,
            datasets=datasets,
            primary_dataset_id=payload.dataset_id,
            limit=payload.limit,
            rls_filters=rls_filters,
        )
        history = QueryHistory(
            workspace_id=payload.workspace_id,
            user_id=current_user.id,
            dataset_id=payload.dataset_id,
            sql_query=payload.sql,
            execution_ms=result["execution_ms"],
            row_count=result["row_count"],
            status="success",
        )
        db.add(history)
        db.commit()
        record_audit(
            db,
            "sql.executed",
            "query",
            history.id,
            user=current_user,
            details={"rows": result["row_count"], "ms": result["execution_ms"]},
            request=request,
        )
        return result
    except Exception as exc:
        history = QueryHistory(
            workspace_id=payload.workspace_id,
            user_id=current_user.id,
            dataset_id=payload.dataset_id,
            sql_query=payload.sql,
            execution_ms=0.0,
            row_count=0,
            status="error",
            error_message=str(exc),
        )
        db.add(history)
        db.commit()
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/export-csv")
def export_sql_csv(
    payload: SQLQueryRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    datasets = db.query(Dataset).filter(Dataset.workspace_id == payload.workspace_id).all()
    if not datasets:
        raise HTTPException(status_code=400, detail="No datasets available in this workspace")

    try:
        result = execute_sql_on_datasets(
            sql=payload.sql,
            datasets=datasets,
            primary_dataset_id=payload.dataset_id,
            limit=5000,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=result["columns"])
    writer.writeheader()
    for row in result["rows"]:
        writer.writerow(row)
    output.seek(0)

    record_audit(db, "sql.exported_csv", "query", user=current_user, request=request)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=query_export.csv"},
    )


@router.get("/history", response_model=List[QueryHistoryOut])
def get_query_history(
    workspace_id: Optional[str] = None,
    limit: int = 25,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(QueryHistory).filter(QueryHistory.user_id == current_user.id)
    if workspace_id:
        q = q.filter(QueryHistory.workspace_id == workspace_id)
    return q.order_by(QueryHistory.created_at.desc()).limit(limit).all()
