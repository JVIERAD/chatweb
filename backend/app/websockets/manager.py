import logging
import uuid
from collections import defaultdict

from fastapi import WebSocket

logger = logging.getLogger("chatweb.websockets")


class ConnectionManager:
    """Registro en memoria de conexiones WS activas por usuario.

    Es un singleton de proceso: correcto mientras el backend corra como una
    sola instancia (ver docker-compose.yml). Si en el futuro se escala a más
    de un contenedor de backend, esto necesita moverse a Redis pub/sub para
    que los mensajes lleguen a un usuario conectado a otra instancia.
    """

    def __init__(self) -> None:
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)

    def connect(self, user_id: uuid.UUID, websocket: WebSocket) -> None:
        self._connections[user_id].add(websocket)

    def disconnect(self, user_id: uuid.UUID, websocket: WebSocket) -> None:
        connections = self._connections.get(user_id)
        if connections is None:
            return
        connections.discard(websocket)
        if not connections:
            del self._connections[user_id]

    def is_online(self, user_id: uuid.UUID) -> bool:
        return bool(self._connections.get(user_id))

    async def send_to_user(self, user_id: uuid.UUID, payload: dict) -> None:
        for websocket in list(self._connections.get(user_id, ())):
            try:
                await websocket.send_json(payload)
            except Exception:
                logger.warning("No se pudo enviar a un socket de %s, se limpiará al desconectar", user_id)


manager = ConnectionManager()
