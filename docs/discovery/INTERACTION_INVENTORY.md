# Inventario de interacciones

| Interacción | Dónde | Comportamiento | Estado |
|---|---|---|---|
| Cerrar "Cómo funciona" | Todas | Oculta la tarjeta (se recuerda por pantalla) | INFERRED |
| Actualización sin recargar | Pedidos, Salón, Cocina, Encabezado | Datos se refrescan solos | VERIFIED (texto) |
| Sonido de pedido nuevo | Cocina | Requiere un toque para activar audio; repite 1-5 veces | VERIFIED |
| Pantalla completa | Cocina | Fullscreen API | VERIFIED (botón) |
| Reordenar categorías | Menú | Flechas ↑↓ | VERIFIED |
| Editar inline | Mesas, Categorías | Formulario desplegable dentro de la fila | VERIFIED |
| Marcar agotado | Menú | Toggle; deja de salir en la carta | VERIFIED |
| Elegir mesa | Tomar | Si está libre se abre sola | INFERRED |
| Urgente | Cocina | Comanda pasa a "urgentes" tras N min desde aceptada | VERIFIED |
| Auto-liberar mesa | Salón | Sin movimiento y sin deuda tras X min | VERIFIED (ajuste) |
| PIN | Caja/Pedidos | Pide PIN para descuento o anulación | INFERRED |
| Recorrido guiado | Mesas, Menú, Ayuda | Tour paso a paso sin cambiar datos | VERIFIED (botón) |
| Transiciones | Botones, inputs | 150 ms `cubic-bezier(.4,0,.2,1)` | VERIFIED |
