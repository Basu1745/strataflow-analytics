import re
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import User, Workspace, WorkspaceMember
from app.schemas.schemas import WorkspaceCreate, WorkspaceMemberAdd, WorkspaceOut
from app.services.audit import record_audit

router = APIRouter(prefix="/workspaces", tags=["Workspaces"])


@router.get("", response_model=List[WorkspaceOut])
def list_workspaces(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "admin":
        return db.query(Workspace).order_by(Workspace.created_at.asc()).all()
    member_ws_ids = [
        m.workspace_id
        for m in db.query(WorkspaceMember).filter(WorkspaceMember.user_id == current_user.id).all()
    ]
    return db.query(Workspace).filter(Workspace.id.in_(member_ws_ids)).all()


@router.post("", response_model=WorkspaceOut, status_code=status.HTTP_201_CREATED)
def create_workspace(
    payload: WorkspaceCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    base_slug = re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-") or "workspace"
    slug = base_slug
    idx = 1
    while db.query(Workspace).filter(Workspace.slug == slug).first():
        idx += 1
        slug = f"{base_slug}-{idx}"

    ws = Workspace(
        name=payload.name.strip(),
        slug=slug,
        description=payload.description.strip(),
        owner_id=current_user.id,
    )
    db.add(ws)
    db.flush()
    db.add(WorkspaceMember(workspace_id=ws.id, user_id=current_user.id, role="admin"))
    db.commit()
    db.refresh(ws)

    record_audit(db, "workspace.created", "workspace", ws.id, user=current_user, request=request)
    return ws


@router.post("/{workspace_id}/members", status_code=status.HTTP_201_CREATED)
def add_member(
    workspace_id: str,
    payload: WorkspaceMemberAdd,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin"])),
):
    ws = db.query(Workspace).filter(Workspace.id == workspace_id).first()
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")

    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user:
        raise HTTPException(status_code=404, detail="User with that email not found")

    existing = (
        db.query(WorkspaceMember)
        .filter(WorkspaceMember.workspace_id == workspace_id, WorkspaceMember.user_id == user.id)
        .first()
    )
    if existing:
        existing.role = payload.role
    else:
        db.add(WorkspaceMember(workspace_id=workspace_id, user_id=user.id, role=payload.role))
    db.commit()

    record_audit(
        db,
        "workspace.member_added",
        "workspace",
        workspace_id,
        user=current_user,
        details={"member_email": user.email, "role": payload.role},
        request=request,
    )
    return {"status": "ok", "email": user.email, "role": payload.role}
