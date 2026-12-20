"use client";
import { useState } from "react";
import { BarChart3, Download } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApi, useShell } from "@/lib/client";
import { CHANNEL, PAY_METHOD } from "@/i18n/es";
import { fmtDate, money, todayISO } from "@/lib/format";
import { Empty, Kpi, Loading, PageHeader, Tabs } from "@/components/ui/primitives";

type Report = {
  currency: string;
  range: { from: string; to: string; scope: "branch" | "org" };
  summary: { sales: number; orders: number; paidOrders: number; ticket: number; discounts: number; cancelled: number; unpaid: number };
  byDay: { date: string; sales: number; orders: number }[];
  byChannel: { channel: string; sales: number }[];
  byMethod: { method: string; sales: number }[];
  byBranch: { branchId: string; name: string; sales: number; orders: number; ticket: number }[];
  topProducts: { name: string; qty: number; sales: number }[];
  byHour: { hour: number; orders: number }[];
};

const shift = (iso: string, days: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };

function csv(rows: (string | number)[][]) {
  return rows.map((r) => r.map((c) => { const s = String(c); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n");
}

function download(r: Report, label: string) {
  const out = [
    [`Reporte de ventas ${label}`, `${r.range.from} a ${r.range.to}`],
    [],
    ["Resumen"], ["Ventas cobradas", r.summary.sales], ["Pedidos", r.summary.orders], ["Ticket promedio", r.summary.ticket], ["Descuentos", r.summary.discounts], ["Cancelados", r.summary.cancelled], ["Sin cobrar", r.summary.unpaid],
    [],
    ["Fecha", "Ventas", "Pedidos"], ...r.byDay.map((d) => [d.date, d.sales, d.orders]),
    [],
    ["Sucursal", "Ventas", "Pedidos", "Ticket promedio"], ...r.byBranch.map((b) => [b.name, b.sales, b.orders, b.ticket]),
    [],
    ["Método de pago", "Ventas"], ...r.byMethod.map((m) => [PAY_METHOD[m.method] ?? m.method, m.sales]),
    [],
    ["Canal", "Ventas"], ...r.byChannel.map((c) => [CHANNEL[c.channel] ?? c.channel, c.sales]),
    [],
    ["Plato", "Cantidad", "Ventas"], ...r.topProducts.map((p) => [p.name, p.qty, p.sales]),
  ];
  const blob = new Blob(["﻿" + csv(out)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ventas-${label}-${r.range.from}-a-${r.range.to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Breakdown({ title, rows, cur }: { title: string; rows: { label: string; value: number; extra?: string }[]; cur: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="card">
      <p className="mb-3 font-semibold">{title}</p>
      {!rows.length ? <p className="text-sm text-muted">Sin datos en este rango.</p> : (
        <ul className="space-y-2 text-sm">
          {rows.map((r) => (
            <li key={r.label}>
              <div className="flex justify-between gap-2"><span className="truncate">{r.label}{r.extra && <span className="ml-1 text-xs text-muted">{r.extra}</span>}</span><b>{money(r.value, cur)}</b></div>
              <div className="mt-1 h-1.5 rounded-full bg-soft"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${(r.value / max) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Reportes() {
  const s = useShell();
  const today = todayISO();
  const [from, setFrom] = useState(shift(today, -29));
  const [to, setTo] = useState(today);
  const owner = s.role === "owner";
  const [scope, setScope] = useState<"branch" | "org">("branch");
  const { data: r, error } = useApi<Report>(`reports/sales?from=${from}&to=${to}&scope=${scope}`);
  const cur = r?.currency ?? "MXN";
  const label = scope === "org" ? "todas-las-sucursales" : s.branch;
  const preset = (days: number) => { setFrom(shift(today, -(days - 1))); setTo(today); };
  return (
    <>
      <PageHeader icon={BarChart3} title="Reportes" subtitle="Ventas cobradas por fecha de cobro. Pedidos por fecha en que se crearon.">
        {r && <button className="btn btn-secondary" onClick={() => download(r, label)}><Download size={16} /> Descargar CSV</button>}
      </PageHeader>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-sm">Desde<input className="input mt-1 h-9" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
        <label className="text-sm">Hasta<input className="input mt-1 h-9" type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        <div className="flex gap-1">
          <button className="btn btn-ghost btn-sm" onClick={() => preset(1)}>Hoy</button>
          <button className="btn btn-ghost btn-sm" onClick={() => preset(7)}>7 días</button>
          <button className="btn btn-ghost btn-sm" onClick={() => preset(30)}>30 días</button>
        </div>
        {owner && <div className="ml-auto"><Tabs value={scope} onChange={setScope} options={[{ value: "branch", label: "Esta sucursal" }, { value: "org", label: "Todas las sucursales" }]} /></div>}
      </div>
      {error ? <Empty>{error.message}</Empty> : !r ? <Loading /> : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Ventas cobradas" value={money(r.summary.sales, cur)} />
            <Kpi label="Pedidos" value={r.summary.orders} hint={`${r.summary.cancelled} cancelados`} tone="slate" />
            <Kpi label="Ticket promedio" value={money(r.summary.ticket, cur)} tone="green" />
            <Kpi label="Sin cobrar" value={money(r.summary.unpaid, cur)} hint={`Descuentos ${money(r.summary.discounts, cur)}`} tone="amber" />
          </div>
          <section className="card">
            <p className="mb-3 font-semibold">Ventas por día</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.byDay}>
                  <XAxis dataKey="date" tickFormatter={(v) => fmtDate(v)} tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                  <YAxis tickFormatter={(v) => money(v, cur)} tickLine={false} axisLine={false} fontSize={11} width={80} />
                  <Tooltip formatter={(v) => money(Number(v), cur)} labelFormatter={(l) => fmtDate(String(l), { weekday: "long", day: "numeric", month: "short" })} />
                  <Bar dataKey="sales" name="Ventas" fill="var(--brand-500)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <div className="grid gap-4 lg:grid-cols-3">
            {scope === "org" && <Breakdown title="Por sucursal" cur={cur} rows={r.byBranch.map((b) => ({ label: b.name, value: b.sales, extra: `${b.orders} pedidos` }))} />}
            <Breakdown title="Por método de pago" cur={cur} rows={r.byMethod.map((m) => ({ label: PAY_METHOD[m.method] ?? m.method, value: m.sales }))} />
            <Breakdown title="Por canal" cur={cur} rows={r.byChannel.map((c) => ({ label: CHANNEL[c.channel] ?? c.channel, value: c.sales }))} />
            <Breakdown title="Platos más vendidos" cur={cur} rows={r.topProducts.slice(0, 10).map((p) => ({ label: p.name, value: p.sales, extra: `× ${p.qty}` }))} />
          </div>
          <section className="card">
            <p className="mb-3 font-semibold">Pedidos por hora</p>
            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.byHour.filter((h) => h.hour >= 6)}>
                  <XAxis dataKey="hour" tickFormatter={(h) => `${h}h`} tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} width={30} />
                  <Tooltip formatter={(v) => [`${v} pedidos`, ""]} labelFormatter={(h) => `${h}:00`} />
                  <Bar dataKey="orders" fill="var(--brand-500)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
