import { dayStartIso, photoLimitBody } from "@/lib/photo-quota";

describe("dayStartIso", () => {
  it("devuelve la medianoche local en UTC (México, sin horario de verano)", () => {
    expect(dayStartIso("America/Mexico_City", new Date("2026-12-08T03:00:00Z"))).toBe("2026-12-07T06:00:00.000Z");
  });
  it("UTC: inicio del día UTC", () => {
    expect(dayStartIso("UTC", new Date("2026-12-08T18:30:00Z"))).toBe("2026-12-08T00:00:00.000Z");
  });
  it("siempre queda dentro de las últimas 26 h", () => {
    const now = new Date("2026-03-08T20:00:00Z");
    const t = Date.parse(dayStartIso("America/New_York", now));
    expect(now.getTime() - t).toBeLessThanOrEqual(26 * 3600_000);
    expect(t).toBeLessThanOrEqual(now.getTime());
  });
});

describe("photoLimitBody", () => {
  it("reconoce daily_photo_limit", () => {
    expect(photoLimitBody({ code: "daily_photo_limit", limit: 10, used: 10 })).toEqual({ limit: 10, used: 10 });
  });
  it("ignora el 429 de concurrencia", () => {
    expect(photoLimitBody({ error: "Espera a que terminen tus análisis" })).toBeUndefined();
    expect(photoLimitBody(undefined)).toBeUndefined();
  });
});
