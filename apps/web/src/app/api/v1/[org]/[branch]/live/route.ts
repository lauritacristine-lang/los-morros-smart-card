/* Canal en tiempo real de la sucursal (Server-Sent Events).
 * El panel abre una conexión; cada cambio (pedido nuevo, cocina, llamada de mesa, cobro) manda un aviso
 * y el navegador vuelve a pedir solo lo que tiene en pantalla. No viaja información del negocio por aquí. */
import type { NextRequest } from "next/server";
import { AppError, resolveTenant, subscribeLive } from "@fro/core";
import { currentUserId } from "@/server/session";
import { db } from "@/server/db";
import { fail } from "@/server/router";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ org: string; branch: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { org, branch } = await params;
    const userId = await currentUserId();
    if (!userId) throw new AppError("UNAUTHENTICATED", "Inicia sesión");
    const ctx = await resolveTenant(await db(), userId, org, branch);
    const enc = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream({
      start(controller) {
        const send = (s: string) => { try { controller.enqueue(enc.encode(s)); } catch { cleanup(); } };
        send("retry: 3000\n\n");
        send(`event: hello\ndata: {"at":${Date.now()}}\n\n`);
        const off = subscribeLive(ctx.branchId, (e) => send(`data: ${JSON.stringify(e)}\n\n`));
        const ping = setInterval(() => send(": ping\n\n"), 25_000);
        cleanup = () => { off(); clearInterval(ping); try { controller.close(); } catch { /* ya cerrado */ } };
        req.signal.addEventListener("abort", () => cleanup());
      },
      cancel() { cleanup(); },
    });
    return new Response(stream, {
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
    });
  } catch (e) {
    return fail(e);
  }
}
