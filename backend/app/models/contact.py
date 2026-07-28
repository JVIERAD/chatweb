import uuid

from sqlalchemy import CheckConstraint, ForeignKey, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin, UUIDPrimaryKeyMixin
from app.models.user import User


class Contact(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Relación de contacto aceptada entre dos usuarios (habilita el chat entre ambos).

    Se guarda como un único registro por par, con user_a_id < user_b_id para evitar
    filas duplicadas invertidas — quien crea el registro (al aceptar una solicitud)
    debe ordenar el par antes de insertarlo.
    """

    __tablename__ = "contacts"
    __table_args__ = (
        UniqueConstraint("user_a_id", "user_b_id", name="uq_contacts_pair"),
        CheckConstraint("user_a_id < user_b_id", name="ck_contacts_pair_order"),
    )

    user_a_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_b_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    user_a: Mapped[User] = relationship(foreign_keys=[user_a_id])
    user_b: Mapped[User] = relationship(foreign_keys=[user_b_id])
