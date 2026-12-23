# Decisiones

| # | Fecha | Decisión | Motivo |
|---|---|---|---|
| D1 | 2026-12-16 | Drizzle ORM en vez de Prisma | Binarios de Prisma bloqueados en el entorno de construcción; Drizzle es TS puro, migra con SQL y permite pruebas reales sobre PGlite. Se mantiene PostgreSQL. |
| D2 | 2026-12-16 | PGlite para dev y pruebas | Postgres real sin servidor; mismo SQL que producción. |
| D3 | 2026-12-16 | Outbox + worker por polling antes que Redis/BullMQ | Menos infraestructura; el contrato de eventos permite migrar a BullMQ sin tocar el dominio. |
| D4 | 2026-12-16 | Tiempo real por polling (3-5 s) (reemplazado por D20) | Igual efecto observable que la referencia; SSE/WebSocket se evalúa después. |
| D5 | 2026-12-16 | Rutas `/[org]/[branch]/…` | Tenant explícito y validado en servidor. |
| D6 | 2026-12-16 | Monorepo con npm workspaces (apps/web, apps/worker, packages/db, core, integrations) | Separación de responsabilidades sin sobrecargar con 8 paquetes; `modules/` vive en `packages/core`. |
| D7 | 2026-12-16 | Tema por defecto neutral (teal) | El brief prohíbe usar la marca de la referencia. |
| D8 | 2026-12-16 | "Facturación" de la referencia → "Módulos" internos | Funnelmatic aún no define su cobro; se conservan los feature flags por organización. |
| D9 | 2026-12-16 | TypeScript 5.9 (no 7.x) | Next.js 15 no carga `tsconfig`/alias con TS 7. |
| D10 | 2026-12-16 | Enlace mágico vía Resend (HTTP) en producción; consola en desarrollo (ampliado en D16) | Sin dependencia SMTP; `EMAIL_DEV_CONSOLE` solo para pruebas locales. |
| D11 | 2026-12-16 | Imágenes en disco (`UPLOAD_DIR`) con validación de bytes mágicos | S3 queda como adaptador pendiente; la interfaz `saveImage` no cambia. |
| D12 | 2026-12-16 | API de tenant en una ruta catch-all `/api/v1/[org]/[branch]/...` con tabla de rutas | Un solo punto valida sesión, origen, rate limit y tenant. |
| D13 | 2026-12-16 | Producción en SiteGround (proyecto Node.js + PostgreSQL de Site Tools) | Laura ya usa SiteGround; soporta Node.js en GrowBig+ y PostgreSQL. Ver `docs/deployment/SITEGROUND.md`. |
| D14 | 2026-12-16 | Administradores de plataforma por `PLATFORM_ADMIN_EMAILS` | Sin rol editable desde la UI: evita escalar privilegios desde un restaurante. |
| D15 | 2026-12-16 | Sucursal nueva copia carta, pagos y ajustes; no copia mesas, inventario, caja ni turnos | Lo operativo es propio de cada local. |
| D16 | 2026-12-16 | Enlaces de acceso por SMTP (nodemailer) además de Resend | Laura no usa Resend; el correo del dominio en SiteGround (o Workspace/GHL) basta. |
| D17 | 2026-12-20 | QR de mesa solo pide con la mesa abierta (ajuste por sucursal, encendido por defecto) | El QR impreso es fijo; sin esto cualquiera con una foto del QR puede mandar pedidos a cocina. El mesero abre la mesa al sentar a los clientes. |
| D18 | 2026-12-20 | GHL y WhatsApp por restaurante, cifrados en la base (Ajustes → Integraciones), llamando la API REST directa sin SDK | Cada restaurante tiene su propia location de GHL y su número de WhatsApp; las variables de entorno globales no sirven para varios clientes. Sin dependencia nueva. |
| D19 | 2026-12-20 | Carta compartida opcional: se edita en una sucursal catálogo y cada sucursal pone precio y agotados (`product_branch_overrides`); estaciones e insumos se enlazan por nombre | Evita mantener N copias de la carta. Apagada, se conserva el modelo de D15 (copia por sucursal). |
| D20 | 2026-12-20 | Tiempo real con Server-Sent Events y un bus en memoria del proceso; el sondeo queda de respaldo cada 30 s | Sin dependencia nueva ni servidor de WebSocket. Con más de una instancia web se cambia `packages/core/src/live.ts` por LISTEN/NOTIFY de Postgres. |
| D21 | 2026-12-20 | Impresión por cola en la base + puente del local (`tools/print-bridge`, Node sin dependencias, ESC/POS por TCP 9100) | El servidor está en la nube y las impresoras en la red del restaurante; el puente sale hacia fuera, no hay que abrir puertos. Fuera de los workspaces para no tocar el lockfile. |
| D22 | 2026-12-20 | Worker reclama eventos con `FOR UPDATE SKIP LOCKED` y estado `processing` | Permite más de un worker sin enviar dos veces el mismo evento; los atorados >5 min vuelven a la cola. |
| D23 | 2026-12-20 | La app web procesa la cola de eventos (instrumentation de Next.js); el worker aparte es opcional (`WORKER_IN_APP=false`) | SiteGround solo arranca `npm start`, así que un segundo proyecto no podía correr el worker. Con `SKIP LOCKED` pueden convivir sin duplicar envíos. |
| D24 | 2026-12-21 | Carta con video, ingredientes y reseñas por plato. Solo se califica desde el QR de la mesa lo que esa mesa pidió (12 h, una vez por plato); se publica al instante y el restaurante puede ocultarla | Evita reseñas falsas sin pedir cuenta al comensal. Videos subidos al servidor (MP4/MOV/WebM, 30 MB) y servidos por rangos para iPhone. |

## D25 — Pedido compartido de la mesa
Todos los que escanean el QR de una mesa arman **un solo carrito** guardado en el servidor (`table_cart_items`), con el nombre opcional de cada comensal. Cualquiera puede ajustar cantidades y notas; al tocar "Enviar a cocina" el carrito se reclama con un `DELETE … RETURNING` atómico, así que si dos personas lo envían a la vez sale un solo pedido. Si el pedido falla (agotado, cerrado, horario) las líneas vuelven al carrito. El nombre viaja a `order_items.diner_name` y se ve en panel, cocina, ticket impreso y la cuenta del comensal. El carrito se vacía cuando la mesa queda libre y se ignora después de 12 h. Los celulares lo consultan cada 4 s solo con la pantalla visible.

## D26 — Seguimiento del pedido en vivo para el comensal
El comensal ve cada pedido de su mesa en 5 etapas: Enviado (`new`), Aceptado (`in_kitchen` sin `started_at`), Preparando (`in_kitchen` con `started_at`), Listo (`ready`) y Entregado (`served`). No se agregó un estado nuevo al pedido: "Preparando" es la columna `orders.started_at`, que la cocina marca con "Empezar a preparar". Si la cocina marca Listo sin ese paso, `started_at` toma la misma hora para que la línea no salte. La carta consulta `GET /public/t/:token/live` (carrito + avance) cada 4 s con la pantalla visible y avisa cuando el pedido está listo. Se muestran los pedidos de las últimas 12 h que siguen abiertos o sin pagar; los cancelados, 30 min.

## D27 — Flujo de la comanda: Pedidos → Cocina
El pedido del QR entra en **Pedidos › Recibidos**. El encargado lo revisa y toca **Enviar a cocina** (o lo rechaza con ✕). La **Cocina** solo ve lo enviado: **Por preparar** (botón *Marcar en cocina*), **En cocina** (botón *Listo*) y **Listo para servir**. El mesero lo marca entregado desde Pedidos. Pedidos tiene las columnas Recibidos, En preparación, En cocina, Listos para servir y Servidos; se agregó "Listos para servir" para que el mesero vea qué llevar. Un pedido recibido con más de 5 min sin enviarse se marca **Urgente**. Para que esto aplique, el ajuste "Aceptar pedidos automáticamente" debe estar apagado; encendido, el pedido salta directo a cocina.

## D28 — Salón en vivo: motivos del llamado, Ayuda, tiempo en mesa y comensales
- El comensal llama al mesero desde la hoja **"¿Qué necesitas?"** con 4 motivos: que venga el mesero, cubiertos o servilletas, la cuenta y necesito ayuda (`waiter_calls.reason`: call, cutlery, bill, help). Ve un contador hasta que lo atienden.
- **Ayuda** no es un estado guardado de la mesa: se ve en rojo con "!" mientras la mesa tenga un llamado abierto que no sea la cuenta. Así no se pisa el estado real (Pidió, Comida lista…).
- **Tiempo en mesa:** `dining_tables.occupied_at` se pone al ocupar la mesa y se borra al liberarla.
- **Comensales:** cada celular que abre la carta de la mesa cuenta una vez (`table_guests`, por un id guardado en el celular). El mesero puede corregir el número (`guest_count`) o volver a contar por QR. Al liberar la mesa se reinicia.
- No copiamos de DeepPilot que el contador de la mesa cuente desde el llamado y no desde que se sentaron: el plano muestra el contador del llamado y el detalle el tiempo en mesa.

## D29 — Los días se cortan con la hora de la sucursal, no la del servidor
El servidor (SiteGround, GitHub) puede correr en UTC. Si "hoy" se calcula con su reloj, en México todo lo de después de las 6 p. m. cae en el día siguiente. Reportes, Inicio (hoy vs ayer), cifras de Pedidos, "Avance de hoy" de Cocina y el filtro de cierres de caja usan `local-day.ts` con la zona horaria de la sucursal (Ajustes → País, moneda y formato).

## D30 — Cuenta y pago dividido desde el QR
- El comensal elige cuánto (Todo, Partes iguales, Lo que pedí por su nombre, Otro monto), propina (Sin, 10 %, 15 %, Otra) y cómo (efectivo en la mesa, pagar en caja o los métodos de Ajustes → Pagos). Tarjeta en línea y recibo por correo se muestran como "próximamente".
- La solicitud queda en `payment_requests` como pendiente; el mesero o la caja la confirma o la rechaza desde "Pagos por confirmar" (encabezado y Caja). El celular lo ve en vivo.
- Al confirmar, el abono se reparte entre los pedidos abiertos de la mesa del más antiguo al más nuevo (`payments` admite varios pagos por pedido). Un pedido pasa a pagado cuando queda cubierto.
- La propina se guarda aparte (`payments.tip`): no cuenta como venta en reportes, pero sí entra al "Debe haber" de la caja si es en efectivo.
- Caja: entradas y salidas de efectivo (`cash_movements`), conteo de pagos por método y desglose de "Debe haber".
- Diferencias deliberadas con DeepPilot: al quedar la cuenta en cero se cierra el "Pide la cuenta", y al liberar una mesa se cierran sus llamados abiertos.

## D31 — Carta del QR con barra de abajo, buscador, favoritos y plato a pantalla completa
- Barra fija abajo con Inicio, Buscar, Pedidos, Mesero y Cuenta (solo en la carta de mesa). El aviso al mesero pasa arriba, debajo del nombre, para no tapar la carta.
- El WiFi sale de la zona de la mesa (ya se editaba en Mesas): la etiqueta "Mesa 3 · Terraza" lo abre y deja copiar la clave. No se agregó un WiFi general en Ajustes.
- Favoritos por celular, guardados en el navegador: no piden cuenta ni datos.
- "Pedir otra vez" usa lo que ya se pidió en la mesa durante la visita, con quién lo pidió.
- El plato se abre a pantalla completa y se desliza entre los de la misma lista (su categoría, lo más pedido, favoritos o la búsqueda).

## D32 — Estilo de carta "Los Morros"
- Nuevo estilo `morros` en Ajustes → Marca: la misma estructura de la carta (barra de abajo, plato a pantalla completa, buscador), con la identidad del restaurante.
- Paleta de sus archivos de marca (Perfil y Ancla): rojo #F12736, azul marino #07384C, crema #EAE3DD, blanco, amarillo #F5CC4D y vino #901430. Letras en color sólido, sin degradados.
- Tipografía: RavenHell para nombres de platos y botones; Cormorant (libre, OFL) para títulos de sección, descripciones y precios. Precios enteros sin centavos, con línea de puntos, como en el menú impreso.
- RavenHell es una fuente comercial y el repositorio es público: no se sube a Git. Cada restaurante sube su tipografía en Ajustes → Marca ("Subir tipografía", visible con el estilo Los Morros); se guarda en el servidor como las fotos (TTF, OTF, WOFF o WOFF2, máx. 2 MB, validada por sus bytes) y la carta la carga como letra de cartel. Sin tipografía subida se usa una letra de respaldo.

## D33 — Video del plato como reel e Instagram de la marca
- El video del plato se ve dentro de la carta, a pantalla completa, como un reel: empieza sin sonido (los navegadores no permiten otra cosa), se toca para pausar, tiene barra de avance y botón de bocina; el sonido se mantiene al deslizar a otro plato. El cliente no sale de la carta en medio del pedido.
- Instagram del restaurante en Ajustes → Marca (solo enlaces https://instagram.com/perfil). La carta lo muestra como ícono en el encabezado y como tarjeta "Síguenos / Más videos en Instagram" en la ficha del plato. No se incrusta Instagram en la carta.
- La ficha del plato muestra los ingredientes como etiquetas. Texto corrido en gris azulado #4A5F69; nombres en azul marino.

## D34 — Varios estilos de la tipografía de la marca
- Ajustes → Marca acepta varios archivos de la tipografía (hasta 8; por ejemplo RavenHell Medium, Bold y Black), cada uno con su grosor y si es cursiva (`branding_settings.display_fonts`, migración 0013).
- Al subir, el grosor y la cursiva se leen del propio archivo (tabla OS/2 de TTF/OTF); en WOFF/WOFF2 se elige a mano.
- La carta registra cada estilo en su grosor: nombres de platos en 700, nombre del encabezado en 900; si falta uno, el navegador usa el más cercano. Con un solo archivo, ese cubre todos los grosores.
- La tipografía única de antes (`display_font_url`) se muestra en la lista como Negrita y se pasa a la lista al guardar.

## D35 · Letra secundaria de la marca (2026-12-22)
La carta Los Morros usa dos letras: la principal de cartel ("Morros Display") y la cursiva ("Morros Serif", Cormorant incluida por ser OFL). Ajustes → Marca ahora tiene dos listas: **Letra principal (cartel)** y **Letra secundaria (cursiva)**, guardadas en `display_fonts` y `serif_fonts`. Cada fila se puede mover de una lista a la otra sin volver a subir el archivo. La carta solo cambia la cursiva si la marca subió un estilo cursivo (y lo mismo con el normal); si no, sigue con Cormorant, para no fabricar una cursiva falsa a partir de una letra recta.
