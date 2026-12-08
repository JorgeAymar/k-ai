import { describe, expect, it, vi } from "vitest";
import { limitReached, photoLimitFor, resolveDayStart } from "./limit";
import { positiveInt } from "./config";

const NOW = Date.parse("2026-12-08T18:00:00Z");
const H = 3600_000;

describe("resolveDayStart", () => {
  it("acepta un inicio de día reciente", () => {
    const iso = new Date(NOW - 5 * H).toISOString();
    expect(resolveDayStart(iso, NOW).toISOString()).toBe(iso);
  });
  it("acepta hasta 26 h atrás", () => {
    const iso = new Date(NOW - 26 * H).toISOString();
    expect(resolveDayStart(iso, NOW).toISOString()).toBe(iso);
  });
  it.each([
    ["futuro", new Date(NOW + H).toISOString()],
    ["más de 26 h", new Date(NOW - 27 * H).toISOString()],
    ["basura", "no-es-fecha"],
    ["vacío", ""],
    [undefined as unknown as string, undefined],
  ])("cae a ventana de 24 h (%s)", (_n, raw) => {
    expect(resolveDayStart(raw, NOW).getTime()).toBe(NOW - 24 * H);
  });
});

describe("tope diario", () => {
  it("se alcanza en el límite exacto", () => {
    expect(limitReached(9, 10)).toBe(false);
    expect(limitReached(10, 10)).toBe(true);
  });
  it("admin usa su propio tope", () => {
    expect(photoLimitFor("user", 10, 20)).toBe(10);
    expect(photoLimitFor("admin", 10, 20)).toBe(20);
  });
});

describe("positiveInt (env)", () => {
  it("usa el valor válido", () => expect(positiveInt("X", "7", 10)).toBe(7));
  it("usa el defecto si falta", () => expect(positiveInt("X", undefined, 10)).toBe(10));
  it.each(["0", "-3", "abc", "2.5"])("valor inválido %s -> defecto y aviso", (v) => {
    const w = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(positiveInt("X", v, 10)).toBe(10);
    expect(w).toHaveBeenCalled();
    w.mockRestore();
  });
});
