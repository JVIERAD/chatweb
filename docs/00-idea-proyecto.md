# Idea del Proyecto — Plataforma Web de Mensajería en Tiempo Real

## Descripción general

Aplicación web de mensajería en tiempo real, accesible desde cualquier navegador, que permite a los usuarios comunicarse entre sí sin instalar apps móviles ni depender de plataformas de terceros (WhatsApp, Telegram, etc.).

Cada usuario se registra con un username único y una contraseña, puede iniciar sesión desde cualquier dispositivo con navegador, y establecer conversaciones privadas con otros usuarios dentro de la plataforma, previa aceptación mutua de contacto.

## Objetivo

Crear una solución de comunicación simple, accesible y universal que permita:

- Comunicarse sin depender de apps externas.
- Usar cualquier dispositivo con navegador.
- Mantener conversaciones privadas y con control explícito de quién puede contactar a quién.
- Ofrecer una experiencia similar a los chats modernos (estilo WhatsApp Web).

## Visión del producto

Convertirse en una plataforma de mensajería web universal, accesible desde cualquier dispositivo, enfocada en simplicidad, privacidad y disponibilidad, sin dependencia de apps móviles.

## Alcance del MVP

### Incluye
- Registro e inicio de sesión (username + password).
- Recuperación de contraseña vía correo de respaldo.
- Búsqueda de usuarios por username.
- Sistema de solicitudes de contacto (enviar, aceptar, rechazar).
- Gestión de contactos: bloquear, desbloquear, eliminar contacto, borrar conversación.
- Chat en tiempo real, uno a uno, solo texto.
- Historial de mensajes.
- Presencia básica: en línea / fuera de línea.
- Interfaz básica funcional tipo chat moderno.

### No incluye (por ahora)
- Envío de imágenes o archivos.
- Integración con WhatsApp u otras plataformas.
- Llamadas o videollamadas.
- Notificaciones push externas (fuera del navegador).
- Cifrado end-to-end (ver `01-especificacion-funcional.md` para el nivel de seguridad del MVP).
- Sesiones simultáneas multi-dispositivo (sesión única por usuario).
- Estados de presencia avanzados ("escribiendo...", visto/entregado).
- Sistema de stickers — considerado para una fase posterior a la evolución del producto, no es parte del MVP inicial.

## Notas de arquitectura de despliegue (contexto de negocio)

El plan de despliegue combina:
- **Backend en Docker**, corriendo en una VM Debian dentro de VirtualBox, en la laptop Windows del usuario.
- **Cloudflare Tunnel** para exponer ese backend a internet sin necesidad de IP pública, con **Cloudflare Pro** delante (WAF, protección DDoS, ocultamiento de IP).
- **Frontend en Vercel**, siempre online, consumiendo la API/WebSocket del backend a través del dominio del túnel.

Ver el detalle técnico completo en `02-arquitectura-tecnica.md`.
