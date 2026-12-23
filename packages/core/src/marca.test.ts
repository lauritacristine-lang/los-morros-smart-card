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

describe("varios estilos de tipografía", () => {
  const url = (n: number) => `/files/fe3b550b-${String(n).padStart(24, "0")}.ttf`;
  it("acepta una lista de estilos con su grosor", () => {
    const r = brandingIn.parse({ ...base, displayFonts: [{ url: url(1), weight: 500 }, { url: url(2), weight: 700, italic: false }, { url: url(3), weight: 900 }] });
    expect(r.displayFonts?.map((f) => f.weight)).toEqual([500, 700, 900]);
    expect(r.displayFonts?.[0].italic).toBe(false);
  });
  it("rechaza grosores raros, más de 8 estilos o archivos de fuera", () => {
    expect(brandingIn.safeParse({ ...base, displayFonts: [{ url: url(1), weight: 650 }] }).success).toBe(false);
    expect(brandingIn.safeParse({ ...base, displayFonts: Array.from({ length: 9 }, (_, i) => ({ url: url(i), weight: 400 })) }).success).toBe(false);
    expect(brandingIn.safeParse({ ...base, displayFonts: [{ url: "https://otro.com/x.ttf", weight: 400 }] }).success).toBe(false);
  });
});

describe("letra secundaria", () => {
  const url = (n: number) => `/files/fe3b550b-${String(n).padStart(24, "0")}.ttf`;
  it("acepta estilos normales y cursivos aparte de la letra principal", () => {
    const r = brandingIn.parse({ ...base, displayFonts: [{ url: url(1), weight: 700 }], serifFonts: [{ url: url(2), weight: 300 }, { url: url(3), weight: 300, italic: true }] });
    expect(r.serifFonts?.map((f) => f.italic)).toEqual([false, true]);
    expect(r.displayFonts).toHaveLength(1);
  });
  it("aplica los mismos límites que la principal", () => {
    expect(brandingIn.safeParse({ ...base, serifFonts: [{ url: url(1), weight: 350 }] }).success).toBe(false);
    expect(brandingIn.safeParse({ ...base, serifFonts: Array.from({ length: 9 }, (_, i) => ({ url: url(i), weight: 400 })) }).success).toBe(false);
    expect(brandingIn.safeParse({ ...base, serifFonts: [{ url: "https://otro.com/x.ttf", weight: 400 }] }).success).toBe(false);
  });
});
