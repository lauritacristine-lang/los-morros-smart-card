# Decisiones

| # | Fecha | Decisión | Motivo |
|---|---|---|---|
| D1 | 2026-12-16 | Drizzle ORM en vez de Prisma | Binarios de Prisma bloqueados en el entorno de construcción; Drizzle es TS puro, migra con SQL y permite pruebas reales sobre PGlite. Se mantiene PostgreSQL. |
| D2 | 2026-12-16 | PGlite para dev y pruebas | Postgres real sin servidor; mismo SQL que producción. |
| D3 | 2026-12-16 | Outbox + worker por polling antes que Redis/BullMQ | Menos infraestructura; el contrato de eventos permite migrar a BullMQ sin tocar el dominio. |
| D4 | 2026-12-16 | Tiempo real por polling (3-5 s) | Igual efecto observable que la referencia; SSE/WebSocket se evalúa después. |
| D5 | 2026-12-16 | Rutas `/[org]/[branch]/…` | Tenant explícito y validado en servidor. |
| D6 | 2026-12-16 | Monorepo con npm workspaces (apps/web, apps/worker, packages/db, core, integrations) | Separación de responsabilidades sin sobrecargar con 8 paquetes; `modules/` vive en `packages/core`. |
| D7 | 2026-12-16 | Tema por defecto neutral (teal) | El brief prohíbe usar la marca de la referencia. |
| D8 | 2026-12-16 | "Facturación" de la referencia → "Módulos" internos | Funnelmatic aún no define su cobro; se conservan los feature flags por organización. |
| D9 | 2026-12-16 | TypeScript 5.9 (no 7.x) | Next.js 15 no carga `tsconfig`/alias con TS 7. |
| D10 | 2026-12-16 | Enlace mágico vía Resend (HTTP) en producción; consola en desarrollo (ampliado en D16) | Sin dependencia SMTP; `EMAIL_DEV_CONSOLE` solo para pruebas locales. |
| D11 | 2026-12-16 | Imágenes en disco (`UPLOAD_DIR`) con validación de bytes mágicos | S3 queda como adaptador pendiente; la interfaz `saveImage` no cambia. |
| D12 | 2026-12-16 | API de tenant en una ruta catch-all `/api/v1/[org]/[branch]/...` con tabla de rutas | Un solo punto valida sesión, origen, rate limit y tenant. |
| D13 | 2026-12-16 | Producción en SiteGround (proyecto Node.js + PostgreSQL de Site Tools) | Laura ya usa SiteGround; soporta Node.js en GrowBig+ y PostgreSQL. Ver `docs/deployment/SITEGROUND.md`. |
| D14 | 2026-12-16 | Administradores de plataforma por `PLATFORM_ADMIN_EMAILS` | Sin rol editable desde la UI: evita escalar privilegios desde un restaurante. |
| D15 | 2026-12-16 | Sucursal nueva copia carta, pagos y ajustes; no copia mesas, inventario, caja ni turnos | Lo operativo es propio de cada local. |
| D16 | 2026-12-16 | Enlaces de acceso por SMTP (nodemailer) además de Resend | Laura no usa Resend; el correo del dominio en SiteGround (o Workspace/GHL) basta. |
