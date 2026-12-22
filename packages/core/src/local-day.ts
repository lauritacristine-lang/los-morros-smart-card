/** Días y horas en la zona horaria de la sucursal.
 *  El servidor puede correr en UTC (SiteGround, GitHub): si el día se corta con su reloj,
 *  todo lo vendido en México después de las 6 p. m. cae en el día siguiente. */
const DAY = 86_400_000;
export const DEFAULT_TZ = "America/Mexico_City";

const fmt = new Map<string, Intl.DateTimeFormat>();
function parts(t: number, tz: string) {
  let f = fmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    fmt.set(tz, f);
  }
  return Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value])) as Record<string, string>;
}
/** Diferencia (ms) entre la hora local de `tz` y UTC en el instante t */
function offset(t: number, tz: string) {
  const p = parts(t, tz);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
}
/** Fecha AAAA-MM-DD + n días */
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** Instante en que empieza el día `ymd` en `tz` */
export function dayStart(ymd: string, tz = DEFAULT_TZ) {
  const guess = Date.parse(`${ymd}T00:00:00Z`);
  const first = guess - offset(guess, tz);
  return new Date(guess - offset(first, tz)); // segunda pasada por si ese día cambia el horario de verano
}
/** Fecha local (AAAA-MM-DD) de un instante en `tz` */
export function localDate(d: Date | number, tz = DEFAULT_TZ) {
  const p = parts(typeof d === "number" ? d : d.getTime(), tz);
  return `${p.year}-${p.month}-${p.day}`;
}
/** Inicio del día de hoy en `tz`, corrido `n` días */
export const todayStart = (tz = DEFAULT_TZ, n = 0) => dayStart(addDays(localDate(Date.now(), tz), n), tz);
/** Hora local (0–23) de un instante en `tz` */
export const hourIn = (d: Date, tz = DEFAULT_TZ) => +parts(d.getTime(), tz).hour;
