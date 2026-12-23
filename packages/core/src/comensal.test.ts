import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, customers, orders, qrCodes, tableGuests, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, floor, publicSvc, resolveTenant, type TenantContext } from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);
const tokenOf = async (tableId: string) => (await db.select().from(qrCodes).where(eq(qrCodes.tableId, tableId)))[0].token;

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
});

describe("comensal identificado en la mesa", () => {
  it("nombre y celular son obligatorios", async () => {
    const token = await tokenOf(A.tables[0].id);
    await expectCode(publicSvc.publicDiner(db, token, { deviceId: "cel-aaaa-1111", name: "", phone: "9841234567" }), "VALIDATION_ERROR");
    await expectCode(publicSvc.publicDiner(db, token, { deviceId: "cel-aaaa-1111", name: "Ana" }), "VALIDATION_ERROR");
    await expectCode(publicSvc.publicDiner(db, token, { deviceId: "cel-aaaa-1111", name: "Ana", phone: "123" }), "VALIDATION_ERROR");
  });

  it("queda como cliente (uno por celular) y el pedido que envía se liga a él", async () => {
    const table = A.tables[1];
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const token = await tokenOf(table.id);
    await publicSvc.publicDiner(db, token, { deviceId: "cel-ana-0001", name: "Ana", phone: "984 123 4567" });
    // Mismo número con lada de país y otro nombre: no crea un cliente nuevo ni cambia el nombre guardado
    await publicSvc.publicDiner(db, token, { deviceId: "cel-ana-0002", name: "Anita", phone: "+52 984 123 4567" });
    const cs = (await db.select().from(customers).where(eq(customers.organizationId, A.org.id))).filter((c) => c.phone.endsWith("1234567"));
    expect(cs.map((c) => [c.name, c.phone])).toEqual([["Ana", "9841234567"]]);
    const guests = await db.select().from(tableGuests).where(eq(tableGuests.tableId, table.id));
    expect(guests.every((g) => g.customerId === cs[0].id)).toBe(true);

    await publicSvc.publicCartAdd(db, token, { productId: A.products[0].id, dinerName: "Ana" });
    const order = await publicSvc.publicCartSend(db, token, { idempotencyKey: "envio-ana-0001", deviceId: "cel-ana-0001" });
    const [o] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect([o.customerId, o.customerName, o.customerPhone]).toEqual([cs[0].id, "Ana", "9841234567"]);
  });
});
