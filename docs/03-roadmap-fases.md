# Roadmap por Fases — MVP

Estado general: **Fase 0 en curso** (setup de contexto y estructura). Marcar cada fase como completada aquí a medida que se cierre, para que cualquier sesión futura sepa dónde se quedó el proyecto sin tener que releer todo el historial.

## Fase 0 — Setup del proyecto
- [x] Documentar idea, especificación funcional y arquitectura (`docs/`).
- [x] Crear agentes especializados (`.claude/agents/`).
- [x] Crear estructura de carpetas del monorepo (`backend/`, `frontend/`, `docker-compose.yml`, `.env.example`) — esqueleto mínimo funcional (FastAPI con endpoint `/health`, React+Vite con página placeholder), sin dependencias instaladas todavía.
- [x] Inicializar repositorio git y primer commit.

## Fase 1 — Backend base
- [ ] Proyecto FastAPI mínimo (`main.py`, estructura `app/`).
- [ ] Conexión a PostgreSQL (SQLAlchemy async) y Redis.
- [ ] Modelos de datos: `users`, `contact_requests`, `contacts`, `messages`, `blocks`.
- [ ] Migraciones con Alembic.

## Fase 2 — Autenticación
- [ ] Registro (username + password + correo de respaldo), hash con bcrypt.
- [ ] Login → emisión de JWT, sesión única por usuario (invalidar token anterior al loguear en otro dispositivo).
- [ ] Recuperación de contraseña vía correo de respaldo.
- [ ] Middlewares/dependencias de autenticación para rutas protegidas.

## Fase 3 — Búsqueda y solicitudes de contacto
- [ ] Endpoint de búsqueda por username exacto + sugerencias parecidas.
- [ ] Enviar / aceptar / rechazar solicitud de contacto.
- [ ] Rate limiting sobre el envío de solicitudes (~20/hora/usuario).

## Fase 4 — Gestión de contactos
- [ ] Bloquear / desbloquear contacto.
- [ ] Eliminar contacto (borra conversación asociada).
- [ ] Borrar conversación manualmente.

## Fase 5 — Chat en tiempo real
- [ ] Gestor de conexiones WebSocket (FastAPI nativo) por usuario autenticado.
- [ ] Envío/recepción de mensajes en tiempo real entre dos usuarios con contacto aceptado.
- [ ] Persistencia de mensajes + endpoint de historial.
- [ ] Presencia en línea/fuera de línea (vía Redis pub/sub o similar).

## Fase 6 — Frontend
- [ ] Setup React + Vite, estructura de carpetas, cliente HTTP y WebSocket.
- [ ] Pantallas: registro, login, recuperación de contraseña.
- [ ] Búsqueda de usuarios + envío de solicitudes.
- [ ] Bandeja de solicitudes recibidas (aceptar/rechazar).
- [ ] Lista de contactos con estado en línea/fuera de línea.
- [ ] Interfaz de chat (historial + envío/recepción en tiempo real).
- [ ] Acciones de gestión de contacto (bloquear/desbloquear/eliminar/borrar conversación).

## Fase 7 — Integración y pruebas locales
- [ ] `docker compose up` levantando backend + Postgres + Redis end-to-end.
- [ ] Frontend local (`npm run dev`) contra el backend en Docker.
- [ ] Prueba manual del flujo completo: registro → login → búsqueda → solicitud → aceptar → chat en tiempo real → bloquear/eliminar.

## Fase 8 — Despliegue
- [ ] VM Debian en VirtualBox con Docker instalado.
- [ ] `docker compose up -d` en la VM (backend + Postgres + Redis).
- [ ] Configurar Cloudflare Tunnel apuntando al backend de la VM.
- [ ] Configurar Cloudflare Pro (WAF, DDoS) delante del túnel.
- [ ] Desplegar frontend en Vercel apuntando al dominio del túnel.
- [ ] Verificar CORS y WSS en producción end-to-end.

## Fuera de alcance del MVP (backlog futuro)
No implementar sin que el usuario lo pida explícitamente:
- Sistema de stickers.
- Cifrado end-to-end.
- Sesiones multi-dispositivo.
- Presencia avanzada ("escribiendo...", visto/entregado).
- Envío de imágenes/archivos, llamadas/videollamadas.
- Notificaciones push externas al navegador.
- Grupos / chats múltiples.
