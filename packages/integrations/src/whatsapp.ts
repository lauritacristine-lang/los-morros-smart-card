import { createHmac, timingSafeEqual } from "node:crypto";

/** Credenciales de WhatsApp Business Cloud API de UN restaurante. */
export type WhatsAppCreds = { token: string; phoneNumberId: string };

const GRAPH = "https://graph.facebook.com/v21.0";

/** Envía un texto. Sin credenciales: modo sandbox (registra en consola sin el número completo). */
export async function sendWhatsAppText(creds: WhatsAppCreds | null, to: string, body: string) {
  if (!creds) {
    console.log(`[whatsapp:sandbox] → ***${to.slice(-4)}: ${body}`);
    return { sandbox: true, id: null as string | null };
  }
  const r = await fetch(`${GRAPH}/${creds.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.token}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body } }),
  });
  if (!r.ok) throw new Error(`WhatsApp respondió ${r.status}`);
  const j = await r.json();
  return { sandbox: false, id: (j.messages?.[0]?.id as string | undefined) ?? null };
}

/** Comprueba que el token pueda usar ese número. */
export async function whatsappTestConnection(creds: WhatsAppCreds) {
  const r = await fetch(`${GRAPH}/${encodeURIComponent(creds.phoneNumberId)}?fields=display_phone_number,verified_name`, {
    headers: { Authorization: `Bearer ${creds.token}` },
  });
  if (r.status === 401 || r.status === 403) return { ok: false, message: "El token no tiene acceso a ese número" };
  if (!r.ok) return { ok: false, message: `WhatsApp respondió ${r.status}` };
  const j = await r.json().catch(() => ({}));
  return { ok: true, message: `Conectado a ${j.verified_name ?? j.display_phone_number ?? "el número"}` };
}

/** Verifica X-Hub-Signature-256 de Meta */
export function verifyMetaSignature(rawBody: string, header: string | null, secret = process.env.WHATSAPP_APP_SECRET) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}
