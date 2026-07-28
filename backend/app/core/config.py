from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://chatweb:chatweb@postgres:5432/chatweb"
    redis_url: str = "redis://redis:6379/0"
    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60
    cors_origins: list[str] = ["http://localhost:5173"]
    # "development" en local/Docker Compose de dev. Debe pasar a "production"
    # en el .env de la VM (ver .env.prod.example) — activa el chequeo de abajo.
    environment: str = "development"

    class Config:
        env_file = ".env"


settings = Settings()

# Por longitud, no por texto exacto: un `openssl rand -hex 32` da 64
# caracteres, así que cualquier placeholder corto ("change-me",
# "change-me-in-production", etc.) cae acá sin tener que enumerarlos todos.
MIN_PRODUCTION_JWT_SECRET_LENGTH = 32

if settings.environment == "production" and len(settings.jwt_secret) < MIN_PRODUCTION_JWT_SECRET_LENGTH:
    # Falla rápido en el arranque en vez de dejar el sistema corriendo en
    # producción con un secreto de JWT débil o de ejemplo (cualquiera podría
    # falsificar tokens de sesión válidos si es predecible).
    raise RuntimeError(
        f"JWT_SECRET tiene menos de {MIN_PRODUCTION_JWT_SECRET_LENGTH} caracteres con "
        "ENVIRONMENT=production — parece un valor de ejemplo, no un secreto real. "
        "Generá uno con `openssl rand -hex 32` y configuralo en el .env de la VM."
    )
