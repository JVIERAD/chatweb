# Roadmap por Fases — MVP

Estado general: **Fase 0 a Fase 8 completas — MVP desplegado en producción y validado end-to-end.** El sistema corre de verdad: VM Debian (Docker) → Cloudflare Tunnel → backend en `https://nylon-knife-park-essex.trycloudflare.com`, frontend en Vercel en `https://chatweb-plum-nu.vercel.app`. Marcar cada fase como completada aquí a medida que se cierre, para que cualquier sesión futura sepa dónde se quedó el proyecto sin tener que releer todo el historial.

**Pendiente real, no bloqueante, para cuando el usuario lo pida:** proveedor de email real (sigue en stub, ver Fase 2/pulido), dominio propio + Cloudflare Pro/WAF (hoy es un quick tunnel efímero que hay que reapuntar en Vercel cada vez que la VM se reinicia), y un servicio systemd para que el túnel sobreviva reinicios sin intervención manual.

## Fase 0 — Setup del proyecto
- [x] Documentar idea, especificación funcional y arquitectura (`docs/`).
- [x] Crear agentes especializados (`.claude/agents/`).
- [x] Crear estructura de carpetas del monorepo (`backend/`, `frontend/`, `docker-compose.yml`, `.env.example`) — esqueleto mínimo funcional (FastAPI con endpoint `/health`, React+Vite con página placeholder), sin dependencias instaladas todavía.
- [x] Inicializar repositorio git y primer commit.

## Fase 1 — Backend base ✅
- [x] Proyecto FastAPI mínimo (`main.py`, estructura `app/`).
- [x] Conexión a PostgreSQL (SQLAlchemy async) y Redis (`app/core/database.py`, `app/core/redis.py`).
- [x] Modelos de datos: `users`, `contact_requests`, `contacts`, `messages`, `blocks` (`app/models/`).
- [x] Migraciones con Alembic (plantilla async, migración inicial `22812849c3f1` generada y aplicada, validado end-to-end con `docker compose` — tablas, FKs, índices y constraints verificados en Postgres real).

Notas de diseño para retomar en fases siguientes:
- `contacts` guarda un registro por par con `user_a_id < user_b_id` (constraint `ck_contacts_pair_order`) — quien cree la fila (al aceptar una solicitud, Fase 3) debe ordenar el par antes de insertar.
- `contact_requests` tiene un índice único parcial que impide más de una solicitud *pendiente* del mismo remitente al mismo destinatario.
- Borrar un `contact` (Fase 4, "eliminar contacto") borra en cascada sus `messages` por FK `ON DELETE CASCADE`. "Borrar conversación" sin eliminar el contacto es una operación de aplicación (borrar filas de `messages` por `contact_id`), no un cascade de la BD.
- Presencia (en línea/fuera de línea) queda fuera de estas tablas — se resuelve en Redis en la Fase 5.

## Fase 2 — Autenticación ✅
- [x] Registro (username + password + correo de respaldo), hash con bcrypt (`app/routers/auth.py::register`). Es un paso separado del login — no devuelve token (decisión explícita del usuario).
- [x] Login → emisión de JWT, sesión única por usuario vía Redis (`app/auth/sessions.py`) — loguear en un dispositivo nuevo invalida el token anterior, verificado end-to-end.
- [x] Recuperación de contraseña vía correo de respaldo (`/auth/password-reset/request` + `/auth/password-reset/confirm`), token de un solo uso en Redis con TTL de 30 min. Cambiar la contraseña también cierra la sesión activa.
- [x] Dependencia `get_current_user` (`app/auth/dependencies.py`) para proteger rutas — valida JWT + sesión Redis.
- [x] Validado end-to-end con `docker compose` + curl: registro, duplicados (409), login, `/auth/me` protegido, invalidación por sesión única (401), reset de contraseña completo, reutilización de token de reset rechazada (400).

Decisiones tomadas en esta fase:
- Duración del JWT: 60 minutos (confirmado explícitamente por el usuario — no expira en días, expira por tiempo corto; la sesión única es una regla aparte).
- `backup_email` es `unique` en la BD (migración `5d97ee6946e4`) — la recuperación de contraseña necesita identificar un único usuario sin ambigüedad.
- Hash de contraseñas con el paquete `bcrypt` directamente (no `passlib`) — passlib 1.7.4 tiene un bug de compatibilidad conocido con bcrypt ≥4.1 (falla al leer `bcrypt.__about__`).
- **Pendiente real, no bloqueante:** no hay proveedor de email configurado. `app/core/email.py` es un stub que solo loguea el token de reset — hay que decidir un proveedor (SMTP/Resend/SendGrid/etc.) antes de la Fase 8 (despliegue).
- **(Añadido después, tras probar el flujo en local):** registrar con un `backup_email` ya usado da 409 con mensaje explícito ("ese correo ya está vinculado a una cuenta, recupera tu contraseña") en vez de un genérico "ya está en uso" — el frontend muestra además un link directo a `/forgot-password` cuando detecta ese caso específico (por el contenido del mensaje, ver `RegisterPage.tsx`). El correo de recuperación (stub) y la respuesta de `POST /auth/password-reset/confirm` ahora incluyen el `username`, mostrado en pantalla tras completar el reset — quien llega a este flujo probablemente no recuerda con qué username se registró. El endpoint de *solicitar* recuperación (`/auth/password-reset/request`) sigue devolviendo un mensaje genérico exista o no el correo, a propósito: no filtra qué correos están registrados. La diferencia de criterio es intencional — en registro, revelar que el correo ya existe es UX normal; en recuperación, es una superficie de enumeración de cuentas que hay que evitar.

## Fase 3 — Búsqueda y solicitudes de contacto ✅
- [x] Endpoint de búsqueda `GET /users/search?q=` — username exacto (case-insensitive) + sugerencias por coincidencia parcial (`ILIKE`), excluye al propio usuario.
- [x] Enviar (`POST /contact-requests`) / listar recibidas y enviadas / aceptar / rechazar solicitud de contacto.
- [x] Rate limiting sobre el envío de solicitudes (20/hora/usuario, ventana fija en Redis — `app/core/rate_limit.py`).
- [x] Validado end-to-end con `docker compose` + curl: búsqueda case-insensitive, solicitud duplicada (409), autosolicitud (400), aceptar → aparece en `GET /contacts` para ambos usuarios con la perspectiva correcta ("el otro usuario"), rechazar → NO crea contacto, reintento tras aceptar (409 "ya son contactos"), rate limit disparando 429 al superar el umbral.

Decisiones y fixes de esta fase:
- **Username pasa a ser único sin distinguir mayúsculas/minúsculas** (migración `a91f4e66211b`, índice funcional `lower(username)`). Antes solo la unicidad de `backup_email` lo era; esto era una laguna real (permitía "Javier" y "javier" como cuentas distintas) que se hizo evidente al construir la búsqueda. Login y registro también comparan en minúsculas.
- Se agregaron relaciones ORM (`relationship()`) en `ContactRequest` (sender/receiver) y `Contact` (user_a/user_b) para poder anidar los datos del usuario en las respuestas sin queries manuales adicionales.
- El envío de solicitudes ya respeta la tabla `blocks` (existe desde la Fase 1) aunque todavía no hay forma de crear bloqueos — eso llega en la Fase 4. Es una validación "muerta" por ahora pero ya lista.
- El endpoint de solicitudes verifica bloqueo, duplicados (en ambas direcciones) y contacto ya existente antes de aplicar el rate limit, para no gastar cupo en intentos inválidos.

## Fase 4 — Gestión de contactos ✅
- [x] Bloquear / desbloquear contacto (`POST` / `DELETE /contacts/{contact_id}/block`) — idempotentes, devuelven el `ContactPublic` actualizado con `blocked_by_me` / `blocked_by_them`.
- [x] Eliminar contacto (`DELETE /contacts/{contact_id}`) — borra los mensajes en cascada vía `ON DELETE CASCADE` a nivel de base de datos (no lógica de aplicación).
- [x] Borrar conversación manualmente (`DELETE /contacts/{contact_id}/messages`) — borra solo los mensajes, el contacto se conserva.
- [x] `GET /contacts` ahora incluye `blocked_by_me` / `blocked_by_them` por contacto, calculado en una sola query por lote (sin N+1).
- [x] Validado end-to-end con `docker compose` + curl (mensajes insertados directamente por SQL ya que el chat real es Fase 5): bloqueo visible correctamente desde ambos lados, bloqueo idempotente, una solicitud de contacto nueva se rechaza (403) mientras hay bloqueo activo, desbloqueo restaura el estado, borrar conversación deja el contacto intacto con 0 mensajes, eliminar contacto borra el contacto y sus mensajes, y operar sobre un contacto ajeno o ya eliminado da 404.

Notas para fases siguientes:
- Todas las rutas de este router verifican que el usuario autenticado sea `user_a` o `user_b` del contacto antes de actuar — 404 (no 403) si no, mismo patrón que las solicitudes de contacto.
- La Fase 5 (chat en tiempo real) debe respetar `blocks` al aceptar mensajes por WebSocket — la tabla y su verificación en `send_contact_request` ya existen, falta aplicarla también al envío de mensajes.

## Fase 5 — Chat en tiempo real ✅
- [x] Gestor de conexiones WebSocket en memoria por usuario (`app/websockets/manager.py`) — un socket por usuario autenticado, multiplexado (todas sus conversaciones van por la misma conexión, identificadas por `contact_id` en cada mensaje). Soporta múltiples pestañas/conexiones simultáneas del mismo usuario.
- [x] Endpoint `WS /ws/chat?token=<jwt>` — auth vía query param (el WebSocket nativo del navegador no permite headers custom), reutilizando la misma validación de JWT + sesión única que la API REST (`resolve_user_id_from_token`, refactorizado en Fase 5 para compartirse entre HTTP y WS).
- [x] Envío/recepción de mensajes en tiempo real, validando que el `contact_id` pertenezca al usuario y que no haya bloqueo entre ambos antes de persistir y reenviar.
- [x] Persistencia de mensajes + `GET /contacts/{contact_id}/messages` (paginado por cursor `before`/`limit`, orden ascendente para mostrar en el chat).
- [x] Presencia en línea/fuera de línea: **implementada en memoria, no en Redis** (ver nota de decisión abajo) — se transmite en tiempo real a los contactos del usuario al conectar/desconectar, y `GET /contacts` expone `online` por contacto.
- [x] Heartbeat cada 30s (`{"type": "ping"}`) para evitar que Cloudflare Tunnel corte conexiones inactivas (~100s de timeout) — relevante para el despliegue de la Fase 8.
- [x] Validado con conexiones WebSocket reales (librería `websockets`, no un test client simulado) contra el servidor corriendo en Docker: rechazo sin token / con token inválido, mensajería en tiempo real entre dos usuarios con eco a ambas conexiones, evento de presencia al conectar y al desconectar, error controlado al enviar a un `contact_id` inexistente, e historial vía REST reflejando los mensajes enviados por WS.

### Decisión: presencia en memoria, no Redis
La documentación de la Fase 1 asumía que la presencia se resolvería en Redis. Al implementarla se decidió lo contrario: el backend corre como **una sola instancia** (ver `docker-compose.yml`), así que el propio `ConnectionManager` en memoria ya es la fuente de verdad — no hay otro proceso que necesite consultar quién está en línea. Meter Redis de por medio habría sido una capa de indirección sin beneficio real hoy.
**Importante para el futuro:** si el backend llega a escalar a más de un contenedor/instancia, esto deja de ser válido — un usuario conectado a la instancia A no sería visible para alguien conectado a la instancia B. En ese momento, la presencia (y el enrutamiento de mensajes entre usuarios conectados a instancias distintas) sí necesita moverse a Redis pub/sub. Está documentado en `app/websockets/manager.py`.

### Otras notas técnicas
- El WebSocket **no** usa `Depends(get_db)` de FastAPI para toda la conexión — abrir una sesión de SQLAlchemy y mantenerla viva durante toda la vida de un WebSocket (potencialmente horas) agotaría el pool de conexiones con pocos usuarios simultáneos. En su lugar, cada operación (autenticar, procesar un mensaje, broadcast de presencia) abre su propia sesión corta con `AsyncSessionLocal()` y la cierra de inmediato.
- El token del JWT viaja en la query string de la URL del WebSocket (`?token=...`), no en un header. Es el patrón estándar para WebSocket nativo del navegador (no soporta headers custom en el handshake), pero implica que el token puede quedar en logs de acceso de proxies/CDN intermedios (Cloudflare). Aceptable para el MVP; si en el futuro esto preocupa, la alternativa es autenticar con un mensaje inicial después de conectar en vez de vía URL.
- El envío de mensajes respeta la tabla `blocks` (bloqueo en cualquier dirección impide enviar), cerrando la nota pendiente que quedó de la Fase 4.

## Fase 6 — Frontend ✅
- [x] Setup React + Vite, estructura de carpetas (`api/`, `context/`, `pages/`, `components/`), cliente HTTP (`fetch` propio, sin axios) y WebSocket. Única dependencia nueva: `react-router-dom`.
- [x] Pantallas: login, registro, olvidé mi contraseña, restablecer contraseña (lee el token desde `?token=` en la URL).
- [x] Búsqueda de usuarios (debounced) + envío de solicitudes desde los resultados.
- [x] Bandeja de solicitudes recibidas (aceptar/rechazar).
- [x] Lista de contactos con estado en línea/fuera de línea en tiempo real.
- [x] Interfaz de chat: historial vía REST al abrir la conversación + envío/recepción en tiempo real vía el WebSocket único de la sesión (`ChatContext`), con reconexión automática simple si se cae la conexión.
- [x] Acciones de gestión de contacto: bloquear/desbloquear (idempotentes, reflejan `blocked_by_me`/`blocked_by_them`), eliminar contacto, borrar conversación — con confirmación antes de las acciones destructivas.
- [x] Validado en un navegador real (no solo build/typecheck): dos usuarios registrados, solicitud enviada y aceptada, mensajes en tiempo real en ambas direcciones sin recargar, bloqueo con banner de error en tiempo real para el usuario bloqueado, desbloqueo, y eliminación de contacto reflejada al instante en la UI.

Fixes encontrados al construir el frontend:
- **`ChatContext` ignoraba los eventos `type: "error"` del WebSocket** (por ejemplo, al intentar escribirle a alguien que te bloqueó) — no había forma de que el usuario supiera por qué su mensaje no llegaba. Se agregó `wsError` + un banner visible en la app.
- **`tsconfig.node.json` emitía `vite.config.js`/`.d.ts` al root del proyecto** en vez de solo tipar — faltaba una config de salida para el build compuesto (`tsc -b`). Corregido con un `outDir` dentro de `node_modules/` (ya ignorado por git); se agregó `*.tsbuildinfo` a `.gitignore`.
- Faltaba `frontend/.env` real (solo existía `.env.example`) — sin él, todas las llamadas a la API fallan silenciosamente con una URL rota. Se creó localmente (gitignored); cualquiera que clone el repo necesita copiar `.env.example` a `.env` antes de `npm run dev`.

Simplificaciones conscientes, no bugs:
- Las nuevas solicitudes de contacto y los cambios de bloqueo **no se empujan en tiempo real** al otro usuario (no hay evento WS para eso, solo para mensajes y presencia) — se ven al recargar o al reabrir la app. El envío de mensajes sí valida el bloqueo en tiempo real del lado del servidor pase lo que pase en la UI del otro usuario.
- El JWT se guarda en `localStorage` (no una cookie httpOnly) — más simple de implementar sin tocar el backend, aceptable para el MVP dado que ya se descartó E2E; es una superficie de XSS a tener en cuenta si esto avanza más allá del MVP.

## Fase 7 — Integración y pruebas locales ✅
- [x] `docker compose up` (sin lista de servicios, la config completa) levantando backend + Postgres + Redis end-to-end, desde un volumen de Postgres completamente vacío — las 3 migraciones corren en orden sin intervención manual.
- [x] Frontend local: `npm ci` limpio (borrando `node_modules`) para confirmar que `package-lock.json` es reproducible, luego `npm run dev` contra el backend en Docker.
- [x] Prueba manual del flujo completo en un navegador real, con el entorno reconstruido desde cero: registro → login → búsqueda → solicitud → aceptar → chat en tiempo real (bidireccional, dos usuarios nuevos) → bloquear → eliminar contacto.
- [x] Dos flujos que nunca se habían probado en navegador real hasta esta fase: **recuperación de contraseña completa** (solicitar → tomar el token del log del backend → `ResetPasswordPage` lee `?token=` de la URL → confirmar → la contraseña vieja deja de funcionar → la nueva funciona) y **cerrar sesión** (invalida la sesión en el backend sin afectar la sesión de otro usuario logueado en paralelo).
- [x] Persistencia de sesión verificada: recargar la página con un token válido en `localStorage` mantiene al usuario logueado (no vuelve a pedir credenciales).

Hallazgos de esta fase:
- **Auditoría de dependencias del frontend** (`npm audit`): `react-router-dom` tenía una vulnerabilidad moderada/alta solo resoluble subiendo a la v7. Se probó la v7.18.1 y el propio `npm audit` reportó una vulnerabilidad *distinta y de severidad más alta* en ese rango (bypass de CSRF en modo RSC — no aplica a nuestra SPA, que no usa RSC). Se decidió **quedarse en v6.26.2** conscientemente: el riesgo real de la vulnerabilidad de v6 (open redirect vía `Link`/`useNavigate`) no es explotable en este código porque ningún destino de navegación viene de input de usuario — todos son strings fijas (`"/login"`, `"/"`, etc.). Perseguir "cero vulnerabilidades" saltando a una versión mayor recién liberada, sin necesidad real, habría sido más riesgo que beneficio. La otra vulnerabilidad reportada (`esbuild`, del servidor de desarrollo de Vite) tampoco aplica: solo afecta si el dev server queda expuesto públicamente, y no es el caso.
- Ya no quedan simplificaciones sin probar en un navegador real: todas las pantallas del checklist de la Fase 6 (incluyendo recuperación de contraseña y logout) están verificadas con interacción real, no solo con `curl` o revisión de código.

## Pulido pre-Fase 8 ✅
Revisión honesta de "¿qué falta para llamar a esto MVP terminado?", hecha antes de arrancar el despliegue.

- [x] **Rate limit en login** (`app/routers/auth.py`) — 10 intentos / 15 min por username, vía Redis. Antes no había ningún freno a fuerza bruta de contraseña.
- [x] **Rate limit en registro** — 5 registros / hora por IP. Antes alguien podía crear cuentas sin límite.
- [x] **Rate limit en `password-reset/request`** — 3/hora por correo destino + 10/hora por IP. Esto es más que "pulido": protege directamente la cuota diaria del proveedor de email real que se conecte en el futuro (Resend free tier: 100/día; Brevo: 300/día) — sin este límite, alguien podría agotarla en minutos o generar spam hacia usuarios reales.
- [x] **Paginación de historial en el frontend** — el backend ya soportaba cursor (`before`/`limit`) desde la Fase 5, pero `ChatWindow` solo pedía los últimos 50 mensajes una vez. Ahora hay un botón "Cargar mensajes anteriores" que trae páginas más viejas y las antepone, preservando la posición del scroll (no salta al fondo como con un mensaje nuevo). Validado insertando 60 mensajes de prueba por SQL y confirmando en el navegador que aparecen los 60 tras un solo clic, y que el botón desaparece al no quedar más.
- [x] Los tres rate limits se probaron disparándolos de verdad (11°, 6° y 4° intento respectivamente devuelven 429), no solo revisando el código — y se limpiaron las claves de Redis después para no dejar bloqueado el propio entorno de pruebas.
- [x] **Estado de relación en los resultados de búsqueda** (`SearchBar.tsx`) — antes el botón "Enviar solicitud" aparecía igual sin importar si ya eran contactos o había una solicitud de por medio, y solo fallaba con un error al hacer clic. Ahora se calcula con lo que el `ChatContext` ya tiene cargado (`contacts`, `sentRequests`, `receivedRequests`), sin pedirle nada nuevo al backend: "Ya son contactos", "Solicitud pendiente", "Te envió una solicitud", o el botón normal si no hay relación. Validado con un usuario de prueba y los otros cuatro estados posibles simultáneos en los resultados.

**Deliberadamente fuera de este pulido** (documentado, no descuidado):
- **Proveedor de email real** — sigue como stub (`app/core/email.py`). El usuario no tiene todavía un dominio propio para verificar en Resend (necesario para poder enviar a los correos de respaldo de usuarios reales, no solo a la cuenta del propio desarrollador) ni decidió una alternativa (ej. Brevo, con verificación más liviana). Queda pendiente de decidir antes de que el sistema reciba usuarios reales — no bloquea el MVP local ni el despliegue de infraestructura en sí.
- Notificación en tiempo real de nuevas solicitudes de contacto y cambios de bloqueo — se mantiene como estaba (se ven al recargar), ver Fase 6.

## Fase 8 — Despliegue (en curso)

### Endurecimiento previo (código) ✅
Los 5 puntos que se identificaron como "esto es trabajo de la Fase 8, no del MVP en sí" ya están resueltos en el código, validados localmente antes de tocar la VM:

- [x] **`JWT_SECRET` real + fail-fast en producción.** `app/core/config.py` agrega `ENVIRONMENT` (default `"development"`) y, si `ENVIRONMENT=production` y `JWT_SECRET` tiene menos de 32 caracteres, el backend se niega a arrancar con un `RuntimeError` explícito — por longitud, no comparando contra un string fijo, así cualquier placeholder corto lo dispara sin tener que enumerarlos. Probado ambos casos: con secreto corto falla con traceback claro, con un secreto real de 64 caracteres (`openssl rand -hex 32` / `secrets.token_hex(32)`) arranca normal. **Nota real de esta validación:** el primer intento de probar el fail-fast no disparó porque comparaba contra el string exacto `"change-me"`, y el `.env` local tenía `"change-me-in-production"` (de `.env.example`) — de ahí el cambio a chequeo por longitud en vez de texto exacto. También se acortó el placeholder de `.env.prod.example` (`CAMBIAR_ESTO_por_un_secreto_real` medía exactamente 32 caracteres, justo en el límite y no disparaba el chequeo) a `CAMBIAR-ESTO`, inequívocamente corto.
- [x] **`_client_ip()` confía en `CF-Connecting-IP` / `X-Forwarded-For`** (`app/routers/auth.py`) — antes usaba `request.client.host` directo. Probado con curl: sin el header usa la IP de conexión directa; con `CF-Connecting-IP: 203.0.113.55` simulado, el rate limit se aplica a esa IP, no a la de conexión. Esto es seguro solo porque el backend no queda expuesto sin pasar por Cloudflare (ver el siguiente punto) — si alguna vez se expusiera también directo, cualquiera podría falsificar el header para saltarse el rate limit.
- [x] **`docker-compose.prod.yml`** (nuevo archivo, no reemplaza el de desarrollo) — sin `--reload` ni código montado como volumen (imagen autocontenida), `restart: unless-stopped`, Postgres/Redis sin puertos publicados al host (solo alcanzables por la red interna de Docker), puerto del backend publicado solo en `127.0.0.1` (para que únicamente Cloudflare Tunnel corriendo en la misma VM pueda llegar a él), y `POSTGRES_PASSWORD` obligatorio por variable de entorno sin valor por defecto. Validado con `docker compose -f docker-compose.prod.yml config`: falla con mensaje claro sin `POSTGRES_PASSWORD`, pasa con uno definido.
- [x] **`.env.prod.example`** — plantilla para el `.env` real de la VM, con recordatorios de generar `JWT_SECRET`/`POSTGRES_PASSWORD` reales y mantener `DATABASE_URL` en sync con las credenciales de Postgres. `.env.prod` (el archivo real, cuando exista) se agregó a `.gitignore`.
- [x] Los 5 puntos se probaron de verdad contra el backend corriendo (no solo lectura de código): fail-fast con secreto corto/largo, header de IP con/sin `CF-Connecting-IP`, y validación de sintaxis + variable requerida del compose de producción.

### Despliegue en la VM y Vercel ✅
- [x] **GitHub:** no había `gh` CLI ni conector disponible en este entorno. El usuario creó el repo vacío (`git@github.com:JVIERAD/chatweb.git`) y el push funcionó directo con las credenciales SSH de GitHub ya configuradas en Windows.
- [x] **Acceso SSH a la VM:** el usuario ya tenía la VM Debian corriendo con Docker instalado y accesible por SSH (`ssh javier@127.0.0.1 -p 2222` desde el host, port-forward de VirtualBox). Se generó un keypair dedicado (`~/.ssh/chatweb_vm`) para no depender de contraseña en cada comando.
- [x] `docker compose -f docker-compose.prod.yml up -d --build` corrido en la VM — backend, Postgres y Redis arriba, migraciones aplicadas, `/health` respondiendo. Puerto del backend en `127.0.0.1:8001` (no 8000: esa VM ya corre otro proyecto, SistemaGrinWeb, que lo ocupa).
- [x] **Cloudflare Tunnel:** el usuario decidió no comprar dominio todavía — se usa un *quick tunnel* anónimo (`cloudflared tunnel --url http://localhost:8001`), sin cuenta ni DNS propio. Contrapartida aceptada conscientemente: la URL (`https://nylon-knife-park-essex.trycloudflare.com` en el momento de escribir esto) es efímera y cambia cada vez que se reinicia `cloudflared` o la VM — hay que actualizar `VITE_API_URL`/`VITE_WS_URL` en Vercel manualmente cuando eso pase. Sin Cloudflare Pro/WAF por la misma razón (no hay dominio propio todavía).
- [x] **Frontend en Vercel:** el usuario conectó el repo de GitHub a Vercel desde el dashboard (Root Directory `frontend`, variables `VITE_API_URL`/`VITE_WS_URL` apuntando al túnel) — no había herramienta MCP para hacer el link GitHub↔Vercel ni gestionar env vars, solo un `deploy_to_vercel` de subida de archivos que no aplicaba aquí. Dominio resultante: `https://chatweb-plum-nu.vercel.app`.
- [x] `CORS_ORIGINS` actualizado en el `.env` de la VM con el dominio real de Vercel, backend reiniciado para tomarlo.
- [x] **Fix post-deploy:** rutas de React Router daban 404 en Vercel al navegar directo (ej. `/register`) — faltaba el rewrite a `index.html` para SPAs. Se agregó `frontend/vercel.json` con `{"rewrites": [{"source": "/(.*)", "destination": "/index.html"}]}`, confirmado con el redeploy automático.
- [x] **Validación end-to-end en producción real** (no local, no curl contra Docker — el dominio de Vercel + el túnel de Cloudflare reales), con dos usuarios de prueba (`prod_test_javier2`, `prod_test_maria`, quedaron en la BD de producción, sin borrar — no hay endpoint de borrar cuenta en el MVP): registro, login, logout, búsqueda de usuario, solicitud de contacto, aceptar solicitud, chat en tiempo real por WSS a través del túnel (mensaje entregado y persistido, confirmado desde ambas cuentas), presencia en línea/fuera de línea reflejando conexiones WebSocket reales, bloquear, desbloquear, borrar conversación, eliminar contacto. Todo correcto.

**Nota sobre el método de validación:** en esta sesión el pane de navegador usado para probar no tenía foco visual estable entre pestañas, y los clics simulados en botones simples (login/logout) no siempre llegaban al DOM de forma confiable — se resolvió recargando la página antes de cada clic. Los diálogos nativos `confirm()` (usados en "borrar conversación"/"eliminar contacto") se descartan automáticamente en este entorno de pruebas, así que esas dos acciones se validaron llamando directo a los mismos endpoints que usa el frontend (`DELETE /contacts/{id}/messages`, `DELETE /contacts/{id}`), confirmando el resultado en la base de datos real. El resto (registro, login, búsqueda, solicitud, aceptar, mensaje en tiempo real, bloquear, desbloquear) se hizo con clics reales en la UI desplegada.

## Fuera de alcance del MVP (backlog futuro)
No implementar sin que el usuario lo pida explícitamente:
- Sistema de stickers.
- Cifrado end-to-end.
- Sesiones multi-dispositivo.
- Presencia avanzada ("escribiendo...", visto/entregado).
- Envío de imágenes/archivos, llamadas/videollamadas.
- Notificaciones push externas al navegador.
- Grupos / chats múltiples.
