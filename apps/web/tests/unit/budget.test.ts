jest.mock("@/lib/svc", () => ({ svc: jest.fn() }));
import { svc } from "@/lib/svc";
import { getBudget, weekRange } from "@/lib/budget";
import { testUser } from "./support/fixtures";

const svcMock = svc as unknown as jest.Mock;
const user = testUser({ timezone: "UTC" });

type Excluded = { localDate: string; items: { kcal: number }[] } | Error;
function mockServices(target: { kcal: number } | null, days: { date: string; kcal: number }[], excluded?: Excluded) {
  svcMock.mockImplementation(async (_u: unknown, name: string, path: string) => {
    if (name === "profile") return { profile: null, target, weight: null };
    if (path.startsWith("/v1/meals/")) { if (excluded instanceof Error || !excluded) throw excluded ?? new Error("404"); return excluded; }
    return { days };
  });
}
beforeEach(() => svcMock.mockReset());

describe("weekRange (Monday..Sunday)", () => {
  it.each([
    ["2026-11-30", "2026-11-30", "2026-12-06"], // Monday
    ["2026-12-02", "2026-11-30", "2026-12-06"], // Wednesday
    ["2026-12-05", "2026-11-30", "2026-12-06"], // Saturday
    ["2026-12-06", "2026-11-30", "2026-12-06"], // Sunday
    ["2026-01-01", "2025-12-29", "2026-01-04"], // crosses the year
    ["2024-02-29", "2024-02-26", "2024-03-03"], // leap day
  ])("%s -> %s..%s", (d, start, end) => expect(weekRange(d)).toEqual({ start, end }));
});

describe("getBudget", () => {
  const WED = "2026-12-02"; // a past date: daysLeft counts Wed..Sun = 5

  it("queries the week's stats and the profile", async () => {
    mockServices({ kcal: 2000 }, []);
    await getBudget(user, WED);
    expect(svcMock).toHaveBeenCalledWith(user, "profile", "/v1/profile");
    expect(svcMock).toHaveBeenCalledWith(user, "meal_log", "/v1/stats?from=2026-11-30&to=2026-12-06");
  });

  it("on plan: limits, consumption and pacing", async () => {
    mockServices({ kcal: 2000 }, [{ date: "2026-11-30", kcal: 2500 }, { date: "2026-12-01", kcal: 1500 }, { date: WED, kcal: 800 }]);
    expect(await getBudget(user, WED)).toEqual({
      date: WED, dailyLimit: 2000, dayConsumed: 800, weekStart: "2026-11-30", weekEnd: "2026-12-06",
      weekLimit: 14000, weekConsumed: 4800, daysLeft: 5, perDayToStayOnTrack: 2000, underPlanKcal: 0,
    });
  });

  it("under plan: perDay is capped at the daily limit and the surplus is reported", async () => {
    mockServices({ kcal: 2000 }, [{ date: "2026-11-30", kcal: 1000 }]);
    const b = await getBudget(user, WED);
    expect(b.perDayToStayOnTrack).toBe(2000);
    expect(b.underPlanKcal).toBe(3000); // 13000 left - 5*2000
  });

  it("over plan: perDay goes down, never below 0", async () => {
    mockServices({ kcal: 2000 }, [{ date: "2026-11-30", kcal: 4000 }, { date: "2026-12-01", kcal: 4000 }]);
    expect((await getBudget(user, WED)).perDayToStayOnTrack).toBe(1200); // 6000/5
    mockServices({ kcal: 2000 }, [{ date: "2026-11-30", kcal: 15000 }]);
    const b = await getBudget(user, WED);
    expect(b.perDayToStayOnTrack).toBe(0);
    expect(b.underPlanKcal).toBe(0);
  });

  it("defaults to 2000 kcal when there is no target", async () => {
    mockServices(null, []);
    const b = await getBudget(user, WED);
    expect(b.dailyLimit).toBe(2000);
    expect(b.weekLimit).toBe(14000);
    expect(b.dayConsumed).toBe(0);
  });

  it("Sunday leaves 1 day; Monday leaves 7", async () => {
    mockServices({ kcal: 1800 }, []);
    expect((await getBudget(user, "2026-12-06")).daysLeft).toBe(1);
    expect((await getBudget(user, "2026-11-30")).daysLeft).toBe(7);
  });

  it("defaults the date to today in the user's time zone", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-07T03:00:00Z") }); // Sun 21:00 in Mexico City, Mon in UTC
    try {
      mockServices({ kcal: 2000 }, []);
      expect((await getBudget(testUser({ timezone: "America/Mexico_City" }))).date).toBe("2026-12-06");
      expect((await getBudget(testUser({ timezone: "UTC" }))).date).toBe("2026-12-07");
    } finally { jest.useRealTimers(); }
  });

  it("propagates service errors", async () => {
    svcMock.mockRejectedValue(new Error("down"));
    await expect(getBudget(user, WED)).rejects.toThrow("down");
  });

  describe("excludeMealId (meal under review is not counted twice)", () => {
    const days = [{ date: "2026-11-30", kcal: 2000 }, { date: WED, kcal: 1500 }];

    it("subtracts the excluded meal from its day", async () => {
      mockServices({ kcal: 2000 }, days, { localDate: WED, items: [{ kcal: 400 }, { kcal: 100 }] });
      const b = await getBudget(user, WED, "meal/1");
      expect(svcMock).toHaveBeenCalledWith(user, "meal_log", "/v1/meals/meal%2F1"); // id is URL-encoded
      expect(b.dayConsumed).toBe(1000);
      expect(b.weekConsumed).toBe(3000);
    });

    it("never goes below 0 for that day", async () => {
      mockServices({ kcal: 2000 }, days, { localDate: WED, items: [{ kcal: 9999 }] });
      expect((await getBudget(user, WED, "m")).dayConsumed).toBe(0);
    });

    it("excluded meal on another day only changes that day", async () => {
      mockServices({ kcal: 2000 }, days, { localDate: "2026-11-30", items: [{ kcal: 500 }] });
      const b = await getBudget(user, WED, "m");
      expect(b.dayConsumed).toBe(1500);
      expect(b.weekConsumed).toBe(3000);
      expect(b.perDayToStayOnTrack).toBe(2000); // (14000-1500)/5 = 2500 -> capped
    });

    it("if the meal cannot be fetched, stats are used as-is", async () => {
      mockServices({ kcal: 2000 }, days, new Error("not found"));
      const b = await getBudget(user, WED, "gone");
      expect(b.dayConsumed).toBe(1500);
      expect(b.weekConsumed).toBe(3500);
    });

    it("without excludeMealId no meal lookup is made", async () => {
      mockServices({ kcal: 2000 }, days);
      await getBudget(user, WED);
      expect(svcMock).toHaveBeenCalledTimes(2);
    });
  });
});
