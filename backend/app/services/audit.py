from typing import Any, Dict, Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.models.models import AuditLog, User


def record_audit(
    db: Session,
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    user: Optional[User] = None,
    details: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> AuditLog:
    ip_address = None
    if request and request.client:
        ip_address = request.client.host

    entry = AuditLog(
        user_id=user.id if user else None,
        user_email=user.email if user else "system",
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details_json=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()
    return entry
