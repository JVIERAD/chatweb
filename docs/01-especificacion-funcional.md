# Especificación Funcional del MVP

Reglas de negocio cerradas. No reabrir ni cambiar estas decisiones sin que el usuario lo pida explícitamente — si algo no está cubierto aquí, preguntar antes de asumir.

## 1. Registro y autenticación

- Registro: username único + password. **Sin verificación por correo** para poder registrarse o loguearse (la plataforma es universal, no depende de apps ni pasos externos).
- Se pide además un **correo de respaldo** en el registro, usado únicamente para recuperación de contraseña — no interviene en el login normal.
- Login: username + password → JWT.
- Contraseñas: hasheadas con **bcrypt**.
- Recuperación de contraseña: vía el correo de respaldo (flujo estilo "olvidé mi contraseña" tradicional, con link o código enviado a ese correo).
- Registro con un correo de respaldo ya usado por otra cuenta: se rechaza (409) con un mensaje explícito indicando que ese correo ya está vinculado a una cuenta y que use "¿Olvidaste tu contraseña?" para recuperar el acceso — el frontend además muestra un link directo a esa pantalla. El correo (y la pantalla de confirmación tras completar el reset) muestran el username de la cuenta, porque quien llega a este punto probablemente no recuerda con qué username se registró.

## 2. Sesiones

- **Sesión única por usuario.** Si el usuario inicia sesión en un dispositivo nuevo, la sesión/token anterior queda invalidado. No se soporta estar logueado simultáneamente en varios dispositivos en el MVP.

## 3. Seguridad y cifrado

- Cifrado en tránsito: TLS/WSS (resuelto por Cloudflare Tunnel + Cloudflare Pro en producción).
- Contraseñas: hasheadas con bcrypt, nunca en texto plano.
- **No hay cifrado end-to-end.** Los mensajes se guardan legibles en la base de datos (accesibles por el operador del sistema). E2E queda descartado para el MVP por la complejidad que añade (manejo de claves, incompatible con búsqueda/moderación server-side, complica multi-dispositivo).

## 4. Búsqueda de usuarios

- Búsqueda por **username exacto**, con sugerencias de coincidencias parecidas (estilo "agregar colaborador" en GitHub: el usuario ya sabe el username exacto de la persona que busca).

## 5. Sistema de solicitudes de contacto

Flujo:
1. Usuario A busca a Usuario B.
2. Usuario A envía una solicitud de conexión.
3. Usuario B recibe la solicitud y puede aceptar ✅ o rechazar ❌.
4. Solo si se acepta, se habilita el chat entre ambos.

Protección anti-abuso:
- **Rate limit** sobre el envío de solicitudes de contacto — máximo orientativo de ~20 solicitudes/hora por usuario, para evitar que alguien spamee solicitudes vía llamadas directas a la API (bypaseando la UI de búsqueda exacta).

## 6. Gestión de contactos (post-aceptación)

El usuario puede, sobre un contacto ya aceptado:
- **Bloquear** al contacto.
- **Desbloquear** al contacto.
- **Eliminar contacto** → esto borra automáticamente la conversación asociada.
- **Borrar conversación** manualmente (sin eliminar el contacto).

## 7. Retención de mensajes

- Los mensajes se guardan de forma persistente (sin expiración automática) **hasta que el usuario elimina el contacto o borra la conversación** (ver punto 6). No hay borrado automático por tiempo.

## 8. Chat en tiempo real

- Conversaciones **uno a uno** (no hay grupos en el MVP).
- Solo texto.
- Envío/recepción instantánea vía WebSocket.
- Historial de mensajes visible al abrir la conversación.
- Identificación clara del remitente en la UI.

## 9. Presencia

- Únicamente dos estados: **en línea** / **fuera de línea**.
- No incluye "escribiendo...", ni confirmaciones de visto/entregado — quedan fuera del MVP.

## 10. Fuera de alcance del MVP (explícito)

- Stickers (fase posterior).
- Imágenes, archivos adjuntos.
- Llamadas o videollamadas.
- Notificaciones push fuera del navegador.
- Multi-dispositivo (sesión única, ver punto 2).
- Cifrado end-to-end (ver punto 3).
- Grupos / chats múltiples.
