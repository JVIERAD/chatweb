import logging

logger = logging.getLogger("chatweb.email")


async def send_password_reset_email(*, to: str, reset_token: str) -> None:
    """Stub de envío de correo para desarrollo.

    No hay proveedor de email real configurado todavía (pendiente de decidir
    antes del despliegue — ver Fase 8 en docs/03-roadmap-fases.md). Por ahora
    solo registra el token en el log del backend para poder probar el flujo
    de recuperación de contraseña en local.
    """
    logger.info("Password reset requested for %s — token=%s", to, reset_token)
