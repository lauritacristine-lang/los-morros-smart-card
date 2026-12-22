import { describe, expect, it } from "vitest";
import { fontInfo } from "./font-info";

/** Arma un TTF mínimo con solo la tabla OS/2 para probar la lectura del grosor. */
function fakeTtf(weight: number, italic: boolean) {
  const buf = new ArrayBuffer(12 + 16 + 96);
  const v = new DataView(buf);
  v.setUint32(0, 0x00010000); v.setUint16(4, 1);
  v.setUint32(12, 0x4f532f32); v.setUint32(20, 28); v.setUint32(24, 96);
  v.setUint16(28 + 4, weight); v.setUint16(28 + 62, italic ? 1 : 0x40);
  return buf;
}

describe("fontInfo", () => {
  it("lee el grosor y la cursiva de la tabla OS/2", () => {
    expect(fontInfo(fakeTtf(700, false))).toEqual({ weight: 700, italic: false });
    expect(fontInfo(fakeTtf(500, true))).toEqual({ weight: 500, italic: true });
    expect(fontInfo(fakeTtf(950, false))?.weight).toBe(900);
  });
  it("devuelve null con archivos que no son TTF u OTF", () => {
    expect(fontInfo(new TextEncoder().encode("wOF2xxxxxxxxxxxx").buffer)).toBeNull();
    expect(fontInfo(new ArrayBuffer(4))).toBeNull();
  });
});
