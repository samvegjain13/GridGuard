import os
from pathlib import Path
from typing import List, Literal
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    GRIDGUARD_ENV: Literal["development", "demo", "production", "testing"] = "demo"
    DEBUG: bool = True
    APP_NAME: str = "GridGuard"

    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///./gridguard.db"

    # Security
    JWT_SECRET_KEY: str = "supersecret_demo_key_please_change_for_production_use"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    WS_TICKET_EXPIRE_SECONDS: int = 30
    SSE_TICKET_EXPIRE_SECONDS: int = 60

    # Simulator
    SIMULATOR_AUTO_START: bool = True
    SIMULATOR_TICK_SECONDS: int = 10
    SIMULATOR_PERSIST_SECONDS: int = 60
    SIMULATOR_BUFFER_SIZE: int = 300
    SIMULATOR_SEED: int = 42
    SIMULATOR_WAL_DIR: str = "./data/simulator_wal"

    # Wastage Detection
    WASTAGE_VACANCY_MINUTES: int = 15
    SENSOR_FRESHNESS_MINUTES: int = 5

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @property
    def is_sqlite(self) -> bool:
        return "sqlite" in self.DATABASE_URL


settings = Settings()

# Ensure required runtime directories exist
Path(settings.SIMULATOR_WAL_DIR).mkdir(parents=True, exist_ok=True)
Path("./data/ml_models").mkdir(parents=True, exist_ok=True)
