import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, loyaltyAccounts, qrCodes, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, cash, loyalty, ordersSvc, resolveTenant, trivia, type TenantContext } from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let B: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
let ctxB: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);
const points = async (id: string) => (await db.select().from(loyaltyAccounts).where(eq(loyaltyAccounts.id, id)))[0].points;

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  B = await seedOrganization(db, { slug: "b", name: "Org B", ownerEmail: "b@example.com", tables: 3 });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
  ctxB = await resolveTenant(db, B.owner.id, "b", "centro");
});

describe("Smart Card", () => {
  it("calcula puntos por monto", () => {
    expect(loyalty.pointsFor(473, 0.1)).toBe(47);
    expect(loyalty.pointsFor(9.99, 0.1)).toBe(0);
    expect(() => loyalty.normalizePhone("12")).toThrow();
  });

  let token: string;
  it("registro público da bienvenida y no revela tarjetas existentes", async () => {
    const r = await loyalty.publicJoin(db, "a", { name: "Ana Prueba", phone: "+52 555 123 4567" });
    expect(r.existing).toBe(false);
    token = r.cardToken!;
    const card = await loyalty.publicCard(db, token);
    expect(card.points).toBe(50);
    expect(card.customer.firstName).toBe("Ana");
    const again = await loyalty.publicJoin(db, "a", { name: "Otra persona", phone: "555 123 4567" });
    expect(again).toEqual({ existing: true, cardToken: null });
  });

  it("acredita puntos al cobrar una sola vez", async () => {
    const [qr] = await db.select().from(qrCodes).where(eq(qrCodes.tableId, A.tables[4].id));
    const o = await ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[4].id, items: [{ productId: A.products[2].id, qty: 2 }] }); // 2 × 210 + 10 %
    const linked = await loyalty.publicLinkTable(db, qr.token, { identifier: token });
    expect(linked.linked).toBe(1);
    await cash.openCash(ctxA, { openingCash: 0 });
    const paid = await cash.recordPayment(ctxA, o.id, { method: "card" });
    expect((paid as { pointsEarned?: number }).pointsEarned).toBe(46);
    const acc = (await loyalty.findAccounts(ctxA, "5551234567"))[0];
    expect(acc.points).toBe(96);
    // ligar de nuevo un pedido ya pagado no duplica
    await loyalty.linkOrder(ctxA, o.id, { identifier: token });
    expect(await points(acc.accountId)).toBe(96);
  });

  it("canjea solo con saldo suficiente y nunca deja negativo", async () => {
    const acc = (await loyalty.findAccounts(ctxA, token))[0];
    const rewards = await loyalty.listRewards(ctxA);
    const cheap = rewards.find((r) => r.cost === 80)!;
    const pricey = rewards.find((r) => r.cost === 300)!;
    await expectCode(loyalty.redeemReward(ctxA, acc.accountId, pricey.id), "CONFLICT");
    const r = await loyalty.redeemReward(ctxA, acc.accountId, cheap.id);
    expect(r.points).toBe(16);
    await expectCode(loyalty.adjustPoints(ctxA, acc.accountId, { points: -100, note: "error de prueba" }), "CONFLICT");
    expect(await points(acc.accountId)).toBe(16);
  });

  it("la trivia acredita el premio a la tarjeta ligada a la mesa ganadora", async () => {
    const acc = (await loyalty.findAccounts(ctxA, token))[0];
    const o = await ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[6].id, items: [{ productId: A.products[0].id, qty: 1 }] });
    await loyalty.linkOrder(ctxA, o.id, { identifier: "5551234567" });
    await trivia.openGame(ctxA, { prizePoints: 25 });
    await trivia.submitAnswers(ctxA, A.tables[6].id, { answers: [] });
    const fin = await trivia.finishGame(ctxA);
    expect(fin.credited).toBe(true);
    expect(await points(acc.accountId)).toBe(41);
  });

  it("aislamiento: otra organización no ve ni canjea tarjetas ajenas", async () => {
    const acc = (await loyalty.findAccounts(ctxA, token))[0];
    expect(await loyalty.findAccounts(ctxB, token)).toHaveLength(0);
    await expectCode(loyalty.accountDetail(ctxB, acc.accountId), "NOT_FOUND");
    const rewardsB = await loyalty.listRewards(ctxB);
    await expectCode(loyalty.redeemReward(ctxA, acc.accountId, rewardsB[0].id), "NOT_FOUND");
  });

  it("permisos y módulo: cocina no canjea; módulo apagado bloquea", async () => {
    const acc = (await loyalty.findAccounts(ctxA, token))[0];
    await expectCode(loyalty.redeemReward({ ...ctxA, role: "kitchen" }, acc.accountId, (await loyalty.listRewards(ctxA))[0].id), "FORBIDDEN");
    await expectCode(loyalty.loyaltyStats({ ...ctxA, modules: ctxA.modules.filter((m) => m !== "loyalty") }), "MODULE_DISABLED");
  });
});
