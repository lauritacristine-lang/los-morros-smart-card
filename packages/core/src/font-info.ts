/** Lee de un archivo TTF u OTF su grosor (usWeightClass) y si es cursiva, desde la tabla OS/2.
 * Sirve para que al subir varios estilos de una tipografía (Medium, Bold, Black…) cada uno quede en su grosor sin preguntar.
 * WOFF y WOFF2 vienen comprimidos: devuelve null y se elige el grosor a mano. */
export function fontInfo(buf: ArrayBuffer): { weight: number; italic: boolean } | null {
  const v = new DataView(buf);
  if (v.byteLength < 12) return null;
  const tag = v.getUint32(0);
  if (tag !== 0x00010000 && tag !== 0x4f54544f /* OTTO */ && tag !== 0x74727565 /* true */) return null;
  const tables = v.getUint16(4);
  for (let i = 0; i < tables; i++) {
    const rec = 12 + i * 16;
    if (rec + 16 > v.byteLength) return null;
    if (v.getUint32(rec) !== 0x4f532f32 /* OS/2 */) continue;
    const off = v.getUint32(rec + 8);
    if (off + 64 > v.byteLength) return null;
    const raw = v.getUint16(off + 4);
    const weight = Math.min(900, Math.max(100, Math.round(raw / 100) * 100));
    const italic = (v.getUint16(off + 62) & 1) === 1;
    return { weight, italic };
  }
  return null;
}

export const FONT_WEIGHTS: Record<number, string> = { 100: "Fina", 200: "Extra ligera", 300: "Ligera", 400: "Normal", 500: "Media", 600: "Semi negrita", 700: "Negrita", 800: "Extra negrita", 900: "Black" };
