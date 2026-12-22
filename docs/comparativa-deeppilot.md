# Comparativa DeepPilot vs Restaurant OS

Revisión del 21 dic 2026. DeepPilot (app.deeppilot.online, cuenta demo de Restaurantes Los Morros) recorrido solo mirando, sin cambiar datos. La demo dice: "Tu prueba gratis terminó. En 3 día(s) el panel quedará limitado a Facturación".

Leyenda: **Igual** = ya lo tenemos como ellos · **Parcial** = existe pero le falta algo · **Falta** = no existe.

## Cómo viaja un pedido (el flujo completo)

```
Comensal escanea QR  →  Carta  →  Pedido de la mesa (compartido)  →  Enviar a cocina
        │                                                              │
        │ (cuenta como comensal)                                       ▼
        │                                         PEDIDOS › Recibidos  (encargado revisa)
        │                                                              │ Enviar a cocina
        │                                                              ▼
        │                                  COCINA › Por preparar → Marcar en cocina → En cocina → Listo
        │                                                              │
        │                                                              ▼
        │                                         PEDIDOS › Listos para servir → Marcar entregado
        │                                                              │
        ▼                                                              ▼
  Línea de tiempo en el celular:  Enviado → Aceptado → Preparando → Listo → Entregado
        │
        ▼
  Cuenta → pago dividido / propina / método → "Ya pagué" → mesero confirma → CAJA suma el pago
        │
        ▼
  SALÓN EN VIVO cambia el color de la mesa en cada paso (Pidió, Comida lista, Cuenta, Esperando pago, Ayuda)
```

Hoy funciona en local hasta "Marcar entregado" y la línea de tiempo. Lo que falta está en la cuenta (pago dividido) y en el salón (Ayuda, motivos, detalle de mesa).

## Módulo por módulo

### 1. Inicio — Igual
Ellos: primeros pasos (6), pedidos, ventas, clientes y ticket promedio contra ayer, ventas 7/30/90 días, estado del restaurante, actividad reciente, top productos, reseñas.
Nosotros: lo mismo.

### 2. Pedidos — Igual, con 2 detalles
| Punto | DeepPilot | Nosotros |
|---|---|---|
| Columnas | Recibidos, En preparación, En cocina, Servidos | Las mismas + "Listos para servir" (decisión nuestra) |
| Enviar a cocina, Ver detalle, minutos de espera | Sí | Sí |
| Filtros Todos / En proceso / Servidos / Cancelados y campana | Sí | Sí |
| "2 personas" en la tarjeta | Sí | **Falta** (depende del conteo de comensales por QR) |
| Mini gráficas en las cifras de arriba | Sí | **Falta** (cosmético) |

### 3. Cocina (KDS) — Igual, con 1 detalle
Por preparar → Marcar en cocina → En cocina → Listo para servir; urgentes; resumen; aviso de buen ritmo. Igual.
**Falta:** "2 personas" en la comanda (mismo conteo de comensales).

### 4. Salón en vivo — Parcial (es la siguiente fase)
| Punto | DeepPilot | Nosotros |
|---|---|---|
| Cifras: totales, ocupadas, disponibles, en espera | Sí | Sí |
| Plano / Lista, zonas, Editar plano | Sí | Sí |
| Estado **Ayuda** (rojo, con "!" en la mesa) | Sí | **Falta** |
| **Contador** en la mesa (ej. 34:54) | Sí | **Falta** |
| Llamados con **motivo**: Pide la cuenta, Cubiertos / servilletas, Llama al mesero, Necesita ayuda; cada uno con su tiempo y botón Atender | Sí | **Parcial**: el llamado llega sin motivo |
| Atendidos recientes con tiempo de respuesta | Sí | Sí, sin el tiempo |
| Vista Lista con columnas Mesa, Zona, Estado, Tiempo en mesa, Comensales, Consumo | Sí | **Parcial** |
| Acercar / alejar / pantalla completa del plano | Sí | **Falta** |
| Detalle de mesa: tiempo en mesa, comensales · puestos, llamados, platos, consumo, Ver pedidos, Cuenta, Pedidos, Liberar mesa | Sí | **Parcial** |

### 5. Tomar pedido (mesero) — Igual
Elegir mesa, platos, notas, enviar. Ellos muestran el consumo ($90.00) en la mesa ocupada; nosotros el estado. Detalle menor.

### 6. Caja — Parcial
| Punto | DeepPilot | Nosotros |
|---|---|---|
| Abrir con efectivo inicial, cerrar con cuadre, cierres anteriores | Sí | Sí |
| Cobrar por método (efectivo, tarjeta, transferencia, billetera, enlace) | Sí | Sí |
| Botón **"Pagos por confirmar"** arriba en todo el panel | Sí | **Revisar** (tenemos "el cliente avisó que pagó", falta el botón global) |
| Pagos **por persona** de una cuenta dividida | Sí | **Falta** |
| Cifras de arriba: Total cobrado, **Propinas** aparte, Cuentas cerradas, Cuentas abiertas | Sí | **Parcial** (sin propinas aparte) |
| Por medio de pago con número de pagos (Efectivo · 1 $50.00) | Sí | **Parcial** (sin el número) |
| Efectivo en el cajón: inicial + cobrado en efectivo + entradas − salidas = **Debe haber** | Sí | **Parcial** |
| **Entradas y salidas** de efectivo (compra de hielo, cambio) | Sí | **Falta** |
| Solo cuenta pagos **confirmados** | Sí | Sí |

### 7. Mesas y QR — Igual, con 1 detalle
Crear mesas, zonas con WiFi, descargar todos los QR. Igual.
**Distinto:** su "Ver" abre una **tarjeta para doblar** (QR por los dos lados y el nombre del restaurante en la franja del medio, para pararla en la mesa).

### 8. Menú — Igual (nosotros tenemos más)
Mismo editor: nombre, descripción, precio, precio tachado, categoría, estación, picante, disponible, foto, alérgenos, etiquetas, tamaños y modificadores. Nosotros además: video e ingredientes.

### 9. Ajustes — Igual (nosotros tenemos más)
PIN, marca, estilo de carta, pedidos directo a cocina, sonido y minutos de urgencia de cocina, liberar mesas solas, % de servicio, mostrador y barra, medios de pago, país y moneda, estaciones, impresoras, equipo.
Nosotros además: restaurante abierto/cerrado, pedir solo con la mesa abierta, domicilios, GoHighLevel y WhatsApp.
Medios de pago de ellos: efectivo en la mesa, pagar en caja, transferencia, billetera o QR, enlace de pago. "Los pagos llegan directo a tu cuenta. La plataforma no recibe tu dinero. El cliente avisa *Ya pagué* y el mesero lo confirma."

### 10. Domicilios, Reservas, Inventario, Turnos — Existen en los dos
No los revisé a fondo: no hay domicilio y no están en la prioridad.

## Carta del comensal (del video)
| Punto | DeepPilot | Nosotros |
|---|---|---|
| Bienvenida con nombre, pedido compartido de la mesa | Sí | Sí |
| Línea de tiempo del pedido | Sí | Sí |
| Barra de abajo: Inicio, Buscar, Pedidos, Mesero, Cuenta | Sí | **Falta** (tenemos botones sueltos) |
| Buscar por plato, ingrediente o etiqueta | Sí | **Falta** |
| WiFi con "Copiar clave" | Sí | **Falta** |
| Favoritos | Sí | **Falta** |
| Plato a pantalla completa, deslizable (1/2) | Sí | **Falta** |
| Mesero: "¿Qué necesitas?" con 4 motivos y contador | Sí | **Parcial** (llama sin motivo) |
| Cuenta: Todo / Partes iguales / Lo que pedí / Otro monto | Sí | **Falta** |
| Propina: Sin / 10 % / 15 % / Otra | Sí | **Falta** |
| Efectivo en la mesa / Pagar en caja, "Pagando como X" | Sí | **Parcial** |
| Tarjeta en línea y recibo por correo | Sí | **Falta** (opción visible, se configura después) |

## Prueba de pago dividido en DeepPilot (21 dic 2026)
Hecha con la Mesa 1 (1 Montaditos, $90.00, 2 comensales). Lo que pasó, paso a paso:

1. **Carta › Cuenta** muestra: platos, "Consumo de la mesa", "Falta por pagar". Abajo una barra fija: "Tu parte $X · sin propina", botón **"Avisar al mesero · $X"** y "Pagando como Invitado 2".
2. **Partes iguales** abre "Dividir entre **2 personas**" con − y +. Arranca con el número de comensales de la mesa.
3. **Propina 10 %** sobre $45.00 dio **$5.00** (no $4.50): parece que redondea hacia arriba. Total $50.00.
4. Al tocar "Avisar al mesero": pantalla **"El mesero viene a cobrar · Ten listos $50.00 · Esta pantalla se actualiza sola"** y "Volver a la cuenta".
5. En el panel, arriba aparece **"Pagos 1"** en verde, y en Salón se crea solo un llamado **"Pide la cuenta"** con contador.
6. "Pagos" abre un panel lateral **"Pagos por confirmar · Confirma cuando el dinero esté en tus manos o en tu cuenta"**: Mesa 1, $50.00, Efectivo en la mesa, Invitado 2, hace 0 min, "Consumo $45.00 + propina $5.00", botones **Confirmar** y **Rechazar**.
7. Al confirmar, el celular cambia solo a **"¡Pago recibido! Pagaste $50.00… Gracias por venir. ¿Cómo te fue?"** (pide reseña).
8. **Caja**: Total cobrado $50.00, Propinas $5.00, Efectivo · 1 $50.00, Debe haber $51.00 (inicial $1.00 + $50.00).
9. La cuenta de la mesa queda con **"Ya pagado − $45.00 · Falta por pagar $45.00"**: la propina no descuenta deuda.
10. El detalle de la mesa en Salón sigue mostrando "Consumo $90.00" y el contador de la mesa cuenta desde el llamado (1:08), no desde que se sentaron.

Detalles raros de DeepPilot que **no** vamos a copiar: la caja decía "Cuentas abiertas 0" aunque faltaban $45.00, y el llamado "Pide la cuenta" no se cerró solo al confirmar el pago.

## Orden propuesto
1. **Salón en vivo + Mesero con motivos.** Van juntos: los motivos nacen en la carta y aterrizan en el salón.
2. **Comensales por QR.** Llena el "N personas" de Pedidos, Cocina y Salón.
3. **Cuenta y pago dividido + Pagos por confirmar + Caja por persona.**
4. **Carta:** barra de abajo, buscar, WiFi, favoritos, plato a pantalla completa.
5. **Datos de ejemplo** en el lab con botón para borrarlos.
6. **Tarjeta QR para doblar.**
