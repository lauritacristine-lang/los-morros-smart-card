import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { verifyGhlSignature } from "@fro/integrations";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyGhlSignature(raw, req.headers.get("x-ghl-signature"))) return new NextResponse("invalid signature", { status: 401 });
  console.log("[ghl] evento recibido", raw.length, "bytes");
  return NextResponse.json({ received: true });
}
