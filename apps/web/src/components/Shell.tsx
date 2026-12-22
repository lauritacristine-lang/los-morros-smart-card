"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import {
  Bell, Bike, BookOpen, Boxes, ChefHat, ChevronDown, ClipboardList, Clock, HandCoins, Home, LayoutGrid, LifeBuoy, LogOut, Menu as MenuIcon,
  PenLine, QrCode, Search, Settings, ToggleRight, Trophy, Wallet, CalendarDays, X, Store, Gift, Building2, ShieldCheck, BarChart3,
} from "lucide-react";
import { useApi, useAction, useShell } from "@/lib/client";
import { NAV, type NavKey } from "@/lib/nav";
import { ROLE } from "@/i18n/es";
import { ago } from "@/lib/format";
import { signOutAction } from "@/app/actions";
import { Modal } from "./ui/primitives";
import { PendingPaymentsPanel } from "./PendingPayments";

const ICONS: Record<NavKey, typeof Home> = {
  inicio: Home, pedidos: ClipboardList, tomar: PenLine, domicilios: Bike, caja: Wallet, mostrador: Store, reportes: BarChart3, salon: LayoutGrid, cocina: ChefHat, mesas: QrCode,
  menu: BookOpen, fidelizacion: Gift, trivia: Trophy, reservas: CalendarDays, inventario: Boxes, turnos: Clock, ajustes: Settings, sucursales: Building2, modulos: ToggleRight, ayuda: LifeBuoy,
};

function useBase() {
  const s = useShell();
  return `/${s.org}/${s.branch}`;
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const s = useShell();
  const base = useBase();
  const path = usePathname();
  const items = NAV.filter((n) => (s.nav as string[]).includes(n.key));
  const name = s.branding?.displayName ?? s.org;
  const current = s.branches.find((b) => b.orgSlug === s.org && b.branchSlug === s.branch);
  const initials = (s.user.name || s.user.email).split(/[\s@.]/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <div className="flex h-full flex-col">
      <Link href={base} onClick={onNavigate} className="flex items-center gap-3 px-5 pb-4 pt-5">
        {s.branding?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.branding.logoUrl} alt="" className="size-10 rounded-xl object-cover" />
        ) : (
          <div className="grid size-10 place-items-center rounded-xl bg-brand text-sm font-bold text-white">{name.slice(0, 2).toUpperCase()}</div>
        )}
        <div className="min-w-0">
          <p className="truncate font-semibold leading-tight">{name}</p>
          <p className="truncate text-xs text-muted">{current?.branchName ?? s.branch}</p>
        </div>
      </Link>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-4 pb-4" aria-label="Secciones">
        {items.map((n) => {
          const href = n.path ? `${base}/${n.path}` : base;
          const active = n.path ? path === href || path.startsWith(`${href}/`) : path === base;
          const Icon = ICONS[n.key];
          return (
            <Link key={n.key} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
              className={`flex h-[var(--h-nav-item,43px)] items-center gap-3 rounded-[var(--r-nav)] px-3.5 text-[15px] font-medium transition ${active ? "bg-brand-50 text-brand" : "text-nav hover:bg-soft"}`}>
              <Icon size={18} /> {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="m-4 mt-0 flex items-center gap-3 rounded-[var(--r-panel)] bg-soft/80 p-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-semibold text-brand-ink">{initials || "?"}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{s.user.name || s.user.email}</p>
          <p className="text-xs text-muted">{ROLE[s.role]}</p>
        </div>
        <form action={signOutAction}>
          <button className="rounded-lg p-1.5 text-muted hover:bg-surface" aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={16} /></button>
        </form>
      </div>
    </div>
  );
}

type SearchResult = { products: { id: string; name: string }[]; tables: { id: string; number: number; status: string }[]; orders: { id: string; number: number; status: string; customerName: string | null }[] };

function SearchBox() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const base = useBase();
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const { data } = useApi<SearchResult>(debounced ? `search?q=${encodeURIComponent(debounced)}` : null);
  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-10 w-full max-w-md items-center gap-2 rounded-full bg-surface px-4 text-sm text-muted shadow-[0_0_0_1px_var(--border)]">
        <Search size={16} /> <span className="flex-1 text-left">Buscar platos, mesas o pedidos…</span>
        <kbd className="hidden rounded-md bg-soft px-1.5 text-[11px] sm:inline">⌘K</kbd>
      </button>
      <Modal open={open} onOpenChange={setOpen} title="Buscar">
        <input autoFocus className="input mb-4" placeholder="Escribe un plato, #pedido o número de mesa" value={q} onChange={(e) => setQ(e.target.value)} />
        {data && (
          <div className="space-y-4 text-sm">
            {!data.products.length && !data.tables.length && !data.orders.length && <p className="text-muted">Sin resultados.</p>}
            {data.tables.map((t) => <button key={t.id} onClick={() => go(`${base}/salon?mesa=${t.number}`)} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-soft">Mesa {t.number}</button>)}
            {data.orders.map((o) => <button key={o.id} onClick={() => go(`${base}/pedidos?pedido=${o.id}`)} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-soft">Pedido #{o.number} {o.customerName ? `· ${o.customerName}` : ""}</button>)}
            {data.products.map((p) => <button key={p.id} onClick={() => go(`${base}/menu/${p.id}`)} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-soft">{p.name}</button>)}
          </div>
        )}
      </Modal>
    </>
  );
}

function Notifications() {
  const { data } = useApi<{ id: string; title: string; href: string | null; readAt: string | null; createdAt: string }[]>("notifications", { live: 10000 });
  const read = useAction(() => ["POST", "notifications/read"]);
  const base = useBase();
  const unread = (data ?? []).filter((n) => !n.readAt).length;
  return (
    <Dropdown.Root onOpenChange={(o) => { if (!o && unread) read.mutate(undefined); }}>
      <Dropdown.Trigger className="relative grid size-10 place-items-center rounded-full hover:bg-soft" aria-label={`Avisos: ${unread}`}>
        <Bell size={18} />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{unread}</span>}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={8} className="w-80 rounded-2xl bg-surface p-2 shadow-xl ring-1 ring-line" style={{ zIndex: "var(--z-modal)" }}>
          <p className="px-2 py-1.5 text-sm font-semibold">Avisos</p>
          {!data?.length && <p className="px-2 py-4 text-sm text-muted">Sin avisos.</p>}
          {data?.slice(0, 10).map((n) => (
            <Dropdown.Item key={n.id} asChild>
              <Link href={n.href ? `${base}/${n.href}` : base} className={`block rounded-xl px-2 py-2 text-sm outline-none hover:bg-soft ${n.readAt ? "text-muted" : ""}`}>
                {n.title}<span className="block text-xs text-muted">{ago(n.createdAt)}</span>
              </Link>
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

function BranchSwitcher() {
  const s = useShell();
  const router = useRouter();
  if (s.branches.length <= 1) return null;
  return (
    <Dropdown.Root>
      <Dropdown.Trigger className="flex h-10 items-center gap-2 rounded-full bg-surface px-3 text-sm font-medium shadow-[0_0_0_1px_var(--border)]">
        <Store size={16} /> <span className="hidden max-w-40 truncate md:inline">{s.branches.find((b) => b.orgSlug === s.org && b.branchSlug === s.branch)?.branchName}</span> <ChevronDown size={14} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={8} className="w-64 rounded-2xl bg-surface p-2 shadow-xl ring-1 ring-line" style={{ zIndex: "var(--z-modal)" }}>
          {s.branches.map((b) => (
            <Dropdown.Item key={`${b.orgSlug}/${b.branchSlug}`} onSelect={() => router.push(`/${b.orgSlug}/${b.branchSlug}`)} className="cursor-pointer rounded-xl px-2 py-2 text-sm outline-none hover:bg-soft">
              <span className="font-medium">{b.branchName}</span><span className="block text-xs text-muted">{b.orgName}</span>
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

function Header({ onMenu }: { onMenu: () => void }) {
  const s = useShell();
  const base = useBase();
  const { data } = useApi<{ claims: number }>("header", { live: 10000 });
  const [pays, setPays] = useState(false);
  return (
    <header className="sticky top-0 flex h-[var(--header-h)] items-center gap-3 bg-bg/85 px-4 backdrop-blur md:px-6" style={{ zIndex: "var(--z-header)" }}>
      <button className="grid size-10 place-items-center rounded-full hover:bg-soft lg:hidden" onClick={onMenu} aria-label="Abrir menú"><MenuIcon size={20} /></button>
      <div className="flex-1"><SearchBox /></div>
      {(s.nav as string[]).includes("caja") && (
        <>
          <button onClick={() => setPays(true)} className={`relative flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-soft ${data?.claims ? "bg-brand-50 text-brand-ink" : ""}`} aria-label={`Pagos por confirmar: ${data?.claims ?? 0}`} title="Pagos por confirmar">
            <HandCoins size={18} /><span className="hidden md:inline">Pagos</span>
            {!!data?.claims && <span className="grid min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">{data.claims}</span>}
          </button>
          <PendingPaymentsPanel open={pays} onClose={() => setPays(false)} base={base} />
        </>
      )}
      <Notifications />
      <BranchSwitcher />
    </header>
  );
}

function ClosedBanner() {
  const s = useShell();
  const { data } = useApi<{ isOpen: boolean }>("settings");
  const open = useAction(() => ["PATCH", "settings", { isOpen: true }], { success: "Restaurante abierto" });
  if (!data || data.isOpen) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-6 py-2.5 text-sm font-medium" style={{ background: "var(--brand-50)", color: "var(--brand-ink)" }}>
      <span>El restaurante está cerrado: el QR no acepta pedidos.</span>
      {s.role === "owner" || s.role === "admin" ? <button className="btn btn-primary btn-sm pill" onClick={() => open.mutate(undefined)}>Abrir ahora</button> : null}
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const path = usePathname();
  useEffect(() => setDrawer(false), [path]);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[var(--sidebar-w)] shrink-0 bg-surface lg:block">
        <Sidebar />
      </aside>
      {drawer && (
        <div className="fixed inset-0 lg:hidden" style={{ zIndex: "var(--z-drawer)" }}>
          <div className="absolute inset-0 bg-black/30" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[var(--sidebar-w)] bg-surface shadow-xl">
            <button className="absolute right-3 top-5 rounded-lg p-1" onClick={() => setDrawer(false)} aria-label="Cerrar menú"><X size={18} /></button>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <Header onMenu={() => setDrawer(true)} />
        <ClosedBanner />
        <main className="px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
