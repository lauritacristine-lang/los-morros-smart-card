"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { request } from "@/lib/client";

export default function CreateOrg({ first }: { first: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(first);
  const [f, setF] = useState({ name: "", displayName: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <button className="btn btn-ghost w-full" onClick={() => setOpen(true)}>Crear otro restaurante</button>;
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try {
        const r = await request<{ orgSlug: string; branchSlug: string }>("/api/v1/me", "POST", f);
        router.push(`/${r.orgSlug}/${r.branchSlug}/onboarding`);
      } catch (x) { setErr(x instanceof Error ? x.message : "Error"); setBusy(false); }
    }}>
      {first && <p className="sub">Aún no perteneces a ningún restaurante. Crea el tuyo o pide a tu jefe que te invite con este correo.</p>}
      <label className="block"><span className="label">Nombre del restaurante</span><input className="input" required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="block"><span className="label">Tu nombre</span><input className="input" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></label>
      {err && <p className="text-sm text-danger">{err}</p>}
      <button className="btn btn-primary w-full" disabled={busy}>Crear restaurante</button>
    </form>
  );
}
