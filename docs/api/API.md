# API v1

Base: `/api/v1`. Respuesta uniforme:

```json
{ "data": ..., "meta": { "page": 1, "pageSize": 50, "total": 120 } }
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": {...} } }
```

Rutas del panel: `/api/v1/{org}/{branch}/<recurso>`; sesión requerida y la sucursal se valida contra la membresía en el servidor, permiso por acción, módulo activo, validación Zod, auditoría en mutaciones, rate limit por usuario/IP.

| Recurso | Rutas |
|---|---|
| Sesión | `GET /me` |
| Organizaciones / sucursales | `GET /organizations`, `GET/POST /organizations/:id/branches` |
| Ajustes | `GET/PATCH /branches/:b/settings`, `GET/PATCH /branches/:b/payment-methods` |
| Equipo | `GET/POST /branches/:b/members`, `PATCH/DELETE /members/:id` |
| Módulos | `GET/PATCH /organizations/:id/modules` |
| Zonas, mesas, QR | `/branches/:b/zones`, `/branches/:b/tables`, `GET /branches/:b/tables/:id/qr` |
| Menú | `/branches/:b/categories`, `/branches/:b/products`, `POST /branches/:b/menu/import` (IA) |
| Pedidos | `GET/POST /branches/:b/orders`, `POST /orders/:id/transition` |
| Cocina | `GET /branches/:b/kitchen?station=` |
| Caja | `GET /branches/:b/cash`, `POST /branches/:b/cash/open`, `POST /cash/:id/close`, `POST /orders/:id/payments` |
| Reservas | `/branches/:b/reservations`, `/branches/:b/waitlist` |
| Inventario | `/branches/:b/ingredients`, `/suppliers`, `/recipes`, `/purchase-orders`, `POST /purchase-orders/:id/receive` |
| Turnos | `/branches/:b/shifts` |
| Trivia | `/branches/:b/trivia/questions`, `POST /branches/:b/trivia/games`, `GET /trivia/games/:id/ranking` |
| Fidelización | `GET loyalty/stats`, `GET/PATCH loyalty/program`, `loyalty/rewards` (CRUD), `GET/POST loyalty/accounts`, `GET loyalty/accounts/:id`, `POST loyalty/accounts/:id/adjust`, `POST loyalty/accounts/:id/redeem`, `PATCH customers/:id`, `POST orders/:id/loyalty` |
| Público Smart Card | `GET/POST /public/c/:org` (programa y registro), `GET /public/card/:token`, `POST /public/t/:token/loyalty` |
| Dashboard | `GET /branches/:b/dashboard?days=7` |
| Público (token de mesa) | `GET /public/tables/:token`, `POST /public/tables/:token/orders`, `/call-waiter`, `/request-bill`, `/paid`, `/reviews` |
| Webhooks | `POST /webhooks/whatsapp`, `POST /webhooks/ghl` (firma verificada) |

El documento OpenAPI se genera desde los esquemas Zod en `docs/api/openapi.json`.
