import "server-only";
import { z } from "zod";
import { AppError, guard, menu, parse, type TenantContext } from "@fro/core";
import { extractJsonArray, visionJson } from "@fro/integrations";

const extractIn = z.object({
  imageBase64: z.string().min(100).max(7_000_000),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});
const commitIn = z.object({
  commit: z.literal(true),
  items: z.array(z.object({ category: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(120), description: z.string().max(600).nullable().optional(), price: z.coerce.number().min(0).max(1_000_000) })).min(1).max(200),
});

const PROMPT = `Eres un asistente que digitaliza cartas de restaurante. Lee la imagen y devuelve SOLO un arreglo JSON con objetos {"category": string, "name": string, "description": string|null, "price": number}. Usa los nombres tal como aparecen. Si no ves precio, usa 0. No inventes platos.`;

/** Importar menú con IA: primero extrae (vista previa), luego guarda lo que la persona confirme. */
export async function importMenuFromImage(ctx: TenantContext, body: unknown) {
  guard(ctx, "digital_menu", "menu:manage");
  const raw = (body ?? {}) as Record<string, unknown>;
  if (raw.commit) {
    const { items } = parse(commitIn, raw);
    const { categories } = await menu.listMenu(ctx);
    const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
    let created = 0;
    for (const it of items) {
      let catId = byName.get(it.category.toLowerCase());
      if (!catId) {
        const c = (await menu.createCategory(ctx, { name: it.category })) as { id: string };
        catId = c.id;
        byName.set(it.category.toLowerCase(), catId);
      }
      await menu.saveProduct(ctx, null, { name: it.name, description: it.description ?? null, price: it.price, categoryId: catId });
      created++;
    }
    return { created };
  }
  const { imageBase64, mediaType } = parse(extractIn, raw);
  try {
    const { text, usage } = await visionJson(PROMPT, { base64: imageBase64, mediaType });
    const items = extractJsonArray(text).filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, 200)
      .map((x) => ({ category: String(x.category ?? "Sin categoría").slice(0, 80), name: String(x.name ?? "").slice(0, 120), description: x.description ? String(x.description).slice(0, 600) : null, price: Number(x.price) || 0 }))
      .filter((x) => x.name);
    return { items, usage };
  } catch (e) {
    throw new AppError("CONFLICT", e instanceof Error ? e.message : "No se pudo leer la imagen");
  }
}
