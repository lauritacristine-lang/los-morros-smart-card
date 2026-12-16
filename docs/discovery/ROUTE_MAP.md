# Mapa de rutas

## Referencia (observado)

```text
/panel                      Inicio
/panel/pedidos              Pedidos
/panel/tomar                Tomar pedido
/panel/domicilios           Domicilios
/panel/caja                 Caja
/salon                      Salón en vivo (fuera de /panel)
/cocina                     Cocina KDS (fuera de /panel)
/panel/mesas                Mesas y QR
/panel/menu                 Menú
/panel/menu/nuevo           Nuevo plato
/panel/juegos               Trivia
/panel/reservas             Reservas
/panel/inventario           Inventario
/panel/turnos               Turnos
/panel/ajustes              Ajustes
/panel/ajustes/pagos        Medios de pago
/panel/facturacion          Facturación
/panel/ayuda                Ayuda
/panel/onboarding           Asistente de 6 pasos
(menú público por mesa)     ruta con token, no capturada
```

## Funnelmatic Restaurant OS (implementación)

Todas las rutas del panel viven bajo `/[org]/[branch]`, para que el tenant salga del servidor (sesión + membresía), nunca solo de la URL.

```text
/login                                   Acceso (enlace mágico + Google)
/select                                  Elegir organización / sucursal
/[org]/[branch]                          Inicio
/[org]/[branch]/pedidos
/[org]/[branch]/tomar
/[org]/[branch]/domicilios
/[org]/[branch]/caja
/[org]/[branch]/salon
/[org]/[branch]/cocina
/[org]/[branch]/mesas
/[org]/[branch]/menu
/[org]/[branch]/menu/nuevo  /menu/[id]
/[org]/[branch]/trivia
/[org]/[branch]/reservas
/[org]/[branch]/inventario
/[org]/[branch]/turnos
/[org]/[branch]/ajustes
/[org]/[branch]/ajustes/pagos
/[org]/[branch]/ajustes/equipo
/[org]/[branch]/ajustes/modulos         (feature flags; reemplaza "Facturación" para uso interno)
/[org]/[branch]/ayuda
/[org]/[branch]/onboarding
/m/[qrToken]                             Menú público de la mesa
/d/[branchSlug]                          Enlace propio de domicilios
/api/v1/...                              API REST (ver docs/api)
```
