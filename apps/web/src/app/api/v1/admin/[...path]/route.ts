import type { NextRequest } from "next/server";
import { AppError, platform } from "@fro/core";
import type { ModuleKey } from "@fro/db";
import { db } from "@/server/db";
import { currentUserId } from "@/server/session";
import { rateLimit } from "@/server/rate-limit";
import { assertSameOrigin, fail, ok, readBody } from "@/server/router";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ path: string[] }> };

/** API del panel de plataforma Funnelmatic (solo administradores) */
async function handle(req: NextRequest, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const userId = await currentUserId();
    if (userId && !rateLimit(`adm:${userId}`, 120, 60_000)) throw new AppError("RATE_LIMITED", "Espera un momento");
    const p = await platform.requirePlatformAdmin(await db(), userId);
    const path = (await params).path;
    const body = ((await readBody(req)) ?? {}) as Record<string, unknown>;
    const key = `${req.method} ${path[0]}${path[2] ? `/:id/${path[2]}` : path[1] ? "/:id" : ""}`;
    switch (key) {
      case "GET stats": return ok(await platform.platformStats(p));
      case "GET organizations": return ok(await platform.listOrganizations(p));
      case "POST organizations": return ok(await platform.createClient(p, body), 201);
      case "POST organizations/:id/status": return ok(await platform.setOrganizationStatus(p, path[1], body.status as "active" | "suspended"));
      case "POST organizations/:id/modules": return ok(await platform.setOrganizationModule(p, path[1], body.module as ModuleKey, !!body.enabled));
      default: throw new AppError("NOT_FOUND", "Ruta no encontrada");
    }
  } catch (e) {
    return fail(e);
  }
}
export { handle as GET, handle as POST };
