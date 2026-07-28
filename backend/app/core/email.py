import logging

logger = logging.getLogger("chatweb.email")


async def send_password_reset_email(*, to: str, username: str, reset_token: str) -> None:
    """Stub de envío de correo para desarrollo.

    No hay proveedor de email real configurado todavía (pendiente de decidir
    antes del despliegue — ver Fase 8 en docs/03-roadmap-fases.md). Por ahora
    solo registra el mensaje en el log del backend para poder probar el flujo
    de recuperación de contraseña en local.

    El correo real (cuando se conecte un proveedor) debe incluir el username:
    el usuario pidió recuperar contraseña porque probablemente no recuerda con
    qué cuenta se registró, así que el token solo no basta.
    """
    logger.info(
        "Password reset requested for %s (username=%s) — token=%s", to, username, reset_token
    )
