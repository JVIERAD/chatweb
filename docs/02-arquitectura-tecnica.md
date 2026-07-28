# Arquitectura Técnica

## Stack

| Capa | Tecnología | Notas |
|---|---|---|
| Frontend | React + Vite | SPA pura, sin SSR/SSG. Sin Next.js (decisión explícita — poca flexibilidad de personalización a largo plazo). Fuera de Docker, desplegado en Vercel. |
| Backend | FastAPI (Python) | REST + WebSockets nativos de FastAPI/Starlette. Sin Socket.IO (evita mezclar el ecosistema JS de Socket.IO con un backend Python). |
| Base de datos | PostgreSQL | Usuarios, mensajes, contactos y solicitudes son datos relacionales. |
| Cache / pub-sub | Redis | Sesión única (JWT), rate limiting. La presencia (en línea/fuera de línea) terminó resolviéndose en memoria del propio backend, no en Redis — ver la decisión documentada en `docs/03-roadmap-fases.md` (Fase 5). Si en el futuro se escala a más de una instancia de backend, tanto la presencia como el enrutamiento de mensajes entre usuarios conectados a instancias distintas necesitan moverse a Redis pub/sub. |
| Autenticación | JWT + bcrypt | Sesión única por usuario (un login nuevo invalida el token anterior). |
| Contenedores | Docker Compose | Servicios: `backend`, `postgres`, `redis`. |
| Despliegue | VM Debian (VirtualBox) + Cloudflare Tunnel + Vercel | Ver sección de despliegue. |

## Servicios (Docker Compose)

```
docker-compose.yml
├── backend   (FastAPI, expone WebSocket + REST)
├── postgres  (persistencia)
└── redis     (presencia / cache / pub-sub)
```

El frontend **no** corre en Docker — se despliega directamente en Vercel y consume el backend por HTTPS/WSS a través del dominio del túnel de Cloudflare.

## Estructura de carpetas propuesta (monorepo)

```
chatweb/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── models/         # SQLAlchemy models
│   │   ├── schemas/        # Pydantic request/response models
│   │   ├── routers/        # endpoints REST
│   │   ├── websockets/     # gestor de conexiones WS, chat en tiempo real
│   │   ├── auth/           # JWT, bcrypt, sesión única (Redis), dependencias de auth
│   │   └── core/           # config, conexión DB/Redis, email (stub)
│   ├── alembic/            # migraciones
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/          # cliente fetch + módulos por dominio (auth, users, contacts)
│   │   ├── context/       # AuthContext (token/usuario) y ChatContext (WebSocket + estado)
│   │   ├── pages/          # pantallas: login, registro, recuperación, app de chat
│   │   ├── components/      # Sidebar, ContactList, SearchBar, ChatWindow, etc.
│   │   ├── types.ts          # tipos TS reflejando los schemas del backend
│   │   └── styles.css         # una sola hoja de estilos global (sin CSS Modules)
│   ├── vite.config.ts
│   └── package.json
├── docker-compose.yml
├── .env.example
├── docs/
└── CLAUDE.md
```

Esta estructura se confirma/ajusta al iniciar la Fase 0 del roadmap (`03-roadmap-fases.md`), no es definitiva hasta ese momento.

## Flujo de despliegue

1. Código en GitHub (repo del proyecto).
2. La VM Debian (dentro de VirtualBox, en la laptop Windows del usuario) hace `git pull` y levanta `docker compose up -d` (backend + Postgres + Redis).
3. **Cloudflare Tunnel** expone el backend de la VM a internet sin necesidad de IP pública — genera una URL/dominio estable.
4. **Cloudflare Pro** se coloca delante de ese túnel: WAF, protección DDoS, ocultamiento de IP real del servidor, cacheo donde aplique.
5. El **frontend en Vercel** (siempre online, con CDN) apunta al dominio del túnel para sus llamadas REST y su conexión WebSocket (WSS).

### Consideraciones importantes
- CORS en el backend debe permitir explícitamente el origen del frontend en Vercel.
- La conexión WebSocket debe usar `wss://` (no `ws://`) en producción, ya que pasa por Cloudflare.
- Las URLs de backend en el frontend deben salir de variables de entorno (`.env` / `import.meta.env` en Vite), nunca hardcodeadas, porque cambian entre entorno local (Docker en localhost) y producción (dominio del túnel).
- Secretos (JWT secret, credenciales de Postgres, token del túnel de Cloudflare) van en `.env`, nunca committeados — usar `.env.example` como plantilla.

## Entorno local de desarrollo

En desarrollo, todo el stack (backend + Postgres + Redis) corre con `docker compose up` en la máquina del desarrollador, y el frontend corre aparte con `npm run dev` (Vite) apuntando a `http://localhost:<puerto-backend>`. No hace falta Cloudflare Tunnel en local.

### Arrancar el proyecto desde cero (checklist reproducible, validado en la Fase 7)

```bash
# 1. Variables de entorno (ambas gitignored, hay que crearlas una vez)
cp .env.example .env
cp frontend/.env.example frontend/.env

# 2. Backend + Postgres + Redis
docker compose up -d
docker compose exec backend alembic upgrade head   # solo la primera vez o tras una migración nueva
curl http://localhost:8000/health                   # debe responder {"status":"ok"}

# 3. Frontend (en otra terminal, o via .claude/launch.json con el Browser pane)
cd frontend
npm install
npm run dev                                          # sirve en http://localhost:5173
```

Para resetear la base de datos local a un estado limpio: `docker compose down -v` (borra el volumen de Postgres) y repetir el paso 2. Verificado íntegramente en la Fase 7: volumen vacío → 3 migraciones aplicadas en orden → registro/login/búsqueda/solicitud/chat en tiempo real/recuperación de contraseña, todo funcionando sin pasos manuales adicionales.
