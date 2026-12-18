from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, EmailStr, Field


# --- Auth & Users ---
class UserRegister(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    is_active: bool
    auth_provider: str
    created_at: datetime
    last_login_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class UserRoleUpdate(BaseModel):
    role: str = Field(pattern="^(admin|analyst|viewer)$")
    is_active: Optional[bool] = None


# --- Workspaces ---
class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    description: str = ""


class WorkspaceMemberAdd(BaseModel):
    email: EmailStr
    role: str = Field(default="analyst", pattern="^(admin|analyst|viewer)$")


class WorkspaceOut(BaseModel):
    id: str
    name: str
    slug: str
    description: str
    owner_id: str
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Datasets ---
class DatasetOut(BaseModel):
    id: str
    workspace_id: str
    name: str
    table_name: str
    description: str
    file_format: str
    file_size_bytes: int
    row_count: int
    column_count: int
    quality_score: float
    profile_json: Dict[str, Any]
    created_by_id: str
    created_at: datetime

    model_config = {"from_attributes": True}


# --- SQL Workbench ---
class SQLQueryRequest(BaseModel):
    workspace_id: str
    dataset_id: Optional[str] = None
    sql: str = Field(min_length=1, max_length=20000)
    limit: int = Field(default=500, ge=1, le=5000)


class SQLQueryResponse(BaseModel):
    columns: List[str]
    rows: List[Dict[str, Any]]
    row_count: int
    execution_ms: float
    truncated: bool = False


class QueryHistoryOut(BaseModel):
    id: str
    workspace_id: str
    user_id: str
    dataset_id: Optional[str]
    sql_query: str
    execution_ms: float
    row_count: int
    status: str
    error_message: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}


# --- ML & Analytics ---
class AnomalyRequest(BaseModel):
    dataset_id: str
    feature_columns: List[str] = Field(min_length=1)
    contamination: float = Field(default=0.05, gt=0.0, le=0.5)


class ForecastRequest(BaseModel):
    dataset_id: str
    date_column: str
    target_column: str
    periods: int = Field(default=6, ge=1, le=36)


class CorrelationRequest(BaseModel):
    dataset_id: str
    columns: Optional[List[str]] = None


# --- Dashboards & Widgets ---
class WidgetCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    widget_type: str = Field(pattern="^(kpi|line|bar|area|pie|table)$")
    dataset_id: Optional[str] = None
    sql_query: str = Field(min_length=1)
    config_json: Dict[str, Any] = Field(default_factory=dict)
    position_order: int = 0


class WidgetOut(BaseModel):
    id: str
    dashboard_id: str
    title: str
    widget_type: str
    dataset_id: Optional[str]
    sql_query: str
    config_json: Dict[str, Any]
    position_order: int
    created_at: datetime

    model_config = {"from_attributes": True}


class DashboardCreate(BaseModel):
    workspace_id: str
    name: str = Field(min_length=2, max_length=200)
    description: str = ""
    is_public: bool = False


class DashboardOut(BaseModel):
    id: str
    workspace_id: str
    name: str
    description: str
    is_public: bool
    created_by_id: str
    created_at: datetime
    updated_at: datetime
    widgets: List[WidgetOut] = []

    model_config = {"from_attributes": True}


# --- Governance: Audit & Scheduled Reports ---
class AuditLogOut(BaseModel):
    id: str
    user_id: Optional[str]
    user_email: str
    action: str
    resource_type: str
    resource_id: Optional[str]
    details_json: Dict[str, Any]
    ip_address: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}


class ScheduledReportCreate(BaseModel):
    workspace_id: str
    name: str = Field(min_length=2, max_length=200)
    dataset_id: Optional[str] = None
    sql_query: str = Field(min_length=1)
    schedule_cron: str = "0 8 * * 1"
    export_format: str = Field(default="csv", pattern="^(csv|json)$")
    recipients: str = ""


class ScheduledReportOut(BaseModel):
    id: str
    workspace_id: str
    name: str
    dataset_id: Optional[str]
    sql_query: str
    schedule_cron: str
    export_format: str
    recipients: str
    is_active: bool
    last_run_at: Optional[datetime]
    created_by_id: str
    created_at: datetime

    model_config = {"from_attributes": True}
