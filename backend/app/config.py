from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "UniTrack Inventory API"
    app_env: str = "development"
    database_url: str = "sqlite:///./unitrack.db"
    jwt_secret_key: str = "development-only-change-this-secret"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 45
    refresh_token_expire_days: int = 14
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    auto_create_schema: bool = True
    seed_admin_email: str = "admin@university.edu"
    seed_admin_password: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_ignore_empty=True,
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        if self.app_env.lower() == "production" and (
            self.jwt_secret_key == "development-only-change-this-secret"
            or len(self.jwt_secret_key) < 32
        ):
            raise ValueError("Production requires a JWT_SECRET_KEY with at least 32 characters.")
        if self.app_env.lower() == "production" and self.auto_create_schema:
            raise ValueError("Production must disable AUTO_CREATE_SCHEMA and use Alembic migrations.")
        if self.app_env.lower() == "production" and not self.database_url.startswith("postgresql"):
            raise ValueError("Production deployments must use PostgreSQL.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
