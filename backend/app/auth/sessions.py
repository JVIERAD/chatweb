import uuid

from redis.asyncio import Redis

from app.core.config import settings

SESSION_KEY_PREFIX = "session"


def _session_key(user_id: str) -> str:
    return f"{SESSION_KEY_PREFIX}:{user_id}"


async def start_session(redis: Redis, user_id: str) -> str:
    """Crea una sesión nueva para el usuario, invalidando cualquier sesión anterior.

    Implementa la regla de sesión única: al guardar un session_id nuevo bajo la
    misma clave, cualquier JWT emitido en un login previo deja de validar en
    is_session_valid() aunque no haya expirado por tiempo.
    """
    session_id = uuid.uuid4().hex
    await redis.set(_session_key(user_id), session_id, ex=settings.jwt_expire_minutes * 60)
    return session_id


async def is_session_valid(redis: Redis, user_id: str, session_id: str) -> bool:
    current = await redis.get(_session_key(user_id))
    return current is not None and current == session_id


async def end_session(redis: Redis, user_id: str) -> None:
    await redis.delete(_session_key(user_id))
