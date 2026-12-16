"use client";
import Link from "next/link";
import { LifeBuoy, RotateCcw } from "lucide-react";
import { useShell } from "@/lib/client";
import { PageHeader } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";

const GUIDES: { title: string; path: string; key: string; steps: string[] }[] = [
  { title: "Primeros pasos con el asistente", path: "onboarding", key: "ajustes", steps: ["Abre el asistente desde Inicio.", "Completa marca, país, menú, mesas y pagos.", "Imprime los QR y haz un pedido de prueba."] },
  { title: "Cambiar logo y colores", path: "ajustes", key: "ajustes", steps: ["Ajustes → Marca.", "Sube logo y portada, elige color y estilo de carta.", "Guarda: la carta del QR cambia al instante."] },
  { title: "Crear tu menú", path: "menu", key: "menu", steps: ["Agrega categorías.", "Crea platos con foto, precio, tamaños y extras.", "O usa “Importar con IA” con una foto de tu carta."] },
  { title: "Mesas, zonas y WiFi", path: "mesas", key: "mesas", steps: ["Crea zonas con su WiFi.", "Agrega mesas con sillas y forma.", "Edita cualquier mesa desde su fila."] },
  { title: "Imprimir y poner los QR", path: "mesas/imprimir", key: "mesas", steps: ["Mesas → Descargar todos los QR.", "Guarda como PDF o imprime.", "Pega cada QR en su mesa."] },
  { title: "Configurar cómo te pagan", path: "ajustes/pagos", key: "ajustes", steps: ["Activa efectivo, caja o transferencia.", "Agrega billeteras o enlaces de pago.", "Guarda los medios de pago."] },
  { title: "Agregar meseros y cocina", path: "ajustes", key: "ajustes", steps: ["Ajustes → Equipo y perfiles.", "Escribe nombre, correo y rol.", "La persona entra con un enlace a su correo."] },
  { title: "La pantalla de cocina", path: "cocina", key: "cocina", steps: ["Abre Cocina en una tablet.", "Activa el sonido con un toque.", "Mueve cada comanda: En cocina → Listo."] },
  { title: "El salón en vivo", path: "salon", key: "salon", steps: ["Mira el color de cada mesa.", "Atiende los llamados.", "Toca una mesa para ver su cuenta."] },
  { title: "Confirmar los pagos de tus clientes", path: "caja", key: "caja", steps: ["El cliente toca “Ya pagué”.", "Aparece en Caja → Pagos por confirmar.", "Revisa y confirma."] },
  { title: "Abrir y cerrar la caja", path: "caja", key: "caja", steps: ["Abre con el efectivo inicial.", "Cobra las cuentas del turno.", "Cierra con el efectivo contado."] },
  { title: "Crear una reserva", path: "reservas", key: "reservas", steps: ["Reservas → Nueva reserva.", "Nombre, personas, fecha y hora.", "Cuando lleguen, siéntalos en una mesa libre."] },
  { title: "Gestionar la lista de espera", path: "reservas", key: "reservas", steps: ["Anota nombre y personas.", "Cuando se libere una mesa, siéntalos.", "Si se van, márcalo."] },
  { title: "Asignar turnos al equipo", path: "turnos", key: "turnos", steps: ["Elige persona, fecha y horario.", "Marca ausencias.", "Revisa quién trabaja hoy."] },
  { title: "Configurar el porcentaje de servicio", path: "ajustes", key: "ajustes", steps: ["Ajustes → Salón y cobro.", "Activa el servicio y el porcentaje.", "Se suma a los pedidos en mesa."] },
  { title: "Activar mostrador y barra", path: "ajustes", key: "ajustes", steps: ["Ajustes → Salón y cobro.", "Activa venta en mostrador o cuentas de barra.", "Guarda los ajustes."] },
  { title: "Ajustar los avisos de cocina", path: "ajustes", key: "ajustes", steps: ["Ajustes → Cocina.", "Elige cuántas veces suena cada pedido.", "Define cuándo una comanda es urgente."] },
];

export default function Ayuda() {
  const s = useShell();
  const guides = GUIDES.filter((g) => (s.nav as string[]).includes(g.key));
  const reset = () => {
    try { Object.keys(localStorage).filter((k) => k.startsWith("howto:")).forEach((k) => localStorage.removeItem(k)); } catch {}
    toast("Las tarjetas “Cómo funciona” vuelven a aparecer", "success");
  };
  return (
    <>
      <PageHeader icon={LifeBuoy} title="Ayuda" subtitle="Aprende a usar el panel a tu ritmo.">
        <button className="btn btn-ghost" onClick={reset}><RotateCcw size={16} /> Mostrar de nuevo las ayudas</button>
      </PageHeader>
      <p className="mb-3 font-semibold">Guías ({guides.length})</p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {guides.map((g) => (
          <section key={g.title} className="card flex flex-col">
            <p className="mb-2 font-semibold">{g.title}</p>
            <ol className="mb-4 flex-1 list-decimal space-y-1 pl-5 text-sm text-muted">{g.steps.map((x) => <li key={x}>{x}</li>)}</ol>
            <Link href={`/${s.org}/${s.branch}/${g.path}`} className="btn btn-secondary btn-sm self-start">Ir a la pantalla</Link>
          </section>
        ))}
      </div>
    </>
  );
}
