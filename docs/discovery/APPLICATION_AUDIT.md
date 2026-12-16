# Auditoría de la aplicación de referencia

- **Referencia:** panel de restaurante en `app.deeppilot.online/panel` (en este repo: "la referencia").
- **Fecha:** 16 dic 2026.
- **Cuenta usada:** cuenta de prueba del propio equipo (plan Salón en prueba, 20 mesas, 1 zona, 2 estaciones, 2 platos).
- **Método:** navegación de solo lectura con Claude in Chrome, lectura del DOM visible, árbol de accesibilidad y estilos calculados. No se guardó, envió, pagó ni borró nada. No se leyó código fuente privado, API interna, cookies ni tokens.

## Leyenda de verificación

| Estado | Significado |
|---|---|
| VERIFIED | Observado en pantalla y documentado. |
| PARTIALLY VERIFIED | Visible, pero no se ejecutó la acción (para no modificar datos reales). |
| INFERRED | Comportamiento probable por el texto de ayuda; pendiente de validar. |
| NOT ACCESSIBLE | Fuera del alcance de la cuenta o no se pudo abrir. |
| PROPOSED | No existe en la referencia; extensión propia de Funnelmatic. |

## Lo observado (alto nivel)

1. Panel con barra lateral fija (260 px), encabezado translúcido (76 px) con buscador ⌘K, soporte por WhatsApp, "Pagos por confirmar", avisos y selector de restaurante.
2. Banda superior de prueba ("Te quedan N días de prueba" + "Activar plan").
3. Cada sección abre con una tarjeta **"Cómo funciona"** de 3 pasos, descartable.
4. 16 entradas de menú lateral + rutas secundarias (`/panel/menu/nuevo`, `/panel/ajustes/pagos`, `/panel/onboarding`).
5. Tiempo real en Pedidos, Salón y Cocina (texto: "llega aquí solo, sin recargar").
6. Formularios con Server Actions (campos ocultos `$ACTION_*`).

## Tecnología identificable desde el cliente

| Dato | Estado | Evidencia |
|---|---|---|
| Next.js (App Router + Server Actions) | VERIFIED | Scripts `/_next/`, campos `$ACTION_REF_*` |
| Tailwind CSS v4 con tokens tipo shadcn (`--primary`, `--sidebar-*`, `--chart-*`) | VERIFIED | Variables CSS en `:root` |
| Tipografía Plus Jakarta Sans | VERIFIED | `font-family` calculado |
| Base de datos, hosting, proveedor de tiempo real | NOT ACCESSIBLE | No visible desde el cliente |
| Auth por enlace mágico (correo) | INFERRED | Equipo se agrega "con su correo"; botón Invitar |

## Módulos de la lista del brief que **no** existen en la referencia

CRM de contactos, agentes de IA, bandeja de WhatsApp, campañas de marketing, analítica avanzada y multi-sucursal **no aparecen** en la cuenta. La fidelización aparece solo como módulo "Avísame" (no disponible). Se tratan como **PROPOSED** y se construyen detrás de feature flags, separados de lo verificado (ver `FUNCTIONAL_GAPS.md`).

## Límites de esta auditoría

- No se abrió la vista pública del QR en una pestaña aparte (la pestaña nueva quedó fuera del grupo del navegador). Su estructura se documenta a partir de la vista previa de Ajustes y Onboarding (PARTIALLY VERIFIED).
- No se ejecutaron flujos que cambian datos (crear pedido, abrir caja, invitar usuario, activar plan).
- No se midieron vistas móviles reales; solo el ancho de 1119 px de la ventana actual.
