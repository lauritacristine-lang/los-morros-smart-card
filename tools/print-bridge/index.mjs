#!/usr/bin/env node
/* Puente de impresión de Restaurant OS.
 * Corre en una computadora (o Raspberry Pi) dentro de la red del restaurante, junto a las impresoras térmicas.
 * Pregunta al sistema cada 2 s si hay comandas o tickets, los imprime por red (ESC/POS, puerto 9100) y avisa.
 * Sin dependencias: solo Node 18+.
 *
 *   PRINT_SERVER_URL=https://tu-dominio.com PRINT_BRIDGE_TOKEN=xxxx node index.mjs
 *   node index.mjs --test 192.168.1.50:9100      (imprime una prueba directa, sin servidor)
 */
import net from "node:net";

const SERVER = (process.env.PRINT_SERVER_URL ?? "").replace(/\/$/, "");
const TOKEN = process.env.PRINT_BRIDGE_TOKEN ?? "";
const EVERY = Number(process.env.PRINT_POLL_MS ?? 2000);

const ESC = 0x1b, GS = 0x1d;
// Codificación CP858/WPC1252 para acentos y ñ (la mayoría de térmicas Epson/compatibles la soportan)
const encode = (s) => Buffer.from(s.normalize("NFC").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "..."), "latin1");

export function render(doc) {
  const out = [Buffer.from([ESC, 0x40]), Buffer.from([ESC, 0x74, 16])]; // inicializar + tabla WPC1252
  for (const l of doc.lines ?? []) {
    out.push(Buffer.from([ESC, 0x61, l.align === "center" ? 1 : l.align === "right" ? 2 : 0]));
    out.push(Buffer.from([ESC, 0x45, l.bold ? 1 : 0]));
    out.push(Buffer.from([GS, 0x21, l.big ? 0x11 : 0x00]));
    out.push(encode(String(l.text ?? "")), Buffer.from([0x0a]));
  }
  out.push(Buffer.from([GS, 0x21, 0, ESC, 0x45, 0, ESC, 0x61, 0]));
  out.push(Buffer.from([0x0a, 0x0a, 0x0a]), Buffer.from([GS, 0x56, 0x42, 0x00])); // avanzar y cortar
  return Buffer.concat(out);
}

export function send(address, data, timeoutMs = 8000) {
  const [host, port = "9100"] = String(address).split(":");
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port: Number(port) });
    const timer = setTimeout(() => { sock.destroy(); reject(new Error(`Sin respuesta de ${address}`)); }, timeoutMs);
    sock.on("connect", () => sock.end(data));
    sock.on("close", (hadError) => { clearTimeout(timer); if (!hadError) resolve(); });
    sock.on("error", (e) => { clearTimeout(timer); reject(e); });
  });
}

async function api(path, init = {}) {
  const r = await fetch(`${SERVER}/api/v1/print/${path}`, { ...init, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
  return j.data;
}

const log = (...a) => console.log(new Date().toLocaleTimeString("es-MX"), ...a);

async function tick() {
  const jobs = await api("jobs");
  for (const j of jobs) {
    try {
      if (!j.printer?.address) throw new Error(`La impresora ${j.printer?.name ?? ""} no tiene IP configurada`);
      await send(j.printer.address, render(j.doc));
      await api(`jobs/${j.id}`, { method: "POST", body: JSON.stringify({ ok: true }) });
      log(`OK ${j.kind} → ${j.printer.name}`);
    } catch (e) {
      await api(`jobs/${j.id}`, { method: "POST", body: JSON.stringify({ ok: false, error: e.message }) }).catch(() => {});
      log(`ERROR ${j.kind}: ${e.message} (intento ${j.attempts})`);
    }
  }
}

async function main() {
  const i = process.argv.indexOf("--test");
  if (i > 0) {
    await send(process.argv[i + 1], render({ lines: [{ text: "Prueba directa", big: true, bold: true, align: "center" }, { text: "Ñandú · áéíóú", align: "center" }] }));
    return log("Prueba enviada");
  }
  if (!SERVER || !TOKEN) {
    console.error("Faltan PRINT_SERVER_URL y PRINT_BRIDGE_TOKEN (el token se crea en Ajustes → Impresoras).");
    process.exit(1);
  }
  log(`Puente activo contra ${SERVER}`);
  let wait = EVERY;
  for (;;) {
    try { await tick(); wait = EVERY; } catch (e) { log(`Sin conexión con el sistema: ${e.message}`); wait = Math.min(wait * 2, 30_000); }
    await new Promise((r) => setTimeout(r, wait));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
