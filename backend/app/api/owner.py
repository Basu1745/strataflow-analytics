import hmac
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import create_owner_token, get_current_owner
from app.models.models import (
    AnomalyAlertRule,
    AuditLog,
    Dashboard,
    DashboardShareLink,
    Dataset,
    ExternalConnector,
    QueryHistory,
    User,
    Workspace,
    WorkspaceMember,
)
from app.services.audit import record_audit

router = APIRouter(prefix="/owner", tags=["Platform Owner Console"])


class OwnerLoginRequest(BaseModel):
    email: EmailStr
    password: str


class OwnerUserPatch(BaseModel):
    role: str
    is_active: bool


@router.post("/login")
def owner_login(payload: OwnerLoginRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    email_ok = hmac.compare_digest(payload.email.lower().strip(), settings.OWNER_EMAIL.lower().strip())
    pass_ok = hmac.compare_digest(payload.password, settings.OWNER_PASSWORD)

    if not (email_ok and pass_ok):
        record_audit(
            db,
            "owner.login_failed",
            "owner",
            details={"email": payload.email.lower()},
            request=request,
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid owner credentials")

    record_audit(db, "owner.login", "owner", details={"email": settings.OWNER_EMAIL}, request=request)
    return {
        "owner_token": create_owner_token(settings.OWNER_EMAIL),
        "token_type": "bearer",
        "owner_email": settings.OWNER_EMAIL,
    }


@router.get("/overview")
def owner_overview(
    db: Session = Depends(get_db),
    owner_email: str = Depends(get_current_owner),
) -> Dict[str, Any]:
    users = db.query(User).order_by(User.created_at.desc()).all()
    workspaces = db.query(Workspace).order_by(Workspace.created_at.desc()).all()
    datasets = db.query(Dataset).order_by(Dataset.created_at.desc()).all()
    queries = db.query(QueryHistory).order_by(QueryHistory.created_at.desc()).limit(50).all()
    audits = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100).all()

    total_storage_bytes = sum(d.file_size_bytes for d in datasets)
    user_map = {u.id: u.email for u in users}

    workspace_rows = []
    for ws in workspaces:
        ds_count = db.query(Dataset).filter(Dataset.workspace_id == ws.id).count()
        dash_count = db.query(Dashboard).filter(Dashboard.workspace_id == ws.id).count()
        mem_count = db.query(WorkspaceMember).filter(WorkspaceMember.workspace_id == ws.id).count()
        workspace_rows.append({
            "id": ws.id,
            "name": ws.name,
            "slug": ws.slug,
            "owner_email": user_map.get(ws.owner_id, "unknown"),
            "datasets": ds_count,
            "dashboards": dash_count,
            "members": mem_count,
            "created_at": ws.created_at,
        })

    return {
        "owner_email": owner_email,
        "summary": {
            "total_users": len(users),
            "active_users": sum(1 for u in users if u.is_active),
            "total_workspaces": len(workspaces),
            "total_datasets": len(datasets),
            "total_storage_mb": round(total_storage_bytes / (1024 * 1024), 3),
            "total_dashboards": db.query(Dashboard).count(),
            "total_queries": db.query(QueryHistory).count(),
            "total_connectors": db.query(ExternalConnector).count(),
            "total_alerts": db.query(AnomalyAlertRule).count(),
            "total_share_links": db.query(DashboardShareLink).count(),
            "total_audit_events": db.query(AuditLog).count(),
        },
        "workspaces": workspace_rows,
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "is_active": u.is_active,
                "last_login_at": u.last_login_at,
                "created_at": u.created_at,
            }
            for u in users
        ],
        "recent_queries": [
            {
                "id": q.id,
                "user_email": user_map.get(q.user_id, "unknown"),
                "sql_query": q.sql_query,
                "execution_ms": q.execution_ms,
                "row_count": q.row_count,
                "status": q.status,
                "created_at": q.created_at,
            }
            for q in queries
        ],
        "audit_logs": [
            {
                "id": a.id,
                "user_email": a.user_email,
                "action": a.action,
                "resource_type": a.resource_type,
                "details_json": a.details_json,
                "ip_address": a.ip_address,
                "created_at": a.created_at,
            }
            for a in audits
        ],
    }


@router.patch("/users/{user_id}")
def owner_update_user(
    user_id: str,
    payload: OwnerUserPatch,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_owner),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    u.role = payload.role
    u.is_active = payload.is_active
    db.commit()
    return {"status": "ok", "id": u.id, "role": u.role, "is_active": u.is_active}


@router.delete("/workspaces/{workspace_id}", status_code=status.HTTP_204_NO_CONTENT)
def owner_delete_workspace(
    workspace_id: str,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_owner),
):
    ws = db.query(Workspace).filter(Workspace.id == workspace_id).first()
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")
    db.delete(ws)
    db.commit()
