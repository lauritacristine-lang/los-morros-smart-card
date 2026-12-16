# Arquitectura

## Stack (y desviaciones justificadas)

| Capa | Elección | Por qué |
|---|---|---|
| Web | Next.js 15 (App Router), React 19, TypeScript strict, Tailwind v4 | Igual que la referencia y el brief |
| UI | Componentes propios + Radix (diálogos, menús), Lucide | Evitar look genérico de shadcn |
| Formularios | React Hook Form + Zod | Brief |
| Datos cliente | TanStack Query (polling 3-5 s en pantallas en vivo) | Tiempo real simple; SSE en fase 2 |
| Gráficas | Recharts | Brief |
| ORM | **Drizzle** (en vez de Prisma) | Los binarios de Prisma no se pueden descargar en el entorno de construcción; Drizzle es TS puro, genera migraciones SQL y corre sobre PGlite para pruebas reales |
| Base de datos | PostgreSQL (prod) · PGlite (dev/test, Postgres embebido) | Mismo dialecto en todos los entornos |
| Auth | Auth.js v5: enlace mágico por correo + Google OAuth; sesiones en BD | Brief; la referencia usa acceso por correo |
| Jobs | Tabla `outbox` + `apps/worker` (polling). Redis/BullMQ opcional cuando haya volumen | Menos infraestructura para empezar; mismo contrato de eventos |
| Archivos | Adaptador S3-compatible; en dev, disco local | Brief |
| IA | Capa `AiProvider` (Anthropic, OpenAI, sandbox) | Brief |
| Pruebas | Vitest (unit/integración con PGlite), Playwright (e2e/visual) | Brief |

## Estructura

```text
apps/web            Next.js (UI + Route Handlers /api/v1)
apps/worker         Procesa outbox: notificaciones, integraciones, reintentos
packages/db         Esquema Drizzle, migraciones, seed sintético, cliente
packages/core       Dominio: módulos, máquinas de estado, permisos, validación Zod, servicios
packages/integrations  Adaptadores: WhatsApp, GHL, IA, almacenamiento, correo (con modo sandbox)
docs/               Discovery, diseño, arquitectura, API, seguridad, despliegue
tests/              e2e y visual (Playwright); unit/integration viven junto a cada paquete
```

`modules/` del brief se implementa como `packages/core/src/modules/<modulo>` para que la lógica sea reutilizable por web y worker.

## Multi-tenant

```text
Organization ─┬─ Brand ── Branch ─┬─ Tables, Zones, Stations, Menu, Orders, Cash, Reservations, Inventory, Shifts, Trivia
              ├─ Membership(User, Role, branchIds?)
              ├─ FeatureFlag(module, enabled)
              └─ BrandingSettings
```

- Toda tabla operativa lleva `organization_id` y `branch_id` (cuando aplica).
- El servicio recibe un `TenantContext { userId, organizationId, branchId, role, permissions, modules }` construido en el servidor a partir de la sesión y la membresía. Nunca se confía en el `branch` que manda el cliente sin validar membresía.
- Todas las consultas del dominio pasan por helpers `scoped(ctx)` que agregan `where organization_id = ctx.org and branch_id = ctx.branch`.
- Los módulos apagados devuelven 403 en la API y desaparecen del menú.

## Máquinas de estado

Pedido:

```text
nuevo ──aceptar──▶ en_cocina ──listo──▶ listo ──servir──▶ servido
  │                   │                    └─enviar─▶ en_camino ──entregar──▶ entregado
  └────────── cancelar (PIN si ya fue aceptado) ─────────────────────────▶ cancelado
```

Mesa: `libre → ocupada → pidio → lista → esperando_pago | cuenta → libre` (se libera al pagar todo o por auto-liberación).

Reserva: `reservada → sentada | cancelada | no_show`; lista de espera: `esperando → sentada | retirada`.

Caja: `abierta → cerrada` (una abierta por sucursal).

Orden de compra: `pendiente → recibida` (suma stock) | `cancelada`.

Cada transición registra historial (`order_status_history`) y emite un evento en `outbox` (`order.created`, `order.status_changed`, `payment.recorded`, …).

## Flujo: crear pedido

1. Contexto de tenant y permiso `orders:create` (o token de mesa para el cliente).
2. Valida módulo `orders` activo y restaurante abierto.
3. Valida mesa de la sucursal (o datos de domicilio).
4. Carga platos de la sucursal; rechaza agotados o fuera de horario de categoría.
5. Aplica variantes y modificadores (precio desde BD, nunca del cliente).
6. Calcula subtotal, servicio (% configurable, solo en sitio), envío, total.
7. Inserta pedido + líneas en transacción; descuenta inventario por receta.
8. Estado inicial `en_cocina` si "enviar directo a cocina", si no `nuevo`.
9. Mesa pasa a `pidio`; evento `order.created` al outbox.
10. Respuesta con el pedido; pantallas en vivo lo ven en el siguiente ciclo.
