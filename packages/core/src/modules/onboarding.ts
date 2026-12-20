import { brandingSettings, diningTables, orders, paymentMethods, products } from "@fro/db";
import { eq } from "drizzle-orm";
import { inMenu } from "../menu-scope";
import { inBranch, type TenantContext } from "../tenant";
import { getBranchSettings } from "./settings";

export async function onboardingSteps(ctx: TenantContext) {
  const s = await getBranchSettings(ctx);
  const [brand] = await ctx.db.select().from(brandingSettings).where(eq(brandingSettings.organizationId, ctx.organizationId));
  const [p, t, pm, o] = await Promise.all([
    ctx.db.$count(products, await inMenu(ctx, products)),
    ctx.db.$count(diningTables, inBranch(ctx, diningTables)),
    ctx.db.$count(paymentMethods, inBranch(ctx, paymentMethods)),
    ctx.db.$count(orders, inBranch(ctx, orders)),
  ]);
  const steps = [
    { key: "brand", label: "Tu marca (logo y colores)", done: !!brand?.logoUrl },
    { key: "menu", label: "Sube tu menú", done: p > 0 },
    { key: "tables", label: "Crea tus mesas", done: t > 0 },
    { key: "payments", label: "Cómo te pagan", done: pm > 0 },
    { key: "qr", label: "Descarga e imprime los QR", done: s.qrDownloaded },
    { key: "test", label: "Haz un pedido de prueba", done: o > 0 },
  ];
  return { steps, done: steps.filter((x) => x.done).length, dismissed: s.onboardingDismissed };
}
