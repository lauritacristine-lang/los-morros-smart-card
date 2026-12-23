"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, Check, ChefHat, ChevronRight, Copy, Heart, LifeBuoy, RotateCcw, Search, Wifi, Minus, Pencil, Play, Plus, Receipt, ShoppingBag, Star, Trophy, Users, UtensilsCrossed, X } from "lucide-react";
import { request } from "@/lib/client";
import { money } from "@/lib/format";
import { ALLERGEN, ORDER_STATUS } from "@/i18n/es";
import { THEMES } from "./BrandForm";
import { lineUnit, type CartLine, type MenuProduct } from "./OrderBuilder";
import { toast } from "./ui/toast";
import { PayDone, PayFlow, PayWaiting, type MyPayment, type PayAccount } from "./PayFlow";
import { BottomNav, DishViewer, LmRibbon, MorrosTitle, SearchOverlay, useFavorites, WifiBox, type NavTab } from "./CartaParts";
import "@/styles/carta-morros.css";

type Brand = { name: string; primaryColor: string; logoUrl: string | null; coverUrl: string | null; displayFontUrl?: string | null; displayFonts?: { url: string; weight: number; italic: boolean }[]; serifFonts?: { url: string; weight: number; italic: boolean }[]; instagramUrl?: string | null; welcome: string | null; theme: string; currency: string; locale: string; isOpen: boolean };
type PM = { kind: string; label: string; details: string | null; url: string | null; imageUrl: string | null };
type Account = PayAccount & { orders: { number: number; status: string; total: number; items: { name: string; qty: number; lineTotal: number; variantName: string | null; dinerName?: string | null }[] }[]; payStatus: string | null };
/** Línea del pedido compartido de la mesa (vive en el servidor: todos los celulares de la mesa ven lo mismo). */
/** Avance de un pedido de la mesa: 0 Enviado · 1 Aceptado · 2 Preparando · 3 Listo · 4 Entregado (-1 cancelado). */
type Tracked = { id: string; number: number; stage: number; times: { sent: string; accepted: string | null; preparing: string | null; ready: string | null }; items: { productId?: string | null; name: string; qty: number; variantName: string | null; dinerName: string | null }[] };
/** Llamado al mesero que todavía no se atiende */
type OpenCall = { reason: string; createdAt: string };
type SharedLine = { id: string; productId: string; variantId: string | null; modifierIds: string[]; qty: number; notes: string | null; dinerName: string | null };
export type TableView = {
  table: { number: number; status: string; closed?: boolean; zone?: string | null }; wifi?: { name: string; password: string | null } | null; brand: Brand; canOrder: boolean; paymentMethods: PM[]; account: Account;
  menu: { categories: { id: string; name: string }[]; products: MenuProduct[]; topProductIds: string[] };
  trivia: { id: string; prizePoints: number; questions: { id: string; question: string; options: string[] }[] } | null;
  loyalty: { orgSlug: string } | null;
  reviewableProductIds?: string[];
  cart?: SharedLine[];
  tracking?: Tracked[];
  calls?: OpenCall[];
  myPayments?: MyPayment[];
};
export type DeliveryView = { brand: Brand; menu: TableView["menu"]; paymentMethods: PM[]; delivery: { fee: number; hours: string | null; zones: string | null } };

const DINER_KEY = "fro-diner-name";
const PHONE_KEY = "fro-diner-phone";
const phoneOk = (v: string) => { const d = v.replace(/\D/g, ""); return d.length >= 8 && d.length <= 15; };
const DEVICE_KEY = "fro-device";
/** Id aleatorio de este celular (no identifica a la persona): cuenta comensales y muestra el estado de su propio pago */
export function deviceId() {
  let d = localStorage.getItem(DEVICE_KEY);
  if (!d) { d = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; localStorage.setItem(DEVICE_KEY, d); }
  return d;
}
/** Lo que el comensal puede pedirle al mesero (mismos motivos que ve el salón) */
export const CALL_OPTIONS = [
  { reason: "call", label: "Que venga el mesero", hint: "Te atiende en tu mesa", icon: Bell },
  { reason: "cutlery", label: "Cubiertos o servilletas", hint: "Te los llevan enseguida", icon: UtensilsCrossed },
  { reason: "bill", label: "La cuenta", hint: "El mesero te la lleva", icon: Receipt },
  { reason: "help", label: "Necesito ayuda", hint: "Algo no está bien", icon: LifeBuoy },
] as const;
const callLabel = (r: string) => CALL_OPTIONS.find((o) => o.reason === r)?.label ?? "Que venga el mesero";

/** Contador m:ss desde una hora (se actualiza cada segundo) */
function Since({ from }: { from: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const sec = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), r = sec % 60;
  return <span className="font-mono tabular-nums">{h ? `${h}:${String(m).padStart(2, "0")}` : m}:{String(r).padStart(2, "0")}</span>;
}
const AVATAR = ["#2BA9E0", "#E0712B", "#7A5AF8", "#12B76A", "#F04438", "#EAAA08", "#0BA5EC", "#D444F1"];
function avatarColor(name: string | null) {
  if (!name) return "#98A2B3";
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
}
function Avatar({ name }: { name: string | null }) {
  return <span className="grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: avatarColor(name) }}>{(name ?? "?").trim().charAt(0).toUpperCase() || "?"}</span>;
}

/** Nombre del restaurante en la portada: las dos primeras palabras en grande y en una línea (la marca, «Los Morros»),
 * el resto más chico debajo (la sucursal, «Tulum - La Veleta»). Un nombre de dos palabras o menos va en una sola línea. */
function BrandTitle({ name }: { name: string }) {
  const words = name.replace(/^restaurantes?\s+/i, "").trim().split(/\s+/);
  const head = words.slice(0, 2).join(" "), rest = words.slice(2).join(" ");
  return (
    <h1 className="m-retro mt-1 leading-[0.95]">
      <span className="block whitespace-nowrap text-[min(2.9rem,12.5vw)]">{head}</span>
      {rest && <span className="mt-1 block text-[min(1.6rem,7vw)]">{rest}</span>}
    </h1>
  );
}

/** Al escanear el QR: nombre y celular obligatorios, para saber quién es el cliente, avisarle de su pedido y mandarle su factura. */
function Welcome({ brand, table, initial, initialPhone, onDone, theme }: { brand: Brand; table: number; initial: string; initialPhone: string; onDone: (name: string, phone: string) => Promise<void>; theme: { bg: string; fg: string } }) {
  const [name, setName] = useState(initial);
  const [phone, setPhone] = useState(initialPhone);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const ready = name.trim().length >= 2 && phoneOk(phone);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || sending) return;
    setSending(true); setErr("");
    try { await onDone(name.trim(), phone.trim()); } catch (x) { setErr(x instanceof Error ? x.message : "No pudimos guardar tus datos. Intenta de nuevo."); } finally { setSending(false); }
  };
  if (brand.theme === "morros") return (
    <main className="morros relative flex min-h-[100dvh] flex-col overflow-hidden !bg-[#07384c] !text-[#eae3dd]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {brand.coverUrl && <img src={brand.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-b from-[#07384c]/75 via-[#07384c]/40 to-[#07384c]/95" />
      <LmRibbon className="absolute left-5 top-0 w-10 drop-shadow" />
      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col px-6 pb-[max(env(safe-area-inset-bottom),2rem)] pt-28 text-center">
        <p className="m-display text-sm tracking-[0.2em] text-white/80">Mesa {table}</p>
        <p className="m-script mt-3 text-[2.4rem] leading-none !text-[var(--m-gold)]">Bienvenido a</p>
        <BrandTitle name={brand.name} />
        {brand.welcome && <p className="m-serif mt-4 text-xl text-[#eae3dd]/90">{brand.welcome}</p>}
        <form className="mt-auto flex flex-col text-left" onSubmit={submit}>
          <label className="m-display text-base" htmlFor="diner">¿Cómo te llamas?</label>
          <input id="diner" required minLength={2} className="mt-2 h-14 w-full rounded-2xl border-0 bg-[#eae3dd] px-4 text-lg text-[#07384c] outline-none ring-0 placeholder:text-[#07384c]/40 focus:ring-2 focus:ring-[var(--m-gold)]" placeholder="Tu nombre" maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="m-display mt-4 text-base" htmlFor="diner-phone">Tu celular</label>
          <input id="diner-phone" required type="tel" inputMode="tel" className="mt-2 h-14 w-full rounded-2xl border-0 bg-[#eae3dd] px-4 text-lg text-[#07384c] outline-none ring-0 placeholder:text-[#07384c]/40 focus:ring-2 focus:ring-[var(--m-gold)]" placeholder="10 dígitos" maxLength={25} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <p className="m-serif mt-2 flex items-start gap-1.5 text-base text-[#eae3dd]/80"><Users size={15} className="mt-1 shrink-0" /> Toda la mesa arma un solo pedido y tu nombre aparece junto a lo que pidas. Tu celular es para avisarte de tu pedido y mandarte tu factura si la pides.</p>
          {err && <p role="alert" className="mt-2 text-base font-semibold text-[#ffb4a6]">{err}</p>}
          <button disabled={!ready || sending} className="m-display mt-6 w-full rounded-2xl bg-[var(--m-red)] py-4 text-xl text-white shadow-[0_10px_30px_-10px_rgba(233,72,42,.8)] disabled:opacity-50">{sending ? "Un momento…" : "Ver la carta"}</button>
        </form>
      </div>
    </main>
  );
  return (
    <main className="flex min-h-screen flex-col" style={{ background: theme.bg, color: theme.fg }}>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pb-8 pt-16">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {brand.logoUrl ? <img src={brand.logoUrl} alt={brand.name} className="size-20 rounded-3xl object-cover" /> : <div className="grid size-20 place-items-center rounded-3xl text-2xl font-bold text-white" style={{ background: brand.primaryColor }}>{brand.name.slice(0, 2).toUpperCase()}</div>}
        <p className="mt-6 text-sm opacity-70">Estás en la mesa {table} de</p>
        <h1 className="text-3xl font-bold leading-tight">{brand.name}</h1>
        <form className="mt-10 flex flex-1 flex-col" onSubmit={submit}>
          <label className="text-sm font-semibold" htmlFor="diner">¿Cómo te llamas?</label>
          <input id="diner" required minLength={2} className="input mt-2 h-12 text-base text-ink" placeholder="Tu nombre" maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="mt-4 text-sm font-semibold" htmlFor="diner-phone">Tu celular</label>
          <input id="diner-phone" required type="tel" inputMode="tel" className="input mt-2 h-12 text-base text-ink" placeholder="10 dígitos" maxLength={25} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <p className="mt-2 flex items-start gap-1.5 text-xs opacity-70"><Users size={14} className="shrink-0" /> Toda la mesa arma un solo pedido y tu nombre aparece junto a lo que pidas. Tu celular es para avisarte de tu pedido y mandarte tu factura si la pides.</p>
          {err && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">{err}</p>}
          <button disabled={!ready || sending} className="mt-auto w-full rounded-2xl py-4 font-semibold text-white disabled:opacity-50" style={{ background: brand.primaryColor }}>{sending ? "Un momento…" : "Ver la carta"}</button>
        </form>
      </div>
    </main>
  );
}

const STAGES = ["Enviado", "Aceptado", "Preparando", "Listo", "Entregado"];
const STAGE_HINT = [
  "El restaurante está revisando tu pedido.",
  "Tu pedido entró a la cocina.",
  "La cocina lo está preparando.",
  "¡Está listo! En un momento llega a tu mesa.",
  "Entregado en tu mesa. ¡Buen provecho!",
];
const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : "");

/** Línea de tiempo de un pedido, se actualiza sola mientras la carta está abierta. */
function Timeline({ o, color }: { o: Tracked; color: string }) {
  if (o.stage < 0) return <p className="text-sm font-medium text-danger">Este pedido se canceló. Pregunta a tu mesero si tienes dudas.</p>;
  const times = [o.times.sent, o.times.accepted, o.times.preparing, o.times.ready, null];
  return (
    <div>
      <ol className="grid grid-cols-5 gap-1" aria-label={`Pedido #${o.number}: ${STAGES[o.stage]}`}>
        {STAGES.map((label, i) => {
          const done = i <= o.stage, current = i === o.stage;
          return (
            <li key={label} className="flex flex-col items-center text-center" aria-current={current ? "step" : undefined}>
              <div className="flex w-full items-center">
                <span className={`h-1 flex-1 rounded-full ${i === 0 ? "invisible" : ""}`} style={{ background: i <= o.stage ? color : "#E4E7EC" }} />
                <span className={`grid size-6 shrink-0 place-items-center rounded-full text-white ${current && o.stage < 4 ? "animate-pulse" : ""}`} style={{ background: done ? color : "#E4E7EC" }}>
                  {done && <Check size={13} strokeWidth={3} />}
                </span>
                <span className={`h-1 flex-1 rounded-full ${i === 4 ? "invisible" : ""}`} style={{ background: i < o.stage ? color : "#E4E7EC" }} />
              </div>
              <span className={`mt-1 text-[11px] leading-tight ${current ? "font-semibold" : done ? "" : "text-muted"}`}>{label}</span>
              {done && times[i] && <span className="text-[10px] text-muted">{hhmm(times[i])}</span>}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm">{STAGE_HINT[o.stage]}</p>
    </div>
  );
}

function Stars({ value, size = 12 }: { value: number; size?: number }) {
  return <span className="inline-flex items-center gap-0.5 text-amber-500">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} className={n <= Math.round(value) ? "fill-current" : "opacity-30"} />)}</span>;
}

/** Calificar un plato desde la mesa: solo aparece para platos que esa mesa pidió. */
function RateProduct({ api, productId, onDone }: { api: string; productId: string; onDone: () => void }) {
  const [f, setF] = useState({ rating: 0, authorName: "", comment: "" });
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-4 rounded-2xl bg-soft p-3">
      <p className="mb-2 text-sm font-semibold">¿Qué tal estuvo? Califica este plato</p>
      <div className="mb-2 flex gap-1.5">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} estrellas`} onClick={() => setF({ ...f, rating: n })}><Star size={28} className={n <= f.rating ? "fill-amber-400 text-amber-400" : "text-line-strong"} /></button>)}</div>
      <input className="input mb-2 h-10" placeholder="Tu nombre" maxLength={40} value={f.authorName} onChange={(e) => setF({ ...f, authorName: e.target.value })} />
      <textarea className="input mb-2" placeholder="Cuéntales a otros comensales (opcional)" maxLength={400} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} />
      <button className="btn btn-primary w-full" disabled={!f.rating || !f.authorName.trim() || busy} onClick={async () => {
        setBusy(true);
        try { await request(`${api}/product-reviews`, "POST", { productId, ...f }); toast("¡Gracias! Tu reseña ya aparece en la carta", "success"); onDone(); }
        catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); } finally { setBusy(false); }
      }}>Publicar reseña</button>
    </div>
  );
}


function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-label={title} className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 text-ink sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><p className="text-lg font-semibold">{title}</p><button onClick={onClose} aria-label="Cerrar" className="rounded-full p-1 hover:bg-soft"><X size={18} /></button></div>
        {children}
      </div>
    </div>
  );
}

function PaymentDetails({ m }: { m: PM }) {
  return (
    <div className="rounded-2xl bg-soft p-3 text-sm">
      <p className="font-medium">{m.label}</p>
      {m.details && <p className="mt-1 whitespace-pre-line text-muted">{m.details} <button className="ml-1 inline-flex items-center gap-1 text-brand" onClick={() => { navigator.clipboard?.writeText(m.details!); toast("Copiado", "success"); }}><Copy size={12} /> Copiar</button></p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {m.imageUrl && <img src={m.imageUrl} alt={`QR ${m.label}`} className="mt-2 size-40 rounded-xl object-cover" />}
      {m.url && <a href={m.url} target="_blank" rel="noreferrer noopener" className="btn btn-primary btn-sm mt-2">Pagar con {m.label}</a>}
    </div>
  );
}

function Trivia({ api, trivia }: { api: string; trivia: NonNullable<TableView["trivia"]> }) {
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; total: number } | null>(null);
  const send = async () => {
    try {
      setResult(await request(`${api}/trivia`, "POST", { answers: Object.entries(answers).map(([questionId, optionIndex]) => ({ questionId, optionIndex })) }));
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };
  return (
    <>
      <button onClick={() => setOpen(true)} className="mb-4 flex w-full items-center gap-3 rounded-2xl p-3 text-left text-white" style={{ background: "var(--brand-500)" }}>
        <Trophy size={22} /><span><b>¡Trivia en vivo!</b><span className="block text-xs opacity-90">Responde y gana {trivia.prizePoints} puntos para tu mesa</span></span>
      </button>
      {open && (
        <Sheet title="Trivia mesa vs mesa" onClose={() => setOpen(false)}>
          {result ? <p className="text-center text-lg">Tu mesa acertó <b>{result.score} de {result.total}</b>. ¡Suerte en el ranking!</p> : (
            <div className="space-y-4">
              {trivia.questions.map((q, i) => (
                <fieldset key={q.id}>
                  <legend className="mb-2 text-sm font-medium">{i + 1}. {q.question}</legend>
                  <div className="grid grid-cols-2 gap-2">{q.options.map((o, j) => <button key={j} onClick={() => setAnswers({ ...answers, [q.id]: j })} className={`rounded-xl px-3 py-2 text-sm ${answers[q.id] === j ? "bg-brand text-white" : "bg-soft"}`}>{o}</button>)}</div>
                </fieldset>
              ))}
              <button className="btn btn-primary w-full" disabled={Object.keys(answers).length < trivia.questions.length} onClick={send}>Enviar respuestas</button>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

/** Carta pública (QR de mesa o enlace de domicilios). Mobile-first. */
export function PublicMenu({ mode, api, data, reload }: { mode: "table" | "delivery"; api: string; data: TableView | DeliveryView; reload: () => void }) {
  const { brand, menu } = data;
  const theme = THEMES[brand.theme] ?? THEMES.crema;
  // Estilo "Los Morros": letra de cartel, cursiva dorada y precios con línea de puntos, como su menú impreso
  const M = brand.theme === "morros";
  // En el estilo Los Morros los precios enteros van sin centavos, como en su menú impreso ($249)
  const cur = (n: number) => { const t = money(n, brand.currency, brand.locale); return M && Number.isInteger(Number(n)) ? t.replace(/[.,]00(?=\D*$)/, "") : t; };
  const [cat, setCat] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [picking, setPicking] = useState<MenuProduct | null>(null);
  // Plato abierto a pantalla completa y la lista por la que se desliza (su categoría, lo más pedido, favoritos o la búsqueda)
  const [viewer, setViewer] = useState<{ ids: string[]; i: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const { favs, toggle: toggleFav } = useFavorites();
  const [rated, setRated] = useState<string[]>([]);
  // Pedido compartido de la mesa
  const [shared, setShared] = useState<SharedLine[]>((data as TableView).cart ?? []);
  const [diner, setDiner] = useState("");
  const [dinerPhone, setDinerPhone] = useState("");
  const [welcomed, setWelcomed] = useState(true);
  const sendKey = useRef<string>("");
  const [tracking, setTracking] = useState<Tracked[]>((data as TableView).tracking ?? []);
  const [calls, setCalls] = useState<OpenCall[]>((data as TableView).calls ?? []);
  const [acct, setAcct] = useState<Account | null>((data as TableView).account ?? null);
  const [myPays, setMyPays] = useState<MyPayment[]>((data as TableView).myPayments ?? []);
  const [changingPay, setChangingPay] = useState(false);
  const device = useRef("");
  const lastStages = useRef<Map<string, number> | null>(null);
  const [pick, setPick] = useState<{ variantId: string | null; modifierIds: string[] }>({ variantId: null, modifierIds: [] });
  const [sheet, setSheet] = useState<null | "cart" | "account" | "pay" | "review" | "done" | "orders" | "waiter" | "wifi">(null);
  const [busy, setBusy] = useState(false);
  const [customer, setCustomer] = useState({ channel: "delivery", customerName: "", customerPhone: "", address: "", notes: "" });
  const [doneNumber, setDoneNumber] = useState<number | null>(null);
  const [review, setReview] = useState({ rating: 0, comment: "" });
  const [cardId, setCardId] = useState("");
  const byId = useMemo(() => new Map(menu.products.map((p) => [p.id, p])), [menu.products]);
  const detail = viewer ? byId.get(viewer.ids[viewer.i]) ?? null : null;
  const openDish = (p: MenuProduct, list: MenuProduct[] = [p]) => { const ids = list.map((x) => x.id); setViewer({ ids, i: Math.max(0, ids.indexOf(p.id)) }); };
  const setDetail = (p: MenuProduct | null) => setViewer(p ? { ids: [p.id], i: 0 } : null);
  // El pedido más reciente que aún no llega a la mesa (se muestra en la barra de abajo)
  const active = mode === "table" ? [...tracking].reverse().find((o) => o.stage >= 0 && o.stage < 4) : undefined;
  const lines: { productId: string; variantId: string | null; modifierIds: string[]; qty: number }[] = mode === "table" ? shared.filter((l) => byId.has(l.productId)) : cart;
  const total = lines.reduce((a, l) => a + lineUnit(byId.get(l.productId)!, l) * l.qty, 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const patchLine = (id: string, body: { qty?: number; notes?: string | null }) =>
    request<SharedLine[]>(`${api}/cart/${id}`, "PATCH", body).then(setShared).catch((e) => toast(e instanceof Error ? e.message : "Error", "error"));
  const sendShared = () => act(async () => {
    if (!sendKey.current) sendKey.current = crypto.randomUUID();
    try {
      const o = await request<{ number: number }>(`${api}/cart/send`, "POST", { idempotencyKey: sendKey.current, deviceId: device.current || deviceId() });
      sendKey.current = "";
      setShared([]); setDoneNumber(o.number); setSheet("done");
      request<{ cart: SharedLine[]; tracking: Tracked[] }>(`${api}/live`).then((r) => setTracking(r.tracking)).catch(() => undefined);
    } catch (e) {
      request<SharedLine[]>(`${api}/cart`).then(setShared).catch(() => undefined);
      throw e;
    }
  });
  const tv = mode === "table" ? (data as TableView) : null;
  const canOrder = tv ? tv.canOrder : brand.isOpen;
  // Carrusel de arriba: los platos que el restaurante marca como "recomendado" (del más caro al más barato);
  // si no marcó ninguno, lo más pedido de los últimos 30 días.
  const recommended = menu.products.filter((p) => p.isAvailable && p.tags?.includes("recomendado")).sort((a, b) => b.price - a.price);
  const top = recommended.length ? recommended : menu.topProductIds.map((id) => byId.get(id)).filter((p): p is MenuProduct => !!p && p.isAvailable);
  const topTitle = recommended.length ? "Lo más recomendado" : "Lo más pedido";
  // Una categoría cuyos platos son todos los del carrusel de recomendados («Lo mejor de Los Morros») repetiría lo mismo
  // justo debajo: en la carta Morros no sale ni en las pestañas ni como sección. Sus platos siguen en el carrusel y en la búsqueda.
  const topIds = new Set(top.map((p) => p.id));
  const categories = M && recommended.length
    ? menu.categories.filter((c) => { const ps = menu.products.filter((p) => p.categoryId === c.id); return !ps.length || !ps.every((p) => topIds.has(p.id)); })
    : menu.categories;
  const visible = menu.products.filter((p) => !cat || p.categoryId === cat);

  useEffect(() => { document.documentElement.style.setProperty("--brand-500", brand.primaryColor); }, [brand.primaryColor]);
  // Tipografía propia de la marca (subida en Ajustes → Marca): reemplaza la letra de los nombres y títulos
  // Con varios estilos, cada uno va en su grosor; con uno solo, ese cubre todos los grosores.
  const fontCss = useMemo(() => {
    const list = brand.displayFonts?.length ? brand.displayFonts : brand.displayFontUrl ? [{ url: brand.displayFontUrl, weight: 0, italic: false }] : [];
    const face = (family: string, l: { url: string; weight: number; italic: boolean }[]) =>
      l.map((f) => `@font-face{font-family:"${family}";src:url("${f.url}");font-weight:${l.length === 1 ? "100 900" : f.weight};font-style:${f.italic ? "italic" : "normal"};font-display:swap}`).join("");
    // Letra secundaria: cada estilo (cursiva o normal) solo se usa si la marca lo subió; si no, sigue la Cormorant incluida.
    const serif = brand.serifFonts ?? [];
    const it = serif.filter((f) => f.italic), rn = serif.filter((f) => !f.italic);
    const vars = [it.length && `--m-serif-i:"Morros Serif Marca","Morros Serif"`, rn.length && `--m-serif-n:"Morros Serif Marca","Morros Serif"`].filter(Boolean).join(";");
    return face("Morros Display", list) + face("Morros Serif Marca", serif) + (vars ? `:root{${vars}}` : "");
  }, [brand.displayFonts, brand.displayFontUrl, brand.serifFonts]);
  useEffect(() => {
    if (!fontCss) return;
    const el = document.createElement("style");
    el.textContent = fontCss;
    document.head.appendChild(el);
    return () => el.remove();
  }, [fontCss]);
  useEffect(() => {
    if (mode !== "table") return;
    const savedName = localStorage.getItem(DINER_KEY) ?? "", savedPhone = localStorage.getItem(PHONE_KEY) ?? "";
    setDiner(savedName); setDinerPhone(savedPhone);
    // Sin nombre y celular no se entra a la carta de la mesa
    setWelcomed(!!sessionStorage.getItem(`fro-welcome:${api}`) && savedName.trim().length >= 2 && phoneOk(savedPhone));
    // Cada celular que abre la carta cuenta como un comensal de la mesa (una vez por sesión)
    device.current = deviceId();
    const helloKey = `fro-hello:${api}`;
    if (!sessionStorage.getItem(helloKey)) request(`${api}/hello`, "POST", { deviceId: device.current }).then(() => sessionStorage.setItem(helloKey, "1")).catch(() => undefined);
  }, [mode, api]);
  // La vista completa trae el carrito; entre una y otra se consulta solo el carrito cada 4 s (si la pantalla está visible)
  const tableCart = (data as TableView).cart;
  useEffect(() => { if (tableCart) setShared(tableCart); }, [tableCart]);
  const tableTracking = (data as TableView).tracking;
  useEffect(() => { if (tableTracking) setTracking(tableTracking); }, [tableTracking]);
  const tableCalls = (data as TableView).calls;
  useEffect(() => { if (tableCalls) setCalls(tableCalls); }, [tableCalls]);
  const tableAcct = (data as TableView).account;
  useEffect(() => { if (tableAcct) setAcct(tableAcct); }, [tableAcct]);
  const tablePays = (data as TableView).myPayments;
  useEffect(() => { if (tablePays) setMyPays(tablePays); }, [tablePays]);
  // Aviso cuando el mesero o la caja confirma (o rechaza) mi pago
  const lastPay = useRef<string | null>(null);
  const myLast = myPays[0];
  useEffect(() => {
    const key = myLast ? `${myLast.id}:${myLast.status}` : null;
    const before = lastPay.current;
    lastPay.current = key;
    if (!before || !myLast || before === key || !before.startsWith(myLast.id)) return;
    if (myLast.status === "confirmed") { toast("¡Pago recibido!", "success"); navigator.vibrate?.(200); setChangingPay(false); setSheet("pay"); }
    if (myLast.status === "rejected") { toast("No pudieron confirmar tu pago", "error"); setChangingPay(true); }
  }, [myLast]);
  // Aviso cuando un pedido avanza (sobre todo cuando ya está listo)
  useEffect(() => {
    const now = new Map(tracking.map((o) => [o.id, o.stage]));
    const before = lastStages.current;
    lastStages.current = now;
    if (!before) return;
    for (const o of tracking) {
      const prev = before.get(o.id);
      if (prev === undefined || o.stage <= prev) continue;
      if (o.stage === 3) { toast(`¡Tu pedido #${o.number} está listo!`, "success"); navigator.vibrate?.(200); }
      else if (o.stage > 0) toast(`Pedido #${o.number}: ${STAGES[o.stage]}`, "success");
    }
    for (const o of tracking) if (o.stage < 0 && before.has(o.id) && before.get(o.id)! >= 0) toast(`El pedido #${o.number} se canceló`, "error");
  }, [tracking]);
  useEffect(() => {
    if (mode !== "table") return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      request<{ cart: SharedLine[]; tracking: Tracked[]; calls: OpenCall[]; account: Account; myPayments: MyPayment[] }>(`${api}/live?d=${encodeURIComponent(device.current)}`)
        .then((r) => { setShared(r.cart); setTracking(r.tracking); setCalls(r.calls ?? []); if (r.account) setAcct(r.account); setMyPays(r.myPayments ?? []); }).catch(() => undefined);
    };
    const t = setInterval(tick, 4000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [mode, api]);

  const add = (p: MenuProduct, opts = { variantId: null as string | null, modifierIds: [] as string[] }) => {
    if (mode === "table") {
      request<SharedLine[]>(`${api}/cart`, "POST", { productId: p.id, ...opts, dinerName: diner || null })
        .then((c) => { setShared(c); toast(`${p.name} agregado al pedido de la mesa`, "success"); })
        .catch((e) => toast(e instanceof Error ? e.message : "Error", "error"));
      return;
    }
    const key = `${p.id}|${opts.variantId}|${opts.modifierIds.join(",")}`;
    setCart((c) => (c.some((x) => x.key === key) ? c.map((x) => (x.key === key ? { ...x, qty: x.qty + 1 } : x)) : [...c, { key, productId: p.id, qty: 1, notes: "", ...opts }]));
    toast(`${p.name} agregado`, "success");
  };
  const tap = (p: MenuProduct) => {
    if (!p.isAvailable || !canOrder) return;
    if (p.variants.length || p.modifiers.length) { setPick({ variantId: p.variants[0]?.id ?? null, modifierIds: [] }); setPicking(p); } else add(p);
  };
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast(ok, "success"); reload(); return true; } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); return false; } finally { setBusy(false); }
  };
  const items = cart.map(({ productId, qty, variantId, modifierIds, notes }) => ({ productId, qty, variantId, modifierIds, notes: notes || null }));
  const sendOrder = () => act(async () => {
    const body = mode === "table" ? { items, idempotencyKey: crypto.randomUUID(), deviceId: device.current || deviceId() } : { ...customer, address: customer.channel === "delivery" ? customer.address : null, items, idempotencyKey: crypto.randomUUID() };
    const o = await request<{ number: number }>(`${api}/orders`, "POST", body);
    setDoneNumber(o.number); setCart([]); setSheet("done");
  });

  const favList = favs.map((id) => byId.get(id)).filter((p): p is MenuProduct => !!p);
  // "Pedir otra vez": lo que ya se pidió en esta mesa, sin repetir, con quién lo pidió
  const again = (() => {
    const seen = new Map<string, string | null>();
    for (const o of [...tracking].reverse()) if (o.stage >= 0) for (const i of o.items) if (i.productId && !seen.has(i.productId)) seen.set(i.productId, i.dinerName);
    return [...seen].map(([id, who]) => ({ p: byId.get(id), who })).filter((x): x is { p: MenuProduct; who: string | null } => !!x.p && x.p.isAvailable).slice(0, 6);
  })();
  const navActive: NavTab = searching ? "search" : sheet === "orders" ? "orders" : sheet === "waiter" ? "waiter" : sheet === "account" || sheet === "pay" || sheet === "review" ? "account" : "home";
  const onTab = (t: NavTab) => {
    setViewer(null);
    setSearching(t === "search");
    setSheet(t === "orders" ? "orders" : t === "waiter" ? "waiter" : t === "account" ? "account" : null);
    if (t === "home") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const catName = (id: string | null) => menu.categories.find((c) => c.id === id)?.name ?? null;

  const Product = ({ p, list }: { p: MenuProduct; list?: MenuProduct[] }) => M ? (
    <div role="button" tabIndex={0} onClick={() => openDish(p, list)} onKeyDown={(e) => e.key === "Enter" && openDish(p, list)}
      className={`flex w-full cursor-pointer gap-3 py-3 text-left ${p.isAvailable ? "" : "opacity-50"}`}>
      <span className="min-w-0 flex-1">
        <span className="flex items-end gap-2">
          <span className="m-display text-[1.2rem] leading-[1.05]">{p.name}{p.spicyLevel ? <span className="ml-1 text-sm">{"🌶".repeat(p.spicyLevel)}</span> : null}</span>
          <span className="m-leader" />
          <span className="m-serif shrink-0 text-[1.15rem] font-semibold text-[var(--m-text)]">{p.isAvailable ? cur(p.price) : "Agotado"}</span>
        </span>
        {p.description && <span className="m-serif mt-1 line-clamp-3 block text-[1.06rem] leading-snug text-[var(--m-text)]">{p.description}</span>}
        {(p.rating || p.videoUrl) && <span className="mt-1 flex items-center gap-2 text-xs text-[var(--m-text)]">
          {p.rating && <span className="inline-flex items-center gap-1"><Star size={12} className="fill-[var(--m-gold)] text-[var(--m-gold)]" /> {p.rating.avg.toFixed(1)} ({p.rating.count})</span>}
          {p.videoUrl && <span className="inline-flex items-center gap-0.5"><Play size={11} className="fill-current" /> Video</span>}
        </span>}
      </span>
      {(p.photoUrl || (p.isAvailable && canOrder)) && <span className="relative shrink-0 self-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.photoUrl ? <img src={p.photoUrl} alt="" className="size-[84px] rounded-[18px] object-cover shadow-[0_6px_16px_-8px_rgba(28,23,20,.55)]" /> : <span className="block size-9" />}
        {p.isAvailable && canOrder && <button type="button" aria-label={`Agregar ${p.name}`} onClick={(e) => { e.stopPropagation(); tap(p); }}
          className={`grid size-9 place-items-center rounded-full bg-[var(--m-red)] text-white shadow-lg ring-[3px] ring-[var(--m-bg)] ${p.photoUrl ? "absolute -bottom-2 -right-2" : "absolute bottom-0 right-0"}`}><Plus size={18} strokeWidth={2.6} /></button>}
      </span>}
    </div>
  ) : (
    <div role="button" tabIndex={0} onClick={() => openDish(p, list)} onKeyDown={(e) => e.key === "Enter" && openDish(p, list)} className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl p-2.5 text-left ${p.isAvailable ? "" : "opacity-50"}`} style={{ background: "rgba(127,127,127,.08)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.photoUrl ? <img src={p.photoUrl} alt="" className={`size-20 shrink-0 object-cover ${brand.theme === "plato" ? "rounded-full" : "rounded-xl"}`} /> : null}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight">{p.name} {p.spicyLevel ? "🌶".repeat(p.spicyLevel) : ""}</span>
        {(p.rating || p.videoUrl) && <span className="mt-0.5 flex items-center gap-2 text-xs opacity-80">
          {p.rating && <span className="inline-flex items-center gap-1"><Star size={12} className="fill-amber-400 text-amber-400" /> {p.rating.avg.toFixed(1)} ({p.rating.count})</span>}
          {p.videoUrl && <span className="inline-flex items-center gap-0.5"><Play size={11} className="fill-current" /> Video</span>}
        </span>}
        {p.description && <span className="mt-0.5 line-clamp-2 block text-xs opacity-70">{p.description}</span>}
        <span className="mt-1 block text-sm font-semibold">{p.isAvailable ? cur(p.price) : "Agotado"} {p.compareAtPrice ? <s className="ml-1 text-xs opacity-50">{cur(p.compareAtPrice)}</s> : null}</span>
      </span>
      {p.isAvailable && canOrder && <button type="button" aria-label={`Agregar ${p.name}`} onClick={(e) => { e.stopPropagation(); tap(p); }} className="grid size-8 shrink-0 place-items-center rounded-full text-white" style={{ background: brand.primaryColor }}><Plus size={16} /></button>}
    </div>
  );

  if (tv && !welcomed) return (
    <Welcome brand={brand} table={tv.table.number} initial={diner} initialPhone={dinerPhone} theme={theme} onDone={async (name, phone) => {
      await request(`${api}/diner`, "POST", { deviceId: device.current || deviceId(), name, phone });
      setDiner(name); setDinerPhone(phone);
      localStorage.setItem(DINER_KEY, name); localStorage.setItem(PHONE_KEY, phone);
      sessionStorage.setItem(`fro-welcome:${api}`, "1");
      setWelcomed(true);
    }} />
  );

  return (
    <div className={`min-h-screen ${tv ? "pb-52" : "pb-28"} ${M ? "morros" : ""}`} style={M ? undefined : { background: theme.bg, color: theme.fg }}>
      <div className="relative mx-auto max-w-md">
        {M ? <>
          <div className="relative h-[27rem] overflow-hidden rounded-b-[2rem] bg-[#07384c] text-[#eae3dd]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {brand.coverUrl && <img src={brand.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />}
            <div className="absolute inset-0 bg-gradient-to-b from-[#07384c]/60 via-transparent to-[#07384c]/90" />
            <LmRibbon className="absolute left-4 top-0 w-9 drop-shadow" />
            <div className="absolute inset-x-0 top-0 flex items-center justify-end gap-2 p-3 pl-16">
              {tv && <button type="button" onClick={() => tv.wifi && setSheet("wifi")} disabled={!tv.wifi} aria-label={tv.wifi ? "Ver el WiFi de la mesa" : undefined}
                className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium backdrop-blur">
                {tv.wifi && <Wifi size={14} />} Mesa {tv.table.number}{tv.table.zone ? ` · ${tv.table.zone}` : ""}
              </button>}
              {brand.instagramUrl && <a href={brand.instagramUrl} target="_blank" rel="noopener noreferrer" aria-label="Instagram del restaurante" className="grid size-9 place-items-center rounded-full bg-black/45 backdrop-blur"><InstagramIcon size={17} /></a>}
              <button type="button" aria-label="Buscar en la carta" onClick={() => setSearching(true)} className="grid size-9 place-items-center rounded-full bg-black/45 backdrop-blur"><Search size={17} /></button>
            </div>
            <div className="absolute inset-x-0 bottom-0 px-5 pb-6 text-center">
              {tv && <button type="button" onClick={() => setWelcomed(false)} className="m-display mb-3 inline-flex items-center gap-1.5 rounded-md bg-[var(--m-red)] px-2.5 py-1 text-sm">
                {diner ? `Hola, ${diner}` : "Escribe tu nombre"} <Pencil size={11} className="opacity-80" />
              </button>}
              <p className="m-script text-[2.3rem] leading-none !text-[var(--m-gold)]">Lo mejor de</p>
              <BrandTitle name={brand.name} />
              <p className="m-serif mt-3 text-lg text-[#eae3dd]/90">{brand.welcome ?? (tv ? "Pide desde la mesa y paga cuando quieras" : "Pedidos a domicilio y para llevar")}</p>
            </div>
          </div>
          <div className="px-4">
            {tv?.table.closed && brand.isOpen ? <p className="m-serif mt-4 rounded-2xl bg-[var(--m-paper)] px-4 py-3 text-base text-[var(--m-text)]">Tu mesa aún no está abierta. Pide a tu mesero que la abra para ordenar desde aquí. Mientras, puedes ver la carta o llamarlo.</p> : !canOrder && <p className="m-serif mt-4 rounded-2xl bg-[var(--m-paper)] px-4 py-3 text-base text-[var(--m-text)]">En este momento no estamos recibiendo pedidos. Puedes ver la carta.</p>}
          </div>
        </> : <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {brand.coverUrl ? <img src={brand.coverUrl} alt="" className="h-40 w-full object-cover" /> : <div className="h-28" style={{ background: brand.primaryColor }} />}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
          {tv ? <button type="button" onClick={() => tv.wifi && setSheet("wifi")} disabled={!tv.wifi} aria-label={tv.wifi ? "Ver el WiFi de la mesa" : undefined}
            className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">
            {tv.wifi && <Wifi size={14} />} Mesa {tv.table.number}{tv.table.zone ? ` · ${tv.table.zone}` : ""}
          </button> : <span />}
          <button type="button" aria-label="Buscar en la carta" onClick={() => setSearching(true)} className="grid size-9 place-items-center rounded-full bg-black/45 text-white backdrop-blur"><Search size={17} /></button>
        </div>
        <div className="-mt-8 px-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {brand.logoUrl ? <img src={brand.logoUrl} alt={brand.name} className="size-16 rounded-2xl border-4 border-white object-cover" /> : <div className="grid size-16 place-items-center rounded-2xl border-4 border-white text-lg font-bold text-white" style={{ background: brand.primaryColor }}>{brand.name.slice(0, 2).toUpperCase()}</div>}
          <h1 className="mt-2 text-2xl font-bold">{brand.name}</h1>
          <p className="text-sm opacity-70">{tv ? `Menú digital · Mesa ${tv.table.number}` : "Pedidos a domicilio y para llevar"}</p>
          {tv && <button onClick={() => setWelcomed(false)} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/5 py-1 pl-1 pr-3 text-xs"><Avatar name={diner || null} /> {diner ? `Pides como ${diner}` : "Escribe tu nombre"} <Pencil size={12} className="opacity-60" /></button>}
          {brand.welcome && <p className="mt-2 text-sm">{brand.welcome}</p>}
          {tv?.table.closed && brand.isOpen ? <p className="mt-3 rounded-xl bg-black/5 px-3 py-2 text-sm">Tu mesa aún no está abierta. Pide a tu mesero que la abra para ordenar desde aquí. Mientras, puedes ver la carta o llamarlo.</p> : !canOrder && <p className="mt-3 rounded-xl bg-black/5 px-3 py-2 text-sm">En este momento no estamos recibiendo pedidos. Puedes ver la carta.</p>}
          {mode === "delivery" && (data as DeliveryView).delivery.hours && <p className="mt-2 text-xs opacity-70">Horario: {(data as DeliveryView).delivery.hours}{(data as DeliveryView).delivery.zones ? ` · Zonas: ${(data as DeliveryView).delivery.zones}` : ""}</p>}
        </div>
        </>}
        <div className="px-4">

          {tv && calls.length > 0 && (
            <button onClick={() => setSheet("waiter")} className={`mt-3 flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-sm ${M ? "bg-[#07384c] text-[#eae3dd]" : "bg-amber-50 text-amber-900 ring-1 ring-amber-200"}`}>
              <Bell size={16} className="shrink-0 animate-pulse" />
              <span className="min-w-0 flex-1 truncate">Avisamos al mesero · {callLabel(calls[0].reason)}{calls.length > 1 ? ` y ${calls.length - 1} más` : ""}</span>
              <b className="font-mono"><Since from={calls[0].createdAt} /></b>
            </button>
          )}
          {tv && acct && acct.remaining > 0 && (
            <button onClick={() => setSheet("account")} className={`mt-3 flex w-full items-center justify-between rounded-2xl px-4 py-2.5 text-sm shadow-sm ${M ? "bg-[var(--m-paper)] text-[#07384c] ring-1 ring-[#07384c]/10" : "bg-white/80 text-ink"}`}>
              <span className="inline-flex items-center gap-2"><Receipt size={16} /> Cuenta de la mesa</span><b>{cur(acct.remaining)}</b>
            </button>
          )}
          {tv?.trivia && <div className="mt-4"><Trivia api={api} trivia={tv.trivia} /></div>}

          {M ? (
            <div className="sticky top-0 z-10 -mx-4 mt-4 flex gap-2 overflow-x-auto bg-[var(--m-bg)]/95 px-4 py-2.5 backdrop-blur [scrollbar-width:none]">
              {[{ id: null as string | null, name: "Todo" }, ...categories].map((c) => {
                const on = cat === c.id;
                return <button key={c.id ?? "all"} onClick={() => setCat(c.id)} className={`m-display shrink-0 rounded-full border-2 px-3.5 pb-1 pt-1.5 text-[0.95rem] leading-none transition ${on ? "border-[var(--m-red)] bg-[var(--m-red)] text-white" : "border-[#07384c]/15 text-[#07384c]"}`}>{c.name}</button>;
              })}
            </div>
          ) : (
          <div className="sticky top-0 z-10 -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 py-2" style={{ background: theme.bg }}>
            <button onClick={() => setCat(null)} className="shrink-0 rounded-full px-3 py-1.5 text-sm" style={!cat ? { background: brand.primaryColor, color: "white" } : { background: "rgba(127,127,127,.15)" }}>Todos</button>
            {menu.categories.map((c) => <button key={c.id} onClick={() => setCat(c.id)} className="shrink-0 rounded-full px-3 py-1.5 text-sm" style={cat === c.id ? { background: brand.primaryColor, color: "white" } : { background: "rgba(127,127,127,.15)" }}>{c.name}</button>)}
          </div>
          )}
          {!cat && top.length > 0 && M && <>
            <MorrosTitle>{topTitle}</MorrosTitle>
            <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">{top.map((p) => (
              <div key={p.id} role="button" tabIndex={0} onClick={() => openDish(p, top)} onKeyDown={(e) => e.key === "Enter" && openDish(p, top)}
                className="relative h-60 w-[42%] max-w-[11.5rem] shrink-0 cursor-pointer snap-start overflow-hidden rounded-[22px] bg-[#07384c] text-white shadow-[0_14px_30px_-16px_rgba(28,23,20,.7)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.photoUrl && <img src={p.photoUrl} alt="" className="absolute inset-0 size-full object-cover" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                <span className="m-display absolute right-2.5 top-2.5 rounded-full bg-[var(--m-red)] px-2.5 pb-0.5 pt-1 text-sm">{cur(p.price)}</span>
                <span className="m-display m-tag absolute bottom-14 left-0 max-w-[92%] bg-[var(--m-paper)] py-1.5 pl-3 pr-5 text-[1rem] leading-none text-[#07384c]">{p.name}</span>
                {canOrder && <button type="button" aria-label={`Agregar ${p.name}`} onClick={(e) => { e.stopPropagation(); tap(p); }} className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full bg-[var(--m-red)] text-white shadow-lg"><Plus size={18} strokeWidth={2.6} /></button>}
              </div>
            ))}</div>
          </>}
          {!cat && top.length > 0 && !M && <>
            <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wider opacity-70">{topTitle}</p>
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">{top.map((p) => (
              <div key={p.id} role="button" tabIndex={0} onClick={() => openDish(p, top)} onKeyDown={(e) => e.key === "Enter" && openDish(p, top)}
                className="relative h-52 w-40 shrink-0 cursor-pointer snap-start overflow-hidden rounded-2xl text-white" style={{ background: brand.primaryColor }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.photoUrl && <img src={p.photoUrl} alt="" className="absolute inset-0 size-full object-cover" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-3 pr-12"><p className="font-semibold leading-tight">{p.name}</p><p className="text-sm font-semibold opacity-90">{cur(p.price)}</p></div>
                {canOrder && <button type="button" aria-label={`Agregar ${p.name}`} onClick={(e) => { e.stopPropagation(); tap(p); }} className="absolute bottom-3 right-3 grid size-8 place-items-center rounded-full text-white" style={{ background: brand.primaryColor }}><Plus size={16} /></button>}
              </div>
            ))}</div>
          </>}
          {!cat && tv && again.length > 0 && <>
            {M ? <MorrosTitle small>Pedir otra vez</MorrosTitle> : <p className="mb-2 mt-5 flex items-center gap-1.5 text-xs font-bold tracking-wider opacity-70"><RotateCcw size={13} /> PEDIR OTRA VEZ</p>}
            <div className="space-y-2">{again.map(({ p, who }) => (
              <div key={p.id} className="flex items-center gap-3 rounded-2xl p-2.5" style={{ background: "rgba(127,127,127,.08)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.photoUrl ? <img src={p.photoUrl} alt="" className="size-12 shrink-0 rounded-xl object-cover" /> : null}
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{p.name}</span><span className="block text-xs opacity-70">{who ? `Lo pidió ${who}` : "Ya lo pidieron en tu mesa"} · {cur(p.price)}</span></span>
                {canOrder && <button type="button" onClick={() => tap(p)} className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-white" style={{ background: brand.primaryColor }}>Pedir otra vez</button>}
              </div>
            ))}</div>
          </>}
          {!cat && favList.length > 0 && <>
            {M ? <MorrosTitle small>Tus favoritos</MorrosTitle> : <p className="mb-2 mt-5 flex items-center gap-1.5 text-xs font-bold tracking-wider opacity-70"><Heart size={13} /> TUS FAVORITOS</p>}
            <div className={M ? "divide-y divide-dashed divide-[#07384c]/15" : "space-y-2"}>{favList.map((p) => <Product key={p.id} p={p} list={favList} />)}</div>
          </>}
          {categories.filter((c) => !cat || c.id === cat).map((c) => {
            const ps = visible.filter((p) => p.categoryId === c.id);
            return ps.length ? <section key={c.id}>{M ? <MorrosTitle>{c.name}</MorrosTitle> : <p className="mb-2 mt-5 text-xs font-bold uppercase tracking-wider opacity-70">{c.name}</p>}<div className={M ? "divide-y divide-dashed divide-[#07384c]/15" : "space-y-2"}>{ps.map((p) => <Product key={p.id} p={p} list={ps} />)}</div></section> : null;
          })}
        </div>
      </div>

      {(count > 0 || active) && (
        <div className={`fixed inset-x-0 z-20 space-y-2 px-4 ${tv ? "bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+4.75rem)]" : "bottom-0 py-4"}`}>
          {active && (
            <button onClick={() => setSheet("orders")} className="mx-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left text-sm text-ink shadow-xl ring-1 ring-black/5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full text-white" style={{ background: brand.primaryColor }}><ChefHat size={18} /></span>
              <span className="min-w-0 flex-1"><b>Pedido #{active.number} · {STAGES[active.stage]}</b><span className="block truncate text-xs text-muted">{STAGE_HINT[active.stage]}</span></span>
              <span className="text-xs font-semibold" style={{ color: brand.primaryColor }}>Ver</span>
            </button>
          )}
          {count > 0 && (
          <button onClick={() => setSheet("cart")} className={`mx-auto flex w-full max-w-md items-center justify-between rounded-2xl px-5 py-4 font-semibold text-white shadow-xl ${M ? "m-display text-lg" : ""}`} style={{ background: M ? "#f12736" : brand.primaryColor }}>
            <span className="flex items-center gap-2"><ShoppingBag size={18} /> {tv ? "Pedido de la mesa" : "Ver pedido"} ({count})</span><span>{cur(total)}</span>
          </button>
          )}
        </div>
      )}

      {detail && viewer && (
        <DishViewer list={viewer.ids.map((id) => byId.get(id)).filter((x): x is MenuProduct => !!x)} index={viewer.i} onIndex={(i) => setViewer({ ...viewer, i })} onClose={() => setViewer(null)}
          category={catName(detail.categoryId)} color={M ? "#f12736" : brand.primaryColor} morros={M} canAdd={canOrder} onAdd={(x) => tap(x)} fav={favs.includes(detail.id)} onFav={() => toggleFav(detail.id)}
          price={(x) => (x.isAvailable ? cur(x.price) : "Agotado")}>
          <p className={M ? "m-display text-2xl text-[var(--m-red)]" : "text-lg font-semibold"}>{detail.isAvailable ? cur(detail.price) : "Agotado"} {detail.compareAtPrice ? <s className="ml-1 text-sm text-muted">{cur(detail.compareAtPrice)}</s> : null} {detail.spicyLevel ? "🌶".repeat(detail.spicyLevel) : ""}</p>
          {detail.rating && <p className="mt-1 flex items-center gap-2 text-sm"><Stars value={detail.rating.avg} size={14} /> <span className="font-medium">{detail.rating.avg.toFixed(1)}</span> <span className="text-muted">· {detail.rating.count} {detail.rating.count === 1 ? "reseña" : "reseñas"}</span></p>}
          {detail.description && <p className={M ? "m-serif mt-2 text-[1.2rem] leading-snug text-[var(--m-text)]" : "mt-2 text-sm text-muted"}>{detail.description}</p>}
          {!!detail.ingredients?.length && <><p className={M ? "m-display mt-5 text-base text-[#07384c]" : "label mt-4"}>Ingredientes</p><div className={`flex flex-wrap gap-1.5 ${M ? "mt-2" : ""}`}>{detail.ingredients.map((i) => <span key={i} className={M ? "m-serif rounded-full bg-[var(--m-paper)] px-3 py-1 text-[1.05rem] text-[var(--m-text)] ring-1 ring-[#07384c]/10" : "chip bg-soft py-1"}>{i}</span>)}</div></>}
          {brand.instagramUrl && <InstagramLink url={brand.instagramUrl} morros={M} video={!!detail.videoUrl} />}
          {!!detail.allergens?.length && <p className="mt-3 text-xs text-muted">Contiene: {detail.allergens.map((a) => ALLERGEN[a] ?? a).join(", ")}</p>}
          {tv?.reviewableProductIds?.includes(detail.id) && !rated.includes(detail.id) && <RateProduct api={api} productId={detail.id} onDone={() => { setRated([...rated, detail.id]); reload(); }} />}
          {!!detail.rating?.recent.length && (
            <div className="mt-4">
              <p className="label">Lo que dicen otros comensales</p>
              <div className="space-y-2">{detail.rating.recent.map((r, i) => (
                <div key={i} className="rounded-2xl bg-soft p-3 text-sm">
                  <p className="flex items-center justify-between gap-2 font-medium"><span>{r.authorName ?? "Comensal"}</span><Stars value={r.rating} /></p>
                  <p className="mt-0.5 text-muted">{r.comment}</p>
                </div>
              ))}</div>
            </div>
          )}
        </DishViewer>
      )}

      {searching && <SearchOverlay products={menu.products} categories={menu.categories} theme={theme} onClose={() => setSearching(false)} render={(p, list) => <Product key={p.id} p={p} list={list} />} />}
      {tv && <BottomNav dark={M} active={navActive} color={M ? "#f12736" : brand.primaryColor} onTab={onTab} badges={{ orders: !!active, waiter: calls.length > 0, account: !!acct && acct.remaining > 0 }} />}
      {sheet === "wifi" && tv?.wifi && <Sheet title="WiFi de la mesa" onClose={() => setSheet(null)}><WifiBox name={tv.wifi.name} password={tv.wifi.password} /></Sheet>}

      {picking && (
        <Sheet title={picking.name} onClose={() => setPicking(null)}>
          {!!picking.variants.length && <><p className="label">Tamaño</p><div className="mb-4 space-y-1.5">{picking.variants.map((v) => <label key={v.id} className="flex items-center justify-between rounded-xl bg-soft px-3 py-2 text-sm"><span className="flex items-center gap-2"><input type="radio" checked={pick.variantId === v.id} onChange={() => setPick({ ...pick, variantId: v.id })} /> {v.name}</span>{Number(v.priceDelta) ? `+${cur(v.priceDelta)}` : ""}</label>)}</div></>}
          {!!picking.modifiers.length && <><p className="label">Extras</p><div className="mb-4 space-y-1.5">{picking.modifiers.map((m) => <label key={m.id} className="flex items-center justify-between rounded-xl bg-soft px-3 py-2 text-sm"><span className="flex items-center gap-2"><input type="checkbox" checked={pick.modifierIds.includes(m.id)} onChange={(e) => setPick({ ...pick, modifierIds: e.target.checked ? [...pick.modifierIds, m.id] : pick.modifierIds.filter((x) => x !== m.id) })} /> {m.name}</span>{Number(m.priceDelta) ? `+${cur(m.priceDelta)}` : ""}</label>)}</div></>}
          <button className="btn btn-primary w-full" onClick={() => { add(picking, pick); setPicking(null); }}>Agregar · {cur(lineUnit(picking, pick))}</button>
        </Sheet>
      )}

      {sheet === "cart" && tv && (
        <Sheet title="Pedido de la mesa" onClose={() => setSheet(null)}>
          {!shared.length ? <p className="text-sm text-muted">Aún no hay platos. Agrega desde la carta; todos en la mesa verán lo mismo aquí.</p> : (
            <ul className="mb-3 divide-y divide-line">{shared.map((l) => {
              const p = byId.get(l.productId);
              return (
                <li key={l.id} className="py-3">
                  <div className="flex items-start gap-2.5">
                    <Avatar name={l.dinerName} />
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-semibold leading-tight">{p?.name ?? "Plato no disponible"}{p && l.variantId ? ` (${p.variants.find((v) => v.id === l.variantId)?.name})` : ""}</p>
                      <p className="text-xs text-muted">{l.dinerName ?? "Alguien de la mesa"}{p ? ` · ${cur(lineUnit(p, l) * l.qty)}` : ""}</p>
                      {p && l.modifierIds.length > 0 && <p className="text-xs text-muted">{l.modifierIds.map((id) => p.modifiers.find((m) => m.id === id)?.name).join(", ")}</p>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button className="rounded-full bg-soft p-1" aria-label="Quitar uno" onClick={() => patchLine(l.id, { qty: l.qty - 1 })}><Minus size={14} /></button>
                      <span className="w-5 text-center text-sm">{l.qty}</span>
                      <button className="rounded-full bg-soft p-1" aria-label="Agregar uno" disabled={l.qty >= 20} onClick={() => patchLine(l.id, { qty: l.qty + 1 })}><Plus size={14} /></button>
                    </div>
                  </div>
                  <input key={`${l.id}:${l.notes ?? ""}`} className="input ml-9 mt-2 h-8 w-[calc(100%-2.25rem)] text-xs" placeholder="¿Alguna indicación? (sin cebolla…)" maxLength={200} defaultValue={l.notes ?? ""}
                    onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (l.notes ?? null)) patchLine(l.id, { notes: v }); }} aria-label={`Indicación para ${p?.name ?? "el plato"}`} />
                </li>
              );
            })}</ul>
          )}
          <p className="mb-3 flex items-center gap-1.5 text-xs text-muted"><Users size={14} /> Todos en la mesa ven este pedido y pueden ajustarlo. Se manda a cocina una sola vez.</p>
          <div className="mb-3 flex justify-between font-semibold"><span>Total</span><span>{cur(total)}</span></div>
          <button className="btn btn-primary w-full" disabled={busy || !canOrder || !shared.length} onClick={sendShared}>Enviar a cocina</button>
        </Sheet>
      )}

      {sheet === "cart" && !tv && (
        <Sheet title="Tu pedido" onClose={() => setSheet(null)}>
          <ul className="mb-4 space-y-3">{cart.map((l) => {
            const p = byId.get(l.productId)!;
            return (
              <li key={l.key} className="space-y-1">
                <div className="flex items-center gap-2 text-sm">
                  <span className="flex-1"><b>{p.name}</b>{l.variantId ? ` (${p.variants.find((v) => v.id === l.variantId)?.name})` : ""}{l.modifierIds.length ? <span className="block text-xs text-muted">{l.modifierIds.map((id) => p.modifiers.find((m) => m.id === id)?.name).join(", ")}</span> : null}</span>
                  <button className="rounded-full bg-soft p-1" aria-label="Quitar uno" onClick={() => setCart(cart.flatMap((x) => (x.key !== l.key ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : [])))}><Minus size={14} /></button>
                  <span className="w-5 text-center">{l.qty}</span>
                  <button className="rounded-full bg-soft p-1" aria-label="Agregar uno" onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty + 1 } : x)))}><Plus size={14} /></button>
                </div>
                <input className="input h-8 text-xs" placeholder="¿Alguna indicación? (sin cebolla…)" maxLength={200} value={l.notes} onChange={(e) => setCart(cart.map((x) => (x.key === l.key ? { ...x, notes: e.target.value } : x)))} />
              </li>
            );
          })}</ul>
          {mode === "delivery" && (
            <div className="mb-4 space-y-2">
              <div className="grid grid-cols-2 gap-2">{[["delivery", "A domicilio"], ["takeaway", "Para llevar"]].map(([k, l]) => <button key={k} onClick={() => setCustomer({ ...customer, channel: k })} className={`rounded-xl py-2 text-sm ${customer.channel === k ? "bg-brand text-white" : "bg-soft"}`}>{l}</button>)}</div>
              <input className="input" placeholder="Tu nombre" value={customer.customerName} onChange={(e) => setCustomer({ ...customer, customerName: e.target.value })} />
              <input className="input" placeholder="Celular / WhatsApp" inputMode="tel" value={customer.customerPhone} onChange={(e) => setCustomer({ ...customer, customerPhone: e.target.value })} />
              {customer.channel === "delivery" && <input className="input" placeholder="Dirección de entrega" value={customer.address} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} />}
              {customer.channel === "delivery" && Number((data as DeliveryView).delivery.fee) > 0 && <p className="hint">Envío: {cur((data as DeliveryView).delivery.fee)}</p>}
            </div>
          )}
          <div className="mb-3 flex justify-between font-semibold"><span>Subtotal</span><span>{cur(total)}</span></div>
          <button className="btn btn-primary w-full" disabled={busy || !canOrder || (mode === "delivery" && (!customer.customerName || !customer.customerPhone || (customer.channel === "delivery" && !customer.address)))} onClick={sendOrder}>Confirmar pedido</button>
        </Sheet>
      )}

      {sheet === "done" && (
        <Sheet title="¡Pedido recibido!" onClose={() => setSheet(null)}>
          <p className="mb-4">Tu pedido <b>#{doneNumber}</b> {tv ? "ya llegó al restaurante." : "ya está en la cocina."}</p>
          {mode === "delivery" && data.paymentMethods.length > 0 && <><p className="label">Cómo pagar</p><div className="space-y-2">{data.paymentMethods.map((m, i) => <PaymentDetails key={i} m={m} />)}</div></>}
          {tv && <p className="-mt-2 mb-2 text-sm text-muted">Aquí mismo ves en vivo cómo avanza.</p>}
          <button className="btn btn-primary mt-4 w-full" onClick={() => setSheet(tv ? "orders" : null)}>{tv ? "Seguir mi pedido" : "Listo"}</button>
        </Sheet>
      )}

      {sheet === "waiter" && tv && (
        <Sheet title="¿Qué necesitas?" onClose={() => setSheet(null)}>
          <p className="-mt-2 mb-3 text-sm text-muted">Le avisamos a tu mesero al instante.</p>
          <div className="grid grid-cols-2 gap-2">
            {CALL_OPTIONS.map((o) => {
              const waiting = calls.find((c) => c.reason === o.reason);
              return (
                <button key={o.reason} disabled={busy || !!waiting} className="flex flex-col items-start gap-2 rounded-2xl bg-soft p-3 text-left disabled:opacity-60"
                  onClick={async () => {
                    const okSent = await act(() => request(`${api}/call`, "POST", { reason: o.reason }), o.reason === "bill" ? "Pediste la cuenta" : "Avisamos al mesero");
                    if (okSent) { setCalls((c) => [...c, { reason: o.reason, createdAt: new Date().toISOString() }]); setSheet(null); }
                  }}>
                  <span className="grid size-9 place-items-center rounded-full text-white" style={{ background: brand.primaryColor }}><o.icon size={18} /></span>
                  <span className="text-sm font-semibold leading-tight">{o.label}</span>
                  <span className="text-xs text-muted">{waiting ? <>Esperando · <Since from={waiting.createdAt} /></> : o.hint}</span>
                </button>
              );
            })}
          </div>
          {calls.length > 0 && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Tu mesero ya tiene el aviso. Cuando lo atienda, el contador desaparece.</p>}
        </Sheet>
      )}

      {sheet === "orders" && tv && (
        <Sheet title="Pedidos de la mesa" onClose={() => setSheet(null)}>
          {!tracking.length ? <p className="text-sm text-muted">Aún no hay pedidos. Lo que envíes a la cocina aparece aquí y avanza en vivo.</p> : (
            <ul className="space-y-3">{[...tracking].reverse().map((o) => (
              <li key={o.id} className="rounded-2xl bg-soft p-3">
                <p className="mb-3 flex justify-between text-sm"><b>Pedido #{o.number}</b><span className="text-muted">{hhmm(o.times.sent)}</span></p>
                <Timeline o={o} color={brand.primaryColor} />
                <ul className="mt-3 space-y-0.5 border-t border-line pt-2 text-sm">{o.items.map((i, k) => (
                  <li key={k}>{i.qty}× {i.name}{i.variantName ? ` (${i.variantName})` : ""}{i.dinerName ? <span className="text-xs text-muted"> · {i.dinerName}</span> : null}</li>
                ))}</ul>
              </li>
            ))}</ul>
          )}
          <button className="btn btn-ghost mt-4 w-full" onClick={() => setSheet("account")}>Ver mi cuenta</button>
        </Sheet>
      )}

      {sheet === "account" && tv && (
        <Sheet title={`Cuenta · Mesa ${tv.table.number}`} onClose={() => setSheet(null)}>
          {!acct?.orders.length ? <p className="text-sm text-muted">Aún no hay pedidos en esta mesa.</p> : (
            <>
              {acct.orders.map((o) => (
                <div key={o.number} className="mb-3 rounded-2xl bg-soft p-3 text-sm">
                  <p className="mb-1 flex justify-between font-medium"><span>Pedido #{o.number}</span><span>{ORDER_STATUS[o.status]}</span></p>
                  {o.items.map((i, k) => <p key={k} className="flex justify-between gap-2"><span>{i.qty}× {i.name}{i.variantName ? ` (${i.variantName})` : ""}{i.dinerName ? <span className="text-xs text-muted"> · {i.dinerName}</span> : null}</span><span>{cur(i.lineTotal)}</span></p>)}
                </div>
              ))}
              <div className="mb-4 space-y-0.5">
                <p className="flex justify-between text-sm"><span>Total</span><span>{cur(acct.total)}</span></p>
                {acct.paid > 0 && <p className="flex justify-between text-sm text-green-700"><span>Ya pagado</span><span>− {cur(acct.paid)}</span></p>}
                <p className="flex justify-between text-lg font-bold"><span>Falta por pagar</span><span>{cur(acct.remaining)}</span></p>
              </div>
              {myLast?.status === "pending" ? <button className="w-full rounded-xl bg-amber-50 px-3 py-2 text-left text-sm text-amber-800" onClick={() => setSheet("pay")}>Tu pago de {cur(Number(myLast.amount) + Number(myLast.tip))} está por confirmar. Ver</button>
              : acct.payStatus === "claimed" ? <p className="rounded-xl bg-violet-50 px-3 py-2 text-sm text-violet-800">Avisaste que pagaste. El mesero lo confirma en un momento.</p> : (
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => request(`${api}/bill`, "POST", {}), "Pediste la cuenta")}>Pedir la cuenta</button>
                  <button className="btn btn-primary" onClick={() => setSheet("pay")}>Pagar</button>
                </div>
              )}
              {tv.loyalty && (
                <div className="mt-4 rounded-2xl bg-soft p-3">
                  <p className="text-sm font-semibold">Suma puntos con esta cuenta</p>
                  <div className="mt-2 flex gap-2">
                    <input className="input h-9" placeholder="Tu celular o código de tarjeta" value={cardId} onChange={(e) => setCardId(e.target.value)} />
                    <button className="btn btn-primary btn-sm" disabled={busy || cardId.trim().length < 4} onClick={() => act(async () => { const r = await request<{ linked: number }>(`${api}/loyalty`, "POST", { identifier: cardId.trim() }); toast(r.linked ? "Listo: sumarás puntos al pagar" : "No hay pedidos pendientes por ligar", r.linked ? "success" : "info"); setCardId(""); })}>Sumar</button>
                  </div>
                  <a href={`/c/${tv.loyalty.orgSlug}`} target="_blank" rel="noreferrer" className="mt-2 block text-xs underline">¿No tienes tarjeta? Créala gratis</a>
                </div>
              )}
              {(() => {
                const toRate = (tv.reviewableProductIds ?? []).filter((id) => !rated.includes(id)).map((id) => byId.get(id)).filter((p): p is MenuProduct => !!p);
                return toRate.length ? (
                  <div className="mt-4 rounded-2xl bg-soft p-3">
                    <p className="text-sm font-semibold">Califica tus platos</p>
                    <p className="mb-2 text-xs text-muted">Tu reseña ayuda a otros comensales a elegir.</p>
                    <div className="flex flex-wrap gap-2">{toRate.map((p) => <button key={p.id} className="chip bg-white py-1.5" onClick={() => { setSheet(null); setDetail(p); }}><Star size={12} className="text-amber-500" /> {p.name}</button>)}</div>
                  </div>
                ) : null;
              })()}
              <button className="mt-3 w-full text-sm text-muted underline" onClick={() => setSheet("review")}>Calificar el servicio</button>
            </>
          )}
        </Sheet>
      )}

      {sheet === "pay" && tv && acct && (
        <Sheet title="Pagar" onClose={() => { setSheet(acct.orders.length ? "account" : null); setChangingPay(false); }}>
          {myLast?.status === "pending" && !changingPay ? <PayWaiting p={myLast} cur={cur} onChange={() => setChangingPay(true)} />
            : myLast?.status === "confirmed" && !changingPay && Date.now() - new Date(myLast.resolvedAt ?? myLast.createdAt).getTime() < 30 * 60_000 ? (
              <>
                <PayDone p={myLast} cur={cur} onReview={() => setSheet("review")} />
                {acct.remaining > 0 && <button className="mt-3 w-full text-sm text-muted underline" onClick={() => setChangingPay(true)}>Faltan {cur(acct.remaining)} en la mesa · pagar otra parte</button>}
              </>
            ) : !acct.remaining ? <p className="text-sm text-muted">Esta mesa no tiene nada pendiente por pagar.</p>
            : <PayFlow api={api} deviceId={device.current || deviceId()} account={acct} methods={tv.paymentMethods} diner={diner}
                setDiner={(n) => { setDiner(n); if (n.trim()) localStorage.setItem(DINER_KEY, n.trim()); }}
                cur={cur} rejected={myLast?.status === "rejected"}
                onSent={() => { setChangingPay(false); toast("Listo, avisamos al restaurante", "success"); reload(); }} />}
        </Sheet>
      )}

      {sheet === "review" && tv && (
        <Sheet title="¿Cómo estuvo todo?" onClose={() => setSheet(null)}>
          <div className="mb-3 flex justify-center gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} estrellas`} onClick={() => setReview({ ...review, rating: n })}><Star size={32} className={n <= review.rating ? "fill-amber-400 text-amber-400" : "text-line-strong"} /></button>)}</div>
          <textarea className="input mb-3" placeholder="Cuéntanos (opcional)" maxLength={500} value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} />
          <button className="btn btn-primary w-full" disabled={!review.rating || busy} onClick={async () => {
            setBusy(true);
            try {
              const r = await request<{ googleReviewUrl: string | null }>(`${api}/reviews`, "POST", review);
              toast("¡Gracias por tu opinión!", "success");
              if (r.googleReviewUrl) window.open(r.googleReviewUrl, "_blank", "noopener");
              setSheet(null); setReview({ rating: 0, comment: "" });
            } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); } finally { setBusy(false); }
          }}>Enviar</button>
        </Sheet>
      )}
    </div>
  );
}

/** Logo de Instagram (lucide ya no trae íconos de marcas). */
function InstagramIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.4" cy="6.6" r="0.6" fill="currentColor" />
    </svg>
  );
}

/** Enlace al Instagram del restaurante en la ficha del plato. */
function InstagramLink({ url, morros, video }: { url: string; morros: boolean; video: boolean }) {
  const handle = "@" + url.replace(/\/+$/, "").split("/").pop();
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      className={`mt-5 flex items-center gap-3 rounded-2xl px-4 py-3 ${morros ? "bg-[var(--m-paper)] text-[#07384c] ring-1 ring-[#07384c]/10" : "bg-soft"}`}>
      <span className={`grid size-10 shrink-0 place-items-center rounded-full text-white ${morros ? "bg-[var(--m-red)]" : "bg-ink"}`}><InstagramIcon size={19} /></span>
      <span className="min-w-0 flex-1">
        <span className={`block ${morros ? "m-display text-base" : "text-sm font-semibold"}`}>{video ? "Más videos en Instagram" : "Síguenos en Instagram"}</span>
        <span className={`block truncate ${morros ? "m-serif text-base text-[var(--m-text)]" : "text-xs text-muted"}`}>{handle}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 opacity-60" />
    </a>
  );
}
