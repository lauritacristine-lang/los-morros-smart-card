"use client";
import { ToggleRight } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { MODULE_LABEL } from "@/i18n/es";
import { Loading, PageHeader, Switch } from "@/components/ui/primitives";

export default function Modulos() {
  const { data } = useApi<string[]>("modules");
  const set = useAction<{ module: string; enabled: boolean }>((v) => ["PUT", "modules", v], { success: "Módulo actualizado. Recarga para ver el menú actualizado." });
  if (!data) return <Loading />;
  const group = (proposed: boolean) => Object.entries(MODULE_LABEL).filter(([, m]) => !!m.proposed === proposed);
  return (
    <>
      <PageHeader icon={ToggleRight} title="Módulos" subtitle="Prende solo lo que uses. Un módulo apagado desaparece del menú y su API deja de responder." />
      <div className="grid gap-6 xl:grid-cols-2">
        {[false, true].map((p) => (
          <section key={String(p)} className="card">
            <p className="font-semibold">{p ? "Extensiones (en construcción)" : "Operación"}</p>
            <p className="sub mb-3">{p ? "Funciones propias de esta plataforma. Activarlas hoy no muestra pantallas todavía." : "Módulos del día a día del restaurante."}</p>
            <ul className="divide-y divide-line">{group(p).map(([k, m]) => (
              <li key={k} className="flex items-center justify-between gap-3 py-3">
                <div><p className="text-sm font-medium">{m.label}</p><p className="hint">{m.desc}</p></div>
                <Switch checked={data.includes(k)} disabled={k === "dashboard" || p || set.isPending} onChange={(v) => set.mutate({ module: k, enabled: v })} label={m.label} />
              </li>
            ))}</ul>
          </section>
        ))}
      </div>
    </>
  );
}
