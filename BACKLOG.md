# Pendientes (para revisión)

Copia de trabajo de la lista que Laura revisa en la hoja "Pendientes Restaurant OS". Actualizar ambas.

## Alta
1. PR de `develop` a `main` (v0.2.0).
2. ~~Sucursales desde el panel~~ ✅ v0.3.0
3. ~~Panel de plataforma Funnelmatic~~ ✅ v0.3.0
4. Publicar en SiteGround (Node.js + PostgreSQL): guía lista en `docs/deployment/SITEGROUND.md`; falta hacerlo con acceso a la cuenta.
5. Llaves de producción: AUTH_SECRET, correo SMTP del dominio de Los Morros (EMAIL_SERVER), Google OAuth opcional.
6. Respaldo diario de la base.
7. Smart Card: pase de Apple Wallet / Google Wallet. → fase posterior
8. Smart Card: campañas por WhatsApp a clientes con permiso. → fase posterior
9. Sincronizar reservas con calendarios de GHL. → fase posterior (GHL)
10. Dividir la cuenta y pagar por persona (plan Mesa de DeepPilot). → fase posterior

## Media
11. Venta en mostrador (flujo completo).
12. Cuentas de barra (flujo completo).
13. Impresión directa de comandas (térmicas 80/58 mm).
14. Recordatorio de reservas por WhatsApp.
15. Zonas de envío con costo por zona y pedido mínimo.
16. Revisar la carta pública del QR de DeepPilot (no se pudo abrir en la auditoría).
17. Comparación visual en 6 tamaños de pantalla.
18. Pruebas en navegador de Reservas, Inventario, Turnos, Trivia y Ajustes.
19. CI con PostgreSQL real y primera corrida de GitHub Actions.
20. Auditoría de accesibilidad.
21. Smart Card: segmentos e importar/exportar clientes (CSV).
22. Smart Card: bono de cumpleaños automático.
23. Smart Card: reporte por sucursal.
24. GHL: oportunidades y campos personalizados.
25. Marca blanca completa: dominio propio, favicon, plantillas de correo y WhatsApp, terminología editable.
26. Analítica por sucursal y exportes.
27. CRM completo.
28. Agente de IA por WhatsApp.
29. Marketing y promociones.
30. Imágenes en S3/R2.
31. Límite de solicitudes con Redis (varias instancias).
32. Facturación del SaaS (hoy: Módulos).

## Baja
33. Recorridos guiados y videotutoriales (DeepPilot tiene 17).
34. Trivia en vivo pregunta por pregunta.
35. Enviar órdenes de compra al proveedor por correo.
36. Confirmar nombres de columnas de Pedidos contra DeepPilot.
37. Smart Card: vencimiento de puntos y niveles.
38. Tiempo real con SSE/WebSocket (hoy polling 3–5 s).
39. OpenAPI generado desde Zod.
40. Versión en inglés.

## Paneles de DeepPilot (16)
Completos: Inicio, Pedidos, Tomar pedido, Domicilios, Caja, Salón en vivo, Cocina, Mesas, Menú, Trivia, Reservas, Inventario, Turnos.
Parciales: Ajustes (mostrador y barra solo interruptor), Ayuda (sin recorridos ni videos).
Reemplazado: Facturación → Módulos.
