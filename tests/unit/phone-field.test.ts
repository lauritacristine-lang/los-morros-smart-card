import { describe, expect, it } from "vitest";
import { COUNTRIES, joinPhone, phoneComplete, splitPhone } from "../../apps/web/src/lib/phone";

const by = (iso: string) => COUNTRIES.find((c) => c.iso === iso)!;

describe("celular con país", () => {
  it("México por defecto y 10 dígitos", () => {
    expect(joinPhone(by("MX"), "55 1234 5678")).toBe("+52 5512345678");
    expect(phoneComplete("+52 5512345678")).toBe(true);
    expect(phoneComplete("+52 551234567")).toBe(false);
    expect(splitPhone("9841234567").country.iso).toBe("MX"); // número guardado antes, sin código
  });
  it("quita el código si lo pegó adelante", () => {
    expect(joinPhone(by("MX"), "52 55 1234 5678")).toBe("+52 5512345678");
  });
  it("distingue Canadá de Estados Unidos aunque compartan el +1", () => {
    expect(splitPhone(joinPhone(by("CA"), "4165550123")).country.iso).toBe("CA");
    expect(splitPhone(joinPhone(by("US"), "2015550123")).country.iso).toBe("US");
  });
  it("España pide 9 dígitos", () => {
    expect(phoneComplete(joinPhone(by("ES"), "612345678"))).toBe(true);
    expect(phoneComplete(joinPhone(by("ES"), "6123456789"))).toBe(false);
  });
});
