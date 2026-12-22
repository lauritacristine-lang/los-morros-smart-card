"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, PenLine } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { TABLE_STATUS } from "@/i18n/es";
import { HowItWorks, Loading, PageHeader } from "@/components/ui/primitives";
import { OrderBuilder, toOrderItems, type CartLine, type MenuCategory, type MenuProduct } from "@/components/OrderBuilder";

type Table = { id: string; number: number; seats: number; status: string; zoneId: string | null };
type Zone = { id: string; name: string };

export default function Tomar() {
  const { data: tables } = useApi<Table[]>("tables", { live: 8000 });
  const { data: zones } = useApi<Zone[]>("zones");
  const { data: menu } = useApi<{ categories: MenuCategory[]; products: MenuProduct[] }>("menu");
  const { data: settings } = useApi<{ currency: string }>("settings");
  const [table, setTable] = useState<Table | null>(null);
  const [notes, setNotes] = useState("");
  const send = useAction<CartLine[]>((items) => ["POST", "orders", { channel: "waiter", tableId: table!.id, notes: notes || null, items: toOrderItems(items), idempotencyKey: crypto.randomUUID() }], {
    success: "Pedido enviado a cocina",
    onSuccess: () => { setNotes(""); setTable(null); },
  });
  // Desde Salón se llega con ?mesa=N: la mesa queda elegida
  const params = useSearchParams();
  const preset = useRef(false);
  useEffect(() => {
    const n = Number(params.get("mesa"));
    if (!preset.current && n && tables) { preset.current = true; setTable(tables.find((t) => t.number === n) ?? null); }
  }, [params, tables]);
  const occupied = (tables ?? []).filter((t) => t.status !== "free").length;

  return (
    <>
      <HowItWorks id="tomar" title="Tomar pedido" intro="Para los clientes que no usan el QR: el mesero toma el pedido desde su celular o tablet." steps={["Elige la mesa. Si está libre, se abre sola.", "Toca los platos y agrega notas para la cocina.", "Envía: el pedido entra directo a cocina y a la cuenta de la mesa."]} />
      <PageHeader icon={PenLine} title="Tomar pedido" subtitle={table ? `Mesa ${table.number}` : `Elige la mesa · ${occupied} ocupadas de ${tables?.length ?? 0}`}>
        {table && <button className="btn btn-ghost" onClick={() => setTable(null)}><ArrowLeft size={16} /> Cambiar mesa</button>}
      </PageHeader>
      {!tables || !menu ? <Loading /> : !table ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {tables.map((t) => {
            const st = TABLE_STATUS[t.status];
            return (
              <button key={t.id} onClick={() => setTable(t)} className="card flex flex-col items-center gap-1 p-4 transition hover:shadow-[0_0_0_2px_var(--brand-500)]" style={{ boxShadow: `inset 0 -4px 0 ${st.color}, 0 0 0 1px var(--border)` }}>
                <span className="text-2xl font-bold">{t.number}</span>
                <span className="text-xs font-medium" style={{ color: st.color }}>{st.label} · {t.seats}p</span>
                <span className="text-xs text-muted">{zones?.find((z) => z.id === t.zoneId)?.name ?? "Sin zona"}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <OrderBuilder categories={menu.categories} products={menu.products} currency={settings?.currency ?? "MXN"} submitLabel="Enviar a cocina" busy={send.isPending} onSubmit={(items) => send.mutateAsync(items)}>
          <input className="input mb-4" placeholder="Nota general (opcional)" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </OrderBuilder>
      )}
    </>
  );
}
