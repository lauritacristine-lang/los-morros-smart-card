// Datos 100% sintéticos para desarrollo y pruebas.
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDb, type DB } from "./client";
import { migrate } from "./migrate";
import * as s from "./schema";
import { eq } from "drizzle-orm";

const token = () => randomBytes(12).toString("base64url");

export async function seedOrganization(db: DB, opts: { slug: string; name: string; ownerEmail: string; branchSlug?: string; tables?: number }) {
  const [org] = await db.insert(s.organizations).values({ name: opts.name, slug: opts.slug }).returning();
  const [brand] = await db.insert(s.brands).values({ organizationId: org.id, name: opts.name }).returning();
  const [branch] = await db.insert(s.branches).values({ organizationId: org.id, brandId: brand.id, name: "Sucursal Centro", slug: opts.branchSlug ?? "centro" }).returning();
  const ids = { organizationId: org.id, branchId: branch.id };

  const [owner] = await db.insert(s.users).values({ email: opts.ownerEmail, name: "Dueña Demo", emailVerified: new Date() })
    .onConflictDoUpdate({ target: s.users.email, set: { name: "Dueña Demo" } }).returning();
  const [ownerM] = await db.insert(s.memberships).values({ organizationId: org.id, userId: owner.id, invitedEmail: opts.ownerEmail, displayName: "Dueña Demo", role: "owner" }).returning();
  const team = await db.insert(s.memberships).values([
    { organizationId: org.id, invitedEmail: `admin+${opts.slug}@example.com`, displayName: "Admin Demo", role: "admin" },
    { organizationId: org.id, invitedEmail: `mesero+${opts.slug}@example.com`, displayName: "Mesero Demo", role: "waiter" },
    { organizationId: org.id, invitedEmail: `cocina+${opts.slug}@example.com`, displayName: "Cocina Demo", role: "kitchen" },
  ]).returning();

  await db.insert(s.brandingSettings).values({ organizationId: org.id, displayName: opts.name, welcomeMessage: `Bienvenido a ${opts.name}` });
  await db.insert(s.branchSettings).values({ ...ids, serviceEnabled: true, servicePct: 10, googleReviewUrl: "https://example.com/resenas", deliveryEnabled: true, deliveryFee: 35, deliveryHours: "12:00-22:00", deliveryZones: "Centro, Norte" });

  const [salon, terraza] = await db.insert(s.zones).values([
    { ...ids, name: "Salón", wifiName: "Demo-WiFi", wifiPassword: "demo1234", sort: 0 },
    { ...ids, name: "Terraza", wifiName: "Demo-Terraza", wifiPassword: "demo1234", sort: 1 },
  ]).returning();
  const n = opts.tables ?? 12;
  const tables = await db.insert(s.diningTables).values(
    Array.from({ length: n }, (_, i) => ({ ...ids, number: i + 1, seats: i % 4 === 0 ? 6 : 4, zoneId: i < n * 0.66 ? salon.id : terraza.id, shape: (i % 3 === 0 ? "round" : "square") as "round" | "square", posX: (i % 6) * 120, posY: Math.floor(i / 6) * 120 })),
  ).returning();
  await db.insert(s.qrCodes).values(tables.map((t) => ({ ...ids, tableId: t.id, token: token() })));

  const [cocina, barra] = await db.insert(s.stations).values([{ ...ids, name: "Cocina" }, { ...ids, name: "Bebidas" }]).returning();
  await db.insert(s.printers).values([{ ...ids, name: "Comandas cocina", paper: "80mm", stationId: cocina.id }]);

  const cats = await db.insert(s.menuCategories).values([
    { ...ids, name: "Entradas", sort: 0 },
    { ...ids, name: "Platos fuertes", sort: 1 },
    { ...ids, name: "Postres", sort: 2 },
    { ...ids, name: "Bebidas", sort: 3 },
  ]).returning();
  const c = (name: string) => cats.find((x) => x.name === name)!.id;
  const prods = await db.insert(s.products).values([
    { ...ids, categoryId: c("Entradas"), stationId: cocina.id, name: "Tostadas de la casa", description: "Tres tostadas con guarnición", price: 120, tags: ["mas_pedido"] },
    { ...ids, categoryId: c("Entradas"), stationId: cocina.id, name: "Guacamole", price: 110, tags: ["vegano"] },
    { ...ids, categoryId: c("Platos fuertes"), stationId: cocina.id, name: "Plato del día", price: 210, spicyLevel: 1 },
    { ...ids, categoryId: c("Platos fuertes"), stationId: cocina.id, name: "Pescado a la parrilla", price: 280, allergens: ["pescado"] },
    { ...ids, categoryId: c("Platos fuertes"), stationId: cocina.id, name: "Hamburguesa", price: 190, allergens: ["gluten", "lacteos"] },
    { ...ids, categoryId: c("Postres"), stationId: cocina.id, name: "Flan", price: 80, allergens: ["huevo", "lacteos"] },
    { ...ids, categoryId: c("Bebidas"), stationId: barra.id, name: "Agua fresca", price: 50, tags: ["vegano"] },
    { ...ids, categoryId: c("Bebidas"), stationId: barra.id, name: "Limonada", price: 55 },
  ]).returning();
  const p = (name: string) => prods.find((x) => x.name === name)!.id;
  await db.insert(s.productVariants).values([
    { organizationId: org.id, productId: p("Agua fresca"), name: "Chica", priceDelta: 0, sort: 0 },
    { organizationId: org.id, productId: p("Agua fresca"), name: "Grande", priceDelta: 20, sort: 1 },
  ]);
  await db.insert(s.productModifiers).values([
    { organizationId: org.id, productId: p("Hamburguesa"), name: "Extra queso", priceDelta: 25, sort: 0 },
    { organizationId: org.id, productId: p("Hamburguesa"), name: "Sin cebolla", priceDelta: 0, sort: 1 },
  ]);

  await db.insert(s.paymentMethods).values([
    { ...ids, kind: "cash_table", label: "Efectivo en la mesa", sort: 0 },
    { ...ids, kind: "cash_register", label: "Pagar en caja", sort: 1 },
    { ...ids, kind: "transfer", label: "Transferencia", details: "Banco Demo · Cuenta 0000 0000 0000", sort: 2 },
  ]);

  const [sup] = await db.insert(s.suppliers).values([{ ...ids, name: "Proveedor Demo", email: "compras@example.com" }]).returning();
  const ings = await db.insert(s.ingredients).values([
    { ...ids, name: "Aguacate", unit: "kg", stock: 6, parLevel: 5, unitCost: 70, supplierId: sup.id },
    { ...ids, name: "Pan de hamburguesa", unit: "pza", stock: 40, parLevel: 30, unitCost: 6, supplierId: sup.id },
    { ...ids, name: "Carne molida", unit: "kg", stock: 3, parLevel: 5, unitCost: 160, supplierId: sup.id },
  ]).returning();
  const ing = (name: string) => ings.find((x) => x.name === name)!.id;
  await db.insert(s.recipeItems).values([
    { organizationId: org.id, productId: p("Guacamole"), ingredientId: ing("Aguacate"), qty: 0.3 },
    { organizationId: org.id, productId: p("Hamburguesa"), ingredientId: ing("Pan de hamburguesa"), qty: 1 },
    { organizationId: org.id, productId: p("Hamburguesa"), ingredientId: ing("Carne molida"), qty: 0.15 },
  ]);

  await db.insert(s.triviaQuestions).values([
    ["¿Cuántos lados tiene un hexágono?", ["5", "6", "7", "8"], 1],
    ["¿Qué planeta es conocido como el planeta rojo?", ["Venus", "Júpiter", "Marte", "Saturno"], 2],
    ["¿Cuál es el océano más grande?", ["Atlántico", "Índico", "Pacífico", "Ártico"], 2],
    ["¿Cuántos minutos tiene una hora?", ["60", "100", "30", "90"], 0],
    ["¿De qué color resulta mezclar azul y amarillo?", ["Morado", "Verde", "Naranja", "Café"], 1],
    ["¿Cuántas patas tiene una araña?", ["6", "8", "10", "4"], 1],
    ["¿Qué fruta es la base del guacamole?", ["Mango", "Aguacate", "Papaya", "Limón"], 1],
  ].map(([question, options, correctIndex]) => ({ ...ids, question: question as string, options: options as string[], correctIndex: correctIndex as number })));

  // Fidelización (Smart Card) activa con recompensas de ejemplo
  await db.insert(s.featureFlags).values({ organizationId: org.id, module: "loyalty", enabled: true });
  await db.insert(s.loyaltyPrograms).values({ organizationId: org.id, cardName: `Tarjeta ${opts.name}`, pointsPerUnit: 0.1, welcomePoints: 50, terms: "1 punto por cada $10 pagados. Los puntos no son canjeables por dinero." });
  await db.insert(s.rewards).values([
    { organizationId: org.id, name: "Bebida de cortesía", description: "Agua fresca o limonada", cost: 80, sort: 0 },
    { organizationId: org.id, name: "Postre gratis", description: "Flan de la casa", cost: 120, sort: 1 },
    { organizationId: org.id, name: "10% en tu cuenta", cost: 300, sort: 2 },
  ]);
  const [cust] = await db.insert(s.customers).values({ organizationId: org.id, name: "Cliente Frecuente", phone: "5550000001", tags: ["frecuente"] }).returning();
  const [acc] = await db.insert(s.loyaltyAccounts).values({ organizationId: org.id, customerId: cust.id, cardToken: token(), points: 150, lifetimePoints: 150, visits: 3 }).returning();
  await db.insert(s.loyaltyTransactions).values([{ organizationId: org.id, accountId: acc.id, type: "welcome", points: 50, note: "Puntos de bienvenida" }, { organizationId: org.id, accountId: acc.id, type: "adjust", points: 100, note: "Carga inicial de ejemplo" }]);

  const today = new Date().toISOString().slice(0, 10);
  await db.insert(s.shifts).values(team.slice(1).map((m, i) => ({ ...ids, membershipId: m.id, date: today, start: i % 2 ? "16:00" : "09:00", end: i % 2 ? "23:00" : "17:00" })));

  return { org, branch, owner, ownerMembership: ownerM, team, tables, products: prods, ingredients: ings, loyaltyCard: acc };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const db = createDb();
  await migrate(db);
  const existing = await db.select().from(s.organizations);
  if (existing.length) {
    console.log("La base ya tiene datos. Borra .data/pglite para reiniciar.");
  } else {
    const demo = await seedOrganization(db, { slug: "demo", name: "Restaurante Demo", ownerEmail: "demo@example.com" });
    // En desarrollo, la cuenta demo también administra la plataforma (/admin)
    await db.update(s.users).set({ isPlatformAdmin: true }).where(eq(s.users.id, demo.owner.id));
    await seedOrganization(db, { slug: "otro", name: "Otro Restaurante", ownerEmail: "otro@example.com", tables: 6 });
    console.log("Listo. Entra con demo@example.com (el enlace de acceso se imprime en la consola del servidor).");
  }
  process.exit(0);
}
