import { and, eq } from "drizzle-orm";
import { integrations, type DB } from "@fro/db";
import {
  decrypt, encrypt, ghlTestConnection, whatsappTestConnection, type GhlCreds, type WhatsAppCreds,
} from "@fro/integrations";
import { AppError } from "../errors";
import { audit } from "../events";
import { guard } from "../permissions";
import { ghlConfigIn, integrationProviderIn, parse, whatsappConfigIn } from "../schemas";
import type { TenantContext } from "../tenant";

/** Cada restaurante conecta SU subcuenta de GHL y SU número de WhatsApp.
 *  Las credenciales se guardan cifradas (AES-256-GCM, ENCRYPTION_KEY) y nunca vuelven al navegador. */
export type Provider = "ghl" | "whatsapp";
type Creds = { ghl: GhlCreds; whatsapp: WhatsAppCreds };

const g = (ctx: TenantContext) => guard(ctx, null, "modules:manage"); // solo dueño

function hasKey() {
  return Buffer.from(process.env.ENCRYPTION_KEY ?? "", "base64").length === 32;
}

/** Lee y descifra las credenciales de una organización (uso del worker y del servidor). */
export async function loadCreds<P extends Provider>(db: DB, organizationId: string, provider: P): Promise<Creds[P] | null> {
  const [row] = await db.select().from(integrations)
    .where(and(eq(integrations.organizationId, organizationId), eq(integrations.provider, provider)));
  if (!row?.configEncrypted || row.status === "sandbox" || !hasKey()) return null;
  try {
    return JSON.parse(decrypt(row.configEncrypted)) as Creds[P];
  } catch {
    return null;
  }
}

const mask = (v: string) => (v.length <= 4 ? "••••" : `••••${v.slice(-4)}`);

/** Estado sin secretos, para la pantalla de Ajustes. */
export async function listIntegrations(ctx: TenantContext) {
  g(ctx);
  const rows = await ctx.db.select().from(integrations).where(eq(integrations.organizationId, ctx.organizationId));
  const out: Record<Provider, { status: string; hint: string | null; updatedAt: Date | null }> = {
    ghl: { status: "sandbox", hint: null, updatedAt: null },
    whatsapp: { status: "sandbox", hint: null, updatedAt: null },
  };
  for (const r of rows) {
    if (r.provider !== "ghl" && r.provider !== "whatsapp") continue;
    let hint: string | null = null;
    if (r.configEncrypted && hasKey()) {
      try {
        const c = JSON.parse(decrypt(r.configEncrypted));
        hint = r.provider === "ghl" ? `Subcuenta ${c.locationId} · token ${mask(c.token)}` : `Número ${c.phoneNumberId} · token ${mask(c.token)}`;
      } catch { hint = "No se pudo leer (¿cambió ENCRYPTION_KEY?)"; }
    }
    out[r.provider] = { status: r.status, hint, updatedAt: r.updatedAt ?? null };
  }
  return { encryptionReady: hasKey(), providers: out };
}

export async function saveIntegration(ctx: TenantContext, providerRaw: string, input: unknown) {
  g(ctx);
  const provider = parse(integrationProviderIn, providerRaw);
  if (!hasKey()) throw new AppError("CONFLICT", "Falta configurar ENCRYPTION_KEY en el servidor para guardar credenciales");
  const config = provider === "ghl" ? parse(ghlConfigIn, input) : parse(whatsappConfigIn, input);
  const configEncrypted = encrypt(JSON.stringify(config));
  await ctx.db.insert(integrations)
    .values({ organizationId: ctx.organizationId, provider, configEncrypted, status: "connected" })
    .onConflictDoUpdate({ target: [integrations.organizationId, integrations.provider], set: { configEncrypted, status: "connected", updatedAt: new Date() } });
  await audit(ctx.db, ctx, "save", "integration", undefined, { provider });
  return listIntegrations(ctx);
}

export async function removeIntegration(ctx: TenantContext, providerRaw: string) {
  g(ctx);
  const provider = parse(integrationProviderIn, providerRaw);
  await ctx.db.delete(integrations).where(and(eq(integrations.organizationId, ctx.organizationId), eq(integrations.provider, provider)));
  await audit(ctx.db, ctx, "remove", "integration", undefined, { provider });
  return listIntegrations(ctx);
}

/** Prueba real contra el proveedor con las credenciales guardadas. */
export async function testIntegration(ctx: TenantContext, providerRaw: string) {
  g(ctx);
  const provider = parse(integrationProviderIn, providerRaw);
  const creds = await loadCreds(ctx.db, ctx.organizationId, provider);
  if (!creds) throw new AppError("CONFLICT", "Primero guarda las credenciales");
  const r = provider === "ghl" ? await ghlTestConnection(creds as GhlCreds) : await whatsappTestConnection(creds as WhatsAppCreds);
  await ctx.db.update(integrations).set({ status: r.ok ? "connected" : "error", updatedAt: new Date() })
    .where(and(eq(integrations.organizationId, ctx.organizationId), eq(integrations.provider, provider)));
  return r;
}
