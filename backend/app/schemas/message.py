import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MessagePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    contact_id: uuid.UUID
    sender_id: uuid.UUID
    content: str
    created_at: datetime


class WSIncomingMessage(BaseModel):
    type: Literal["message"]
    contact_id: uuid.UUID
    content: str = Field(min_length=1, max_length=4000)
