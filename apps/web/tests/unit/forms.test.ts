import { ApiError, bodyError, parseWhen, requestErrorMessage } from "@/lib/forms";

describe("bodyError", () => {
  it.each([
    ["name", "  ", "name"], ["name", "Ana", undefined],
    ["birth_year", 2015, "age"], ["birth_year", 2008, undefined], ["birth_year", 1919, "year"], ["birth_year", undefined, "year"],
    ["height_cm", 90, "height"], ["height_cm", 170, undefined],
    ["weight_kg", 301, "weight"], ["weight_kg", undefined, "weight"],
    ["target_weight_kg", undefined, undefined], ["target_weight_kg", 20, "weight"],
  ] as const)("%s=%p -> %s", (f, v, want) => expect(bodyError(f, v, 2026)).toBe(want));
});

describe("requestErrorMessage", () => {
  const msg = { offline: "off", fallback: "fail" };
  it("shows only our own messages", () => {
    expect(requestErrorMessage(new ApiError("ocupado"), msg)).toBe("ocupado");
    expect(requestErrorMessage(new TypeError("Failed to fetch"), msg)).toBe("off");
    expect(requestErrorMessage(new Error("boom"), msg)).toBe("fail");
  });
});

describe("parseWhen", () => {
  const now = new Date("2026-12-08T18:00:00Z"); // 12:00 en Ciudad de México
  const p = (d: unknown, t: unknown) => parseWhen("America/Mexico_City", d, t, now);
  it("absent means now", () => expect(p(undefined, null)).toBeUndefined());
  it("accepts the past and small clock skew", () => {
    expect(p("2026-12-07", "23:30")).toEqual({ date: "2026-12-07", time: "23:30" });
    expect(p("2026-12-08", "12:04")).toEqual({ date: "2026-12-08", time: "12:04" });
  });
  it("rejects the future", () => {
    expect(p("2026-12-08", "12:30")).toBe("future");
    expect(p("2026-12-09", "00:00")).toBe("future");
  });
  it("rejects bad input", () => {
    for (const [d, t] of [["2026-02-30", "10:00"], ["ayer", "10:00"], ["2026-12-07", "25:00"], ["2026-12-07", undefined], [1, 2]]) expect(p(d, t)).toBe("invalid");
  });
});
