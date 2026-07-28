import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import decode_access_token
from app.auth.sessions import is_session_valid
from app.core.database import get_db
from app.core.redis import get_redis
from app.models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

credentials_exception = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="No se pudo validar la sesión",
    headers={"WWW-Authenticate": "Bearer"},
)


async def resolve_user_id_from_token(token: str, redis: Redis) -> uuid.UUID | None:
    """Valida un JWT + su sesión en Redis. Compartido entre auth HTTP y el WebSocket de chat."""
    try:
        payload = decode_access_token(token)
    except JWTError:
        return None

    user_id = payload.get("sub")
    session_id = payload.get("sid")
    if user_id is None or session_id is None:
        return None

    if not await is_session_valid(redis, user_id, session_id):
        return None

    return uuid.UUID(user_id)


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> User:
    user_id = await resolve_user_id_from_token(token, redis)
    if user_id is None:
        raise credentials_exception

    user = await db.get(User, user_id)
    if user is None:
        raise credentials_exception
    return user
