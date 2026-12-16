# Funnelmatic Restaurant OS — memoria del proyecto

## Objetivo
SaaS multi-tenant para restaurantes (Funnelmatic®) que reproduce la estructura, flujos y comportamiento observables del panel de referencia documentado en `docs/discovery/`, con código y marca propios.

## Reglas que no se rompen
1. No inventar funcionalidades de la referencia: lo no verificado se marca INFERRED/PROPOSED en `FEATURE_PARITY_MATRIX.md`.
2. No copiar código, assets ni marca de la referencia. Branding solo por tokens (`apps/web/src/styles/tokens.css` + `BrandingSettings`).
3. Toda consulta de negocio pasa por `TenantContext` (`packages/core/src/tenant.ts`) y filtra por `organization_id` y `branch_id`. Nunca confiar en ids que manda el cliente sin validar membresía.
4. Permisos en el servidor (`can(ctx, "orders:create")`) y módulo activo (`requireModule(ctx, "orders")`). Ocultar en la UI no basta.
5. Precios y totales siempre se calculan en el servidor.
6. Sin secretos en Git. `.env.example` solo con valores ficticios. Seeds con datos sintéticos.
7. Ningún botón sin acción. Una funcionalidad está "hecha" solo con UI + API + BD + validación + permisos + prueba.

## Arquitectura
Ver `docs/architecture/ARCHITECTURE.md` y `DECISIONS.md`.
- `apps/web` Next.js 15 App Router; API REST en `src/app/api/v1`.
- `packages/db` Drizzle + PostgreSQL (PGlite en dev/test).
- `packages/core` dominio: `modules/<modulo>/service.ts`, máquinas de estado en `state/`, Zod en `schemas/`.
- `packages/integrations` adaptadores con modo sandbox.
- `apps/worker` procesa `outbox_events`.

## Convenciones
- TypeScript strict. Archivos kebab-case; componentes PascalCase; tablas snake_case plural; columnas snake_case (Drizzle mapea a camelCase).
- Textos de UI en español (es-MX) desde `apps/web/src/i18n/es.ts`; inglés secundario.
- Conventional Commits. Ramas `feature/<area>` → `develop` → `main`.
- Dependencias aprobadas: las de `package.json`. Nuevas requieren entrada en `DECISIONS.md`.

## Pruebas
`npm test` (Vitest, PGlite real, incluye aislamiento de tenants y máquinas de estado) · `npm run typecheck` · `npm run build` · `npm run e2e` (Playwright, requiere navegador).

## Estado
Ver `PROJECT_STATUS.md` y `BACKLOG.md`. Versión 0.3.0: 21 pantallas + carta QR + domicilios + Smart Card + sucursales + panel `/admin` funcionando; producción objetivo: SiteGround; CRM completo, agente IA, marketing y analítica sin iniciar.
