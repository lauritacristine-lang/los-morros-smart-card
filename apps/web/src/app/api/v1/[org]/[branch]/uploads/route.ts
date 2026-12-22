/* Subida de imágenes del panel (fotos de platos, logo, portada, QR de pago), videos cortos de platos y tipografías de la marca.
 * El botón "Subir imagen" llamaba a esta ruta, pero no existía: respondía "Ruta no encontrada". */
import type { NextRequest } from "next/server";
import { AppError, can, resolveTenant } from "@fro/core";
import { currentUserId } from "@/server/session";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { assertSameOrigin, fail, ok } from "@/server/router";
import { isFontFile, saveFont, saveImage, saveVideo } from "@/server/storage";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ org: string; branch: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { org, branch } = await params;
    const userId = await currentUserId();
    if (!userId) throw new AppError("UNAUTHENTICATED", "Inicia sesión");
    if (!rateLimit(`up:${userId}`, 30, 60_000)) throw new AppError("RATE_LIMITED", "Demasiadas imágenes seguidas, espera un momento");
    const ctx = await resolveTenant(await db(), userId, org, branch);
    if (!can(ctx, "menu:manage") && !can(ctx, "settings:manage")) throw new AppError("FORBIDDEN", "No tienes permiso para subir imágenes");
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new AppError("VALIDATION_ERROR", "Elige un archivo");
    if (isFontFile(file) && !can(ctx, "settings:manage")) throw new AppError("FORBIDDEN", "No tienes permiso para cambiar la tipografía");
    const url = isFontFile(file) ? await saveFont(file, ctx.organizationId)
      : file.type.startsWith("video/") ? await saveVideo(file, ctx.organizationId) : await saveImage(file, ctx.organizationId);
    return ok({ url }, 201);
  } catch (e) {
    return fail(e);
  }
}
