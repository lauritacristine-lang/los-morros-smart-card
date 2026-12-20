import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { AppError } from "@fro/core";

export type Handler<C> = (ctx: C, req: { params: Record<string, string>; body: unknown; query: URLSearchParams }) => Promise<unknown> | unknown;
export type Route<C> = [method: string, pattern: string, handler: Handler<C>];

export function match<C>(routes: Route<C>[], method: string, path: string[]) {
  for (const [m, pattern, handler] of routes) {
    if (m !== method) continue;
    const parts = pattern.split("/").filter(Boolean);
    if (parts.length !== path.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith(":")) params[parts[i].slice(1)] = decodeURIComponent(path[i]);
      else if (parts[i] !== path[i]) { ok = false; break; }
    }
    if (ok) return { handler, params };
  }
  return null;
}

/** Ninguna respuesta de la API se guarda en caché: la caché dinámica de SiteGround servía menús y estados viejos. */
export const NO_STORE = { "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate" };
export const ok = (data: unknown, status = 200) => NextResponse.json({ data }, { status, headers: NO_STORE });

export function fail(e: unknown) {
  if (e instanceof AppError) return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status, headers: NO_STORE });
  console.error("[api]", e);
  return NextResponse.json({ error: { code: "INTERNAL", message: "Ocurrió un error. Intenta de nuevo." } }, { status: 500, headers: NO_STORE });
}

/** Protección CSRF: las mutaciones deben venir del mismo origen */
export function assertSameOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) throw new AppError("FORBIDDEN", "Origen no permitido");
}

export async function readBody(req: NextRequest) {
  if (req.method === "GET" || req.method === "DELETE") return undefined;
  const text = await req.text();
  if (text.length > 200_000) throw new AppError("VALIDATION_ERROR", "Solicitud demasiado grande");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION_ERROR", "JSON inválido");
  }
}
