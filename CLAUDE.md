# ChatWeb — Plataforma Web de Mensajería en Tiempo Real

Este archivo se carga automáticamente en cada sesión de Claude Code en este repositorio. Es un punto de entrada rápido; el contexto completo vive en `docs/`.

## Qué es esto

Plataforma web de chat 1 a 1 (estilo WhatsApp Web) sin apps móviles: registro con username/password, búsqueda de usuarios, solicitudes de contacto (aceptar/rechazar) y chat de texto en tiempo real. Accesible desde cualquier navegador, pensada para ser escalable a futuro.

**Antes de trabajar en el proyecto, lee en este orden:**
1. `docs/00-idea-proyecto.md` — visión, objetivo, alcance del MVP.
2. `docs/01-especificacion-funcional.md` — reglas de negocio cerradas (auth, contactos, chat, rate limiting).
3. `docs/02-arquitectura-tecnica.md` — stack, servicios, estructura de carpetas, despliegue.
4. `docs/03-roadmap-fases.md` — plan de implementación por fases y estado actual del proyecto.

## Stack (resumen — detalle en docs/02-arquitectura-tecnica.md)

- **Frontend:** React + Vite (sin Next.js — decisión explícita), SPA fuera de Docker, en Vercel.
- **Backend:** FastAPI + WebSockets nativos (sin Socket.IO).
- **DB:** PostgreSQL. **Cache/pub-sub:** Redis.
- **Auth:** JWT + bcrypt. Sesión única por usuario.
- **Contenedores:** Docker Compose (backend + Postgres + Redis).
- **Despliegue:** VM Debian (VirtualBox, laptop del usuario) → Docker → Cloudflare Tunnel ↔ Vercel, con Cloudflare Pro delante (WAF/DDoS).

## Decisiones que NO hay que reabrir sin pedírselo al usuario

- Sin cifrado end-to-end. Mensajes legibles en la BD. Sí hay transporte cifrado (TLS/WSS) y bcrypt para contraseñas.
- Sin verificación por correo para registrarse o loguearse. El correo de respaldo es SOLO para recuperar contraseña.
- Sesión única por usuario — loguearse en un dispositivo nuevo invalida la sesión anterior (no hay multi-dispositivo en el MVP). Implementada vía Redis (`app/auth/sessions.py`), no solo con la expiración del JWT.
- JWT expira a los 60 minutos (confirmado explícitamente con el usuario, no es un valor arbitrario).
- Registro y login son pasos separados — `/auth/register` no devuelve token, el usuario debe loguearse después.
- No hay proveedor de email configurado todavía (`app/core/email.py` es un stub que solo loguea) — pendiente de decidir antes de la Fase 8.
- Chat en tiempo real: WebSocket único por usuario (`/ws/chat?token=<jwt>`), multiplexado por `contact_id`. Presencia en línea/fuera de línea vive en memoria del backend (`app/websockets/manager.py`), no en Redis — válido mientras el backend sea una sola instancia (ver decisión en `docs/03-roadmap-fases.md`, Fase 5).
- Frontend: React + Vite puro (sin CSS Modules ni librería de estado — Context + hooks alcanza). Token JWT en `localStorage`. Un solo WebSocket por sesión, abierto en `ChatContext`, no uno por conversación. Nuevas solicitudes de contacto y cambios de bloqueo no llegan en tiempo real al otro usuario (solo mensajes y presencia) — se ven al recargar.
- `frontend/.env` no está en el repo (gitignored) — hay que copiarlo de `frontend/.env.example` antes de `npm run dev`, si no todas las llamadas a la API fallan.
- Presencia limitada a en línea/fuera de línea (nada de "escribiendo...", ni visto/entregado).
- Búsqueda de usuarios por username exacto (con sugerencias parecidas), no búsqueda difusa abierta. `username` es único sin distinguir mayúsculas/minúsculas en toda la app (búsqueda, login, registro).
- Rate limit en solicitudes de contacto: 20/hora/usuario, ventana fija en Redis. También hay rate limit en login (10/15min por username), registro (5/hora por IP) y password-reset/request (3/hora por correo + 10/hora por IP) — este último protege la cuota del futuro proveedor de email real.
- `_client_ip()` en `app/routers/auth.py` ya confía en `CF-Connecting-IP`/`X-Forwarded-For` (con fallback a `request.client.host`) — solo es seguro porque el backend en producción (`docker-compose.prod.yml`) publica su puerto únicamente en `127.0.0.1`, no expuesto sin pasar por Cloudflare.
- `ENVIRONMENT=production` + `JWT_SECRET` corto (<32 caracteres) hace que el backend se niegue a arrancar (`app/core/config.py`) — evita desplegar con el secreto de ejemplo. En desarrollo `ENVIRONMENT` no está seteado y el chequeo no aplica.
- `docker-compose.prod.yml` es un archivo aparte para la VM (no reemplaza `docker-compose.yml`, que sigue siendo el de desarrollo local) — sin `--reload`, sin volumen de código, Postgres/Redis sin puertos publicados al host, `POSTGRES_PASSWORD` obligatorio sin default.
- Historial de chat paginado: el frontend pide de a 50 mensajes (`ChatWindow`), con un botón "Cargar mensajes anteriores" que usa el cursor `before` que el backend ya soportaba desde la Fase 5.
- Stickers, imágenes, llamadas, grupos y multi-dispositivo quedan fuera del MVP — ver `docs/00-idea-proyecto.md` y `docs/03-roadmap-fases.md`.

Si una tarea pareciera requerir romper alguna de estas reglas, preguntar al usuario antes de hacerlo — no asumir.

## Agentes especializados disponibles

Este proyecto tiene subagentes en `.claude/agents/`, ya orientados al stack y las convenciones de arriba. Úsalos para trabajo enfocado en su área en vez de hacerlo todo desde la sesión principal:

- **`backend-fastapi`** — API REST, WebSockets, modelos SQLAlchemy, auth, lógica de negocio (contactos/mensajes/rate limiting).
- **`frontend-react`** — UI en React + Vite, integración con la API y el WebSocket.
- **`infra-docker`** — Docker Compose, variables de entorno, Cloudflare Tunnel, despliegue en la VM.

## Estado actual

Ver `docs/03-roadmap-fases.md` para el detalle fase por fase y marcar ahí el avance. Al momento de escribir esto: Fase 0 a Fase 7 completas, más un pulido adicional (rate limiting, paginación de historial, estado de relación en búsqueda) y el endurecimiento de seguridad de la Fase 8 (JWT_SECRET real + fail-fast, IP real detrás de Cloudflare, `docker-compose.prod.yml`, `.env.prod.example`) ya en el código y validado localmente. Ver `docs/02-arquitectura-tecnica.md` para el checklist exacto de cómo arrancar el proyecto. Siguiente: el resto de la Fase 8 (VM Debian, Cloudflare Tunnel, Vercel) requiere acceso que Claude no tiene desde este entorno — no hay GitHub conectado (ni `gh` CLI ni conector), Vercel sí está conectado y confirmado. El proveedor de email real (Resend, Brevo u otro) sigue pendiente de decidir — no hay dominio propio verificado todavía.
