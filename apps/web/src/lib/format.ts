export const money = (n: number | string | null | undefined, currency = "MXN", locale = "es-MX") =>
  new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(n ?? 0));
export const minutesSince = (d?: string | Date | null) => (d ? Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)) : 0);
export const ago = (d?: string | Date | null) => {
  const m = minutesSince(d);
  if (m < 1) return "ahora";
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.floor(h / 24)} d`;
};
export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const fmtDate = (d: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(typeof d === "string" && d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("es-MX", opts);
