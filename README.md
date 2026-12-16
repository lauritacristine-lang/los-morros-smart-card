# Funnelmatic Restaurant OS

SaaS multi-tenant para restaurantes: pedidos por QR, mesero, domicilios, caja, salón en vivo, cocina (KDS), mesas y QR, menú digital, reservas, inventario, turnos y trivia. Marca blanca por organización.

> Proyecto de **Funnelmatic®**. Estructura y flujos tomados como referencia funcional de un panel de mercado (ver `docs/discovery/`), con **código, diseño y marca propios**.

## Requisitos
- Node.js 22+
- Opcional: PostgreSQL 16 (si no hay `DATABASE_URL`, se usa PGlite: Postgres embebido en `.data/pglite`).

## Arranque rápido (local, sin instalar Postgres)
```bash
npm install
cp .env.example .env          # pon AUTH_SECRET (32+ caracteres)
npm run db:seed               # migra y crea 2 restaurantes de prueba (datos sintéticos)
npm run dev                   # http://localhost:3000
```
Entra con `demo@example.com`: el enlace de acceso aparece en la consola del servidor.
Otro restaurante de prueba: `otro@example.com` (sirve para probar el aislamiento entre organizaciones).

## Producción en SiteGround
Ver `docs/deployment/SITEGROUND.md`.

## Panel de plataforma
`/admin`, solo para los correos de `PLATFORM_ADMIN_EMAILS` (en desarrollo, `demo@example.com`): alta de restaurantes, módulos por cliente, suspender y entrar.

## Con Docker (PostgreSQL + web + worker)
```bash
cp .env.example .env
docker compose up --build
docker compose exec web npm run db:seed
```

## Scripts
| Comando | Qué hace |
|---|---|
| `npm run dev` | Web en desarrollo |
| `npm run build` / `npm start` | Producción |
| `npm run worker` | Procesa eventos (WhatsApp, GHL). Requiere `DATABASE_URL` |
| `npm run db:generate` | Genera migración SQL desde `packages/db/src/schema.ts` |
| `npm run db:migrate` / `db:seed` | Migra / carga datos sintéticos |
| `npm test` | Vitest sobre Postgres real (PGlite): dominio, permisos, aislamiento, integraciones |
| `npm run typecheck` | TypeScript estricto |
| `npm run e2e` | Recorrido en navegador real (Playwright + Chrome) contra un servidor en marcha |

## Estructura
```text
apps/web               Next.js 15 (panel, carta pública /m/[token], domicilios /d/[org]/[branch], API /api/v1)
apps/worker            Procesa outbox_events con reintentos
packages/db            Esquema Drizzle, migraciones, seed
packages/core          Dominio multi-tenant: servicios, permisos, máquinas de estado, validación Zod
packages/integrations  IA (Anthropic/OpenAI/sandbox), WhatsApp Cloud API, GoHighLevel, cifrado
docs/                  Auditoría, diseño, arquitectura, API, seguridad
```

## Smart Card (fidelización)
Actívala en **Módulos → Fidelización**. El cliente se registra en `/c/{org}` y recibe su tarjeta digital en `/card/{token}` (con QR). Suma puntos cuando la caja cobra un pedido ligado a su tarjeta (escribiendo su celular o código en Caja, o desde "Mi cuenta" en el menú QR). Las recompensas se canjean desde **Fidelización**. Con GoHighLevel configurado, cada cliente nuevo se sincroniza con la etiqueta `smart-card`.

## Personalizar la marca
Cada organización define nombre, logo, portada, color, estilo de carta y bienvenida en **Ajustes → Marca**. Los tokens viven en `apps/web/src/styles/tokens.css`; el color de la organización se inyecta como `--brand-500` y el resto se deriva.

## Integraciones
Sin llaves, todo corre en **modo sandbox** (registra en consola). Ver `.env.example` y `docs/discovery/INTEGRATION_INVENTORY.md`.

## Estado
Ver `PROJECT_STATUS.md`, `FEATURE_PARITY_MATRIX.md` y `TEST_REPORT.md`.
