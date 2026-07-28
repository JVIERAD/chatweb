import asyncio
import json
import logging
import uuid

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, status
from pydantic import ValidationError
from redis.asyncio import Redis
from sqlalchemy import and_, or_, select

from app.auth.dependencies import resolve_user_id_from_token
from app.core.database import AsyncSessionLocal
from app.core.redis import get_redis
from app.models import Block, Contact, Message, User
from app.schemas.message import WSIncomingMessage
from app.websockets.manager import manager

router = APIRouter()

logger = logging.getLogger("chatweb.chat")

HEARTBEAT_INTERVAL_SECONDS = 30


async def _authenticate(token: str | None, redis: Redis) -> User | None:
    if token is None:
        return None
    user_id = await resolve_user_id_from_token(token, redis)
    if user_id is None:
        return None
    async with AsyncSessionLocal() as db:
        return await db.get(User, user_id)


async def _heartbeat(websocket: WebSocket) -> None:
    # Cloudflare Tunnel corta WebSockets inactivos (~100s) — este ping cada
    # 30s los mantiene vivos. Falla en silencio: el cierre real del socket
    # lo maneja el loop principal de receive().
    try:
        while True:
            await asyncio.sleep(HEARTBEAT_INTERVAL_SECONDS)
            await websocket.send_json({"type": "ping"})
    except Exception:
        return


async def _broadcast_presence(user_id: uuid.UUID, online: bool) -> None:
    async with AsyncSessionLocal() as db:
        stmt = select(Contact).where(or_(Contact.user_a_id == user_id, Contact.user_b_id == user_id))
        contacts = (await db.scalars(stmt)).all()

    payload = {"type": "presence", "user_id": str(user_id), "online": online}
    for contact in contacts:
        other_id = contact.user_b_id if contact.user_a_id == user_id else contact.user_a_id
        await manager.send_to_user(other_id, payload)


async def _handle_incoming_message(raw: str, sender: User, websocket: WebSocket) -> None:
    try:
        data = json.loads(raw)
        payload = WSIncomingMessage.model_validate(data)
    except (json.JSONDecodeError, ValidationError):
        await websocket.send_json({"type": "error", "detail": "Mensaje inválido"})
        return

    async with AsyncSessionLocal() as db:
        contact = await db.get(Contact, payload.contact_id)
        if contact is None or sender.id not in (contact.user_a_id, contact.user_b_id):
            await websocket.send_json({"type": "error", "detail": "Contacto no encontrado"})
            return

        other_user_id = contact.user_b_id if contact.user_a_id == sender.id else contact.user_a_id

        blocked = await db.scalar(
            select(Block).where(
                or_(
                    and_(Block.blocker_id == sender.id, Block.blocked_id == other_user_id),
                    and_(Block.blocker_id == other_user_id, Block.blocked_id == sender.id),
                )
            )
        )
        if blocked is not None:
            await websocket.send_json({"type": "error", "detail": "No puedes enviar mensajes a este usuario"})
            return

        message = Message(contact_id=contact.id, sender_id=sender.id, content=payload.content)
        db.add(message)
        await db.commit()
        await db.refresh(message)

        outgoing = {
            "type": "message",
            "id": str(message.id),
            "contact_id": str(message.contact_id),
            "sender_id": str(message.sender_id),
            "content": message.content,
            "created_at": message.created_at.isoformat(),
        }

    await manager.send_to_user(sender.id, outgoing)
    await manager.send_to_user(other_user_id, outgoing)


@router.websocket("/ws/chat")
async def chat_websocket(websocket: WebSocket, redis: Redis = Depends(get_redis)) -> None:
    await websocket.accept()

    token = websocket.query_params.get("token")
    user = await _authenticate(token, redis)
    if user is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    was_online_before = manager.is_online(user.id)
    manager.connect(user.id, websocket)
    if not was_online_before:
        await _broadcast_presence(user.id, online=True)

    heartbeat_task = asyncio.create_task(_heartbeat(websocket))
    try:
        while True:
            raw = await websocket.receive_text()
            await _handle_incoming_message(raw, user, websocket)
    except WebSocketDisconnect:
        pass
    finally:
        heartbeat_task.cancel()
        manager.disconnect(user.id, websocket)
        if not manager.is_online(user.id):
            await _broadcast_presence(user.id, online=False)
