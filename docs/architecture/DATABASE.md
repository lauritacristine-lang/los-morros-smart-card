# Base de datos

Esquema completo en `packages/db/src/schema.ts`. Convenciones:

- PK `id uuid default gen_random_uuid()`; FKs con `on delete cascade` dentro del tenant y `restrict` hacia catálogos usados en pedidos (los pedidos guardan copia del nombre y precio).
- `organization_id` en toda tabla de negocio; `branch_id` en las operativas. Índices compuestos `(organization_id, branch_id, …)`.
- `created_at`, `updated_at` en `timestamptz`.
- Dinero en `numeric(12,2)`; se maneja como string en el borde y como entero de centavos en cálculos.
- Enums como `text` + `check` (más simples de migrar que enums de Postgres).
- Únicos: `memberships(user_id, organization_id)`, `tables(branch_id, number)`, `qr_codes(token)`, `branches(organization_id, slug)`, `feature_flags(organization_id, module)`, `cash_sessions` una abierta por sucursal (índice parcial).

Entidades del brief no incluidas en la primera versión (Conversation, Message, AIAgent, Campaign, Automation, Loyalty*) quedan diseñadas aquí y se crean con su módulo PROPOSED.

## ERD (núcleo)

```mermaid
erDiagram
  organizations ||--o{ brands : has
  organizations ||--o{ memberships : has
  users ||--o{ memberships : has
  brands ||--o{ branches : has
  organizations ||--o{ feature_flags : has
  branches ||--o{ zones : has
  branches ||--o{ dining_tables : has
  zones ||--o{ dining_tables : groups
  dining_tables ||--|| qr_codes : has
  branches ||--o{ stations : has
  branches ||--o{ menu_categories : has
  menu_categories ||--o{ products : has
  products ||--o{ product_variants : has
  products ||--o{ product_modifiers : has
  branches ||--o{ orders : has
  orders ||--o{ order_items : has
  orders ||--o{ order_status_history : logs
  orders ||--o{ payments : paid_by
  branches ||--o{ cash_sessions : has
  cash_sessions ||--o{ payments : groups
  branches ||--o{ reservations : has
  branches ||--o{ waitlist_entries : has
  branches ||--o{ ingredients : has
  products ||--o{ recipe_items : uses
  ingredients ||--o{ recipe_items : in
  suppliers ||--o{ purchase_orders : receives
  memberships ||--o{ shifts : works
  branches ||--o{ trivia_questions : has
  branches ||--o{ reviews : receives
  organizations ||--o{ audit_logs : records
  organizations ||--o{ outbox_events : emits
```
