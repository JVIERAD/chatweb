from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.mixins import TimestampMixin, UUIDPrimaryKeyMixin


class User(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "users"

    username: Mapped[str] = mapped_column(String(30), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    # Solo se usa para recuperación de contraseña, nunca para login (ver docs/01-especificacion-funcional.md).
    # unique=True: la recuperación busca al usuario por este campo, no puede haber ambigüedad.
    backup_email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
