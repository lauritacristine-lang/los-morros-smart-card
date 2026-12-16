# Reporte de pruebas

**Fecha:** 2026-12-16 · Entorno: Node 22, PGlite (Postgres 19 wasm), Chrome estable.

## Automáticas (`npm test`) — 35/35 ✅
- Máquina de estados de pedidos (mesa y domicilio).
- Aislamiento de tenants: no entra a otra org, no lista/edita mesas ajenas, no pide platos ni usa mesas ajenas, no asigna categorías ajenas.
- Permisos: cocina no crea pedidos; mesero no edita menú; módulo apagado bloquea la API.
- Pedido: total calculado en servidor (variantes, extras, servicio 10 %), descuento de inventario por receta, mesa pasa a "Pidió" → "Comida lista" → libre al pagar.
- Variantes obligatorias, platos agotados, transiciones inválidas, idempotencia.
- Caja: no cobra sin caja abierta, no abre dos cajas, no cobra dos veces, efectivo esperado, cierre e historial.
- PIN: anular pedido aceptado y descontar exigen PIN (hash scrypt).
- QR público: ve la carta sin datos sensibles, ignora la mesa que mande el cliente, llamado al mesero, "Ya pagué", reseña ≥4★ → Google, ≤3★ privada, token inválido.
- Reservas/lista de espera (no sienta en mesa ocupada), orden de compra suma stock una sola vez, trivia (5 al azar, sin respuestas expuestas, una respuesta por mesa, ganador).
- Smart Card: cálculo de puntos, registro con bienvenida, no revela tarjetas existentes por celular, suma al cobrar una sola vez (aunque se ligue de nuevo), canje solo con saldo, ajustes nunca dejan saldo negativo, premio de trivia a la tarjeta, aislamiento entre organizaciones, permisos y módulo apagado.
- Sucursales: crear copiando carta (con tamaños), pagos y ajustes; slug único; solo el dueño; no copia de otra organización; personal por sucursal; sucursal desactivada bloquea al personal.
- Plataforma: solo administradores; alta por correo; alta de cliente con módulos; activar módulos; suspender bloquea al dueño y no al administrador; reactivar.
- Integraciones: firma HMAC de Meta, cifrado AES-GCM, extracción JSON de IA.

## Navegador real (`npm run e2e`) ✅
Login por enlace mágico → las 19 pantallas del panel responden 200 con su título → tomar pedido con extras → cocina marca listo → cliente en móvil (390×844) pide por QR, paga ("Ya pagué") y reseña → caja abre, confirma el pago reclamado, cobra → registro en Smart Card desde el celular → el cliente liga su cuenta en la mesa → al cobrar suma 23 puntos (50 de bienvenida + 23 = 73) → panel de Fidelización muestra al cliente → crear sucursal "Mérida Norte" copia los 8 platos → `/admin` da de alta un restaurante cliente. (El aislamiento entre organizaciones se prueba en las pruebas automáticas, porque la cuenta demo ahora es administradora de plataforma.) Único error de consola: 404 del favicon (ya agregado).

## Build
`next build` sin errores de tipos; 35 rutas.

## Pendiente
- Regresión visual automatizada en 6 resoluciones contra la referencia.
- Pruebas e2e de Reservas, Inventario, Turnos, Trivia y Ajustes (hoy cubiertas por pruebas de servicio).
- Pruebas con PostgreSQL real vía Docker en CI.
