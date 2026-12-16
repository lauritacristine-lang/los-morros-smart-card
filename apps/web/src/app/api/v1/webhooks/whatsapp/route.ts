import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { verifyMetaSignature } from "@fro/integrations";

export const dynamic = "force-dynamic";

/** Verificación del webhook de Meta */
export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get("hub.mode") === "subscribe" && process.env.WHATSAPP_VERIFY_TOKEN && q.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN)
    return new NextResponse(q.get("hub.challenge") ?? "", { status: 200 });
  return new NextResponse("forbidden", { status: 403 });
}

/** Mensajes entrantes: se valida la firma. El procesamiento (agente IA) es una extensión PROPOSED. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) return new NextResponse("invalid signature", { status: 401 });
  console.log("[whatsapp] evento recibido", raw.length, "bytes");
  return NextResponse.json({ received: true });
}
