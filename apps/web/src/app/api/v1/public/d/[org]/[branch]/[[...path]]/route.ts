import type { NextRequest } from "next/server";
import { AppError, publicSvc } from "@fro/core";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { assertSameOrigin, fail, ok, readBody } from "@/server/router";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ org: string; branch: string; path?: string[] }> };

async function handle(req: NextRequest, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { org, branch, path = [] } = await params;
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    if (!rateLimit(`d:${ip}`, req.method === "GET" ? 120 : 10, 60_000)) throw new AppError("RATE_LIMITED", "Espera un momento");
    const d = await db();
    if (req.method === "GET" && !path.length) return ok(await publicSvc.publicDelivery(d, org, branch));
    if (req.method === "POST" && path[0] === "orders") return ok(await publicSvc.publicDeliveryOrder(d, org, branch, ((await readBody(req)) ?? {}) as Record<string, unknown>), 201);
    throw new AppError("NOT_FOUND", "Ruta no encontrada");
  } catch (e) {
    return fail(e);
  }
}
export { handle as GET, handle as POST };
