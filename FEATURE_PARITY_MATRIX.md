# Matriz de paridad funcional

Estados: Not started · In progress · Frontend complete · Backend complete · Testing · Verified · Blocked · Not applicable.
Una fila es **Verified** solo con UI + acción + validación + permisos + persistencia + errores + prueba.

| ID | Módulo | Funcionalidad (referencia) | Verificación en referencia | Frontend | Backend | BD | Pruebas | Diferencias conocidas | Final |
|---|---|---|---|---|---|---|---|---|---|
| F01 | Inicio | KPIs del día vs ayer (pedidos, ventas, clientes, ticket) | VERIFIED | Frontend complete | Backend complete | Done | Unit + e2e |  | Verified |
| F02 | Inicio | Gráfica de ventas 7/30/90 días | VERIFIED | Frontend complete | Backend complete | Done | Unit |  | Testing |
| F03 | Inicio/Onboarding | Checklist de primeros pasos (6) | VERIFIED | Frontend complete | Backend complete | Done | e2e | Paso QR se marca al descargar/imprimir | Verified |
| F04 | Inicio | Actividad reciente, top productos 7 días | VERIFIED | Frontend complete | Backend complete | Done | e2e |  | Verified |
| F05 | Inicio/Ajustes | Reseñas: ≤3★ quedan privadas; ≥4★ al link de Google | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit + e2e |  | Verified |
| F06 | Pedidos | Pedidos en tiempo real con columnas por estado | VERIFIED | Frontend complete | Backend complete | Done | e2e | Tiempo real por SSE (respaldo por sondeo 30 s); columnas: Recibidos/En cocina/Listos/Servidos | Verified |
| F07 | Pedidos/Ajustes | Aceptar pedido (si "enviar directo a cocina" está apagado) | INFERRED | Frontend complete | Backend complete | Done | Unit | Ajuste autoAcceptOrders | Testing |
| F08 | Pedidos | Tiempo promedio aceptado → listo; pedidos por hora | VERIFIED | Frontend complete | Backend complete | Done | Manual |  | Testing |
| F09 | Tomar | Mesero toma pedido: mesa → platos → notas → envía a cocina y a la cuenta | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit + e2e |  | Verified |
| F10 | Domicilios | Domicilios y para llevar con enlace propio; 5 estados; confirmar pago | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit | Confirmación de pago vía Caja | Testing |
| F11 | Caja | Abrir caja con efectivo inicial; pagos se suman; cierre con efectivo esperado; historial filtrable | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit + e2e |  | Verified |
| F12 | Salón | Mapa de salón por zona, 6 estados, plano/lista, editar plano | VERIFIED | Frontend complete | Backend complete | Done | e2e (vista) | Editor de plano por arrastre (la referencia no se abrió) | Testing |
| F13 | Salón | Llamados al mesero (abiertos / atendidos) | VERIFIED | Frontend complete | Backend complete | Done | Unit |  | Testing |
| F14 | Cocina | KDS por estación; sonido con N repeticiones; urgentes > N min; pantalla completa | VERIFIED | Frontend complete | Backend complete | Done | e2e | Sonido con WebAudio | Verified |
| F15 | Mesas | Mesas: número, sillas 1-16, zona, forma; edición inline | VERIFIED | Frontend complete | Backend complete | Done | Unit |  | Testing |
| F16 | Mesas | Zonas con WiFi | VERIFIED | Frontend complete | Backend complete | Done | Manual |  | Testing |
| F17 | Mesas | QR por mesa: descargar uno / todos, ver | VERIFIED | Frontend complete | Backend complete | Done | e2e | Descarga PNG por mesa; 'todos' = hoja imprimible/PDF | Verified |
| F18 | Menú | Categorías con orden, descripción, horario de disponibilidad, activa | VERIFIED | Frontend complete | Backend complete | Done | Manual |  | Testing |
| F19 | Menú | Plato: precio, precio tachado, estación, picante, foto, alérgenos, etiquetas, variantes, modificadores, agotado | VERIFIED | Frontend complete | Backend complete | Done | Unit |  | Testing |
| F20 | Menú | Importar menú con IA desde foto | PARTIALLY VERIFIED | Frontend complete | Backend complete | N/A | Unit (parser) | Sandbox sin llave de IA | Testing |
| F21 | Trivia | Trivia: banco de preguntas, 5 al azar, premio en puntos, ranking | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit | Premio se acredita a la Smart Card ligada a la mesa ganadora | Testing |
| F22 | Reservas | Reservas y lista de espera; sentar en mesa | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit |  | Testing |
| F23 | Inventario | Insumos, recetas, proveedores, órdenes de compra que suman stock | VERIFIED | Frontend complete | Backend complete | Done | Unit |  | Verified |
| F24 | Turnos | Turnos con ausencias, ventana de 2 semanas | VERIFIED | Frontend complete | Backend complete | Done | Manual |  | Testing |
| F25 | Ajustes | Marca y 8 estilos de carta con vista previa | VERIFIED | Frontend complete | Backend complete | Done | Manual | Estilos propios (8), no copias de la referencia | Testing |
| F26 | Ajustes | Reglas de cocina, auto-liberar mesas, % servicio, mostrador, cuentas de barra | VERIFIED | Frontend complete | Backend complete | Done | Unit + e2e | Mostrador (cobra y entra a cocina con número) y cuentas de barra (cobro conjunto) en la pantalla Mostrador y barra | Verified |
| F27 | Ajustes | País, moneda, zona horaria, formato regional | VERIFIED | Frontend complete | Backend complete | Done | Manual |  | Testing |
| F28 | Ajustes | Estaciones de cocina e impresoras 80/58 mm | VERIFIED | Frontend complete | Backend complete | Done | Unit (cola, puente, ESC/POS por TCP) | Impresión vía puente local `tools/print-bridge`; falta probar con impresora física | Testing |
| F29 | Ajustes | Equipo con roles Dueño/Admin/Mesero/Cocina e invitación por correo | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Manual |  | Testing |
| F30 | Ajustes | PIN de autorización (descuentos/anulaciones) | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit |  | Verified |
| F31 | Pagos | Medios de pago: efectivo, caja, transferencia, billeteras/QR, enlaces; "Ya pagué" + confirmación | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Unit + e2e |  | Verified |
| F32 | Facturación | Planes y módulos encendibles | VERIFIED | Frontend complete | Backend complete | Done | Unit | Reemplazado por 'Módulos' (feature flags); sin cobro del SaaS | Testing |
| F33 | Ayuda | Recorridos interactivos y videotutoriales | VERIFIED | Frontend complete | N/A | N/A | Manual | Guías con enlaces; recorridos interactivos tipo tour pendientes | In progress |
| F34 | Onboarding | Asistente de 6 pasos | VERIFIED | Frontend complete | Backend complete | Done | e2e (vista) |  | Testing |
| F35 | Encabezado | Buscador global ⌘K | PARTIALLY VERIFIED | Frontend complete | Backend complete | Done | Manual |  | Testing |
| F36 | Encabezado | Contador "Pagos por confirmar" y avisos | VERIFIED | Frontend complete | Backend complete | Done | e2e |  | Verified |
| F37 | Público | Menú público por mesa: pedir, llamar mesero, pedir cuenta, pagar, reseñar | INFERRED | Frontend complete | Backend complete | Done | Unit + e2e |  | Verified |
| X01 | Extensión | Multi-organización y multi-sucursal | PROPOSED | Backend complete (multi-org/sucursal); selector de sucursal en UI | | | | Extensión PROPOSED | Backend complete |
| X02 | Extensión | CRM de clientes (etiquetas, notas, historial) | PROPOSED | Frontend complete (dentro de Fidelización) | Backend complete | Done | Unit | Clientes con etiquetas, notas, cumpleaños y opt-in; segmentación/importación pendientes | In progress |
| X03 | Extensión | Fidelización: tarjeta, puntos, recompensas | PROPOSED | Frontend complete | Backend complete | Done | Unit + e2e | Smart Card web con QR; pase de Apple/Google Wallet pendiente | Verified |
| X04 | Extensión | Agente IA (recepcionista WhatsApp aparece como "aún no disponible") | PROPOSED | Not started | | | | Extensión PROPOSED | Not started |
| X05 | Extensión | WhatsApp Business Cloud API | PROPOSED | Frontend complete (Ajustes → Integraciones) | Backend complete (credenciales por restaurante, cifradas) | Done | Unit | Falta plantilla de mensajes y campañas | In progress |
| X06 | Extensión | GoHighLevel (contactos, etiquetas, oportunidades, citas) | PROPOSED | Frontend complete (Ajustes → Integraciones) | Backend complete (upsert de contacto por restaurante) | Done | Unit | Oportunidades y citas pendientes | In progress |
| X07 | Extensión | Campañas de marketing | PROPOSED | Not started | | | | Extensión PROPOSED | Not started |
| X08 | Extensión | Analítica por sucursal y exportación | PROPOSED | Frontend complete (Reportes) | Backend complete | Done | Unit + e2e | Ventas por día, sucursal, método, canal, plato y hora; CSV | Verified |
| X09 | Extensión | Carta compartida entre sucursales con precio y agotados por sucursal | PROPOSED | Frontend complete | Backend complete | Done | Unit | Estaciones e insumos se enlazan por nombre | Verified |
| X10 | Extensión | QR de mesa protegido: solo pide con la mesa abierta | PROPOSED | Frontend complete | Backend complete | Done | Unit + e2e | Ajuste por sucursal | Verified |
| X11 | Extensión | Pagos en línea y facturación CFDI | PROPOSED | Not started | | | | Proveedor por decidir | Blocked |
