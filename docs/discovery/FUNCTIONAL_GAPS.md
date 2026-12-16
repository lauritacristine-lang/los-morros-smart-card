# Brechas funcionales y decisiones

## Lo que no se pudo verificar
1. Flujo completo del menú público (pedido, "Ya pagué", reseña) — se implementa según textos de ayuda (INFERRED).
2. Caja abierta, cobro y cierre — inferido de los textos de la pantalla cerrada.
3. Editor de plano del salón — botón visible, no abierto.
4. Importar con IA — no ejecutado (consumiría créditos / crearía datos).
5. Recorridos interactivos — no ejecutados.

## Diferencias intencionales
- **Branding neutral** por defecto (tokens), luego tema de cada cliente. No se usa la marca de la referencia.
- **Multi-tenant**: organización → marca → sucursal. La referencia es una cuenta por restaurante.
- **Facturación del SaaS** se reemplaza por "Módulos" (feature flags por organización) hasta que Funnelmatic defina su cobro.
- **Rutas** bajo `/[org]/[branch]`.

## Extensiones (fuera de la referencia, detrás de feature flags)
CRM, fidelización, agente IA, WhatsApp, GHL, marketing, analítica avanzada. Ver FEATURE_INVENTORY (X01-X08).
