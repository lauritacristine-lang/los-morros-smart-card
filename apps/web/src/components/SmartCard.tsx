"use client";
import { Qr } from "./Qr";

/** Tarjeta visual (pública). */
export function SmartCard({ orgName, cardName, color, firstName, points, token }: { orgName: string; cardName: string; color: string; firstName: string; points: number; token: string }) {
  const url = typeof window !== "undefined" ? `${window.location.origin}/card/${token}` : "";
  return (
    <div className="relative overflow-hidden rounded-3xl p-5 text-white shadow-xl" style={{ background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 60%, black))` }}>
      <div className="absolute -right-10 -top-10 size-40 rounded-full bg-white/10" />
      <p className="text-xs uppercase tracking-widest opacity-80">{orgName}</p>
      <p className="text-lg font-semibold">{cardName}</p>
      <div className="mt-6 flex items-end justify-between gap-4">
        <div>
          <p className="text-sm opacity-80">Hola, {firstName}</p>
          <p className="text-5xl font-bold leading-none">{points}</p>
          <p className="text-sm opacity-80">puntos</p>
        </div>
        <div className="rounded-xl bg-white p-1.5"><Qr value={url} className="size-24" /></div>
      </div>
      <p className="mt-3 font-mono text-[10px] opacity-70">{token}</p>
    </div>
  );
}
