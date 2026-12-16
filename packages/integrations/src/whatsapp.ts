import { createHmac, timingSafeEqual } from "node:crypto";

/** WhatsApp Business Cloud API. Sin token: modo sandbox (registra en consola). */
export async function sendWhatsAppText(to: string, body: string) {
  const token = process.env.WHATSAPP_TOKEN, phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) {
    console.log(`[whatsapp:sandbox] → ${to}: ${body}`);
    return { sandbox: true, id: null };
  }
  const r = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body } }),
  });
  if (!r.ok) throw new Error(`WhatsApp respondió ${r.status}`);
  const j = await r.json();
  return { sandbox: false, id: j.messages?.[0]?.id ?? null };
}

/** Verifica X-Hub-Signature-256 de Meta */
export function verifyMetaSignature(rawBody: string, header: string | null, secret = process.env.WHATSAPP_APP_SECRET) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}
