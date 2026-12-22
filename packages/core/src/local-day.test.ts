import { describe, expect, it } from "vitest";
import { addDays, dayStart, hourIn, localDate } from "./local-day";

describe("día local de la sucursal", () => {
  it("el día en México empieza a las 06:00 UTC, sin importar la hora del servidor", () => {
    expect(dayStart("2026-12-21", "America/Mexico_City").toISOString()).toBe("2026-12-21T06:00:00.000Z");
    expect(dayStart("2026-12-21", "America/Cancun").toISOString()).toBe("2026-12-21T05:00:00.000Z");
  });
  it("una venta a las 7 p. m. en México sigue siendo del mismo día aunque en UTC ya sea mañana", () => {
    const venta = new Date("2026-12-22T01:00:00Z"); // 19:00 del 21 en Ciudad de México
    expect(localDate(venta, "America/Mexico_City")).toBe("2026-12-21");
    expect(hourIn(venta, "America/Mexico_City")).toBe(19);
  });
  it("respeta el horario de verano (Madrid, último domingo de marzo)", () => {
    expect(dayStart("2026-03-29", "Europe/Madrid").toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(dayStart("2026-03-30", "Europe/Madrid").toISOString()).toBe("2026-03-29T22:00:00.000Z");
  });
  it("suma días cruzando fin de mes y de año", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
