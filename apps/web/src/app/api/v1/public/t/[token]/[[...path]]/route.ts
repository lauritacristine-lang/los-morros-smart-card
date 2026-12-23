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
    // El carrito compartido se consulta cada pocos segundos y se ajusta con +/−: necesita más margen que el resto
    const isCart = path[0] === "cart" || path[0] === "live";
    const limit = req.method === "GET" ? (isCart ? 240 : 120) : isCart ? 90 : 20;
    if (!rateLimit(`p:${ip}:${token}:${isCart ? "cart" : "x"}`, limit, 60_000)) throw new AppError("RATE_LIMITED", "Espera un momento");
    const d = await db();
    const key = `${req.method} ${path.join("/")}`;
    const body = (await readBody(req)) as Record<string, unknown> | undefined;
    // Id del celular (aleatorio, guardado en el navegador) para mostrarle el estado de su propio pago
    const device = req.nextUrl.searchParams.get("d")?.slice(0, 64) || null;
    switch (key) {
      case "GET ": return ok(await publicSvc.publicTable(d, token, device));
      case "POST orders": return ok(await publicSvc.publicCreateOrder(d, token, body ?? {}), 201);
      case "POST call": return ok(await publicSvc.publicCallWaiter(d, token, body ?? {}));
      case "POST bill": return ok(await publicSvc.publicCallWaiter(d, token, { reason: "bill" }));
      case "POST diner": return ok(await publicSvc.publicDiner(d, token, body ?? {}));
      case "POST hello": return ok(await publicSvc.publicHello(d, token, body ?? {}));
      case "POST pay": return ok(await publicSvc.publicPayRequest(d, token, body ?? {}), 201);
      case "POST paid": return ok(await publicSvc.publicClaimPaid(d, token, body));
      case "POST reviews": return ok(await publicSvc.publicReview(d, token, body), 201);
      case "POST product-reviews": return ok(await publicSvc.publicProductReview(d, token, body), 201);
      case "POST loyalty": return ok(await loyalty.publicLinkTable(d, token, body));
      case "GET live": return ok(await publicSvc.publicLive(d, token, device));
      case "GET cart": return ok(await publicSvc.publicCart(d, token));
      case "POST cart": return ok(await publicSvc.publicCartAdd(d, token, body ?? {}), 201);
      case "POST cart/send": return ok(await publicSvc.publicCartSend(d, token, body ?? {}), 201);
      case "GET trivia": return ok(await publicSvc.publicTrivia(d, token));
      case "POST trivia": return ok(await publicSvc.publicTrivia(d, token, body ?? {}));
      default:
        if (req.method === "PATCH" && path[0] === "cart" && path.length === 2 && /^[0-9a-f-]{36}$/.test(path[1]))
          return ok(await publicSvc.publicCartUpdate(d, token, path[1], body ?? {}));
        throw new AppError("NOT_FOUND", "Ruta no encontrada");
    }
  } catch (e) {
    return fail(e);
  }
}
export { handle as GET, handle as POST, handle as PATCH };
