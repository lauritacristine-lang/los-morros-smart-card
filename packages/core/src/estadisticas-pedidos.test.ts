import { beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { ordersSvc, resolveTenant, type TenantContext } from "./index";

let db: DB;
let ctx: TenantContext;

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  const A = await seedOrganization(db, { slug: "e", name: "Org E", ownerEmail: "e@example.com" });
  ctx = await resolveTenant(db, A.owner.id, "e", "centro");
});

describe("estadísticas de pedidos", () => {
  it("compara hoy contra ayer sin fallar", async () => {
    const s = await ordersSvc.orderStats(ctx);
    expect(s.ordersToday).toBeGreaterThanOrEqual(0);
    expect(s.ordersYesterday).toBeGreaterThanOrEqual(0);
  });

  it("todas las fechas pasan por la columna y no como Date suelto", async () => {
    const src = await import("node:fs").then((fs) => fs.readFileSync(new URL("./modules/orders.ts", import.meta.url), "utf8"));
    expect(src).not.toMatch(/sql`\$\{orders\.createdAt\}\s*[<>]=?\s*\$\{/);
  });
});
