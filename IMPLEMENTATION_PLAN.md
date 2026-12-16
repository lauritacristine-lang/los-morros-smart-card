# Plan de implementación

| Fase | Entregable | Rama |
|---|---|---|
| 01 Discovery | docs/discovery/* | feature/discovery |
| 02 Arquitectura | docs/architecture, api, security; matriz de paridad | feature/discovery |
| 03 Design system | tokens.css, componentes UI | feature/design-system |
| 04 Shell | Auth.js, tenant context, sidebar/header, selector org/sucursal, módulos | feature/authentication |
| 05a Núcleo operativo | Mesas/QR, Menú, Pedidos, Tomar pedido, Cocina, Salón, Caja | feature/orders, feature/digital-menu |
| 05b Gestión | Inicio, Reservas, Inventario, Turnos, Trivia, Domicilios, Ajustes, Pagos, Onboarding, Ayuda | feature/dashboard, feature/settings, feature/reservations |
| 05c Público | Menú QR por mesa, enlace de domicilios | feature/digital-menu |
| 06 Integraciones | IA (importar menú), WhatsApp, GHL, almacenamiento, correo — con sandbox | feature/integrations |
| 06b Extensiones | CRM, fidelización, agente IA, marketing, analítica (PROPOSED) | feature/crm, feature/ai-agents, feature/analytics |
| 07 QA | Vitest, Playwright e2e + visual en 6 resoluciones | — |
| 08 Repo y docs | README, despliegue Docker, CI | — |
