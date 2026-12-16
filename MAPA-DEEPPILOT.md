# Mapa del panel DeepPilot Mesa (referencia para Smart Card)

Fuente: lectura en modo solo lectura de https://app.deeppilot.online/panel con la cuenta "Restaurantes Los Morros" (16 dic 2026). No se revisó código fuente, API ni base de datos; solo lo que se ve en el navegador.

## Pantallas

| Sección | Ruta | Qué hace |
|---|---|---|
| Inicio | /panel | Resumen del día: pedidos, ventas, clientes, ticket promedio, ventas 7/30/90 días, estado del local, actividad reciente, top productos, reseñas, pasos de primeros pasos (2 de 6). |
| Pedidos | /panel/pedidos | Pedidos del QR de mesa en tiempo real. Filtros: todos, en proceso, servidos, cancelados. Tiempo promedio aceptado a listo. |
| Tomar pedido | /panel/tomar | El mesero toma pedido desde su celular para mesas sin QR. Elige mesa, platos, notas para cocina, envía. |
| Domicilios | /panel/domicilios | Pedidos a domicilio y para llevar con enlace propio. Estados: nuevo, preparando, en camino, entregado, cancelado. Zonas, horario y pagos. |
| Caja | /panel/caja | Apertura con efectivo inicial, pagos de mesas, cierre con cuadre, historial de cierres. |
| Salón en vivo | /salon | Plano de mesas por estado (libre, ocupada, pidió, comida lista, esperando pago, cuenta). Llamados al mesero. Detalle de mesa. |
| Cocina (KDS) | /cocina | Pantalla de cocina por estación: por preparar, en cocina, listo. Sonido de pedido nuevo. Comanda más antigua. |
| Mesas y QR | /panel/mesas | Mesas (número, sillas 1 a 16, zona, forma), zonas con WiFi, QR por mesa, recorrido guiado. |
| Menú | /panel/menu | Categorías, platos con foto, precio, variantes y extras. Marcar agotado. Importar menú con IA desde foto. |
| Reservas | /panel/reservas | Reservas (nombre, hora, personas) y lista de espera. |
| Inventario | /panel/inventario | Insumos (stock, mínimo, costo, proveedor), recetas por plato, proveedores, órdenes de compra que suman stock al recibirse. |
| Turnos | /panel/turnos | Horarios del equipo, asignación por día, ausentes. |
| Juegos | /panel/juegos | Trivia mesa contra mesa: banco de preguntas (7 activas, se eligen 5 al azar), premio en puntos, ranking. Mesas se unen desde su QR. |
| Ajustes | /panel/ajustes | Marca (nombre, colores, logo, portada, bienvenida), estilo del menú (8 estilos), pedidos y reseñas (link de reseñas en Google, envío directo a cocina), cocina (avisos y comandas urgentes), liberación automática de mesas, porcentaje de servicio, mostrador y cuentas de barra, país y moneda, zona horaria, formato, estaciones de cocina, impresoras de comandas (80 mm, 58 mm), equipo y perfiles (dueño, administrador, mesero, cocina), PIN de autorización para descuentos y anulaciones. |
| Medios de pago | /panel/ajustes/pagos | Efectivo en mesa, pagar en caja, transferencia, billetera o QR (Nequi, Yape, etc.), enlace de pago (Wompi, PayPal, Mercado Pago). El cliente avisa "ya pagué" y el mesero confirma. |
| Facturación | /panel/facturacion | Plan, módulos, cobros con Mercado Pago, historial. |
| Ayuda | /panel/ayuda | 17 recorridos interactivos y videotutoriales. |
| Primeros pasos | /panel/onboarding | Asistente de 6 pasos: marca, país y moneda, menú, mesas, cobro, impresión y prueba. |

Vistas del cliente (no revisadas a fondo): menú del QR por mesa, con estilos de carta, "lo más pedido", pedido y cuenta desde la mesa, y reseñas.

## Planes y módulos (precios en USD, tal como aparecen)

- Plan Carta: 12/mes. Carta QR y pedidos desde la mesa.
- Plan Mesa: 19/mes. Pedir juntos, pagar y dividir cuenta.
- Plan Salón: 29/mes. Todo, con inventario, reportes y salón en vivo.
- Módulos extra: Juegos (+3), Reservas (+5), Tu Delivery (+9).
- Recepcionista IA por WhatsApp (+9): aún no disponible.
- Fidelización (tarjeta en Wallet, puntos, recompensas y campañas): aún no disponible, con botón "Avísame".

Prueba gratis de la cuenta: hasta el 21 dic 2026. Plan Salón después de la prueba: 46/mes en el panel (precio del plan completo).

## Lo que importa para Smart Card

1. El módulo de fidelización (tarjeta, puntos, recompensas) aparece en el panel como "no disponible". Es lo más cercano a lo que quieres clonar, y no hay nada funcional que copiar.
2. La trivia ya suma puntos a "la tarjeta" de la mesa, así que el modelo de puntos existe en la idea, pero no se ve cómo se guarda.
3. No hay ninguna integración visible con Go High Level. La conexión con GHL tendría que construirse desde cero.
4. Roles: dueño, administrador, mesero, cocina, con acceso por enlace mágico (correo, sin contraseña).

## Pendientes antes de clonar

- Confirmar si clonamos solo la funcionalidad o también la apariencia. Clonar la apariencia exacta de un producto comercial puede tener problemas de propiedad intelectual; lo sensato es copiar el flujo y las pantallas, y diseñar la interfaz con el look de Los Morros.
- Revisar las vistas del cliente (menú QR, reseñas, cuenta) y los endpoints, si quieres que los replique con la misma lógica.
- Definir el stack del repositorio (no se puede ver en el navegador).
