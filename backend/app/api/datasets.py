import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import Dataset, User
from app.schemas.schemas import DatasetOut
from app.services.audit import record_audit
from app.services.dashboard_gen import generate_dashboard_for_dataset
from app.services.data_engine import (
    auto_clean_dataframe,
    load_dataframe,
    profile_dataframe,
    sanitize_table_name,
)

router = APIRouter(prefix="/datasets", tags=["Datasets & Profiling"])
ALLOWED_FORMATS = {"csv", "xlsx", "xls", "parquet", "json"}


@router.get("", response_model=List[DatasetOut])
def list_datasets(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(Dataset)
    if workspace_id:
        q = q.filter(Dataset.workspace_id == workspace_id)
    return q.order_by(Dataset.created_at.desc()).all()


@router.get("/{dataset_id}", response_model=DatasetOut)
def get_dataset(
    dataset_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return ds


@router.post("/upload", response_model=DatasetOut, status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    request: Request,
    workspace_id: str = Form(...),
    name: Optional[str] = Form(None),
    description: str = Form(""),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    settings = get_settings()
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required")

    ext = Path(file.filename).suffix.lower().lstrip(".")
    if ext not in ALLOWED_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '.{ext}'. Allowed: {', '.join(sorted(ALLOWED_FORMATS))}",
        )

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File exceeds {settings.MAX_UPLOAD_MB}MB limit")

    dest_name = f"{uuid.uuid4().hex}_{Path(file.filename).name}"
    dest_path = Path(settings.UPLOAD_DIR) / dest_name
    dest_path.write_bytes(content)

    try:
        df = load_dataframe(str(dest_path), ext)
        quality_score, profile = profile_dataframe(df)
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Failed to parse dataset: {exc}")

    base_table = sanitize_table_name(name or file.filename)
    table_name = base_table
    suffix = 1
    while db.query(Dataset).filter(
        Dataset.workspace_id == workspace_id, Dataset.table_name == table_name
    ).first():
        suffix += 1
        table_name = f"{base_table}_{suffix}"

    ds = Dataset(
        workspace_id=workspace_id,
        name=(name or Path(file.filename).stem).strip(),
        table_name=table_name,
        description=description.strip(),
        file_path=str(dest_path),
        file_format=ext,
        file_size_bytes=len(content),
        row_count=len(df),
        column_count=len(df.columns),
        quality_score=quality_score,
        profile_json=profile,
        created_by_id=current_user.id,
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    # Auto-generate KPIs & Charts dashboard for the newly uploaded dataset
    generate_dashboard_for_dataset(db, ds, current_user)

    record_audit(
        db,
        "dataset.uploaded",
        "dataset",
        ds.id,
        user=current_user,
        details={"name": ds.name, "table_name": ds.table_name, "rows": ds.row_count},
        request=request,
    )
    return ds


@router.get("/{dataset_id}/download")
def download_dataset(
    dataset_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds or not Path(ds.file_path).exists():
        raise HTTPException(status_code=404, detail="Dataset file not found")

    record_audit(db, "dataset.downloaded", "dataset", ds.id, user=current_user, request=request)
    return FileResponse(ds.file_path, filename=f"{ds.table_name}.{ds.file_format}")


@router.post("/{dataset_id}/auto-clean")
def auto_clean_dataset(
    dataset_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")

    df = load_dataframe(ds.file_path, ds.file_format)
    quality_before = ds.quality_score
    cleaned_df, clean_report = auto_clean_dataframe(df)

    # Save cleaned CSV alongside original
    settings = get_settings()
    clean_name = f"{uuid.uuid4().hex}_{ds.table_name}_cleaned.csv"
    clean_path = Path(settings.UPLOAD_DIR) / clean_name
    cleaned_df.to_csv(clean_path, index=False)

    quality_after, new_profile = profile_dataframe(cleaned_df)
    clean_report["quality_before"] = quality_before
    clean_report["quality_after"] = quality_after

    ds.file_path = str(clean_path)
    ds.file_format = "csv"
    ds.file_size_bytes = clean_path.stat().st_size
    ds.row_count = len(cleaned_df)
    ds.column_count = len(cleaned_df.columns)
    ds.quality_score = quality_after
    ds.profile_json = new_profile
    db.commit()
    db.refresh(ds)

    record_audit(
        db,
        "dataset.auto_cleaned",
        "dataset",
        ds.id,
        user=current_user,
        details=clean_report,
        request=request,
    )
    return {"dataset": DatasetOut.model_validate(ds), "report": clean_report}


@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(
    dataset_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["admin", "analyst"])),
):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")

    Path(ds.file_path).unlink(missing_ok=True)
    db.delete(ds)
    db.commit()
    record_audit(db, "dataset.deleted", "dataset", dataset_id, user=current_user, request=request)
