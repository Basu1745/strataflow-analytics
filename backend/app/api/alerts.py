from datetime import datetime, timezone
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import AnomalyAlertRule, Dataset, User
from app.services.audit import record_audit
from app.services.data_engine import load_dataframe
from app.services.ml_engine import detect_anomalies

router = APIRouter(prefix="/alerts", tags=["Proactive Anomaly Alerts"])


class AlertRuleCreate(BaseModel):
    workspace_id: str
    dataset_id: str
    name: str = Field(min_length=2, max_length=150)
    feature_columns: List[str] = Field(min_length=1)
    channel: str = Field(default="slack", pattern="^(slack|teams|email|webhook)$")
    target: str = Field(min_length=3, max_length=500)
    contamination: float = Field(default=0.05, gt=0.0, le=0.5)


class AlertRuleOut(BaseModel):
    id: str
    workspace_id: str
    dataset_id: str
    name: str
    feature_columns_json: List[str]
    channel: str
    target: str
    contamination: float
    is_active: bool
    last_triggered_at: Optional[datetime]
    last_anomaly_count: int
    created_at: datetime

    model_config = {"from_attributes": True}


@router.get("", response_model=List[AlertRuleOut])
def list_alert_rules(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(AnomalyAlertRule)
    if workspace_id:
        q = q.filter(AnomalyAlertRule.workspace_id == workspace_id)
    return q.order_by(AnomalyAlertRule.created_at.desc()).all()


@router.post("", response_model=AlertRuleOut, status_code=status.HTTP_201_CREATED)
def create_alert_rule(
    payload: AlertRuleCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    rule = AnomalyAlertRule(
        workspace_id=payload.workspace_id,
        dataset_id=payload.dataset_id,
        name=payload.name.strip(),
        feature_columns_json=payload.feature_columns,
        channel=payload.channel,
        target=payload.target.strip(),
        contamination=payload.contamination,
        created_by_id=current_user.id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    record_audit(db, "alert.created", "anomaly_alert", rule.id, user=current_user, request=request)
    return rule


@router.post("/{rule_id}/test")
def test_and_dispatch_alert(
    rule_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    rule = db.query(AnomalyAlertRule).filter(AnomalyAlertRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Alert rule not found")

    ds = db.query(Dataset).filter(Dataset.id == rule.dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Target dataset not found")

    df = load_dataframe(ds.file_path, ds.file_format)
    res = detect_anomalies(df, rule.feature_columns_json, rule.contamination)

    rule.last_triggered_at = datetime.now(timezone.utc)
    rule.last_anomaly_count = res["anomaly_count"]
    db.commit()

    webhook_dispatched = False
    if rule.channel in ("slack", "teams", "webhook") and rule.target.startswith("http"):
        try:
            with httpx.Client(timeout=3.0) as client:
                client.post(
                    rule.target,
                    json={
                        "text": f"[Aetherlytics Alert: {rule.name}] Detected {res['anomaly_count']} anomalies in {ds.name} ({res['anomaly_rate_pct']}%)."
                    },
                )
            webhook_dispatched = True
        except Exception:
            webhook_dispatched = False

    record_audit(
        db,
        "alert.triggered",
        "anomaly_alert",
        rule.id,
        user=current_user,
        details={"anomaly_count": res["anomaly_count"], "channel": rule.channel, "webhook_dispatched": webhook_dispatched},
        request=request,
    )
    return {
        "rule_id": rule.id,
        "anomaly_count": res["anomaly_count"],
        "anomaly_rate_pct": res["anomaly_rate_pct"],
        "channel": rule.channel,
        "target": rule.target,
        "webhook_dispatched": webhook_dispatched,
    }
