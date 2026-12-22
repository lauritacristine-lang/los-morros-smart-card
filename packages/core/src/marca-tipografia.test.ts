import { describe, expect, it } from "vitest";
import { brandingIn } from "./schemas";

const base = { displayName: "Los Morros", primaryColor: "#F12736", menuTheme: "morros" };

describe("tipografía de la marca", () => {
  it("acepta una tipografía subida al servidor y el estilo Los Morros", () => {
    const r = brandingIn.parse({ ...base, displayFontUrl: "/files/fe3b550b-0123456789abcdef01234567.ttf" });
    expect(r.displayFontUrl).toBe("/files/fe3b550b-0123456789abcdef01234567.ttf");
    expect(r.menuTheme).toBe("morros");
  });
  it("acepta quitarla", () => {
    expect(brandingIn.parse({ ...base, displayFontUrl: null }).displayFontUrl).toBeNull();
  });
  it("rechaza fuentes de otros sitios o archivos que no son tipografías", () => {
    for (const url of ["https://otro-sitio.com/letra.ttf", "/files/fe3b550b-0123456789abcdef01234567.jpg", "/files/../secreto.ttf", "url(x);}body{display:none"]) {
      expect(brandingIn.safeParse({ ...base, displayFontUrl: url }).success).toBe(false);
    }
  });
});
