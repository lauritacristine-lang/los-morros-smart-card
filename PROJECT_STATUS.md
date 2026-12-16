# Estado del proyecto

**Fecha:** 2026-12-16 · Rama de trabajo: `develop`

| Fase | Estado |
|---|---|
| 01 Discovery | ✅ Completa (límites en `docs/discovery/FUNCTIONAL_GAPS.md`) |
| 02 Arquitectura | ✅ Completa |
| 03 Design system | ✅ Tokens + componentes base |
| 04 Shell | ✅ Auth (enlace mágico + Google), tenant, RBAC, módulos, selector de sucursal, responsive |
| 05 Módulos verificados | ✅ 19 pantallas + carta QR + enlace de domicilios (ver matriz) |
| 06 Integraciones | 🟡 Adaptadores con sandbox: IA, WhatsApp, GHL, cifrado, webhooks firmados. Worker con reintentos |
| 06b Extensiones (CRM, fidelización, agente IA, marketing, analítica) | ⏳ No iniciadas (detrás de feature flags) |
| 07 QA | 🟡 23 pruebas + e2e en navegador. Falta regresión visual |
| 08 Repo y docs | ✅ README, Docker, CI |

## Siguientes pasos sugeridos
1. Fidelización (tarjeta, puntos, recompensas) — conecta con el evento `trivia.won` y con Los Morros Smart Card.
2. Venta en mostrador y cuentas de barra (hoy solo existe el ajuste).
3. Regresión visual con Playwright en 6 resoluciones.
4. Despliegue: PostgreSQL gestionado + `RESEND_API_KEY` para correos.
