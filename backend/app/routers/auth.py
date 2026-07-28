import secrets
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.security import create_access_token, hash_password, verify_password
from app.auth.sessions import end_session, start_session
from app.core.database import get_db
from app.core.email import send_password_reset_email
from app.core.redis import get_redis
from app.models import User
from app.schemas.auth import (
    PasswordResetConfirm,
    PasswordResetConfirmResponse,
    PasswordResetRequest,
    Token,
)
from app.schemas.user import UserCreate, UserPublic

router = APIRouter()

PASSWORD_RESET_PREFIX = "password_reset"
PASSWORD_RESET_TTL_SECONDS = 30 * 60


@router.post("/register", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
async def register(payload: UserCreate, db: AsyncSession = Depends(get_db)) -> User:
    existing = await db.scalar(select(User).where(func.lower(User.username) == payload.username.lower()))
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "El username ya está en uso")

    existing_email = await db.scalar(select(User).where(User.backup_email == payload.backup_email))
    if existing_email is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Ese correo ya está vinculado a una cuenta. Si es tuya, usa la opción "
            "'¿Olvidaste tu contraseña?' para recuperar el acceso.",
        )

    user = User(
        username=payload.username,
        password_hash=hash_password(payload.password),
        backup_email=payload.backup_email,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/login", response_model=Token)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> Token:
    user = await db.scalar(select(User).where(func.lower(User.username) == form_data.username.lower()))
    if user is None or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Username o contraseña incorrectos")

    # Sesión única: esto invalida cualquier sesión abierta en otro dispositivo.
    session_id = await start_session(redis, str(user.id))
    access_token = create_access_token(user_id=str(user.id), session_id=session_id)
    return Token(access_token=access_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    current_user: User = Depends(get_current_user),
    redis: Redis = Depends(get_redis),
) -> None:
    await end_session(redis, str(current_user.id))


@router.get("/me", response_model=UserPublic)
async def me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.post("/password-reset/request", status_code=status.HTTP_202_ACCEPTED)
async def request_password_reset(
    payload: PasswordResetRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> dict:
    user = await db.scalar(select(User).where(User.backup_email == payload.backup_email))
    if user is not None:
        reset_token = secrets.token_urlsafe(32)
        await redis.set(
            f"{PASSWORD_RESET_PREFIX}:{reset_token}", str(user.id), ex=PASSWORD_RESET_TTL_SECONDS
        )
        await send_password_reset_email(
            to=user.backup_email, username=user.username, reset_token=reset_token
        )
    # Respuesta genérica exista o no el correo, para no filtrar qué cuentas están registradas.
    return {"detail": "Si el correo está registrado, se enviaron instrucciones de recuperación"}


@router.post("/password-reset/confirm", response_model=PasswordResetConfirmResponse)
async def confirm_password_reset(
    payload: PasswordResetConfirm,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> User:
    key = f"{PASSWORD_RESET_PREFIX}:{payload.token}"
    user_id = await redis.get(key)
    if user_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Token inválido o expirado")

    user = await db.get(User, uuid.UUID(user_id))
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Token inválido o expirado")

    user.password_hash = hash_password(payload.new_password)
    await db.commit()
    await redis.delete(key)
    # Fuerza a re-loguearse en todos los dispositivos tras cambiar la contraseña.
    await end_session(redis, str(user.id))
    # Se devuelve el username para que el usuario sepa con qué cuenta iniciar sesión.
    return user
