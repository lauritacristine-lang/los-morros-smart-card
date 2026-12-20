# Estado del proyecto

**Fecha:** 2026-12-20 · Rama de trabajo: `develop`

| Fase | Estado |
|---|---|
| 01 Discovery | ✅ Completa (límites en `docs/discovery/FUNCTIONAL_GAPS.md`) |
| 02 Arquitectura | ✅ Completa |
| 03 Design system | ✅ Tokens + componentes base |
| 04 Shell | ✅ Auth (enlace mágico + Google), tenant, RBAC, módulos, selector de sucursal, responsive |
| 05 Módulos verificados | ✅ 19 pantallas + carta QR + enlace de domicilios (ver matriz) |
| 06 Integraciones | 🟡 GHL y WhatsApp por restaurante desde Ajustes (cifrado, prueba de conexión). Worker con reintentos y reclamo seguro. Falta: pagos en línea y CFDI (proveedor por decidir) |
| 06b Fidelización (Smart Card) | ✅ Tarjeta digital con QR, registro público, puntos al cobrar, recompensas, canjes, trivia, panel y sincronización a GHL vía worker |
| 06c Extensiones (CRM completo, agente IA, marketing, analítica) | ⏳ No iniciadas (detrás de feature flags) |
| 07 QA | 🟡 54 pruebas + verificación en navegador. Falta regresión visual |
| 06d Sucursales y plataforma | ✅ Sucursales desde el panel y panel `/admin` de Funnelmatic |
| 08 Repo y docs | ✅ README, Docker, CI, guía SiteGround |
| 09 Operación real | ✅ Mesa abierta para QR, carta compartida con precio por sucursal, tiempo real (SSE), mostrador, cuentas de barra, reportes con CSV, impresión de comandas y tickets con puente local, `/api/v1/health` |

## Siguientes pasos sugeridos
1. Pase de Apple/Google Wallet para la Smart Card y campañas por WhatsApp a clientes con opt-in.
2. Pagos en línea y facturación CFDI: elegir proveedores.
3. Regresión visual con Playwright en 6 resoluciones.
4. Despliegue: PostgreSQL (no PGlite) + `ENCRYPTION_KEY` + worker; revisar `/api/v1/health`.
5. Modo sin internet (offline) para salón y cocina.
