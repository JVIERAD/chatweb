import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.contact_request import ContactRequestStatus
from app.schemas.user import UserPublic


class SearchResult(BaseModel):
    exact_match: UserPublic | None
    suggestions: list[UserPublic]


class ContactRequestCreate(BaseModel):
    receiver_id: uuid.UUID


class ContactRequestPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sender: UserPublic
    receiver: UserPublic
    status: ContactRequestStatus
    created_at: datetime
    responded_at: datetime | None


class ContactPublic(BaseModel):
    id: uuid.UUID
    user: UserPublic  # el otro usuario del contacto, no el usuario autenticado
    created_at: datetime
    blocked_by_me: bool
    blocked_by_them: bool
    online: bool  # presencia del otro usuario, ver app/websockets/manager.py
