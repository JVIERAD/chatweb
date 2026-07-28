from sqlalchemy import Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.mixins import TimestampMixin, UUIDPrimaryKeyMixin


class User(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "users"
    __table_args__ = (
        # Username único sin distinguir mayúsculas/minúsculas (evita cuentas
        # "Javier" y "javier" separadas) — se conserva la capitalización tal
        # como la escribió el usuario, solo la unicidad ignora el caso.
        Index("ux_users_username_lower", text("lower(username)"), unique=True),
    )

    username: Mapped[str] = mapped_column(String(30), index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    # Solo se usa para recuperación de contraseña, nunca para login (ver docs/01-especificacion-funcional.md).
    # unique=True: la recuperación busca al usuario por este campo, no puede haber ambigüedad.
    backup_email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
