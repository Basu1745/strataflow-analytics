from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Strataflow Analytics"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # Security
    SECRET_KEY: str = "change-me-in-production-use-64-char-random-hex-key"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # Separate Platform Owner Console Credentials (override via .env in production)
    OWNER_EMAIL: str = "owner@strataflow.io"
    OWNER_PASSWORD: str = "OwnerMaster@2026"

    # Database: defaults to local SQLite for zero-config dev; set DATABASE_URL for PostgreSQL in production
    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'data' / 'aetherlytics.db').as_posix()}"

    # Storage for uploaded datasets (CSV, Parquet, Excel)
    UPLOAD_DIR: str = str(BASE_DIR / "data" / "uploads")
    MAX_UPLOAD_MB: int = 100

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # Rate Limiting
    RATE_LIMIT_PER_MINUTE: int = 120


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    if settings.DATABASE_URL.startswith("sqlite:///"):
        db_path = Path(settings.DATABASE_URL.replace("sqlite:///", ""))
        db_path.parent.mkdir(parents=True, exist_ok=True)
    return settings
