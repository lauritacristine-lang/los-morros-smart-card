import "server-only";
import { and, eq } from "drizzle-orm";
import { branchSettings } from "@fro/db";
import {
  assertCan, bar, bill, branchesSvc, cash, integrationsSvc, printSvc, reportsSvc, dashboardSvc, floor, inbox, inventory, loyalty, menu, onboarding, ordersSvc, reservationsSvc, settings, shiftsSvc, trivia,
  type OrderFilter, type TenantContext,
} from "@fro/core";
import { importMenuFromImage } from "./menu-import";
import type { Route } from "./router";

type C = TenantContext;
const crud = (base: string, svc: { list: (c: C) => unknown; create: (c: C, b: unknown) => unknown; update: (c: C, id: string, b: unknown) => unknown; remove: (c: C, id: string) => unknown }): Route<C>[] => [
  ["GET", base, (c) => svc.list(c)],
  ["POST", base, (c, r) => svc.create(c, r.body)],
  ["PATCH", `${base}/:id`, (c, r) => svc.update(c, r.params.id, r.body)],
  ["DELETE", `${base}/:id`, (c, r) => svc.remove(c, r.params.id)],
];
const b = (r: { body: unknown }) => (r.body ?? {}) as Record<string, unknown>;

export const tenantRoutes: Route<C>[] = [
  // Inicio y encabezado
  ["GET", "dashboard", (c, r) => dashboardSvc.dashboard(c, (Number(r.query.get("days")) || 7) as 7 | 30 | 90)],
  ["GET", "header", (c) => inbox.headerCounts(c)],
  ["GET", "notifications", (c) => inbox.listNotifications(c)],
  ["POST", "notifications/read", (c) => inbox.markAllRead(c)],
  ["GET", "search", (c, r) => inbox.search(c, r.query.get("q") ?? "")],
  ["GET", "onboarding", (c) => onboarding.onboardingSteps(c)],
  ["POST", "onboarding/dismiss", async (c) => {
    assertCan(c, "settings:manage");
    await c.db.update(branchSettings).set({ onboardingDismissed: true }).where(and(eq(branchSettings.branchId, c.branchId), eq(branchSettings.organizationId, c.organizationId)));
    return { ok: true };
  }],

  // Ajustes
  ["GET", "settings", (c) => settings.publicBranchSettings(c)],
  ["PATCH", "settings", (c, r) => settings.updateBranchSettings(c, r.body)],
  ["POST", "settings/pin", (c, r) => settings.setPin(c, r.body)],
  ["GET", "branding", (c) => settings.getBranding(c)],
  ["PUT", "branding", (c, r) => settings.updateBranding(c, r.body)],
  ["GET", "payment-methods", (c) => settings.listPaymentMethods(c)],
  ["PUT", "payment-methods", (c, r) => settings.replacePaymentMethods(c, r.body)],
  ["GET", "members", (c) => settings.listMembers(c)],
  ["POST", "members", (c, r) => settings.inviteMember(c, r.body)],
  ["PATCH", "members/:id", (c, r) => settings.updateMember(c, r.params.id, r.body)],
  ["GET", "branches", (c) => branchesSvc.listBranches(c)],
  ["POST", "branches", (c, r) => branchesSvc.createBranch(c, r.body)],
  ["PATCH", "branches/:id", (c, r) => branchesSvc.updateBranch(c, r.params.id, r.body)],
  ["POST", "orders/:id/print", (c, r) => printSvc.reprint(c, r.params.id, b(r).kind === "receipt" ? "receipt" : "kitchen")],
  ["POST", "printers/:id/test", (c, r) => printSvc.testPrinter(c, r.params.id)],
  ["GET", "print/status", (c) => printSvc.printStatus(c)],
  ["POST", "print/bridge-token", (c) => printSvc.rotateBridgeToken(c)],
  ["POST", "counter/sale", (c, r) => bar.counterSale(c, r.body)],
  ["GET", "tabs", (c) => bar.listTabs(c)],
  ["POST", "tabs", (c, r) => bar.openTab(c, r.body)],
  ["POST", "tabs/:id/pay", (c, r) => bar.payTab(c, r.params.id, r.body)],
  ["POST", "tabs/:id/close", (c, r) => bar.closeTab(c, r.params.id)],
  ["GET", "reports/sales", (c, r) => reportsSvc.salesReport(c, Object.fromEntries(r.query))],
  ["GET", "shared-menu", (c) => branchesSvc.getSharedMenu(c)],
  ["PUT", "shared-menu", (c, r) => branchesSvc.setSharedMenu(c, r.body)],
  ["GET", "integrations", (c) => integrationsSvc.listIntegrations(c)],
  ["PUT", "integrations/:provider", (c, r) => integrationsSvc.saveIntegration(c, r.params.provider, r.body)],
  ["DELETE", "integrations/:provider", (c, r) => integrationsSvc.removeIntegration(c, r.params.provider)],
  ["POST", "integrations/:provider/test", (c, r) => integrationsSvc.testIntegration(c, r.params.provider)],
  ["GET", "modules", (c) => settings.listModules(c)],
  ["PUT", "modules", (c, r) => settings.setModule(c, r.body)],
  ...crud("stations", floor.stationsCrud),
  ...crud("printers", floor.printersCrud),

  // Mesas, zonas, QR, salón
  ...crud("zones", floor.zonesCrud),
  ["GET", "tables", (c) => floor.listTables(c)],
  ["POST", "tables", (c, r) => floor.createTable(c, r.body)],
  ["PATCH", "tables/:id", (c, r) => floor.updateTable(c, r.params.id, r.body)],
  ["DELETE", "tables/:id", (c, r) => floor.deleteTable(c, r.params.id)],
  ["POST", "tables/:id/status", (c, r) => floor.setTableStatus(c, r.params.id, r.body)],
  ["POST", "tables/:id/qr", (c, r) => floor.regenerateQr(c, r.params.id)],
  ["POST", "tables/:id/guests", (c, r) => floor.setGuestCount(c, r.params.id, r.body)],
  ["POST", "tables/qr-downloaded", async (c) => {
    assertCan(c, "tables:manage");
    await c.db.update(branchSettings).set({ qrDownloaded: true }).where(and(eq(branchSettings.branchId, c.branchId), eq(branchSettings.organizationId, c.organizationId)));
    return { ok: true };
  }],
  ["GET", "floor", (c) => floor.floorView(c)],
  ["POST", "calls/:id/attend", (c, r) => floor.attendCall(c, r.params.id)],

  // Menú
  ["GET", "menu", (c) => menu.listMenu(c)],
  ["POST", "menu/import", (c, r) => importMenuFromImage(c, r.body)],
  ["POST", "categories", (c, r) => menu.createCategory(c, r.body)],
  ["PATCH", "categories/:id", (c, r) => menu.categoriesCrud.update(c, r.params.id, r.body)],
  ["DELETE", "categories/:id", (c, r) => menu.categoriesCrud.remove(c, r.params.id)],
  ["POST", "categories/:id/move", (c, r) => menu.moveCategory(c, r.params.id, b(r).dir === "up" ? "up" : "down")],
  ["POST", "products", (c, r) => menu.saveProduct(c, null, r.body)],
  ["GET", "products/:id", (c, r) => menu.getProduct(c, r.params.id)],
  ["PUT", "products/:id", (c, r) => menu.saveProduct(c, r.params.id, r.body)],
  ["DELETE", "products/:id", (c, r) => menu.deleteProduct(c, r.params.id)],
  ["POST", "products/:id/availability", (c, r) => menu.setAvailability(c, r.params.id, !!b(r).isAvailable)],
  ["POST", "products/:id/branch-price", (c, r) => menu.setBranchPrice(c, r.params.id, r.body)],
  ["GET", "products/:id/reviews", (c, r) => menu.listProductReviews(c, r.params.id)],
  ["PATCH", "reviews/:id", (c, r) => menu.setReviewHidden(c, r.params.id, r.body)],

  // Pedidos, cocina
  ["GET", "orders", (c, r) => ordersSvc.listOrders(c, { filter: (r.query.get("filter") ?? "all") as OrderFilter, sinceHours: Number(r.query.get("hours")) || 24 })],
  ["GET", "orders/stats", (c) => ordersSvc.orderStats(c)],
  ["POST", "orders", (c, r) => ordersSvc.createOrder(c, r.body)],
  ["GET", "orders/:id", (c, r) => ordersSvc.getOrder(c, r.params.id)],
  ["POST", "orders/:id/start", (c, r) => ordersSvc.startPreparing(c, r.params.id)],
  ["POST", "orders/:id/transition", (c, r) => ordersSvc.transitionOrder(c, r.params.id, r.body)],
  ["GET", "kitchen", (c, r) => ordersSvc.kitchenBoard(c, r.query.get("station"))],

  // Caja y pagos
  ["GET", "cash", (c) => cash.cashSummary(c)],
  ["POST", "cash/open", (c, r) => cash.openCash(c, r.body)],
  ["POST", "cash/close", (c, r) => cash.closeCash(c, r.body)],
  ["GET", "cash/history", (c, r) => cash.cashHistory(c, { from: r.query.get("from") ?? undefined, to: r.query.get("to") ?? undefined })],
  ["GET", "cash/unpaid", (c) => cash.unpaidOrders(c)],
  ["POST", "orders/:id/payments", (c, r) => cash.recordPayment(c, r.params.id, r.body)],
  ["GET", "payments/claimed", (c) => cash.claimedPayments(c)],
  ["POST", "cash/movements", (c, r) => cash.addCashMovement(c, r.body)],
  ["GET", "payments/pending", (c) => bill.pendingPayments(c)],
  ["POST", "payments/pending/:id/confirm", (c, r) => bill.confirmPayment(c, r.params.id, r.body)],
  ["POST", "payments/pending/:id/reject", (c, r) => bill.rejectPayment(c, r.params.id)],

  // Reservas
  ["GET", "reservations", (c, r) => reservationsSvc.listReservations(c, r.query.get("from") ?? new Date().toISOString().slice(0, 10))],
  ["POST", "reservations", (c, r) => reservationsSvc.createReservation(c, r.body)],
  ["POST", "reservations/:id/status", (c, r) => reservationsSvc.updateReservationStatus(c, r.params.id, r.body)],
  ["GET", "waitlist", (c) => reservationsSvc.listWaitlist(c)],
  ["POST", "waitlist", (c, r) => reservationsSvc.addToWaitlist(c, r.body)],
  ["POST", "waitlist/:id/seat", (c, r) => reservationsSvc.resolveWaitlist(c, r.params.id, "seat", (b(r).tableId as string) ?? null)],
  ["POST", "waitlist/:id/leave", (c, r) => reservationsSvc.resolveWaitlist(c, r.params.id, "leave")],

  // Inventario
  ...crud("suppliers", inventory.suppliersCrud),
  ...crud("ingredients", inventory.ingredientsCrud),
  ["GET", "ingredients-low", (c) => inventory.lowStock(c)],
  ["GET", "recipes/:productId", (c, r) => inventory.getRecipe(c, r.params.productId)],
  ["PUT", "recipes/:productId", (c, r) => inventory.setRecipe(c, r.params.productId, r.body)],
  ["GET", "purchase-orders", (c) => inventory.listPurchaseOrders(c)],
  ["POST", "purchase-orders", (c, r) => inventory.createPurchaseOrder(c, r.body)],
  ["POST", "purchase-orders/:id/receive", (c, r) => inventory.receivePurchaseOrder(c, r.params.id)],
  ["POST", "purchase-orders/:id/cancel", (c, r) => inventory.cancelPurchaseOrder(c, r.params.id)],

  // Turnos
  ["GET", "shifts", (c) => shiftsSvc.listShifts(c)],
  ["POST", "shifts", (c, r) => shiftsSvc.createShift(c, r.body)],
  ["PATCH", "shifts/:id", (c, r) => shiftsSvc.updateShift(c, r.params.id, r.body)],
  ["DELETE", "shifts/:id", (c, r) => shiftsSvc.deleteShift(c, r.params.id)],

  // Fidelización (Smart Card)
  ["GET", "loyalty/stats", (c) => loyalty.loyaltyStats(c)],
  ["GET", "loyalty/program", (c) => loyalty.getProgram(c)],
  ["PATCH", "loyalty/program", (c, r) => loyalty.updateProgram(c, r.body)],
  ["GET", "loyalty/rewards", (c) => loyalty.listRewards(c)],
  ["POST", "loyalty/rewards", (c, r) => loyalty.createReward(c, r.body)],
  ["PATCH", "loyalty/rewards/:id", (c, r) => loyalty.updateReward(c, r.params.id, r.body)],
  ["DELETE", "loyalty/rewards/:id", (c, r) => loyalty.deleteReward(c, r.params.id)],
  ["GET", "loyalty/accounts", (c, r) => loyalty.findAccounts(c, r.query.get("q") ?? "")],
  ["POST", "loyalty/accounts", (c, r) => loyalty.enrollCustomer(c, r.body)],
  ["GET", "loyalty/accounts/:id", (c, r) => loyalty.accountDetail(c, r.params.id)],
  ["POST", "loyalty/accounts/:id/adjust", (c, r) => loyalty.adjustPoints(c, r.params.id, r.body)],
  ["POST", "loyalty/accounts/:id/redeem", (c, r) => loyalty.redeemReward(c, r.params.id, String(b(r).rewardId ?? ""))],
  ["PATCH", "customers/:id", (c, r) => loyalty.updateCustomer(c, r.params.id, r.body)],
  ["POST", "orders/:id/loyalty", (c, r) => loyalty.linkOrder(c, r.params.id, r.body)],

  // Trivia
  ["GET", "trivia/questions", (c) => trivia.listQuestions(c)],
  ["POST", "trivia/questions", (c, r) => trivia.createQuestion(c, r.body)],
  ["PATCH", "trivia/questions/:id", (c, r) => trivia.setQuestionActive(c, r.params.id, !!b(r).active)],
  ["DELETE", "trivia/questions/:id", (c, r) => trivia.deleteQuestion(c, r.params.id)],
  ["GET", "trivia/game", async (c) => ({ current: await trivia.currentGame(c), last: await trivia.lastFinishedGame(c) })],
  ["POST", "trivia/game", (c, r) => trivia.openGame(c, r.body)],
  ["POST", "trivia/game/finish", (c) => trivia.finishGame(c)],
  ["GET", "trivia/game/:id/ranking", (c, r) => trivia.ranking(c, r.params.id)],
];
