import type { NextRequest } from "next/server";
import { AppError, resolveTenant } from "@fro/core";
import { currentUserId } from "@/server/session";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { assertSameOrigin, fail, match, ok, readBody } from "@/server/router";
import { tenantRoutes } from "@/server/routes";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ org: string; branch: string; path: string[] }> };

async function handle(req: NextRequest, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { org, branch, path } = await params;
    const found = match(tenantRoutes, req.method, path);
    if (!found) throw new AppError("NOT_FOUND", "Ruta no encontrada");
    const userId = await currentUserId();
    if (!userId) throw new AppError("UNAUTHENTICATED", "Inicia sesión");
    if (!rateLimit(`u:${userId}`, 240, 60_000)) throw new AppError("RATE_LIMITED", "Demasiadas solicitudes, espera un momento");
    const ctx = await resolveTenant(await db(), userId, org, branch);
    const data = await found.handler(ctx, { params: found.params, body: await readBody(req), query: req.nextUrl.searchParams });
    return ok(data, req.method === "POST" ? 201 : 200);
  } catch (e) {
    return fail(e);
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
