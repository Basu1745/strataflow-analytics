from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import Dataset, RowLevelPolicy, User
from app.services.audit import record_audit
from app.services.copilot import ask_copilot

router = APIRouter(prefix="/copilot", tags=["AI Data Copilot"])


class CopilotAskRequest(BaseModel):
    workspace_id: str
    dataset_id: str
    question: str = Field(min_length=2, max_length=1000)


@router.post("/ask")
def copilot_ask(
    payload: CopilotAskRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    datasets = db.query(Dataset).filter(Dataset.workspace_id == payload.workspace_id).all()
    primary = next((d for d in datasets if d.id == payload.dataset_id), None)
    if not primary:
        raise HTTPException(status_code=404, detail="Dataset not found in workspace")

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
        res = ask_copilot(
            question=payload.question,
            datasets=datasets,
            primary_dataset=primary,
            rls_filters=rls_filters,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    record_audit(
        db,
        "copilot.ask",
        "dataset",
        primary.id,
        user=current_user,
        details={"question": payload.question, "sql": res["sql"]},
        request=request,
    )
    return res
