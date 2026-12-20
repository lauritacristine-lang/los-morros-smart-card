/* Puente de impresión del local: recoge trabajos pendientes de su sucursal.
 * Autenticación: Authorization: Bearer <token del puente> (Ajustes → Impresoras). */
import type { NextRequest } from "next/server";
import { AppError, printSvc } from "@fro/core";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { fail, ok } from "@/server/router";

export const dynamic = "force-dynamic";
const bearer = (req: NextRequest) => req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? null;

export async function GET(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    if (!rateLimit(`print:${ip}`, 120, 60_000)) throw new AppError("RATE_LIMITED", "Demasiadas solicitudes");
    return ok(await printSvc.bridgeClaim(await db(), bearer(req)));
  } catch (e) {
    return fail(e);
  }
}
