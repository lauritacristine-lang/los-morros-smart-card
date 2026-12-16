import type { NextRequest } from "next/server";
import { AppError, loyalty } from "@fro/core";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { assertSameOrigin, fail, ok, readBody } from "@/server/router";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ org: string }> };
const ip = (req: NextRequest) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    if (!rateLimit(`cg:${ip(req)}`, 60, 60_000)) throw new AppError("RATE_LIMITED", "Espera un momento");
    return ok(await loyalty.publicProgram(await db(), (await params).org));
  } catch (e) {
    return fail(e);
  }
}

/** Registro en la tarjeta (5 por hora por IP) */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    if (!rateLimit(`cj:${ip(req)}`, 5, 3600_000)) throw new AppError("RATE_LIMITED", "Demasiados registros, intenta más tarde");
    return ok(await loyalty.publicJoin(await db(), (await params).org, await readBody(req)), 201);
  } catch (e) {
    return fail(e);
  }
}
