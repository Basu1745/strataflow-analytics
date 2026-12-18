import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import Dashboard, DashboardShareLink, Dataset, User, Widget
from app.schemas.schemas import DashboardCreate, DashboardOut, WidgetCreate, WidgetOut
from app.services.audit import record_audit
from app.services.dashboard_gen import generate_dashboard_for_dataset
from app.services.data_engine import execute_sql_on_datasets

router = APIRouter(prefix="/dashboards", tags=["Interactive Dashboards"])


class ShareLinkCreate(BaseModel):
    label: str = "Client Executive Portal"
    rls_filter_column: Optional[str] = None
    rls_filter_value: Optional[str] = None
    expires_in_days: int = 7


class AutoGenerateRequest(BaseModel):
    dataset_id: str


@router.get("", response_model=List[DashboardOut])
def list_dashboards(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(Dashboard)
    if workspace_id:
        q = q.filter(Dashboard.workspace_id == workspace_id)
    return q.order_by(Dashboard.created_at.desc()).all()


@router.post("", response_model=DashboardOut, status_code=status.HTTP_201_CREATED)
def create_dashboard(
    payload: DashboardCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    dash = Dashboard(
        workspace_id=payload.workspace_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        is_public=payload.is_public,
        created_by_id=current_user.id,
    )
    db.add(dash)
    db.commit()
    db.refresh(dash)
    record_audit(db, "dashboard.created", "dashboard", dash.id, user=current_user, request=request)
    return dash


@router.post("/auto-generate", response_model=DashboardOut, status_code=status.HTTP_201_CREATED)
def auto_generate_dashboard(
    payload: AutoGenerateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    ds = db.query(Dataset).filter(Dataset.id == payload.dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    dash = generate_dashboard_for_dataset(db, ds, current_user)
    record_audit(
        db,
        "dashboard.auto_generated",
        "dashboard",
        dash.id,
        user=current_user,
        details={"dataset_id": ds.id, "table_name": ds.table_name},
        request=request,
    )
    return dash


@router.get("/{dashboard_id}/execute")
def execute_dashboard(
    dashboard_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Dict[str, Any]:
    dash = db.query(Dashboard).filter(Dashboard.id == dashboard_id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")

    datasets = db.query(Dataset).filter(Dataset.workspace_id == dash.workspace_id).all()
    widgets = (
        db.query(Widget)
        .filter(Widget.dashboard_id == dash.id)
        .order_by(Widget.position_order.asc())
        .all()
    )

    rendered_widgets = []
    for w in widgets:
        data_res = {"columns": [], "rows": [], "row_count": 0, "error": None}
        if datasets:
            try:
                res = execute_sql_on_datasets(
                    sql=w.sql_query,
                    datasets=datasets,
                    primary_dataset_id=w.dataset_id,
                    limit=200,
                )
                data_res = {
                    "columns": res["columns"],
                    "rows": res["rows"],
                    "row_count": res["row_count"],
                    "execution_ms": res["execution_ms"],
                    "error": None,
                }
            except Exception as exc:
                data_res["error"] = str(exc)

        rendered_widgets.append({
            "id": w.id,
            "title": w.title,
            "widget_type": w.widget_type,
            "dataset_id": w.dataset_id,
            "sql_query": w.sql_query,
            "config_json": w.config_json,
            "position_order": w.position_order,
            "data": data_res,
        })

    return {
        "dashboard": DashboardOut.model_validate(dash),
        "widgets": rendered_widgets,
    }


@router.post("/{dashboard_id}/widgets", response_model=WidgetOut, status_code=status.HTTP_201_CREATED)
def add_widget(
    dashboard_id: str,
    payload: WidgetCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    dash = db.query(Dashboard).filter(Dashboard.id == dashboard_id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")

    widget = Widget(
        dashboard_id=dashboard_id,
        title=payload.title.strip(),
        widget_type=payload.widget_type,
        dataset_id=payload.dataset_id,
        sql_query=payload.sql_query,
        config_json=payload.config_json,
        position_order=payload.position_order,
    )
    db.add(widget)
    db.commit()
    db.refresh(widget)
    record_audit(
        db,
        "dashboard.widget_added",
        "widget",
        widget.id,
        user=current_user,
        details={"dashboard_id": dashboard_id, "type": widget.widget_type},
        request=request,
    )
    return widget


@router.delete("/{dashboard_id}/widgets/{widget_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_widget(
    dashboard_id: str,
    widget_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(["admin", "analyst"])),
):
    w = db.query(Widget).filter(Widget.id == widget_id, Widget.dashboard_id == dashboard_id).first()
    if not w:
        raise HTTPException(status_code=404, detail="Widget not found")
    db.delete(w)
    db.commit()


@router.post("/{dashboard_id}/share", status_code=status.HTTP_201_CREATED)
def create_share_link(
    dashboard_id: str,
    payload: ShareLinkCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    dash = db.query(Dashboard).filter(Dashboard.id == dashboard_id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")

    token = secrets.token_urlsafe(24)
    link = DashboardShareLink(
        dashboard_id=dashboard_id,
        token=token,
        label=payload.label.strip(),
        rls_filter_column=payload.rls_filter_column.strip() if payload.rls_filter_column else None,
        rls_filter_value=payload.rls_filter_value.strip() if payload.rls_filter_value else None,
        expires_at=datetime.now(timezone.utc) + timedelta(days=payload.expires_in_days),
        created_by_id=current_user.id,
    )
    db.add(link)
    db.commit()
    record_audit(
        db,
        "dashboard.shared",
        "dashboard",
        dashboard_id,
        user=current_user,
        details={"label": link.label, "rls": f"{link.rls_filter_column}={link.rls_filter_value}"},
        request=request,
    )
    return {
        "token": link.token,
        "label": link.label,
        "expires_at": link.expires_at,
    }


@router.get("/public/{token}")
def get_public_shared_dashboard(token: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    link = db.query(DashboardShareLink).filter(DashboardShareLink.token == token).first()
    if not link:
        raise HTTPException(status_code=404, detail="Invalid or revoked share link")
    if link.expires_at:
        exp = link.expires_at if link.expires_at.tzinfo else link.expires_at.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            raise HTTPException(status_code=410, detail="Share link has expired")

    dash = db.query(Dashboard).filter(Dashboard.id == link.dashboard_id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")

    datasets = db.query(Dataset).filter(Dataset.workspace_id == dash.workspace_id).all()
    rls_filters = None
    if link.rls_filter_column and link.rls_filter_value:
        rls_filters = {ds.id: (link.rls_filter_column, link.rls_filter_value) for ds in datasets}

    widgets = (
        db.query(Widget)
        .filter(Widget.dashboard_id == dash.id)
        .order_by(Widget.position_order.asc())
        .all()
    )

    rendered = []
    for w in widgets:
        data_res = {"columns": [], "rows": [], "row_count": 0, "error": None}
        if datasets:
            try:
                res = execute_sql_on_datasets(
                    sql=w.sql_query,
                    datasets=datasets,
                    primary_dataset_id=w.dataset_id,
                    limit=200,
                    rls_filters=rls_filters,
                )
                data_res = {
                    "columns": res["columns"],
                    "rows": res["rows"],
                    "row_count": res["row_count"],
                    "execution_ms": res["execution_ms"],
                    "error": None,
                }
            except Exception as exc:
                data_res["error"] = str(exc)

        rendered.append({
            "id": w.id,
            "title": w.title,
            "widget_type": w.widget_type,
            "config_json": w.config_json,
            "data": data_res,
        })

    return {
        "label": link.label,
        "rls_scope": f"{link.rls_filter_column} = {link.rls_filter_value}" if link.rls_filter_column else "Full Workspace",
        "dashboard": DashboardOut.model_validate(dash),
        "widgets": rendered,
    }
