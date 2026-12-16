import type { NextRequest } from "next/server";
import { AppError, loyalty } from "@fro/core";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { fail, ok } from "@/server/router";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    if (!rateLimit(`card:${ip}`, 60, 60_000)) throw new AppError("RATE_LIMITED", "Espera un momento");
    return ok(await loyalty.publicCard(await db(), (await params).token));
  } catch (e) {
    return fail(e);
  }
}
