# Changelog

## [0.3.0] - 2026-12-16
- feat(branches): crear, editar y desactivar sucursales desde el panel, copiando carta, medios de pago y ajustes; personal asignado por sucursal.
- feat(platform): panel `/admin` para administradores de Funnelmatic: alta de restaurantes con correo del dueño, módulos por cliente, suspender/reactivar y entrar a cualquier restaurante.
- docs: guía de publicación en SiteGround.
- feat(auth): enlaces de acceso por SMTP del propio dominio (sin Resend), con correo en español y color de marca.

## [0.2.0] - 2026-12-16
- feat(loyalty): Smart Card — registro público `/c/{org}`, tarjeta digital `/card/{token}` con QR, puntos al cobrar (idempotentes por pedido), recompensas y canjes atómicos, ajustes con motivo, premio de trivia a la tarjeta, panel Fidelización (clientes, recompensas, programa) y vínculo de tarjeta desde Caja y desde el menú QR.
- feat(worker): sincroniza clientes nuevos en GHL con etiqueta `smart-card` y reenvía la tarjeta por WhatsApp si alguien se registra con un celular existente.

## [0.1.0] - 2026-12-16
- docs: auditoría de la referencia, inventarios, arquitectura, diseño y matriz de paridad.
- feat: núcleo multi-tenant (Drizzle + PostgreSQL/PGlite), RBAC, feature flags, máquinas de estado, outbox y auditoría.
- feat: panel completo (inicio, pedidos, tomar pedido, domicilios, caja, salón, cocina, mesas/QR, menú, trivia, reservas, inventario, turnos, ajustes, pagos, módulos, ayuda, asistente).
- feat: carta pública por QR y enlace propio de domicilios.
- feat: adaptadores de IA, WhatsApp y GoHighLevel con modo sandbox; worker con reintentos.
- test: 23 pruebas de dominio/aislamiento y recorrido e2e en navegador.
