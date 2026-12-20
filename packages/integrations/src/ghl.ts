import { createHmac, timingSafeEqual } from "node:crypto";

/** Credenciales de GoHighLevel de UNA subcuenta (Private Integration token + Location ID). */
export type GhlCreds = { token: string; locationId: string };

const GHL_API = "https://services.leadconnectorhq.com";
const GHL_VERSION = "2021-07-28";

/** Crea o actualiza un contacto en la subcuenta del restaurante. Sin credenciales: modo sandbox. */
export async function ghlUpsertContact(
  creds: GhlCreds | null,
  contact: { name?: string | null; phone?: string | null; email?: string | null; tags?: string[] },
) {
  if (!creds) {
    console.log("[ghl:sandbox] upsert contact", { ...contact, phone: contact.phone ? "***" : null });
    return { sandbox: true, contactId: null as string | null };
  }
  const r = await fetch(`${GHL_API}/contacts/upsert`, {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.token}`, Version: GHL_VERSION, "content-type": "application/json" },
    body: JSON.stringify({ locationId: creds.locationId, name: contact.name, phone: contact.phone, email: contact.email, tags: contact.tags }),
  });
  if (!r.ok) throw new Error(`GHL respondió ${r.status}`);
  const j = await r.json();
  return { sandbox: false, contactId: (j.contact?.id as string | undefined) ?? null };
}

/** Comprueba que el token tenga acceso a la subcuenta indicada. */
export async function ghlTestConnection(creds: GhlCreds) {
  const r = await fetch(`${GHL_API}/locations/${encodeURIComponent(creds.locationId)}`, {
    headers: { Authorization: `Bearer ${creds.token}`, Version: GHL_VERSION },
  });
  if (r.status === 401 || r.status === 403) return { ok: false, message: "El token no tiene acceso a esa subcuenta" };
  if (!r.ok) return { ok: false, message: `GHL respondió ${r.status}` };
  const j = await r.json().catch(() => ({}));
  return { ok: true, message: `Conectado a ${j.location?.name ?? "la subcuenta"}` };
}

export function verifyGhlSignature(rawBody: string, header: string | null, secret = process.env.GHL_WEBHOOK_SECRET) {
  if (!secret || !header) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}
