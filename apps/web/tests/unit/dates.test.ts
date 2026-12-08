import { todayIn, addDays, zonedIso, nowIn, mealTypeFor, offsetIn, dayLabel, timeIn } from "@/lib/dates";

const at = (iso: string) => new Date(iso);

describe("todayIn", () => {
  it("returns the local calendar day, not the UTC one", () => {
    const d = at("2026-01-01T05:00:00Z"); // 23:00 on Dec 31 in Mexico City (UTC-6)
    expect(todayIn("UTC", d)).toBe("2026-01-01");
    expect(todayIn("America/Mexico_City", d)).toBe("2025-12-31");
    expect(todayIn("Asia/Tokyo", at("2026-06-30T15:00:00Z"))).toBe("2026-07-01");
  });
  it("YYYY-MM-DD format", () => expect(todayIn("Europe/Madrid")).toMatch(/^\d{4}-\d{2}-\d{2}$/));
  it("throws on an invalid time zone", () => expect(() => todayIn("Not/AZone")).toThrow(RangeError));
});

describe("addDays", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-01"],
    ["2026-02-28", 1, "2026-03-01"],
    ["2024-02-28", 1, "2024-02-29"], // leap year
    ["2024-02-29", 1, "2024-03-01"],
    ["2025-12-31", 1, "2026-01-01"],
    ["2026-01-01", -1, "2025-12-31"],
    ["2026-03-01", -1, "2026-02-28"],
    ["2026-03-08", 1, "2026-03-09"], // US DST start
    ["2026-11-01", 1, "2026-11-02"], // US DST end
    ["2026-03-29", 1, "2026-03-30"], // EU DST start
    ["2026-12-05", 0, "2026-12-05"],
    ["2026-01-01", 365, "2027-01-01"],
    ["2024-01-01", 366, "2025-01-01"],
    ["2026-12-05", -7, "2026-11-28"],
  ])("%s %+d -> %s", (iso, n, want) => expect(addDays(iso, n)).toBe(want));
});

describe("offsetIn", () => {
  it.each([
    ["UTC", "2026-06-01T12:00:00Z", "+00:00"],
    ["America/Mexico_City", "2026-06-01T12:00:00Z", "-06:00"], // no DST since 2022
    ["America/New_York", "2026-01-15T12:00:00Z", "-05:00"],
    ["America/New_York", "2026-07-15T12:00:00Z", "-04:00"],
    ["Asia/Kolkata", "2026-07-15T12:00:00Z", "+05:30"],
    ["America/Sao_Paulo", "2026-07-15T12:00:00Z", "-03:00"],
  ])("%s at %s -> %s", (tz, iso, want) => expect(offsetIn(tz, at(iso))).toBe(want));
});

describe("zonedIso", () => {
  it.each([
    ["UTC", "2026-06-01", "08:15", "2026-06-01T08:15:00+00:00"],
    ["America/Mexico_City", "2026-12-05", "13:45", "2026-12-05T13:45:00-06:00"],
    ["Asia/Kolkata", "2026-12-05", "00:00", "2026-12-05T00:00:00+05:30"],
    // US spring forward 2026-03-08 02:00 -> 03:00
    ["America/New_York", "2026-03-08", "01:30", "2026-03-08T01:30:00-05:00"],
    ["America/New_York", "2026-03-08", "03:30", "2026-03-08T03:30:00-04:00"],
    ["America/New_York", "2026-03-08", "23:59", "2026-03-08T23:59:00-04:00"],
    // US fall back 2026-11-01 02:00 -> 01:00
    ["America/New_York", "2026-11-01", "00:30", "2026-11-01T00:30:00-04:00"],
    ["America/New_York", "2026-11-01", "03:00", "2026-11-01T03:00:00-05:00"],
    // Southern hemisphere: Sydney DST starts 2026-10-04 02:00 -> 03:00
    ["Australia/Sydney", "2026-10-03", "12:00", "2026-10-03T12:00:00+10:00"],
    ["Australia/Sydney", "2026-10-04", "12:00", "2026-10-04T12:00:00+11:00"],
  ])("%s %s %s -> %s", (tz, d, t, want) => {
    const out = zonedIso(tz, d, t);
    expect(out).toBe(want);
    // Round trip: the instant formatted back in tz gives the same local date/time.
    expect(nowIn(tz, new Date(out))).toEqual({ date: d, time: t });
  });

  it("ambiguous hour on fall-back resolves to one of the two valid offsets", () => {
    expect(zonedIso("America/New_York", "2026-11-01", "01:30")).toMatch(/^2026-11-01T01:30:00-0[45]:00$/);
  });
});

describe("nowIn", () => {
  it("returns local date and 24h time", () => {
    expect(nowIn("America/Mexico_City", at("2026-01-01T05:30:00Z"))).toEqual({ date: "2025-12-31", time: "23:30" });
    expect(nowIn("UTC", at("2026-07-04T18:05:00Z"))).toEqual({ date: "2026-07-04", time: "18:05" });
  });
  it("midnight is 00:00, never 24:00", () => {
    expect(nowIn("UTC", at("2026-03-05T00:00:00Z"))).toEqual({ date: "2026-03-05", time: "00:00" });
    expect(nowIn("America/Mexico_City", at("2026-03-05T06:00:00Z"))).toEqual({ date: "2026-03-05", time: "00:00" });
  });
});

describe("timeIn / dayLabel", () => {
  it("timeIn formats HH:mm in h23", () => {
    expect(timeIn("UTC", "2026-03-05T00:07:00Z", "en-US")).toBe("00:07");
    expect(timeIn("America/Mexico_City", "2026-03-05T20:30:00Z")).toBe("14:30");
  });
  it("dayLabel: today / yesterday / long date", () => {
    expect(dayLabel("2026-12-05", "2026-12-05")).toBe("Hoy");
    expect(dayLabel("2026-12-04", "2026-12-05")).toBe("Ayer");
    expect(dayLabel("2026-01-01", "2026-01-02", { tag: "en-US", today: "Today", yesterday: "Yesterday" })).toBe("Yesterday");
    expect(dayLabel("2026-12-01", "2026-12-05", { tag: "en-US", today: "Today", yesterday: "Yesterday" })).toBe("Tuesday, December 1");
    expect(dayLabel("2026-12-01", "2026-12-05")).toMatch(/^Martes, 1 de diciembre$/);
  });
});

describe("mealTypeFor", () => {
  // Explicit table (not derived from the implementation): 00:00-10:59 breakfast, 11:00-16:29 lunch, 16:30-19:29 once, 19:30-21:59 dinner, 22:00+ snack.
  const TABLE: [number, string][] = [
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((h) => [h, "breakfast"] as [number, string]),
    ...[11, 12, 13, 14, 15].map((h) => [h, "lunch"] as [number, string]),
    [16, "lunch"], [17, "once"], [18, "once"], [19, "once"],
    ...[20, 21].map((h) => [h, "dinner"] as [number, string]),
    [22, "snack"], [23, "snack"],
  ];
  it("table covers 24 hours", () => expect(TABLE).toHaveLength(24));
  it.each(TABLE)("hour %i -> %s", (h, want) => expect(mealTypeFor(h)).toBe(want));
  it("boundaries", () => {
    expect([10, 11, 15, 16, 21, 22, 23].map((h) => mealTypeFor(h))).toEqual(["breakfast", "lunch", "lunch", "lunch", "dinner", "snack", "snack"]);
  });
  it("Once at 18:00 and minute boundaries", () => {
    expect(mealTypeFor(18, 0)).toBe("once");
    expect([[16, 29], [16, 30], [19, 29], [19, 30], [21, 59], [22, 0]].map(([h, m]) => mealTypeFor(h, m)))
      .toEqual(["lunch", "once", "once", "dinner", "dinner", "snack"]);
  });
});
