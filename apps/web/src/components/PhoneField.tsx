"use client";
/* Celular con país: casilla de bandera + código (lista nativa del teléfono) y el número al lado.
 * El valor completo va como "+52 5512345678": el servidor guarda solo los dígitos (525512345678). */
import { ChevronDown } from "lucide-react";

import { COUNTRIES, OTHER, joinPhone, splitPhone } from "@/lib/phone";

export { phoneComplete } from "@/lib/phone";

export function PhoneField({ id, value, onChange, variant = "default" }: { id: string; value: string; onChange: (v: string) => void; variant?: "default" | "morros" }) {
  const { country, national } = splitPhone(value);
  const box = variant === "morros"
    ? "h-14 rounded-2xl border-0 bg-[#eae3dd] text-lg text-[#07384c] focus-within:ring-2 focus-within:ring-[var(--m-gold)]"
    : "h-12 rounded-xl border border-black/10 bg-white text-base text-ink focus-within:border-[var(--brand-500)]";
  const options = [...COUNTRIES, OTHER];
  return (
    <div className="mt-2 flex gap-2">
      <label className={`relative flex shrink-0 items-center gap-2 pl-3 pr-2 ${box}`}>
        <span className="sr-only">País</span>
        <span aria-hidden className="text-2xl leading-none">{country.flag}</span>
        <span aria-hidden className="min-w-[2.2rem] text-center tabular-nums">{country.dial ? `+${country.dial}` : "+"}</span>
        <ChevronDown aria-hidden size={18} className="opacity-50" />
        <select className="absolute inset-0 cursor-pointer opacity-0" value={country.iso} autoComplete="tel-country-code"
          onChange={(e) => onChange(joinPhone(options.find((c) => c.iso === e.target.value) ?? COUNTRIES[0], national))}>
          {options.map((c) => <option key={c.iso} value={c.iso}>{c.flag} {c.name}{c.dial ? ` (+${c.dial})` : ""}</option>)}
        </select>
      </label>
      <input id={id} required type="tel" inputMode="tel" autoComplete={country.iso === "XX" ? "tel" : "tel-national"} maxLength={20}
        className={`min-w-0 flex-1 px-4 outline-none placeholder:opacity-40 ${box}`}
        placeholder={country.placeholder} value={national}
        onChange={(e) => onChange(joinPhone(country, e.target.value))} />
    </div>
  );
}
