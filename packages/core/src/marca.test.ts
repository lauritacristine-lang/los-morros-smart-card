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

describe("instagram de la marca", () => {
  it("acepta el enlace del perfil y lo deja vacío si se quita", () => {
    expect(brandingIn.parse({ ...base, instagramUrl: "https://www.instagram.com/restauranteslosmorros" }).instagramUrl).toBe("https://www.instagram.com/restauranteslosmorros");
    expect(brandingIn.parse({ ...base, instagramUrl: null }).instagramUrl).toBeNull();
  });
  it("rechaza enlaces que no son de Instagram", () => {
    for (const url of ["http://instagram.com/x", "https://instagram.com.malo.co/x", "javascript:alert(1)", "https://www.instagram.com/a/b"]) {
      expect(brandingIn.safeParse({ ...base, instagramUrl: url }).success).toBe(false);
    }
  });
});
