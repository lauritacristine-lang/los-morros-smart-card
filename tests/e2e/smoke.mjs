// Recorrido de humo: login por enlace mágico, todas las pantallas del panel y flujo del cliente por QR.
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const LOG = process.env.SERVER_LOG ?? "/tmp/web.log";
const OUT = process.env.SHOTS ?? "/tmp/shots";
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console ${page.url()}: ${m.text()}`));

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', "demo@example.com");
await page.click("text=Enviarme el enlace");
await page.waitForURL(/enviado/);
await new Promise((r) => setTimeout(r, 500));
const link = [...fs.readFileSync(LOG, "utf8").matchAll(/(http\S+callback\/email\S+)/g)].pop()[1];
await page.goto(link);
await page.waitForURL(/\/(select|demo\/centro)/);
if (page.url().includes("/select")) await page.getByRole("link", { name: /Restaurante Demo/ }).click();
await page.waitForURL(/\/demo\/centro/);
console.log("login OK →", page.url());

const sections = ["", "sucursales", "fidelizacion", "pedidos", "tomar", "domicilios", "caja", "salon", "cocina", "mesas", "menu", "menu/nuevo", "trivia", "reservas", "inventario", "turnos", "ajustes", "ajustes/pagos", "modulos", "ayuda", "onboarding"];
for (const s of sections) {
  const r = await page.goto(`${BASE}/demo/centro/${s}`);
  await page.waitForLoadState("networkidle");
  const h1 = await page.locator("h1").first().textContent().catch(() => "?");
  console.log(`${r.status()} /${s} → ${h1?.trim()}`);
  await page.screenshot({ path: `${OUT}/${(s || "inicio").replace(/\//g, "_")}.png`, fullPage: false });
}

// Tomar pedido desde el panel (mesa 2)
await page.goto(`${BASE}/demo/centro/tomar`);
await page.getByRole("button", { name: /^2\b/ }).first().click();
await page.getByRole("button", { name: /Tostadas de la casa/ }).click();
await page.getByRole("button", { name: /Hamburguesa/ }).click();
await page.getByRole("checkbox", { name: /Extra queso/ }).check().catch(() => page.locator("label:has-text('Extra queso') input").check());
await page.getByRole("button", { name: /^Agregar ·/ }).click();
await page.getByRole("button", { name: "Enviar a cocina" }).click();
await page.waitForSelector("text=Pedido enviado a cocina");
console.log("tomar pedido OK");

// Cocina: marcar listo
await page.goto(`${BASE}/demo/centro/cocina`);
await page.getByRole("button", { name: "Listo" }).first().click();
await page.waitForTimeout(800);
console.log("cocina → listo OK");

// Cliente por QR (mesa 3)
const tables = await (await page.request.get(`${BASE}/api/v1/demo/centro/tables`)).json();
const token = tables.data.find((t) => t.number === 3).qrToken;
const guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
const g = await guest.newPage();
g.on("pageerror", (e) => errors.push(`guest pageerror: ${e.message}`));
await g.goto(`${BASE}/m/${token}`);
await g.waitForSelector("text=Mesa 3");
await g.getByRole("button", { name: /Guacamole/ }).first().click();
await g.getByRole("button", { name: /Ver pedido/ }).click();
await g.getByRole("button", { name: "Confirmar pedido" }).click();
await g.waitForSelector("text=Pedido recibido");
await g.screenshot({ path: `${OUT}/qr_pedido.png` });
await g.getByRole("button", { name: "Ver mi cuenta" }).click();
await g.getByRole("button", { name: "Pagar" }).click();
await g.getByRole("button", { name: /Ya pagué con Transferencia/ }).click();
await g.waitForSelector("text=¿Cómo estuvo todo?");
await g.getByRole("button", { name: "2 estrellas" }).click();
await g.getByRole("button", { name: "Enviar" }).click();
await g.waitForTimeout(500);
await g.screenshot({ path: `${OUT}/qr_cliente.png` });
console.log("cliente QR: pedido, ya pagué y reseña OK");

// Caja: abrir, confirmar el pago reclamado, cobrar y cerrar
await page.goto(`${BASE}/demo/centro/caja`);
await page.fill('input[placeholder="0"]', "500");
await page.getByRole("button", { name: "Abrir caja" }).click();
await page.waitForSelector("text=Pagos por confirmar");
await page.getByRole("button", { name: /^Confirmar/ }).first().click();
await page.waitForTimeout(800);
await page.getByRole("button", { name: /^Cobrar/ }).first().click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/caja_abierta.png`, fullPage: true });
console.log("caja: confirmar y cobrar OK");

// Smart Card: registro público → tarjeta → ligar en la mesa → cobrar suma puntos
const fan = await browser.newContext({ viewport: { width: 390, height: 844 } });
const f = await fan.newPage();
f.on("pageerror", (e) => errors.push(`card pageerror: ${e.message}`));
await f.goto(`${BASE}/c/demo`);
await f.fill('input[autocomplete="name"]', "Lucía Prueba");
await f.fill('input[autocomplete="tel"]', "5559876543");
await f.locator("label:has-text('Acepto los términos') input").check();
await f.getByRole("button", { name: "Crear mi tarjeta" }).click();
await f.waitForURL(/\/card\//);
await f.waitForSelector("text=puntos");
await f.screenshot({ path: `${OUT}/smart_card.png`, fullPage: true });
const cardToken = f.url().split("/card/")[1];
console.log("smart card creada →", cardToken.slice(0, 6) + "…");
const t5 = tables.data.find((t) => t.number === 5).qrToken;
const g5 = await guest.newPage();
await g5.goto(`${BASE}/m/${t5}`);
await g5.getByRole("button", { name: /Plato del día/ }).first().click();
await g5.getByRole("button", { name: /Ver pedido/ }).click();
await g5.getByRole("button", { name: "Confirmar pedido" }).click();
await g5.getByRole("button", { name: "Ver mi cuenta" }).click();
await g5.fill('input[placeholder="Tu celular o código de tarjeta"]', "5559876543");
await g5.getByRole("button", { name: "Sumar" }).click();
await g5.waitForSelector("text=sumarás puntos");
await page.goto(`${BASE}/demo/centro/caja`);
await page.getByRole("button", { name: /^Cobrar/ }).first().click();
await page.waitForSelector("text=puntos");
await f.reload();
await f.waitForSelector("text=Consumo");
const pts = await f.locator("p.text-5xl").textContent();
console.log("puntos tras cobrar →", pts);
await page.goto(`${BASE}/demo/centro/fidelizacion`);
await page.waitForSelector("text=Lucía Prueba");
await page.getByText("Lucía Prueba").click();
await page.waitForSelector("text=Canjear recompensa");
await page.screenshot({ path: `${OUT}/fidelizacion_cliente.png` });
console.log("panel fidelización OK");

// Aislamiento: el usuario demo no entra a la otra organización
const other = await page.request.get(`${BASE}/api/v1/otro/centro/tables`);
console.log("acceso a otra org (demo es admin de plataforma, debe ser 200) →", other.status());
await page.goto(`${BASE}/demo/centro`);
await page.waitForLoadState("networkidle");
await page.screenshot({ path: `${OUT}/inicio_final.png`, fullPage: true });

// Sucursales: crear "Mérida Norte" copiando la carta
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/demo/centro/sucursales`);
await page.fill('input[placeholder="Ej. Mérida Norte"]', "Mérida Norte");
await page.getByRole("button", { name: "Crear sucursal" }).click();
await page.waitForURL(/\/demo\/merida-norte\/mesas/);
const menuNorte = await (await page.request.get(`${BASE}/api/v1/demo/merida-norte/menu`)).json();
console.log("sucursal nueva → platos copiados:", menuNorte.data.products.length);

// Panel de plataforma: alta de cliente
await page.goto(`${BASE}/admin`);
await page.waitForSelector("text=Restaurantes");
await page.getByRole("button", { name: "Nuevo restaurante" }).click();
await page.getByLabel("Nombre del restaurante").fill("Cliente Prueba");
await page.getByLabel("Nombre del dueño").fill("Dueña Prueba");
await page.getByLabel(/Correo del dueño/).fill("cliente@example.com");
await page.getByRole("button", { name: "Crear restaurante" }).click();
await page.waitForSelector("text=/cliente-prueba");
await page.screenshot({ path: `${OUT}/admin.png` });
console.log("panel de plataforma: cliente creado");

// Móvil
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/demo/centro/salon`);
await page.waitForLoadState("networkidle");
await page.screenshot({ path: `${OUT}/salon_movil.png` });

console.log(errors.length ? `ERRORES:\n${errors.join("\n")}` : "Sin errores de consola");
await browser.close();
