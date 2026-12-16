import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, users, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { accessibleBranches, AppError, branchesSvc, menu, platform, resolveTenant, settings, type TenantContext } from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let B: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  B = await seedOrganization(db, { slug: "b", name: "Org B", ownerEmail: "b@example.com", tables: 3 });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
});

describe("sucursales", () => {
  let nueva: { id: string; slug: string };
  it("el dueño crea una sucursal copiando la carta, los pagos y los ajustes", async () => {
    const b = await branchesSvc.createBranch(ctxA, { name: "Tulum Centro", address: "Av. Tulum 1" });
    nueva = b;
    expect(b.slug).toBe("tulum-centro");
    expect(b.copiedProducts).toBe(A.products.length);
    const ctxN = await resolveTenant(db, A.owner.id, "a", "tulum-centro");
    const m = await menu.listMenu(ctxN);
    expect(m.products).toHaveLength(A.products.length);
    expect(m.products.every((p) => p.branchId === b.id)).toBe(true);
    expect(m.products.find((p) => p.name === "Agua fresca")!.variants).toHaveLength(2);
    expect((await settings.listPaymentMethods(ctxN)).length).toBe(3);
    expect((await settings.getBranchSettings(ctxN)).serviceEnabled).toBe(true);
    const again = await branchesSvc.createBranch(ctxA, { name: "Tulum Centro", copyMenu: false });
    expect(again.slug).toBe("tulum-centro-2");
    expect(again.copiedProducts).toBe(0);
  });
  it("solo el dueño administra sucursales y no puede copiar de otra organización", async () => {
    await expectCode(branchesSvc.createBranch({ ...ctxA, role: "admin" }, { name: "X" }), "FORBIDDEN");
    await expectCode(branchesSvc.createBranch(ctxA, { name: "X", copyFrom: B.branch.id }), "VALIDATION_ERROR");
    await expectCode(branchesSvc.updateBranch(ctxA, B.branch.id, { name: "Hack" }), "NOT_FOUND");
  });
  it("personal por sucursal y sucursales desactivadas", async () => {
    const waiter = A.team.find((m) => m.role === "waiter")!;
    const [u] = await db.insert(users).values({ email: "mesero-a@example.com" }).returning();
    await db.update((await import("@fro/db")).memberships).set({ userId: u.id }).where(eq((await import("@fro/db")).memberships.id, waiter.id));
    await settings.updateMember(ctxA, waiter.id, { branchIds: [nueva.id] });
    await expectCode(resolveTenant(db, u.id, "a", "centro"), "FORBIDDEN");
    expect((await resolveTenant(db, u.id, "a", "tulum-centro")).role).toBe("waiter");
    await expectCode(settings.updateMember(ctxA, waiter.id, { branchIds: [B.branch.id] }), "VALIDATION_ERROR");
    await expectCode(branchesSvc.updateBranch(ctxA, A.branch.id, { active: false }), "CONFLICT");
    await branchesSvc.updateBranch(ctxA, nueva.id, { active: false });
    await expectCode(resolveTenant(db, u.id, "a", "tulum-centro"), "FORBIDDEN");
    expect((await accessibleBranches(db, u.id)).length).toBe(0);
    expect((await accessibleBranches(db, A.owner.id)).some((b) => b.branchSlug === "tulum-centro")).toBe(true);
  });
});

describe("panel de plataforma", () => {
  it("solo administradores entran; se asignan por correo", async () => {
    await expectCode(platform.requirePlatformAdmin(db, A.owner.id), "FORBIDDEN");
    expect(await platform.syncPlatformAdmin(db, A.owner.id, "A@example.com", "ops@funnelmatic.co, a@example.com")).toBe(true);
    await expect(platform.requirePlatformAdmin(db, A.owner.id)).resolves.toBeTruthy();
  });
  it("da de alta un cliente, lista, apaga módulos y suspende", async () => {
    const p = await platform.requirePlatformAdmin(db, A.owner.id);
    const c = await platform.createClient(p, { name: "Los Morros Demo", ownerEmail: "dueno@morros.example", ownerName: "Dueño Demo", branchName: "Mérida", modules: ["orders", "digital_menu", "tables_qr", "loyalty"] });
    expect(c.slug).toBe("los-morros-demo");
    const list = await platform.listOrganizations(p);
    const row = list.find((o) => o.id === c.id)!;
    expect(row.owners).toEqual(["dueno@morros.example"]);
    expect(row.modules).toContain("loyalty");
    expect(row.modules).not.toContain("inventory");
    const mods = await platform.setOrganizationModule(p, c.id, "inventory", true);
    expect(mods).toContain("inventory");
    // el dueño invitado entra al crear su usuario
    const [owner] = await db.insert(users).values({ email: "dueno@morros.example" }).returning();
    await db.update((await import("@fro/db")).memberships).set({ userId: owner.id }).where(eq((await import("@fro/db")).memberships.invitedEmail, "dueno@morros.example"));
    expect((await resolveTenant(db, owner.id, c.slug, "merida")).role).toBe("owner");
    await platform.setOrganizationStatus(p, c.id, "suspended");
    await expectCode(resolveTenant(db, owner.id, c.slug, "merida"), "FORBIDDEN");
    // el administrador de la plataforma sí entra (para soporte)
    expect((await resolveTenant(db, A.owner.id, c.slug, "merida")).role).toBe("owner");
    await platform.setOrganizationStatus(p, c.id, "active");
    expect((await resolveTenant(db, owner.id, c.slug, "merida")).role).toBe("owner");
  });
});
