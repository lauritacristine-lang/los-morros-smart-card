import type { NextRequest } from "next/server";
import { AppError, loyalty, publicSvc } from "@fro/core";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { assertSameOrigin, fail, ok, readBody } from "@/server/router";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ token: string; path?: string[] }> };

async function handle(req: NextRequest, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { token, path = [] } = await params;
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    if (!rateLimit(`p:${ip}:${token}`, req.method === "GET" ? 120 : 20, 60_000)) throw new AppError("RATE_LIMITED", "Espera un momento");
    const d = await db();
    const key = `${req.method} ${path.join("/")}`;
    const body = (await readBody(req)) as Record<string, unknown> | undefined;
    switch (key) {
      case "GET ": return ok(await publicSvc.publicTable(d, token));
      case "POST orders": return ok(await publicSvc.publicCreateOrder(d, token, body ?? {}), 201);
      case "POST call": return ok(await publicSvc.publicCallWaiter(d, token, "call"));
      case "POST bill": return ok(await publicSvc.publicCallWaiter(d, token, "bill"));
      case "POST paid": return ok(await publicSvc.publicClaimPaid(d, token, body));
      case "POST reviews": return ok(await publicSvc.publicReview(d, token, body), 201);
      case "POST product-reviews": return ok(await publicSvc.publicProductReview(d, token, body), 201);
      case "POST loyalty": return ok(await loyalty.publicLinkTable(d, token, body));
      case "GET trivia": return ok(await publicSvc.publicTrivia(d, token));
      case "POST trivia": return ok(await publicSvc.publicTrivia(d, token, body ?? {}));
      default: throw new AppError("NOT_FOUND", "Ruta no encontrada");
    }
  } catch (e) {
    return fail(e);
  }
}
export { handle as GET, handle as POST };
