import { createHmac, timingSafeEqual } from "node:crypto";

/** GoHighLevel (opcional). Sin token: modo sandbox. */
export async function ghlUpsertContact(contact: { name?: string | null; phone?: string | null; email?: string | null; tags?: string[] }) {
  const token = process.env.GHL_PRIVATE_TOKEN, locationId = process.env.GHL_LOCATION_ID;
  if (!token || !locationId) {
    console.log("[ghl:sandbox] upsert contact", contact);
    return { sandbox: true, contactId: null };
  }
  const r = await fetch("https://services.leadconnectorhq.com/contacts/upsert", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Version: "2021-07-28", "content-type": "application/json" },
    body: JSON.stringify({ locationId, name: contact.name, phone: contact.phone, email: contact.email, tags: contact.tags }),
  });
  if (!r.ok) throw new Error(`GHL respondió ${r.status}`);
  const j = await r.json();
  return { sandbox: false, contactId: j.contact?.id ?? null };
}

export function verifyGhlSignature(rawBody: string, header: string | null, secret = process.env.GHL_WEBHOOK_SECRET) {
  if (!secret || !header) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}
