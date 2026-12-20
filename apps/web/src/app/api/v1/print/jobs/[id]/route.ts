import type { NextRequest } from "next/server";
import { AppError, printSvc } from "@fro/core";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { fail, ok, readBody } from "@/server/router";

export const dynamic = "force-dynamic";
const bearer = (req: NextRequest) => req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? null;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    if (!rateLimit(`print:${ip}`, 240, 60_000)) throw new AppError("RATE_LIMITED", "Demasiadas solicitudes");
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new AppError("NOT_FOUND", "Trabajo no encontrado");
    return ok(await printSvc.bridgeReport(await db(), bearer(req), id, await readBody(req)));
  } catch (e) {
    return fail(e);
  }
}
