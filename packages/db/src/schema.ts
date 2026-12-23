import { sql } from "drizzle-orm";
import {
  boolean, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, time, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const created = (name = "created_at") => ts(name).notNull().defaultNow();
const updated = () => ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date());
const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });
const org = () => uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" });
const branch = () => uuid("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" });

/* ───────────── Auth.js ───────────── */
export const users = pgTable("users", {
  id: id(),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: ts("email_verified"),
  image: text("image"),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  createdAt: created(),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expires: ts("expires").notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  { identifier: text("identifier").notNull(), token: text("token").notNull(), expires: ts("expires").notNull() },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

/* ───────────── Tenancy ───────────── */
export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  /** active | suspended (solo la plataforma la cambia) */
  status: text("status").$type<"active" | "suspended">().notNull().default("active"),
  contactEmail: text("contact_email"),
  /** Una sola carta para todas las sucursales: se edita en la sucursal catálogo y cada sucursal pone su precio y disponibilidad. */
  sharedMenu: boolean("shared_menu").notNull().default(false),
  catalogBranchId: uuid("catalog_branch_id"),
  createdAt: created(),
  updatedAt: updated(),
});

export const brands = pgTable("brands", {
  id: id(),
  organizationId: org(),
  name: text("name").notNull(),
  createdAt: created(),
});

export const branches = pgTable(
  "branches",
  {
    id: id(),
    organizationId: org(),
    brandId: uuid("brand_id").references(() => brands.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    address: text("address"),
    phone: text("phone"),
    active: boolean("active").notNull().default(true),
    createdAt: created(),
  },
  (t) => [uniqueIndex("branches_org_slug").on(t.organizationId, t.slug)],
);

export const ROLES = ["owner", "admin", "waiter", "kitchen"] as const;
export type Role = (typeof ROLES)[number];

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    organizationId: org(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    invitedEmail: text("invited_email"),
    displayName: text("display_name").notNull(),
    role: text("role").$type<Role>().notNull().default("waiter"),
    /** null = todas las sucursales */
    branchIds: uuid("branch_ids").array(),
    active: boolean("active").notNull().default(true),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex("memberships_user_org").on(t.userId, t.organizationId),
    uniqueIndex("memberships_email_org").on(t.invitedEmail, t.organizationId),
  ],
);

export const MODULES = [
  "dashboard", "orders", "waiter_orders", "delivery", "cash", "floor", "kitchen_display", "tables_qr", "digital_menu",
  "trivia", "reservations", "inventory", "shifts", "reviews",
  // Extensiones (PROPOSED)
  "crm", "loyalty", "ai_agents", "whatsapp", "marketing", "analytics", "integrations",
] as const;
export type ModuleKey = (typeof MODULES)[number];

export const featureFlags = pgTable(
  "feature_flags",
  {
    id: id(),
    organizationId: org(),
    module: text("module").$type<ModuleKey>().notNull(),
    enabled: boolean("enabled").notNull().default(true),
  },
  (t) => [uniqueIndex("feature_flags_org_module").on(t.organizationId, t.module)],
);

export const brandingSettings = pgTable("branding_settings", {
  id: id(),
  organizationId: org().unique(),
  displayName: text("display_name").notNull(),
  primaryColor: text("primary_color").notNull().default("#0F766E"),
  secondaryColor: text("secondary_color"),
  fontFamily: text("font_family").notNull().default("Plus Jakarta Sans"),
  // Tipografía propia para títulos y nombres de platos en la carta (archivo subido desde Ajustes → Marca)
  displayFontUrl: text("display_font_url"),
  // Varios estilos de la tipografía de la marca (Medium, Bold, Black…), cada uno con su grosor
  displayFonts: jsonb("display_fonts").$type<{ url: string; weight: number; italic: boolean }[]>().notNull().default([]),
  // Letra secundaria de la marca (la cursiva de frases y descripciones, por ejemplo Cormorant)
  serifFonts: jsonb("serif_fonts").$type<{ url: string; weight: number; italic: boolean }[]>().notNull().default([]),
  // Perfil de Instagram del restaurante (se enlaza desde la carta)
  instagramUrl: text("instagram_url"),
  logoUrl: text("logo_url"),
  faviconUrl: text("favicon_url"),
  coverUrl: text("cover_url"),
  welcomeMessage: text("welcome_message"),
  menuTheme: text("menu_theme").notNull().default("crema"),
  customDomain: text("custom_domain"),
  terminology: jsonb("terminology").$type<Record<string, string>>().notNull().default({}),
  updatedAt: updated(),
});

export const branchSettings = pgTable("branch_settings", {
  id: id(),
  organizationId: org(),
  branchId: branch().unique(),
  country: text("country").notNull().default("MX"),
  currency: text("currency").notNull().default("MXN"),
  timezone: text("timezone").notNull().default("America/Mexico_City"),
  locale: text("locale").notNull().default("es-MX"),
  isOpen: boolean("is_open").notNull().default(true),
  autoAcceptOrders: boolean("auto_accept_orders").notNull().default(true),
  kdsSoundRepeats: integer("kds_sound_repeats").notNull().default(2),
  kdsUrgentMinutes: integer("kds_urgent_minutes").notNull().default(18),
  autoCloseMinutes: integer("auto_close_minutes"),
  serviceEnabled: boolean("service_enabled").notNull().default(false),
  servicePct: numeric("service_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(10),
  counterEnabled: boolean("counter_enabled").notNull().default(false),
  tabsEnabled: boolean("tabs_enabled").notNull().default(false),
  /** Si está activo, desde el QR solo se pide cuando el equipo abrió la mesa (evita pedidos con una foto del QR). */
  qrRequiresOpenTable: boolean("qr_requires_open_table").notNull().default(true),
  /** Hash (sha256) del token del puente de impresión de esta sucursal; el token solo se muestra al crearlo */
  printBridgeTokenHash: text("print_bridge_token_hash"),
  printBridgeSeenAt: timestamp("print_bridge_seen_at", { withTimezone: true }),
  googleReviewUrl: text("google_review_url"),
  pinHash: text("pin_hash"),
  deliveryEnabled: boolean("delivery_enabled").notNull().default(false),
  deliveryFee: money("delivery_fee").notNull().default(0),
  deliveryHours: text("delivery_hours"),
  deliveryZones: text("delivery_zones"),
  supportWhatsapp: text("support_whatsapp"),
  onboardingDismissed: boolean("onboarding_dismissed").notNull().default(false),
  qrDownloaded: boolean("qr_downloaded").notNull().default(false),
  updatedAt: updated(),
});

export const PAYMENT_KINDS = ["cash_table", "cash_register", "transfer", "wallet", "link"] as const;
export const paymentMethods = pgTable("payment_methods", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  kind: text("kind").$type<(typeof PAYMENT_KINDS)[number]>().notNull(),
  label: text("label").notNull(),
  details: text("details"),
  url: text("url"),
  imageUrl: text("image_url"),
  enabled: boolean("enabled").notNull().default(true),
  sort: integer("sort").notNull().default(0),
});

/* ───────────── Salón ───────────── */
export const zones = pgTable("zones", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  name: text("name").notNull(),
  wifiName: text("wifi_name"),
  wifiPassword: text("wifi_password"),
  sort: integer("sort").notNull().default(0),
});

export const TABLE_STATUSES = ["free", "occupied", "ordered", "food_ready", "awaiting_payment", "bill_requested"] as const;
export type TableStatus = (typeof TABLE_STATUSES)[number];
export const TABLE_SHAPES = ["square", "round", "rect"] as const;

export const diningTables = pgTable(
  "dining_tables",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    zoneId: uuid("zone_id").references(() => zones.id, { onDelete: "set null" }),
    number: integer("number").notNull(),
    seats: integer("seats").notNull().default(4),
    shape: text("shape").$type<(typeof TABLE_SHAPES)[number]>().notNull().default("square"),
    status: text("status").$type<TableStatus>().notNull().default("free"),
    waiterCallAt: ts("waiter_call_at"),
    lastActivityAt: ts("last_activity_at"),
    /** Desde cuándo está ocupada (se borra al liberarla) */
    occupiedAt: ts("occupied_at"),
    /** Comensales corregidos a mano por el mesero; si es null se cuentan los celulares que abrieron el QR */
    guestCount: integer("guest_count"),
    posX: integer("pos_x"),
    posY: integer("pos_y"),
  },
  (t) => [uniqueIndex("tables_branch_number").on(t.branchId, t.number)],
);

export const waiterCalls = pgTable("waiter_calls", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  tableId: uuid("table_id").notNull().references(() => diningTables.id, { onDelete: "cascade" }),
  reason: text("reason").notNull().default("call"),
  createdAt: created(),
  attendedAt: ts("attended_at"),
  attendedBy: uuid("attended_by"),
});

/** Celulares que abrieron la carta de la mesa en la visita actual: así se cuentan los comensales */
export const tableGuests = pgTable(
  "table_guests",
  {
    id: id(),
    tableId: uuid("table_id").notNull().references(() => diningTables.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    // Cliente que se identificó con nombre y celular al entrar a la mesa
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [uniqueIndex("table_guests_device").on(t.tableId, t.deviceId)],
);

export const qrCodes = pgTable("qr_codes", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "cascade" }).unique(),
  token: text("token").notNull().unique(),
  active: boolean("active").notNull().default(true),
  scans: integer("scans").notNull().default(0),
  createdAt: created(),
});

export const stations = pgTable("stations", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  name: text("name").notNull(),
});

export const printers = pgTable("printers", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  name: text("name").notNull(),
  paper: text("paper").notNull().default("80mm"),
  stationId: uuid("station_id").references(() => stations.id, { onDelete: "set null" }),
  /** IP:puerto de la impresora térmica en la red del local (ej. 192.168.1.50:9100) */
  address: text("address"),
  /** kitchen = comandas, receipt = tickets de cobro, both = las dos */
  role: text("role").$type<"kitchen" | "receipt" | "both">().notNull().default("kitchen"),
  active: boolean("active").notNull().default(true),
});

/** Cola de impresión: el puente del local (tools/print-bridge) la recoge y la manda a la impresora. */
export const printJobs = pgTable(
  "print_jobs",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    printerId: uuid("printer_id").references(() => printers.id, { onDelete: "set null" }),
    orderId: uuid("order_id"),
    kind: text("kind").$type<"kitchen" | "receipt" | "test">().notNull(),
    /** Documento ya armado: renglones con formato; el puente solo lo traduce a ESC/POS */
    doc: jsonb("doc").$type<{ paper: string; lines: { text: string; bold?: boolean; big?: boolean; align?: "left" | "center" | "right" }[] }>().notNull(),
    status: text("status").$type<"pending" | "printing" | "done" | "failed">().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    createdAt: created(),
    printedAt: ts("printed_at"),
  },
  (t) => [index("print_jobs_branch_status").on(t.branchId, t.status)],
);

/* ───────────── Menú ───────────── */
export const menuCategories = pgTable("menu_categories", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  name: text("name").notNull(),
  description: text("description"),
  sort: integer("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
  availableFrom: time("available_from"),
  availableTo: time("available_to"),
});

export const ALLERGENS = ["gluten", "lacteos", "huevo", "frutos_secos", "mani", "mariscos", "pescado", "soya", "ajonjoli"] as const;
export const PRODUCT_TAGS = ["vegano", "vegetariano", "nuevo", "mas_pedido", "sin_gluten", "recomendado"] as const;

export const products = pgTable(
  "products",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    categoryId: uuid("category_id").references(() => menuCategories.id, { onDelete: "set null" }),
    stationId: uuid("station_id").references(() => stations.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description"),
    price: money("price").notNull(),
    compareAtPrice: money("compare_at_price"),
    spicyLevel: integer("spicy_level").notNull().default(0),
    isAvailable: boolean("is_available").notNull().default(true),
    photoUrl: text("photo_url"),
    /** Video corto del plato (subido al servidor, /files/...). */
    videoUrl: text("video_url"),
    /** Ingredientes que ve el comensal en la carta (la receta de Inventario es interna). */
    ingredients: text("ingredients").array().notNull().default(sql`'{}'::text[]`),
    allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    sort: integer("sort").notNull().default(0),
    createdAt: created(),
  },
  (t) => [index("products_branch_cat").on(t.branchId, t.categoryId)],
);

/** Precio y disponibilidad de un plato de la carta compartida en UNA sucursal. Sin fila = precio base y disponible. */
export const productBranchOverrides = pgTable(
  "product_branch_overrides",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    price: money("price"),
    isAvailable: boolean("is_available").notNull().default(true),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex("product_override_branch_product").on(t.branchId, t.productId)],
);

export const productVariants = pgTable("product_variants", {
  id: id(),
  organizationId: org(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  priceDelta: money("price_delta").notNull().default(0),
  sort: integer("sort").notNull().default(0),
});

export const productModifiers = pgTable("product_modifiers", {
  id: id(),
  organizationId: org(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  priceDelta: money("price_delta").notNull().default(0),
  sort: integer("sort").notNull().default(0),
});

/* ───────────── Pedidos ───────────── */
export const ORDER_STATUSES = ["new", "in_kitchen", "ready", "served", "on_the_way", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_CHANNELS = ["qr", "waiter", "delivery", "takeaway", "counter"] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];
export const PAY_STATUSES = ["unpaid", "claimed", "paid"] as const;

export const orders = pgTable(
  "orders",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    number: integer("number").notNull(),
    channel: text("channel").$type<OrderChannel>().notNull(),
    tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "set null" }),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    address: text("address"),
    notes: text("notes"),
    status: text("status").$type<OrderStatus>().notNull().default("new"),
    payStatus: text("pay_status").$type<(typeof PAY_STATUSES)[number]>().notNull().default("unpaid"),
    claimedMethod: text("claimed_method"),
    subtotal: money("subtotal").notNull().default(0),
    service: money("service").notNull().default(0),
    deliveryFee: money("delivery_fee").notNull().default(0),
    discount: money("discount").notNull().default(0),
    total: money("total").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    acceptedAt: ts("accepted_at"),
    /** La cocina empezó a prepararlo (etapa "Preparando" que ve el comensal). */
    startedAt: ts("started_at"),
    readyAt: ts("ready_at"),
    closedAt: ts("closed_at"),
    idempotencyKey: text("idempotency_key"),
    /** Cliente de fidelización vinculado (suma puntos al pagarse) */
    customerId: uuid("customer_id"),
    /** Cuenta de barra a la que pertenece (se cobra todo junto) */
    tabId: uuid("tab_id"),
  },
  (t) => [
    uniqueIndex("orders_branch_number").on(t.branchId, t.number),
    uniqueIndex("orders_idempotency").on(t.branchId, t.idempotencyKey),
    index("orders_branch_status").on(t.branchId, t.status),
    index("orders_branch_created").on(t.branchId, t.createdAt),
  ],
);

/** Cuenta de barra: se abre con el nombre del cliente, se van sumando pedidos y se cobra todo junto. */
export const barTabs = pgTable(
  "bar_tabs",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    name: text("name").notNull(),
    status: text("status").$type<"open" | "closed">().notNull().default("open"),
    openedBy: uuid("opened_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    closedAt: ts("closed_at"),
  },
  (t) => [index("bar_tabs_branch_status").on(t.branchId, t.status)],
);

export const orderItems = pgTable("order_items", {
  id: id(),
  organizationId: org(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
  stationId: uuid("station_id"),
  name: text("name").notNull(),
  variantName: text("variant_name"),
  modifiers: text("modifiers").array().notNull().default(sql`'{}'::text[]`),
  unitPrice: money("unit_price").notNull(),
  qty: integer("qty").notNull(),
  lineTotal: money("line_total").notNull(),
  notes: text("notes"),
  /** Quién de la mesa lo pidió (nombre que escribió al escanear el QR). */
  dinerName: text("diner_name"),
});

/** Pedido compartido de la mesa: todos los que escanean el QR ven y ajustan el mismo carrito hasta enviarlo a cocina.
 *  Se vacía al enviarlo y cuando la mesa vuelve a quedar libre. */
export const tableCartItems = pgTable(
  "table_cart_items",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    tableId: uuid("table_id").notNull().references(() => diningTables.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id"),
    modifierIds: uuid("modifier_ids").array().notNull().default(sql`'{}'::uuid[]`),
    qty: integer("qty").notNull(),
    notes: text("notes"),
    dinerName: text("diner_name"),
    createdAt: created(),
  },
  (t) => [index("table_cart_table").on(t.tableId, t.createdAt)],
);

export const orderStatusHistory = pgTable("order_status_history", {
  id: id(),
  organizationId: org(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  userId: uuid("user_id"),
  at: created("at"),
});

/* ───────────── Caja ───────────── */
export const cashSessions = pgTable(
  "cash_sessions",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    openedBy: uuid("opened_by"),
    openingCash: money("opening_cash").notNull(),
    openedAt: created("opened_at"),
    closedAt: ts("closed_at"),
    closedBy: uuid("closed_by"),
    expectedCash: money("expected_cash"),
    countedCash: money("counted_cash"),
    notes: text("notes"),
  },
  (t) => [uniqueIndex("cash_one_open").on(t.branchId).where(sql`closed_at is null`)],
);

export const PAYMENT_METHOD_KEYS = ["cash", "card", "transfer", "wallet", "link"] as const;
export const payments = pgTable("payments", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  cashSessionId: uuid("cash_session_id").references(() => cashSessions.id, { onDelete: "set null" }),
  method: text("method").$type<(typeof PAYMENT_METHOD_KEYS)[number]>().notNull(),
  /** Lo que se abona al consumo (sin propina). Un pedido puede tener varios pagos parciales. */
  amount: money("amount").notNull(),
  /** Propina: va aparte, no cuenta como venta */
  tip: money("tip").notNull().default(0),
  payerName: text("payer_name"),
  requestId: uuid("request_id").references(() => paymentRequests.id, { onDelete: "set null" }),
  createdBy: uuid("created_by"),
  createdAt: created(),
});

/** Cómo quiere pagar el comensal desde el QR: todo, partes iguales, lo que pidió u otro monto */
export const PAY_MODES = ["all", "equal", "mine", "custom"] as const;
export const PAY_REQUEST_STATUSES = ["pending", "confirmed", "rejected"] as const;
/** Pago que el comensal pidió desde su celular y que el mesero o la caja confirma */
export const paymentRequests = pgTable("payment_requests", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  tableId: uuid("table_id").notNull().references(() => diningTables.id, { onDelete: "cascade" }),
  deviceId: text("device_id").notNull(),
  payerName: text("payer_name"),
  mode: text("mode").$type<(typeof PAY_MODES)[number]>().notNull(),
  amount: money("amount").notNull(),
  tip: money("tip").notNull().default(0),
  /** Tipo de método elegido por el comensal (cash_table, cash_register, transfer…) */
  kind: text("kind").notNull(),
  status: text("status").$type<(typeof PAY_REQUEST_STATUSES)[number]>().notNull().default("pending"),
  method: text("method").$type<(typeof PAYMENT_METHOD_KEYS)[number]>(),
  resolvedBy: uuid("resolved_by"),
  resolvedAt: ts("resolved_at"),
  createdAt: created(),
});

/** Entradas y salidas de efectivo de la caja que no son ventas (cambio, compras, retiros) */
export const cashMovements = pgTable("cash_movements", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  cashSessionId: uuid("cash_session_id").notNull().references(() => cashSessions.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"in" | "out">().notNull(),
  amount: money("amount").notNull(),
  reason: text("reason").notNull(),
  createdBy: uuid("created_by"),
  createdAt: created(),
});

/* ───────────── Reservas ───────────── */
export const RESERVATION_STATUSES = ["booked", "seated", "cancelled", "no_show"] as const;
export const reservations = pgTable(
  "reservations",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    name: text("name").notNull(),
    phone: text("phone"),
    partySize: integer("party_size").notNull(),
    date: date("date").notNull(),
    time: time("time").notNull(),
    notes: text("notes"),
    status: text("status").$type<(typeof RESERVATION_STATUSES)[number]>().notNull().default("booked"),
    tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [index("reservations_branch_date").on(t.branchId, t.date)],
);

export const waitlistEntries = pgTable("waitlist_entries", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  name: text("name").notNull(),
  phone: text("phone"),
  partySize: integer("party_size").notNull(),
  status: text("status").$type<"waiting" | "seated" | "left">().notNull().default("waiting"),
  tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "set null" }),
  createdAt: created(),
  seatedAt: ts("seated_at"),
});

/* ───────────── Inventario ───────────── */
export const suppliers = pgTable("suppliers", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
});

export const ingredients = pgTable("ingredients", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  name: text("name").notNull(),
  unit: text("unit").notNull().default("kg"),
  stock: numeric("stock", { precision: 12, scale: 3, mode: "number" }).notNull().default(0),
  parLevel: numeric("par_level", { precision: 12, scale: 3, mode: "number" }).notNull().default(0),
  unitCost: money("unit_cost").notNull().default(0),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
});

export const recipeItems = pgTable(
  "recipe_items",
  {
    id: id(),
    organizationId: org(),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    ingredientId: uuid("ingredient_id").notNull().references(() => ingredients.id, { onDelete: "cascade" }),
    qty: numeric("qty", { precision: 12, scale: 3, mode: "number" }).notNull(),
  },
  (t) => [uniqueIndex("recipe_product_ingredient").on(t.productId, t.ingredientId)],
);

export const purchaseOrders = pgTable("purchase_orders", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  status: text("status").$type<"pending" | "received" | "cancelled">().notNull().default("pending"),
  createdAt: created(),
  receivedAt: ts("received_at"),
});

export const purchaseOrderItems = pgTable("purchase_order_items", {
  id: id(),
  organizationId: org(),
  purchaseOrderId: uuid("purchase_order_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  ingredientId: uuid("ingredient_id").notNull().references(() => ingredients.id, { onDelete: "cascade" }),
  qty: numeric("qty", { precision: 12, scale: 3, mode: "number" }).notNull(),
  unitCost: money("unit_cost").notNull().default(0),
});

/* ───────────── Turnos ───────────── */
export const shifts = pgTable("shifts", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  membershipId: uuid("membership_id").notNull().references(() => memberships.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  start: time("start").notNull(),
  end: time("end").notNull(),
  absent: boolean("absent").notNull().default(false),
});

/* ───────────── Trivia ───────────── */
export const triviaQuestions = pgTable("trivia_questions", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  question: text("question").notNull(),
  options: text("options").array().notNull(),
  correctIndex: integer("correct_index").notNull(),
  active: boolean("active").notNull().default(true),
});

export const triviaGames = pgTable(
  "trivia_games",
  {
    id: id(),
    organizationId: org(),
    branchId: branch(),
    status: text("status").$type<"open" | "finished">().notNull().default("open"),
    prizePoints: integer("prize_points").notNull().default(100),
    questionIds: uuid("question_ids").array().notNull(),
    createdAt: created(),
    finishedAt: ts("finished_at"),
  },
  (t) => [uniqueIndex("trivia_one_open").on(t.branchId).where(sql`status = 'open'`)],
);

export const triviaEntries = pgTable(
  "trivia_entries",
  {
    id: id(),
    organizationId: org(),
    gameId: uuid("game_id").notNull().references(() => triviaGames.id, { onDelete: "cascade" }),
    tableId: uuid("table_id").notNull().references(() => diningTables.id, { onDelete: "cascade" }),
    score: integer("score").notNull().default(0),
    answeredAt: created("answered_at"),
  },
  (t) => [uniqueIndex("trivia_entry_game_table").on(t.gameId, t.tableId)],
);

/* ───────────── Reseñas, avisos, auditoría, eventos ───────────── */
export const reviews = pgTable("reviews", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
  tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "set null" }),
  /** Con plato: reseña pública del plato. Sin plato: calificación del servicio (solo la ve el restaurante). */
  productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
  authorName: text("author_name"),
  /** El restaurante puede ocultar una reseña de plato de la carta. */
  hidden: boolean("hidden").notNull().default(false),
  rating: integer("rating").notNull(),
  comment: text("comment"),
  createdAt: created(),
}, (t) => [index("reviews_product").on(t.productId, t.createdAt)]);

export const notifications = pgTable("notifications", {
  id: id(),
  organizationId: org(),
  branchId: branch(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  href: text("href"),
  readAt: ts("read_at"),
  createdAt: created(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    organizationId: org(),
    branchId: uuid("branch_id"),
    userId: uuid("user_id"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    data: jsonb("data"),
    at: created("at"),
  },
  (t) => [index("audit_org_at").on(t.organizationId, t.at)],
);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: id(),
    organizationId: org(),
    branchId: uuid("branch_id"),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status").$type<"pending" | "processing" | "done" | "failed">().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    availableAt: created("available_at"),
    createdAt: created(),
    processedAt: ts("processed_at"),
  },
  (t) => [index("outbox_pending").on(t.status, t.availableAt)],
);

export const integrations = pgTable(
  "integrations",
  {
    id: id(),
    organizationId: org(),
    provider: text("provider").$type<"whatsapp" | "ghl" | "anthropic" | "openai">().notNull(),
    configEncrypted: text("config_encrypted"),
    status: text("status").$type<"sandbox" | "connected" | "error">().notNull().default("sandbox"),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex("integrations_org_provider").on(t.organizationId, t.provider)],
);

/* ───────────── Clientes y fidelización (Smart Card) ───────────── */
export const customers = pgTable(
  "customers",
  {
    id: id(),
    organizationId: org(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    birthday: date("birthday"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    notes: text("notes"),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
    ghlContactId: text("ghl_contact_id"),
    createdAt: created(),
  },
  (t) => [uniqueIndex("customers_org_phone").on(t.organizationId, t.phone)],
);

export const loyaltyPrograms = pgTable("loyalty_programs", {
  id: id(),
  organizationId: org().unique(),
  enabled: boolean("enabled").notNull().default(true),
  cardName: text("card_name").notNull().default("Tarjeta de puntos"),
  cardColor: text("card_color"),
  /** puntos por cada unidad de moneda pagada (ej. 0.1 = 1 punto por cada $10) */
  pointsPerUnit: numeric("points_per_unit", { precision: 8, scale: 4, mode: "number" }).notNull().default(0.1),
  welcomePoints: integer("welcome_points").notNull().default(0),
  terms: text("terms"),
  updatedAt: updated(),
});

export const loyaltyAccounts = pgTable(
  "loyalty_accounts",
  {
    id: id(),
    organizationId: org(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }).unique(),
    cardToken: text("card_token").notNull().unique(),
    points: integer("points").notNull().default(0),
    lifetimePoints: integer("lifetime_points").notNull().default(0),
    visits: integer("visits").notNull().default(0),
    lastVisitAt: ts("last_visit_at"),
    createdAt: created(),
  },
);

export const rewards = pgTable("rewards", {
  id: id(),
  organizationId: org(),
  name: text("name").notNull(),
  description: text("description"),
  cost: integer("cost").notNull(),
  active: boolean("active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
});

export const LOYALTY_TX = ["welcome", "earn", "redeem", "adjust", "trivia"] as const;
export const loyaltyTransactions = pgTable(
  "loyalty_transactions",
  {
    id: id(),
    organizationId: org(),
    accountId: uuid("account_id").notNull().references(() => loyaltyAccounts.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id"),
    type: text("type").$type<(typeof LOYALTY_TX)[number]>().notNull(),
    points: integer("points").notNull(),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    rewardId: uuid("reward_id").references(() => rewards.id, { onDelete: "set null" }),
    note: text("note"),
    userId: uuid("user_id"),
    createdAt: created(),
  },
  (t) => [
    index("loyalty_tx_account").on(t.accountId, t.createdAt),
    // Un pedido solo suma puntos una vez
    uniqueIndex("loyalty_tx_order_earn").on(t.orderId, t.type).where(sql`order_id is not null`),
  ],
);
