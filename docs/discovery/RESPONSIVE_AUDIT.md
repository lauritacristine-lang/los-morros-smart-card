# Auditoría responsive

Medido a 1119 px de ancho (ventana actual): sidebar fija 260 px, contenido con padding 24×32, tarjetas de 3 columnas en KPIs.

| Rango | Observado | Estado |
|---|---|---|
| ≥ 1024 px | Sidebar visible, grillas de 2-4 columnas | VERIFIED |
| < 1024 px | Botón "Abrir menú" en el encabezado (sidebar como cajón) | PARTIALLY VERIFIED (botón existe en el DOM) |
| Móvil 390 px | No medido | NOT ACCESSIBLE en esta sesión |

Pendiente: medir 1920, 1440, 1280, 768 y 390 px con Playwright sobre nuestra implementación y comparar con capturas de la referencia redimensionando la ventana.
