# Puente de impresión

Imprime comandas de cocina y tickets de cobro en impresoras térmicas de red (ESC/POS, puerto 9100), aunque Restaurant OS esté en la nube.

## Cómo funciona

1. El sistema arma cada comanda o ticket y lo deja en una cola por sucursal.
2. Este puente corre en una computadora o Raspberry Pi **dentro de la red del restaurante**.
3. Cada 2 segundos pregunta si hay trabajos, los manda a la IP de cada impresora y avisa si salió bien. Si falla, el sistema lo reintenta hasta 5 veces y lo muestra en Ajustes.

## Instalar

Requisito: Node.js 18 o más reciente. No usa dependencias.

1. En el panel: **Ajustes → Impresoras**. Da de alta cada impresora con su IP (ej. `192.168.1.50:9100`), el papel y si imprime comandas, tickets o ambos. Si la ligas a una estación, solo recibe los platos de esa estación.
2. En la misma sección toca **Crear token del puente** y cópialo (solo se muestra una vez).
3. En la computadora del local:

```bash
PRINT_SERVER_URL=https://tu-dominio.com PRINT_BRIDGE_TOKEN=el-token node tools/print-bridge/index.mjs
```

Para dejarlo encendido siempre, usa `pm2` o un servicio de `systemd`.

## Probar una impresora sin servidor

```bash
node tools/print-bridge/index.mjs --test 192.168.1.50:9100
```

## Notas

- Impresoras USB: compártelas en red o usa un adaptador de red; este puente solo habla TCP 9100.
- Acentos y ñ usan la tabla WPC1252 (`ESC t 16`). Si salen símbolos raros, revisa la tabla de caracteres de la impresora.
- El ticket de cobro no es factura (CFDI).
