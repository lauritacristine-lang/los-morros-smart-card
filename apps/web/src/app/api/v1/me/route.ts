import type { NextRequest } from "next/server";
import { accessibleBranches, AppError, createOrganization } from "@fro/core";
import { db } from "@/server/db";
import { currentUserId } from "@/server/session";
import { assertSameOrigin, fail, ok, readBody } from "@/server/router";
import { rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const userId = await currentUserId();
    if (!userId) throw new AppError("UNAUTHENTICATED", "Inicia sesión");
    return ok({ branches: await accessibleBranches(await db(), userId) });
  } catch (e) {
    return fail(e);
  }
}

/** Registro: crea un restaurante nuevo para el usuario actual */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const userId = await currentUserId();
    if (!userId) throw new AppError("UNAUTHENTICATED", "Inicia sesión");
    if (!rateLimit(`org:${userId}`, 5, 3600_000)) throw new AppError("RATE_LIMITED", "Demasiados restaurantes creados, intenta más tarde");
    const b = ((await readBody(req)) ?? {}) as Record<string, string>;
    return ok(await createOrganization(await db(), userId, { name: String(b.name ?? ""), branchName: b.branchName, displayName: b.displayName }), 201);
  } catch (e) {
    return fail(e);
  }
}
