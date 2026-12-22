"use client";
/** Piezas de la carta del QR: barra de abajo, buscador, plato a pantalla completa, favoritos y WiFi. */
import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, ChevronLeft, ChevronRight, Copy, Heart, Home, Play, Plus, Receipt, ScrollText, Search, Volume2, VolumeX, X } from "lucide-react";
import type { MenuProduct } from "./OrderBuilder";
import { toast } from "./ui/toast";

const FAV_KEY = "fro-favs";

/** Favoritos de este celular (no necesitan cuenta: viven en el navegador). */
export function useFavorites() {
  const [favs, setFavs] = useState<string[]>([]);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]"); if (Array.isArray(v)) setFavs(v.filter((x) => typeof x === "string")); } catch { /* lista dañada: se empieza de cero */ }
  }, []);
  const toggle = (id: string) => {
    const had = favs.includes(id);
    const next = had ? favs.filter((x) => x !== id) : [id, ...favs].slice(0, 100);
    setFavs(next);
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
    toast(had ? "Quitado de tus favoritos" : "Guardado en tus favoritos", "success");
  };
  return { favs, toggle };
}

/** Quita acentos y mayúsculas para buscar "jalapeno" y encontrar "Jalapeño". */
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function searchProducts(products: MenuProduct[], categories: { id: string; name: string }[], q: string) {
  const n = norm(q);
  if (!n) return [];
  const cat = new Map(categories.map((c) => [c.id, norm(c.name)]));
  const words = n.split(/\s+/);
  return products.filter((p) => {
    const hay = norm([p.name, p.description ?? "", ...(p.ingredients ?? []), ...(p.tags ?? [])].join(" ")) + " " + (p.categoryId ? cat.get(p.categoryId) ?? "" : "");
    return words.every((w) => hay.includes(w));
  });
}

export type NavTab = "home" | "search" | "orders" | "waiter" | "account";
const TABS: { key: NavTab; label: string; icon: typeof Home }[] = [
  { key: "home", label: "Inicio", icon: Home },
  { key: "search", label: "Buscar", icon: Search },
  { key: "orders", label: "Pedidos", icon: ScrollText },
  { key: "waiter", label: "Mesero", icon: Bell },
  { key: "account", label: "Cuenta", icon: Receipt },
];

export function BottomNav({ active, color, badges, onTab, dark = false }: { active: NavTab; color: string; badges: Partial<Record<NavTab, boolean>>; onTab: (t: NavTab) => void; dark?: boolean }) {
  return (
    <nav aria-label="Navegación de la carta" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
      <div className={`mx-auto flex max-w-md justify-between rounded-3xl p-1.5 shadow-xl backdrop-blur ${dark ? "bg-[#07384c]/95 text-[#eae3dd] ring-1 ring-white/10" : "bg-white/95 text-ink ring-1 ring-black/5"}`}>
        {TABS.map(({ key, label, icon: Icon }) => {
          const on = active === key;
          return (
            <button key={key} type="button" onClick={() => onTab(key)} aria-current={on ? "page" : undefined}
              className="relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-medium"
              style={on ? (dark ? { background: color, color: "#fff" } : { background: `${color}1A`, color }) : { color: dark ? "rgba(234,227,221,.65)" : "#5b6170" }}>
              <Icon size={20} strokeWidth={on ? 2.4 : 2} />
              {label}
              {badges[key] && <span className={`absolute right-[calc(50%-14px)] top-1.5 size-2 rounded-full ring-2 ${dark ? "ring-[#07384c]" : "ring-white"}`} style={{ background: color }} />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function SearchOverlay({ products, categories, theme, onClose, render }: {
  products: MenuProduct[]; categories: { id: string; name: string }[]; theme: { bg: string; fg: string };
  onClose: () => void; render: (p: MenuProduct, list: MenuProduct[]) => React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const results = searchProducts(products, categories, q);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div role="dialog" aria-label="Buscar en la carta" className="fixed inset-0 z-30 overflow-y-auto pb-32" style={{ background: theme.bg, color: theme.fg }}>
      <div className="mx-auto max-w-md px-4">
        <div className="sticky top-0 flex gap-2 py-4" style={{ background: theme.bg }}>
          <label className="flex flex-1 items-center gap-2 rounded-2xl px-3" style={{ background: "rgba(127,127,127,.12)" }}>
            <Search size={18} className="opacity-60" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca un plato o ingrediente" aria-label="Buscar"
              className="h-12 w-full border-0 bg-transparent text-base shadow-none outline-none ring-0 placeholder:opacity-60 focus:ring-0" enterKeyHint="search" />
            {q && <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ("")} className="opacity-60"><X size={16} /></button>}
          </label>
          <button type="button" aria-label="Cerrar buscador" onClick={onClose} className="grid size-12 shrink-0 place-items-center rounded-2xl" style={{ background: "rgba(127,127,127,.12)" }}><X size={18} /></button>
        </div>
        {!q.trim() ? <p className="mt-10 text-center text-sm opacity-70">Busca por nombre, ingrediente o categoría.<br />Por ejemplo: «camarón», «picante» o «bebidas».</p>
          : !results.length ? <p className="mt-10 text-center text-sm opacity-70">No encontramos «{q.trim()}». Prueba con otra palabra.</p>
          : <><p className="mb-2 text-xs font-bold tracking-wider opacity-70">{results.length} {results.length === 1 ? "RESULTADO" : "RESULTADOS"}</p><div className="space-y-2">{results.map((p) => render(p, results))}</div></>}
      </div>
    </div>
  );
}

/** Plato a pantalla completa: se desliza a los lados para ver los demás de la misma lista. */
export function DishViewer({ list, index, onIndex, onClose, category, color, price, canAdd, onAdd, fav, onFav, children, morros = false }: {
  list: MenuProduct[]; index: number; onIndex: (i: number) => void; onClose: () => void; category: string | null; color: string;
  price: (p: MenuProduct) => React.ReactNode; canAdd: boolean; onAdd: (p: MenuProduct) => void; fav: boolean; onFav: () => void; children: React.ReactNode; morros?: boolean;
}) {
  const p = list[index];
  const touch = useRef<{ x: number; y: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  // Video del plato como un reel: empieza sin sonido (los navegadores no dejan otra cosa), se toca para pausar
  // y el botón de bocina activa el sonido, que se mantiene al deslizar a otro plato.
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  // Al bajar a los detalles, la barra de arriba toma fondo para no encimarse con el nombre del plato
  const [scrolled, setScrolled] = useState(false);
  const go = (d: number) => { const i = index + d; if (i >= 0 && i < list.length) { onIndex(i); setPaused(false); setProgress(0); scroller.current?.scrollTo({ top: 0 }); } };
  const togglePlay = () => { const v = video.current; if (!v) return; if (v.paused) { void v.play(); setPaused(false); } else { v.pause(); setPaused(true); } };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; }; }, []);
  if (!p) return null;
  return (
    <div ref={scroller} role="dialog" aria-label={p.name} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 40)} className="fixed inset-0 z-30 overflow-y-auto bg-black text-white">
      <div className="relative h-[100dvh] overflow-hidden"
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          const t = touch.current; touch.current = null;
          if (!t) return;
          const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
        }}>
        {p.videoUrl ? <video ref={video} key={p.id} src={p.videoUrl} poster={p.photoUrl ?? undefined} className="absolute inset-0 size-full object-cover" autoPlay muted={muted} loop playsInline
            onClick={togglePlay} onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration) setProgress(v.currentTime / v.duration); }} />
          // eslint-disable-next-line @next/next/no-img-element
          : p.photoUrl ? <img key={p.id} src={p.photoUrl} alt="" className="absolute inset-0 size-full object-cover" />
          : <div className="absolute inset-0" style={{ background: `linear-gradient(160deg, ${color}, #0A0A0A)` }} />}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/60 to-transparent" />
        {p.videoUrl && <div className="absolute inset-x-0 top-0 z-20 h-0.5 bg-white/25"><div className="h-full bg-white" style={{ width: `${progress * 100}%` }} /></div>}
        <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t ${morros ? "from-[#07384c]/95 via-[#07384c]/45" : "from-black/90 via-black/40"} to-transparent`} />
        {p.videoUrl && paused && <button type="button" aria-label="Reproducir video" onClick={togglePlay} className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/45 backdrop-blur"><Play size={30} className="ml-1 fill-current" /></button>}

        <div className={`fixed inset-x-0 top-0 z-10 transition-colors ${scrolled ? (morros ? "bg-[#07384c]/95 shadow-lg" : "bg-black/80 shadow-lg") : ""}`}><div className="mx-auto flex max-w-md items-center gap-3 p-4">
          <button type="button" aria-label="Cerrar" onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-full bg-black/40 backdrop-blur"><X size={20} /></button>
          <p className={`min-w-0 flex-1 truncate uppercase ${morros ? "m-display text-base" : "text-sm font-bold tracking-wider"}`}>{category ?? ""}</p>
          {list.length > 1 && <span className="rounded-full bg-black/40 px-2.5 py-1 text-xs font-semibold backdrop-blur">{index + 1} / {list.length}</span>}
          {p.videoUrl && <button type="button" aria-label={muted ? "Activar sonido" : "Silenciar"} aria-pressed={!muted} onClick={() => setMuted(!muted)} className="grid size-10 shrink-0 place-items-center rounded-full bg-black/40 backdrop-blur">{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>}
        </div></div>

        {list.length > 1 && <>
          <button type="button" aria-label="Plato anterior" disabled={index === 0} onClick={() => go(-1)} className="absolute left-3 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 backdrop-blur disabled:opacity-0 sm:grid"><ChevronLeft size={22} /></button>
          <button type="button" aria-label="Plato siguiente" disabled={index === list.length - 1} onClick={() => go(1)} className="absolute right-3 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 backdrop-blur disabled:opacity-0 sm:grid"><ChevronRight size={22} /></button>
        </>}

        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-md px-5 pb-[calc(max(env(safe-area-inset-bottom),0.75rem)+5.5rem)]">
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-3 py-1.5 ${morros ? "m-display text-base" : "text-sm font-bold"}`} style={{ background: color }}>{price(p)}</span>
            {canAdd && p.isAvailable && <button type="button" onClick={() => onAdd(p)} className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-1.5 text-sm font-semibold backdrop-blur">Agregar <Plus size={16} /></button>}
          </div>
          <div className="mt-2 flex items-end gap-3">
            <h2 className={`min-w-0 flex-1 uppercase leading-none ${morros ? "m-display text-[2.6rem]" : "text-3xl font-extrabold tracking-tight"}`}>{p.name} {p.spicyLevel ? <span className="text-xl">{"🌶".repeat(p.spicyLevel)}</span> : null}</h2>
            <button type="button" aria-label={fav ? "Quitar de favoritos" : "Guardar en favoritos"} aria-pressed={fav} onClick={onFav} className="grid size-12 shrink-0 place-items-center rounded-full bg-white/15 backdrop-blur">
              <Heart size={22} className={fav ? "fill-current" : ""} style={fav ? { color } : undefined} />
            </button>
          </div>
          <button type="button" onClick={() => details.current?.scrollIntoView({ behavior: "smooth" })} className="mt-3 inline-flex items-center gap-1 text-xs font-medium opacity-80">
            Ver detalles <ChevronDown size={14} />{list.length > 1 ? <span className="opacity-70"> · desliza para ver más</span> : null}
          </button>
        </div>
      </div>
      <div ref={details} className={`relative -mt-6 rounded-t-3xl px-5 pb-36 pt-6 ${morros ? "morros" : "bg-white text-ink"}`}>
        <div className="mx-auto max-w-md">{children}</div>
      </div>
    </div>
  );
}

export function WifiBox({ name, password }: { name: string; password: string | null }) {
  return (
    <>
      <div className="rounded-2xl bg-soft p-4">
        <p className="text-xs text-muted">Red</p>
        <p className="text-lg font-semibold">{name}</p>
        {password && <><p className="mt-3 text-xs text-muted">Clave</p><p className="break-all text-lg font-semibold">{password}</p></>}
      </div>
      {password && <button type="button" className="btn btn-primary mt-4 w-full" onClick={() => navigator.clipboard?.writeText(password).then(() => toast("Clave copiada", "success"), () => toast("No se pudo copiar; escríbela a mano", "error"))}><Copy size={16} /> Copiar clave</button>}
    </>
  );
}

/** Destello de ocho puntas (decoración de los títulos del estilo Los Morros). */
export function Sparkle({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round">
      <path d="M12 1.5v21M1.5 12h21M4.6 4.6l14.8 14.8M19.4 4.6 4.6 19.4" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Título de sección en cursiva dorada entre dos destellos, como en el menú impreso. */
export function MorrosTitle({ children, small = false }: { children: React.ReactNode; small?: boolean }) {
  return (
    <h2 className={`flex items-center justify-center gap-3 text-center ${small ? "mb-2 mt-7" : "mb-3 mt-9"}`}>
      <Sparkle size={small ? 16 : 22} className="shrink-0 text-[var(--m-red)]" />
      <span className={`m-script leading-[0.95] ${small ? "text-[1.9rem]" : typeof children === "string" && children.length > 18 ? "text-[1.75rem]" : typeof children === "string" && children.length > 12 ? "text-[2.2rem]" : "text-[2.6rem]"}`}>{children}</span>
      <Sparkle size={small ? 16 : 22} className="shrink-0 text-[var(--m-red)]" />
    </h2>
  );
}

/** Cinta roja con "LM", el distintivo del menú de Los Morros. */
export function LmRibbon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 74 156" aria-hidden className={className}>
      <path fill="#f12736" d="M0 0h73.4v156L36.7 134.9 0 156Z" />
      <path fill="#ffffff" d="M59 107.9h-7.7V72.7l-6.2 16.8h-4.5l-6.2-16.8v24.5l-3.9-3.7-3.8 3.6V48.1h4.4l11.8 27.2 11.8-27.2H59Zm-24.3 0H14.4V48.1h7.7v52.1h12.6Z" />
    </svg>
  );
}
