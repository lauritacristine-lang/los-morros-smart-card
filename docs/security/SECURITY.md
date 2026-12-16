# Seguridad

- Sesiones Auth.js en BD, cookies `httpOnly`, `secure`, `sameSite=lax`.
- RBAC: `owner`, `admin`, `waiter`, `kitchen` → matriz de permisos en `packages/core/src/auth/permissions.ts`.
- Aislamiento de tenant en la capa de servicio (no solo en la UI) + pruebas automáticas de acceso cruzado.
- Validación Zod en toda entrada; Drizzle parametriza SQL.
- React escapa HTML; no se usa `dangerouslySetInnerHTML` con datos de usuario.
- Mutaciones vía `fetch` same-origin con cabecera `x-requested-with` + verificación de `Origin` (CSRF).
- Rate limit en memoria (dev) / Redis (prod) por IP y usuario; más estricto en rutas públicas y login.
- PIN de autorización con hash (scrypt), nunca en texto plano.
- Webhooks: verificación HMAC (`X-Hub-Signature-256` de Meta; firma de GHL).
- Secretos solo en variables de entorno; tokens de integración cifrados (AES-256-GCM con `ENCRYPTION_KEY`).
- Errores redactados hacia el cliente; detalle solo en logs del servidor.
- Archivos: tipo MIME + extensión + tamaño (≤5 MB), nombre aleatorio.
- `npm audit` en CI. Respaldo: `pg_dump` diario en el proveedor de BD.
