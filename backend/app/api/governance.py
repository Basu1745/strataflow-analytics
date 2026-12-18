from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from pydantic import BaseModel, Field

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import (
    AuditLog,
    Dashboard,
    Dataset,
    QueryHistory,
    RowLevelPolicy,
    ScheduledReport,
    User,
    Workspace,
)
from app.schemas.schemas import AuditLogOut, ScheduledReportCreate, ScheduledReportOut
from app.services.audit import record_audit

router = APIRouter(prefix="/governance", tags=["Governance, Audit & Reports"])


class RLSPolicyCreate(BaseModel):
    workspace_id: str
    dataset_id: str
    user_email: str = Field(min_length=3, max_length=255)
    filter_column: str = Field(min_length=1, max_length=120)
    filter_value: str = Field(min_length=1, max_length=255)


class RLSPolicyOut(BaseModel):
    id: str
    workspace_id: str
    dataset_id: str
    user_email: str
    filter_column: str
    filter_value: str
    created_at: datetime

    model_config = {"from_attributes": True}


@router.get("/audit-logs", response_model=List[AuditLogOut])
def list_audit_logs(
    limit: int = 100,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(["admin"])),
):
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()


@router.get("/reports", response_model=List[ScheduledReportOut])
def list_scheduled_reports(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(["admin"])),
):
    q = db.query(ScheduledReport)
    if workspace_id:
        q = q.filter(ScheduledReport.workspace_id == workspace_id)
    return q.order_by(ScheduledReport.created_at.desc()).all()


@router.post("/reports", response_model=ScheduledReportOut, status_code=status.HTTP_201_CREATED)
def create_scheduled_report(
    payload: ScheduledReportCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin"])),
):
    report = ScheduledReport(
        workspace_id=payload.workspace_id,
        name=payload.name.strip(),
        dataset_id=payload.dataset_id,
        sql_query=payload.sql_query,
        schedule_cron=payload.schedule_cron,
        export_format=payload.export_format,
        recipients=payload.recipients,
        created_by_id=current_user.id,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    record_audit(db, "report.scheduled", "scheduled_report", report.id, user=current_user, request=request)
    return report


@router.post("/reports/{report_id}/trigger", response_model=ScheduledReportOut)
def trigger_report_now(
    report_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin"])),
):
    report = db.query(ScheduledReport).filter(ScheduledReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Scheduled report not found")
    report.last_run_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(report)
    record_audit(db, "report.triggered", "scheduled_report", report.id, user=current_user, request=request)
    return report


@router.get("/metrics")
def platform_metrics(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(["admin"])),
) -> Dict[str, Any]:
    return {
        "total_users": db.query(User).count(),
        "total_workspaces": db.query(Workspace).count(),
        "total_datasets": db.query(Dataset).count(),
        "total_dashboards": db.query(Dashboard).count(),
        "total_queries_executed": db.query(QueryHistory).count(),
        "total_audit_events": db.query(AuditLog).count(),
    }


@router.get("/rls", response_model=List[RLSPolicyOut])
def list_rls_policies(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(["admin"])),
):
    q = db.query(RowLevelPolicy)
    if workspace_id:
        q = q.filter(RowLevelPolicy.workspace_id == workspace_id)
    return q.order_by(RowLevelPolicy.created_at.desc()).all()


@router.post("/rls", response_model=RLSPolicyOut, status_code=status.HTTP_201_CREATED)
def create_rls_policy(
    payload: RLSPolicyCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin"])),
):
    policy = RowLevelPolicy(
        workspace_id=payload.workspace_id,
        dataset_id=payload.dataset_id,
        user_email=payload.user_email.lower().strip(),
        filter_column=payload.filter_column.strip(),
        filter_value=payload.filter_value.strip(),
        created_by_id=current_user.id,
    )
    db.add(policy)
    db.commit()
    db.refresh(policy)
    record_audit(
        db,
        "rls.policy_created",
        "rls_policy",
        policy.id,
        user=current_user,
        details={"email": policy.user_email, "col": policy.filter_column, "val": policy.filter_value},
        request=request,
    )
    return policy


@router.delete("/rls/{policy_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rls_policy(
    policy_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(["admin"])),
):
    p = db.query(RowLevelPolicy).filter(RowLevelPolicy.id == policy_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Policy not found")
    db.delete(p)
    db.commit()
