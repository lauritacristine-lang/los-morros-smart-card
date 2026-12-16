"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { request } from "@/lib/client";

type Program = { orgName: string; cardName: string; cardColor: string | null; welcomePoints: number; pointsPerUnit: number; terms: string | null; rewards: { name: string; description: string | null; cost: number }[] };

export default function Join({ params }: { params: Promise<{ org: string }> }) {
  const { org } = use(params);
  const router = useRouter();
  const [p, setP] = useState<Program | null>(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState({ name: "", phone: "", email: "", birthday: "", marketingOptIn: false, accept: false });
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState(false);
  useEffect(() => { request<Program>(`/api/v1/public/c/${encodeURIComponent(org)}`).then(setP).catch((e) => setErr(e.message)); }, [org]);
  if (err && !p) return <main className="grid min-h-screen place-items-center p-6 text-center">{err}</main>;
  if (!p) return <main className="grid min-h-screen place-items-center text-muted">Cargando…</main>;
  const color = p.cardColor ?? "#0f766e";
  const per = p.pointsPerUnit > 0 ? Math.round(1 / p.pointsPerUnit) : 0;
  return (
    <main className="mx-auto min-h-screen max-w-md p-4">
      <div className="mb-5 rounded-3xl p-6 text-white" style={{ background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 60%, black))` }}>
        <p className="text-xs uppercase tracking-widest opacity-80">{p.orgName}</p>
        <h1 className="text-2xl font-bold">{p.cardName}</h1>
        <p className="mt-2 text-sm opacity-90">{p.welcomePoints ? `Regístrate y recibe ${p.welcomePoints} puntos de bienvenida. ` : ""}{per ? `Ganas 1 punto por cada $${per}.` : ""}</p>
      </div>
      {existing ? (
        <div className="card text-center"><p className="font-semibold">Ya tienes una tarjeta con ese celular</p><p className="sub mt-1">Te la reenviamos por WhatsApp. También puedes pedirla en caja.</p></div>
      ) : (
        <form className="card space-y-3" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr("");
          try {
            const r = await request<{ existing: boolean; cardToken: string | null }>(`/api/v1/public/c/${encodeURIComponent(org)}`, "POST", { name: f.name, phone: f.phone, email: f.email || null, birthday: f.birthday || null, marketingOptIn: f.marketingOptIn });
            if (r.cardToken) router.push(`/card/${r.cardToken}`); else setExisting(true);
          } catch (x) { setErr(x instanceof Error ? x.message : "Error"); } finally { setBusy(false); }
        }}>
          <label className="block"><span className="label">Nombre</span><input className="input" required minLength={2} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="block"><span className="label">Celular (WhatsApp)</span><input className="input" required inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label className="block"><span className="label">Correo (opcional)</span><input className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label className="block"><span className="label">Cumpleaños (opcional)</span><input className="input" type="date" value={f.birthday} onChange={(e) => setF({ ...f, birthday: e.target.value })} /></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.marketingOptIn} onChange={(e) => setF({ ...f, marketingOptIn: e.target.checked })} /> Quiero recibir promociones por WhatsApp</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" required checked={f.accept} onChange={(e) => setF({ ...f, accept: e.target.checked })} /> Acepto los términos del programa y el uso de mis datos para gestionar mi tarjeta.</label>
          {p.terms && <p className="hint whitespace-pre-line">{p.terms}</p>}
          {err && <p className="text-sm text-danger">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy} style={{ background: color }}>Crear mi tarjeta</button>
        </form>
      )}
      {p.rewards.length > 0 && (
        <section className="card mt-4"><p className="mb-2 font-semibold">Lo que puedes ganar</p><ul className="space-y-1 text-sm">{p.rewards.map((r) => <li key={r.name} className="flex justify-between"><span>{r.name}</span><span className="text-muted">{r.cost} pts</span></li>)}</ul></section>
      )}
    </main>
  );
}
