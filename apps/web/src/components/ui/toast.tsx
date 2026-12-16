"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Info } from "lucide-react";

type T = { id: number; text: string; kind: "success" | "error" | "info" };
let listeners: ((t: T[]) => void)[] = [];
let items: T[] = [];
let seq = 0;

export function toast(text: string, kind: T["kind"] = "info") {
  const t = { id: ++seq, text, kind };
  items = [...items, t];
  listeners.forEach((l) => l(items));
  setTimeout(() => {
    items = items.filter((x) => x.id !== t.id);
    listeners.forEach((l) => l(items));
  }, kind === "error" ? 6000 : 3500);
}

export function Toaster() {
  const [list, setList] = useState<T[]>([]);
  useEffect(() => {
    listeners.push(setList);
    return () => void (listeners = listeners.filter((l) => l !== setList));
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 flex flex-col gap-2" style={{ zIndex: "var(--z-toast)" }} role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="pointer-events-auto flex max-w-sm items-start gap-2 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-lg">
          {t.kind === "success" ? <CheckCircle2 size={18} className="text-emerald-400" /> : t.kind === "error" ? <XCircle size={18} className="text-rose-400" /> : <Info size={18} />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
