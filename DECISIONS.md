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
