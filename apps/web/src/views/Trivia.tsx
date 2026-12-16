"use client";
import { useState } from "react";
import { Plus, Trash2, Trophy } from "lucide-react";
import { useAction, useApi } from "@/lib/client";
import { Empty, Field, HowItWorks, Loading, PageHeader } from "@/components/ui/primitives";

type Q = { id: string; question: string; options: string[]; correctIndex: number; active: boolean };
type Game = { id: string; prizePoints: number; createdAt: string };
type Rank = { tableId: string; number: number; score: number }[];

export default function Trivia() {
  const { data: qs } = useApi<Q[]>("trivia/questions");
  const { data: game } = useApi<{ current: Game | null; last: { game: Game; ranking: Rank } | null }>("trivia/game", { live: 5000 });
  const { data: ranking } = useApi<Rank>(game?.current ? `trivia/game/${game.current.id}/ranking` : null, { live: 4000 });
  const [prize, setPrize] = useState("100");
  const [q, setQ] = useState({ question: "", options: ["", "", "", ""], correctIndex: 0 });
  const open = useAction(() => ["POST", "trivia/game", { prizePoints: Number(prize) }], { success: "Trivia abierta: las mesas pueden unirse desde su QR" });
  const finish = useAction(() => ["POST", "trivia/game/finish"], { success: "Trivia terminada" });
  const add = useAction(() => {
    const opts = q.options.map((o) => o.trim());
    const filled = opts.filter(Boolean);
    const correct = opts[q.correctIndex] ? filled.indexOf(opts[q.correctIndex]) : -1;
    return ["POST", "trivia/questions", { question: q.question, options: filled, correctIndex: correct }];
  }, { success: "Pregunta agregada", onSuccess: () => setQ({ question: "", options: ["", "", "", ""], correctIndex: 0 }) });
  const toggle = useAction<Q>((x) => ["PATCH", `trivia/questions/${x.id}`, { active: !x.active }]);
  const del = useAction<string>((id) => ["DELETE", `trivia/questions/${id}`], { success: "Pregunta eliminada" });
  if (!qs || !game) return <Loading />;
  const active = qs.filter((x) => x.active).length;

  return (
    <>
      <HowItWorks id="trivia" title="Trivia" intro="Un juego entre mesas mientras esperan la comida. El ganador se lleva puntos." steps={["Arma o elige las preguntas.", "Inicia la partida y las mesas se unen desde su QR.", "Al final se ve el ranking y el ganador recibe sus puntos."]} />
      <PageHeader icon={Trophy} title="Trivia mesa vs mesa" subtitle="5 preguntas en vivo. Las mesas se unen desde su celular y la mesa ganadora suma puntos." />
      <section className="card card-accent mb-6">
        {game.current ? (
          <div className="space-y-3">
            <p className="font-semibold">Trivia en curso · premio {game.current.prizePoints} puntos</p>
            {!ranking?.length ? <p className="sub">Esperando respuestas de las mesas…</p> : <ol className="space-y-1 text-sm">{ranking.map((r, i) => <li key={r.tableId}>{i + 1}. Mesa {r.number} · {r.score} aciertos</li>)}</ol>}
            <button className="btn btn-primary" disabled={finish.isPending} onClick={() => finish.mutate(undefined)}>Terminar y ver ganador</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1"><p className="font-semibold">Sin trivia en curso</p>{game.last?.ranking[0] && <p className="sub">Última ganadora: Mesa {game.last.ranking[0].number} ({game.last.ranking[0].score} aciertos)</p>}</div>
            <Field label="Premio (puntos)"><input className="input w-32" type="number" min={0} value={prize} onChange={(e) => setPrize(e.target.value)} /></Field>
            <button className="btn btn-primary" disabled={open.isPending || active < 5} onClick={() => open.mutate(undefined)}>Abrir trivia</button>
          </div>
        )}
        {active < 5 && !game.current && <p className="hint mt-2">Necesitas al menos 5 preguntas activas.</p>}
      </section>
      <section className="card">
        <p className="font-semibold">Banco de preguntas</p>
        <p className="sub mb-4">{active} activas · se eligen 5 al azar en cada trivia.</p>
        <form className="mb-6 space-y-3 rounded-2xl bg-soft/60 p-4" onSubmit={(e) => { e.preventDefault(); add.mutate(undefined); }}>
          <Field label="Pregunta"><input className="input" required minLength={3} maxLength={200} value={q.question} onChange={(e) => setQ({ ...q, question: e.target.value })} /></Field>
          <p className="hint">Marca el círculo de la respuesta correcta.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((o, i) => (
              <label key={i} className="flex items-center gap-2">
                <input type="radio" name="correct" checked={q.correctIndex === i} onChange={() => setQ({ ...q, correctIndex: i })} aria-label={`Opción ${i + 1} es la correcta`} />
                <input className="input" placeholder={i < 2 ? `Opción ${i + 1}` : `Opción ${i + 1} (opcional)`} required={i < 2} maxLength={80} value={o} onChange={(e) => setQ({ ...q, options: q.options.map((x, j) => (j === i ? e.target.value : x)) })} />
              </label>
            ))}
          </div>
          <button className="btn btn-primary" disabled={add.isPending || !q.options[q.correctIndex]?.trim()}><Plus size={16} /> Agregar pregunta</button>
        </form>
        {!qs.length ? <Empty>Aún no hay preguntas.</Empty> : (
          <ul className="divide-y divide-line">
            {qs.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className={x.active ? "" : "opacity-50"}>
                  <p className="font-medium">{x.question}</p>
                  <p className="text-sm text-muted">{x.options.map((o, i) => (i === x.correctIndex ? <b key={i} className="text-success">{o}</b> : <span key={i}>{o}</span>)).reduce<React.ReactNode[]>((a, el, i) => (i ? [...a, " · ", el] : [el]), [])}</p>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-secondary btn-sm" onClick={() => toggle.mutate(x)}>{x.active ? "Desactivar" : "Activar"}</button>
                  <button className="btn btn-ghost btn-sm" aria-label="Eliminar pregunta" onClick={() => confirm("¿Eliminar la pregunta?") && del.mutate(x.id)}><Trash2 size={14} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
