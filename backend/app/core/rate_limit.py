from fastapi import HTTPException, status
from redis.asyncio import Redis


async def enforce_rate_limit(redis: Redis, key: str, *, limit: int, window_seconds: int) -> None:
    """Ventana fija: cuenta intentos bajo `key` y expira el contador tras window_seconds.

    No es una ventana deslizante exacta, pero alcanza para el propósito de
    anti-abuso del MVP (ver docs/01-especificacion-funcional.md, punto 5).
    """
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, window_seconds)
    if count > limit:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Demasiadas solicitudes, intenta más tarde"
        )
