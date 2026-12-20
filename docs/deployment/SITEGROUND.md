# Publicar en SiteGround (Node.js)

SiteGround corre proyectos Node.js en los planes **GrowBig** (hasta 5), **GoGeek** (hasta 10) y **Cloud**; StartUp no los incluye. Se conecta el repositorio de GitHub o se sube un zip, las variables de entorno se ponen en el panel y la base **PostgreSQL** se crea en Site Tools.

> Los nombres exactos de menús pueden variar: confirma cada paso en Site Tools. Lo que sigue es lo que la app necesita.

## 1. Base de datos
1. Site Tools → bases de datos → crea una **PostgreSQL** (no MySQL).
2. Arma la URL: `postgres://USUARIO:CLAVE@HOST:5432/NOMBRE_BD` → será `DATABASE_URL`.
3. Las tablas se crean solas en el primer arranque (`AUTO_MIGRATE=true`). Para hacerlo a mano: `npm run db:migrate`.
4. **No** corras `npm run db:seed` en producción: carga datos de prueba.

## 2. Proyecto Node.js (la app web)
En el asistente de SiteGround: preajuste **Custom**, rama `main`, Node 22, gestor **npm**, compilación `npm run build`, y **activar "Usar archivo de bloqueo del repositorio"**. No hay campo de arranque: SiteGround usa `npm start` del `package.json`.

SiteGround define solo `DATA_DIR`, `SITE_URL` y `NODE_DISABLE_COMPILE_CACHE`. Si no hay `DATABASE_URL`, la app guarda la base (PGlite) y las fotos dentro de `DATA_DIR`.

> **Para operar un restaurante real, `DATABASE_URL` es obligatoria.** Con PGlite la base vive en un archivo del servidor y se puede perder en un despliegue. Comprueba en `https://<tu-dominio>/api/v1/health` que diga `"db":"postgres"` y `"encryption":true`.

| Campo | Valor |
|---|---|
| Origen | GitHub → `lauritacristine-lang/los-morros-smart-card`, rama `main` (o `develop` para un entorno de pruebas) |
| Carpeta | raíz del repositorio (es un monorepo; los scripts de la raíz llaman a `apps/web`) |
| Node | 22 |
| Gestor | npm |
| Instalar | `npm ci` |
| Compilar | `npm run build` |
| Arrancar | `npm start` |

## 3. Variables de entorno (en el panel, nunca en el repo)
| Variable | Valor |
|---|---|
| `DATABASE_URL` | la del paso 1 |
| `AUTH_SECRET` | 32+ caracteres aleatorios (`openssl rand -base64 32`) |
| `AUTH_URL` / `APP_URL` | la URL pública, ej. `https://lab.restaurantelosmorros.com`. **Agrégalas solo cuando el dominio ya responda**; antes, los enlaces de acceso usan el dominio temporal |
| `PLATFORM_NAME` | el nombre que ve el equipo al entrar, ej. `Los Morros` |
| `PLATFORM_ADMIN_EMAILS` | tu correo (y el de tu equipo), separados por coma |
| `EMAIL_SERVER`, `EMAIL_FROM` | para enviar los enlaces de acceso por SMTP (ver punto 5). Sin esto nadie puede entrar en producción |
| `EMAIL_BRAND_COLOR` | opcional, color del botón del correo (ej. `#B4441F`) |
| `UPLOAD_DIR` | opcional; por defecto `DATA_DIR/uploads` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | opcional, entrar con Google |
| `ANTHROPIC_API_KEY` | opcional, importar menú con IA |
| `ENCRYPTION_KEY` | **obligatoria**: 32 bytes en base64 (`openssl rand -base64 32`). Cifra las credenciales de GHL y WhatsApp de cada restaurante. Si la cambias, hay que volver a guardar las integraciones |

## 4. Dominio y HTTPS
Apunta un subdominio del dominio de Los Morros (ej. `pedidos.<dominio>` o `app.<dominio>`) al proyecto y activa el certificado. Las cartas QR quedarán como `https://<subdominio>/m/...`: **define el dominio antes de imprimir QR**.

## 5. Correo de acceso (SMTP)
No hace falta Resend: sirve cualquier correo con SMTP del dominio.
1. Site Tools → Email → crea una cuenta, ej. `acceso@<dominio-de-los-morros>`.
2. En la configuración del correo (Mail Configuration) copia el servidor SMTP, el puerto (normalmente 465 con SSL) y la contraseña.
3. `EMAIL_SERVER=smtps://acceso%40dominio.com:CLAVE@SERVIDOR_SMTP:465` — la `@` del usuario se escribe `%40`, y cualquier símbolo de la clave también va codificado.
4. `EMAIL_FROM=Los Morros <acceso@dominio.com>`
5. Para que no caiga en spam, revisa que el dominio tenga SPF y DKIM activos (SiteGround los configura para su correo).

También funciona con Google Workspace (`smtps://usuario:CONTRASEÑA_DE_APLICACIÓN@smtp.gmail.com:465`) o con el SMTP de GHL/Mailgun.

## 6. Primer ingreso
1. Entra a `/login` con un correo de `PLATFORM_ADMIN_EMAILS` → recibes el enlace por correo.
2. Ve a `/admin` → **Nuevo restaurante** → Los Morros, correo del dueño, primera sucursal y módulos.
3. Entra al restaurante → **Sucursales** para crear las demás copiando la carta.

## 7. Fotos subidas
La app guarda las imágenes en `UPLOAD_DIR`. Confirma con SiteGround que esa carpeta **sobrevive a cada nuevo despliegue**; si no, hay que mover las imágenes a S3/R2 (en `BACKLOG.md`).

## 8. Cola de GHL y WhatsApp (sin segundo proyecto)
La app web procesa sola la cola de eventos que van a GHL y WhatsApp: no hace falta un segundo proyecto (SiteGround no permite elegir el comando de arranque; siempre usa `npm start`). Si algún día corres el worker aparte (`npm run worker` en otro servidor), pon `WORKER_IN_APP=false` en la app web; aunque corran los dos, ningún evento se envía dos veces.

GHL y WhatsApp ya **no** se configuran con variables de entorno: cada restaurante pone su token y su location (o su número de WhatsApp) en **Ajustes → Integraciones**, con botón de probar conexión. Si antes usabas `GHL_PRIVATE_TOKEN` y `GHL_LOCATION_ID`, captúralos ahí.

## 8b. Tiempo real
Las pantallas de cocina, pedidos y salón se actualizan al instante por Server-Sent Events (`/api/v1/<org>/<sucursal>/live`). Si el proxy de SiteGround acumulara la respuesta, la app sigue funcionando con actualización cada pocos segundos. Usa **una sola instancia** de la app web (ver D20 en `DECISIONS.md`).

## 8c. Impresoras
Las impresoras térmicas están en la red del restaurante y la app en SiteGround, así que se usa el puente del local (`tools/print-bridge`, ver su README): corre en una computadora o Raspberry Pi del restaurante con el token que se crea en **Ajustes → Impresoras**. No hay que abrir puertos en el router.

## 9. Respaldos y actualizaciones
- Activa los respaldos diarios de la base en SiteGround.
- Cada push a la rama conectada vuelve a desplegar. Las migraciones nuevas se aplican solas al arrancar.
