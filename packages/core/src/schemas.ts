import { z } from "zod";
import { AppError } from "./errors";
import { ALLERGENS, PAY_MODES, PAYMENT_KINDS, PAYMENT_METHOD_KEYS, PRODUCT_TAGS, ROLES, TABLE_SHAPES, TABLE_STATUSES, MODULES } from "@fro/db";

const uuid = z.uuid();
const optText = (max = 500) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const name = z.string().trim().min(1, "Requerido").max(120);
const moneyIn = z.coerce.number().min(0).max(10_000_000);
const time = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Hora inválida");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
const phone = z.string().trim().max(30).optional().nullable().transform((v) => (v ? v : null));

export const zoneIn = z.object({ name, wifiName: optText(60), wifiPassword: optText(60) });
export const tableIn = z.object({
  number: z.coerce.number().int().min(1).max(9999),
  seats: z.coerce.number().int().min(1).max(16),
  zoneId: uuid.nullable().optional(),
  shape: z.enum(TABLE_SHAPES).default("square"),
  posX: z.coerce.number().int().min(0).max(4000).nullable().optional(),
  posY: z.coerce.number().int().min(0).max(4000).nullable().optional(),
});
export const tableStatusIn = z.object({ status: z.enum(TABLE_STATUSES) });
export const stationIn = z.object({ name });
export const printerIn = z.object({
  name,
  paper: z.enum(["80mm", "58mm"]),
  stationId: uuid.nullable().optional(),
  address: z.string().trim().max(80).regex(/^[a-zA-Z0-9.\-]+(:\d{2,5})?$/, "Escribe la IP de la impresora, ej. 192.168.1.50:9100").optional().nullable().or(z.literal("").transform(() => null)),
  role: z.enum(["kitchen", "receipt", "both"]).default("kitchen"),
  active: z.boolean().default(true),
});

export const categoryIn = z.object({
  name,
  description: optText(300),
  active: z.boolean().default(true),
  availableFrom: time.nullable().optional(),
  availableTo: time.nullable().optional(),
});

const optionIn = z.object({ name, priceDelta: z.coerce.number().min(-1_000_000).max(1_000_000).default(0) });
export const productIn = z.object({
  name,
  description: optText(600),
  price: moneyIn,
  compareAtPrice: moneyIn.nullable().optional(),
  categoryId: uuid.nullable().optional(),
  stationId: uuid.nullable().optional(),
  spicyLevel: z.coerce.number().int().min(0).max(3).default(0),
  isAvailable: z.boolean().default(true),
  photoUrl: z.string().max(500).nullable().optional(),
  // Solo videos subidos aquí (/files/...): nada de enlaces externos que se puedan caer o cambiar.
  videoUrl: z.string().regex(/^\/files\/[a-f0-9-]{8}-[a-f0-9]{24}\.(mp4|webm|mov)$/, "Video inválido").nullable().optional(),
  ingredients: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  tags: z.array(z.enum(PRODUCT_TAGS)).default([]),
  variants: z.array(optionIn).max(20).default([]),
  modifiers: z.array(optionIn).max(30).default([]),
});

export const orderLineIn = z.object({
  productId: uuid,
  qty: z.coerce.number().int().min(1).max(99),
  variantId: uuid.nullable().optional(),
  modifierIds: z.array(uuid).max(30).default([]),
  notes: optText(200),
  dinerName: optText(40),
});
/** Pedido compartido de la mesa: agregar y ajustar platos antes de enviarlos a cocina. */
export const cartAddIn = z.object({
  productId: uuid,
  qty: z.coerce.number().int().min(1).max(20).default(1),
  variantId: uuid.nullable().optional(),
  modifierIds: z.array(uuid).max(30).default([]),
  notes: optText(200),
  dinerName: optText(40),
});
export const cartUpdateIn = z.object({ qty: z.coerce.number().int().min(0).max(20).optional(), notes: optText(200) });
export const cartSendIn = z.object({ idempotencyKey: z.string().min(8).max(80), deviceId: z.string().trim().min(8).max(64).optional() });
export const orderIn = z
  .object({
    channel: z.enum(["qr", "waiter", "delivery", "takeaway", "counter"]),
    tableId: uuid.nullable().optional(),
    customerName: optText(120),
    customerPhone: phone,
    address: optText(300),
    notes: optText(300),
    items: z.array(orderLineIn).min(1, "El pedido no tiene platos").max(100),
    idempotencyKey: z.string().max(80).optional(),
    tabId: uuid.nullable().optional(),
  })
  .superRefine((o, c) => {
    if ((o.channel === "qr" || (o.channel === "waiter" && !o.tabId)) && !o.tableId) c.addIssue({ code: "custom", message: "Elige una mesa", path: ["tableId"] });
    if (o.channel === "delivery" && !o.address) c.addIssue({ code: "custom", message: "Falta la dirección", path: ["address"] });
    if ((o.channel === "delivery" || o.channel === "takeaway") && !o.customerName) c.addIssue({ code: "custom", message: "Falta el nombre", path: ["customerName"] });
  });
export const transitionIn = z.object({
  to: z.enum(["in_kitchen", "ready", "served", "on_the_way", "delivered", "cancelled"]),
  pin: z.string().max(12).optional(),
});

export const openCashIn = z.object({ openingCash: moneyIn });
export const closeCashIn = z.object({ countedCash: moneyIn, notes: optText(300) });
export const paymentIn = z.object({
  method: z.enum(PAYMENT_METHOD_KEYS),
  discount: moneyIn.default(0),
  tip: moneyIn.default(0),
  pin: z.string().max(12).optional(),
});

export const reservationIn = z.object({ name, phone, partySize: z.coerce.number().int().min(1).max(100), date: day, time, notes: optText(300) });
export const reservationStatusIn = z.object({ status: z.enum(["booked", "seated", "cancelled", "no_show"]), tableId: uuid.nullable().optional() });
export const waitlistIn = z.object({ name, phone, partySize: z.coerce.number().int().min(1).max(100) });

export const supplierIn = z.object({ name, email: z.email().optional().nullable().or(z.literal("").transform(() => null)), phone });
export const ingredientIn = z.object({
  name,
  unit: z.string().trim().min(1).max(12),
  stock: z.coerce.number().min(0),
  parLevel: z.coerce.number().min(0),
  unitCost: moneyIn,
  supplierId: uuid.nullable().optional(),
});
export const recipeIn = z.object({ items: z.array(z.object({ ingredientId: uuid, qty: z.coerce.number().positive() })).max(50) });
export const purchaseOrderIn = z.object({
  supplierId: uuid.nullable().optional(),
  items: z.array(z.object({ ingredientId: uuid, qty: z.coerce.number().positive(), unitCost: moneyIn.default(0) })).min(1),
});

export const shiftIn = z.object({ membershipId: uuid, date: day, start: time, end: time }).refine((s) => s.end > s.start, { message: "La hora de fin debe ser mayor", path: ["end"] });
export const shiftPatchIn = z.object({ absent: z.boolean() });

export const triviaQuestionIn = z.object({
  question: z.string().trim().min(3).max(200),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
  correctIndex: z.coerce.number().int().min(0).max(3),
  active: z.boolean().default(true),
}).refine((q) => q.correctIndex < q.options.length, { message: "La respuesta correcta no existe", path: ["correctIndex"] });
export const triviaOpenIn = z.object({ prizePoints: z.coerce.number().int().min(0).max(100000).default(100) });
export const triviaAnswerIn = z.object({ answers: z.array(z.object({ questionId: uuid, optionIndex: z.coerce.number().int().min(0).max(3) })).max(10) });

const fontUrl = z.string().regex(/^\/files\/[a-f0-9-]{8}-[a-f0-9]{24}\.(ttf|otf|woff2?)$/, "Sube la tipografía desde el panel");
const brandFont = z.object({ url: fontUrl, weight: z.coerce.number().int().min(100).max(900).multipleOf(100), italic: z.boolean().default(false) });
export const brandingIn = z.object({
  displayName: name,
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  logoUrl: z.string().max(500).nullable().optional(),
  coverUrl: z.string().max(500).nullable().optional(),
  displayFontUrl: fontUrl.nullable().optional(),
  displayFonts: z.array(brandFont).max(8, "Máximo 8 estilos de tipografía").optional(),
  serifFonts: z.array(brandFont).max(8, "Máximo 8 estilos de la letra secundaria").optional(),
  instagramUrl: z.string().trim().regex(/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/, "Pega el enlace de tu perfil, por ejemplo https://www.instagram.com/turestaurante").nullable().optional(),
  welcomeMessage: optText(300),
  menuTheme: z.enum(["crema", "rojo", "verde", "azul", "morado", "cafe", "noche", "plato", "morros"]),
});

export const branchSettingsIn = z.object({
  country: z.string().length(2),
  currency: z.string().length(3),
  timezone: z.string().min(3).max(60),
  locale: z.string().min(2).max(10),
  isOpen: z.boolean(),
  autoAcceptOrders: z.boolean(),
  kdsSoundRepeats: z.coerce.number().int().min(1).max(5),
  kdsUrgentMinutes: z.coerce.number().int().min(1).max(240),
  autoCloseMinutes: z.coerce.number().int().min(15).max(480).nullable(),
  serviceEnabled: z.boolean(),
  servicePct: z.coerce.number().min(0).max(30),
  counterEnabled: z.boolean(),
  tabsEnabled: z.boolean(),
  qrRequiresOpenTable: z.boolean(),
  googleReviewUrl: z.url().nullable().or(z.literal("").transform(() => null)),
  deliveryEnabled: z.boolean(),
  deliveryFee: moneyIn,
  deliveryHours: optText(60),
  deliveryZones: optText(500),
  supportWhatsapp: optText(30),
}).partial();

export const tabIn = z.object({ name: z.string().trim().min(1, "Escribe el nombre de la cuenta").max(60) });
export const counterSaleIn = z.object({
  items: z.array(orderLineIn).min(1, "El pedido no tiene platos").max(100),
  customerName: optText(120),
  notes: optText(300),
  method: z.enum(PAYMENT_METHOD_KEYS),
  idempotencyKey: z.string().max(80).optional(),
});
export const reportQueryIn = z.object({ from: day, to: day, scope: z.enum(["branch", "org"]).default("branch") });
export const branchPriceIn = z.object({ price: moneyIn.nullable() });
export const integrationProviderIn = z.enum(["ghl", "whatsapp"]);
export const ghlConfigIn = z.object({
  token: z.string().trim().min(10, "Pega el token de la integración privada").max(500),
  locationId: z.string().trim().min(5, "Escribe el Location ID de la subcuenta").max(100),
});
export const whatsappConfigIn = z.object({
  token: z.string().trim().min(10, "Pega el token de WhatsApp").max(1000),
  phoneNumberId: z.string().trim().regex(/^\d{6,30}$/, "El Phone Number ID son solo números"),
});

export const pinIn = z.object({ pin: z.string().regex(/^\d{4,6}$/, "El PIN debe tener de 4 a 6 dígitos"), currentPin: z.string().optional() });

export const paymentMethodsIn = z.object({
  methods: z.array(z.object({
    kind: z.enum(PAYMENT_KINDS),
    label: name,
    details: optText(300),
    url: z.url().nullable().optional().or(z.literal("").transform(() => null)),
    imageUrl: z.string().max(500).nullable().optional(),
    enabled: z.boolean(),
  })).max(20),
});

export const memberIn = z.object({ displayName: name, email: z.email(), role: z.enum(ROLES), branchIds: z.array(uuid).nullable().optional() });
export const memberPatchIn = z.object({ role: z.enum(ROLES).optional(), active: z.boolean().optional(), displayName: name.optional(), branchIds: z.array(uuid).nullable().optional() });
export const moduleIn = z.object({ module: z.enum(MODULES), enabled: z.boolean() });
export const reviewIn = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: optText(500), orderId: uuid.optional() });
export const productReviewIn = z.object({
  productId: uuid,
  rating: z.coerce.number().int().min(1).max(5),
  comment: optText(400),
  authorName: z.string().trim().min(1, "Escribe tu nombre").max(40),
});
export const reviewHiddenIn = z.object({ hidden: z.boolean() });
export const CALL_REASONS = ["call", "bill", "cutlery", "help"] as const;
export type CallReason = (typeof CALL_REASONS)[number];
export const callIn = z.object({ reason: z.enum(CALL_REASONS).default("call") });
export const helloIn = z.object({ deviceId: z.string().trim().min(8).max(64) });
/** Al entrar a la mesa por el QR: nombre y celular obligatorios, para saber quién es el cliente */
export const dinerIn = z.object({
  deviceId: z.string().trim().min(8).max(64),
  name: z.string().trim().min(2, "Escribe tu nombre").max(40),
  phone: z.string().trim().min(8, "Escribe tu celular").max(25),
});
/** El comensal pide pagar desde el QR: el monto lo calcula el servidor salvo en "Otro monto" */
export const payRequestIn = z.object({
  deviceId: z.string().trim().min(8).max(64),
  payerName: optText(40),
  mode: z.enum(PAY_MODES),
  parts: z.coerce.number().int().min(1).max(60).optional(),
  amount: moneyIn.optional(),
  tipPct: z.union([z.literal(0), z.literal(10), z.literal(15)]).optional(),
  tip: moneyIn.optional(),
  kind: z.enum(PAYMENT_KINDS),
});
export const confirmPayIn = z.object({ method: z.enum(PAYMENT_METHOD_KEYS) });
export const cashMoveIn = z.object({
  kind: z.enum(["in", "out"]),
  amount: moneyIn.refine((n) => n > 0, "El monto debe ser mayor a cero"),
  reason: z.string().trim().min(2, "Escribe el motivo").max(120),
});
export const guestCountIn = z.object({ guests: z.number().int().min(0).max(60).nullable() });
export const claimPaidIn = z.object({ method: z.enum(PAYMENT_METHOD_KEYS) });

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new AppError("VALIDATION_ERROR", first?.message ?? "Datos inválidos", z.flattenError(r.error));
  }
  return r.data;
}
