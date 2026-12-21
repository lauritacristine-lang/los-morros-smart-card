import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, qrCodes, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, menu, publicSvc, resolveTenant, settings, type TenantContext } from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let B: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
let ctxB: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);
const tokenOf = async (tableId: string) => (await db.select().from(qrCodes).where(eq(qrCodes.tableId, tableId)))[0].token;
const productInput = (p: { name: string; price: unknown }, extra: Record<string, unknown> = {}) => ({ name: p.name, price: Number(p.price), ...extra });

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  B = await seedOrganization(db, { slug: "b", name: "Org B", ownerEmail: "b@example.com", tables: 3 });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
  ctxB = await resolveTenant(db, B.owner.id, "b", "centro");
  await settings.setModule(ctxA, { module: "reviews", enabled: true });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
});

describe("carta: video e ingredientes", () => {
  it("guarda ingredientes y video subido, y los muestra en la carta pública", async () => {
    const p = A.products[0];
    const video = "/files/abcdef12-0123456789abcdef01234567.mp4";
    await menu.saveProduct(ctxA, p.id, productInput(p, { ingredients: ["arrachera", "cebolla asada"], videoUrl: video }));
    const got = await menu.getProduct(ctxA, p.id);
    expect(got.ingredients).toEqual(["arrachera", "cebolla asada"]);
    expect(got.videoUrl).toBe(video);
    const pub = await publicSvc.publicTable(db, await tokenOf(A.tables[0].id));
    const mp = pub.menu.products.find((x) => x.id === p.id)!;
    expect(mp.ingredients).toEqual(["arrachera", "cebolla asada"]);
    expect(mp.videoUrl).toBe(video);
  });

  it("rechaza videos que no se subieron aquí", async () => {
    const p = A.products[0];
    await expectCode(menu.saveProduct(ctxA, p.id, productInput(p, { videoUrl: "https://evil.example.com/x.mp4" })), "VALIDATION_ERROR");
  });
});

describe("reseñas de platos", () => {
  it("solo se califica lo que la mesa pidió, una vez, y el restaurante puede ocultarla", async () => {
    const table = A.tables[1];
    const token = await tokenOf(table.id);
    const [p1, p2] = A.products;
    const review = { productId: p1.id, rating: 5, authorName: "Ana", comment: "Buenísimo" };

    // Sin pedido no se puede calificar
    await expectCode(publicSvc.publicProductReview(db, token, review), "FORBIDDEN");

    await settings.updateBranchSettings(ctxA, { qrRequiresOpenTable: false });
    await publicSvc.publicCreateOrder(db, token, { items: [{ productId: p1.id, qty: 1 }] });
    const view = await publicSvc.publicTable(db, token);
    expect(view.reviewableProductIds).toEqual([p1.id]);

    await publicSvc.publicProductReview(db, token, review);
    await expectCode(publicSvc.publicProductReview(db, token, review), "CONFLICT");
    await expectCode(publicSvc.publicProductReview(db, token, { ...review, productId: p2.id }), "FORBIDDEN");
    await expectCode(publicSvc.publicProductReview(db, token, { ...review, authorName: "" }), "VALIDATION_ERROR");

    const pub = await publicSvc.publicTable(db, token);
    const r = pub.menu.products.find((x) => x.id === p1.id)!.rating!;
    expect(r).toMatchObject({ avg: 5, count: 1 });
    expect(r.recent[0]).toMatchObject({ authorName: "Ana", comment: "Buenísimo" });

    // El restaurante la oculta: desaparece de la carta, pero la sigue viendo en el panel
    const list = await menu.listProductReviews(ctxA, p1.id);
    expect(list).toHaveLength(1);
    await expectCode(menu.setReviewHidden(ctxB, list[0].id, { hidden: true }), "NOT_FOUND");
    await expectCode(menu.setReviewHidden({ ...ctxA, role: "waiter" }, list[0].id, { hidden: true }), "FORBIDDEN");
    await menu.setReviewHidden(ctxA, list[0].id, { hidden: true });
    const after = await publicSvc.publicTable(db, token);
    expect(after.menu.products.find((x) => x.id === p1.id)!.rating).toBeNull();
    expect((await menu.listProductReviews(ctxA, p1.id))[0].hidden).toBe(true);
  });

  it("sin el módulo de reseñas no se piden ni se muestran", async () => {
    await settings.setModule(ctxB, { module: "reviews", enabled: false });
    const token = await tokenOf(B.tables[0].id);
    const view = await publicSvc.publicTable(db, token);
    expect(view.reviewableProductIds).toEqual([]);
    await expectCode(publicSvc.publicProductReview(db, token, { productId: B.products[0].id, rating: 4, authorName: "Luis" }), "MODULE_DISABLED");
  });
});
