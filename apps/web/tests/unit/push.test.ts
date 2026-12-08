import type { DaySummary } from "@kai/contracts";
import { PUSH_CONFIG, buildPushMessage, hourIn, isAllowedPushEndpoint, isValidTimeZone, quotaAction, slotFor, slotHours } from "@/lib/push-core";
import { getDictFor } from "@/i18n";

const base: DaySummary = {
  goal: "lose", kcal: 1500, kcalTarget: 2000, proteinG: 90, proteinTarget: 120, carbsG: 150, carbsTarget: 200,
  fatG: 50, fatTarget: 60, waterGlasses: 5, waterTarget: 8, meals: 3, weekKcal: 9000, weekLimit: 14000, daysLeft: 3, streak: 4,
};
const H = { morning: 8, evening: 20 };

describe("slotFor", () => {
  // 14:05Z = 08:05 en Ciudad de México (UTC-6, sin DST desde 2022) y 15:05 en Madrid.
  const t = new Date("2026-12-08T14:05:00Z");
  it("zona donde son las 8:xx -> morning", () => expect(slotFor("America/Mexico_City", t, H)).toBe("morning"));
  it("zona donde no toca ninguna hora -> null", () => expect(slotFor("Europe/Madrid", t, H)).toBeNull());
  it("20:xx local -> evening", () => expect(slotFor("America/Mexico_City", new Date("2026-12-09T02:59:00Z"), H)).toBe("evening"));
  it("límites de la hora: 7:59 no, 8:00 sí, 8:59 sí, 9:00 no", () => {
    const at = (iso: string) => slotFor("UTC", new Date(iso), H);
    expect(at("2026-12-08T07:59:59Z")).toBeNull();
    expect(at("2026-12-08T08:00:00Z")).toBe("morning");
    expect(at("2026-12-08T08:59:59Z")).toBe("morning");
    expect(at("2026-12-08T09:00:00Z")).toBeNull();
  });
  it("respeta el horario de verano de cada zona", () => {
    expect(slotFor("America/New_York", new Date("2026-07-08T12:30:00Z"), H)).toBe("morning"); // UTC-4
    expect(slotFor("America/New_York", new Date("2026-12-08T13:30:00Z"), H)).toBe("morning"); // UTC-5
  });
  it("zona inválida -> ninguna franja, sin lanzar", () => {
    expect(hourIn("No/Zone")).toBe(-1);
    expect(slotFor("No/Zone", t, H)).toBeNull();
  });
});

describe("slotHours", () => {
  it("por defecto 8 y 20", () => expect(slotHours({})).toEqual(H));
  it("lee PUSH_*_HOUR e ignora valores inválidos", () => {
    expect(slotHours({ PUSH_MORNING_HOUR: "7", PUSH_EVENING_HOUR: "21" })).toEqual({ morning: 7, evening: 21 });
    expect(slotHours({ PUSH_MORNING_HOUR: "25", PUSH_EVENING_HOUR: "x" })).toEqual(H);
  });
});

describe("buildPushMessage", () => {
  it.each(["es", "en", "pt"] as const)("mañana (%s): receta del objetivo y meta de kcal", (lang) => {
    const d = getDictFor(lang).email;
    const m = buildPushMessage("morning", { ...base, lang });
    expect(m.title).toBe(d.push.morningTitle);
    expect(m.body).toContain(d.recipes.lose.title);
    expect(m.body).toContain(lang === "en" ? "2,000" : "2.000");
    expect(m.tag).toBe("kai-morning");
    expect(m.url).toBe("/");
  });
  it("noche: kcal y agua de hoy frente a la meta", () => {
    const m = buildPushMessage("evening", { ...base, lang: "es" });
    expect(m.body).toContain("1.500 de 2.000 kcal");
    expect(m.body).toContain("5 de 8 vasos");
    expect(m.tag).toBe("kai-evening");
  });
  it("noche sin comidas: texto propio que invita a registrar", () => {
    const m = buildPushMessage("evening", { ...base, meals: 0, kcal: 0, lang: "en" });
    expect(m.body).toBe(getDictFor("en").email.push.eveningNone.replace("{target}", "2,000"));
  });
  it("sin lang usa el idioma por defecto y no deja marcadores sin reemplazar", () => {
    for (const slot of ["morning", "evening"] as const) expect(buildPushMessage(slot, base).body).not.toMatch(/[{}]/);
  });
});

describe("isAllowedPushEndpoint", () => {
  const ok = ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/Q1", "https://api.push.apple.com/3/device/x", "https://wns2-par02p.notify.windows.com/w/?token=x"];
  const bad = ["http://fcm.googleapis.com/x", "https://evil.example.com/x", "https://fcm.googleapis.com.evil.com/x", "https://evilnotify.windows.com.attacker.io/x", "https://notify.windows.com/x", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://127.0.0.1/x", "no-es-url"];
  it.each(ok)("permite %s", (u) => expect(isAllowedPushEndpoint(u)).toBe(true));
  it.each(bad)("rechaza %s", (u) => expect(isAllowedPushEndpoint(u)).toBe(false));
  it("hay un timeout de envío configurado", () => expect(PUSH_CONFIG.timeoutMs).toBeGreaterThan(0));
});

describe("quotaAction", () => {
  it("libera el cupo si no se envió a ningún dispositivo", () => {
    expect(quotaAction([])).toBe("release");
    expect(quotaAction(["gone", "error"])).toBe("release");
  });
  it("conserva el cupo si al menos uno recibió el aviso", () => expect(quotaAction(["error", "ok"])).toBe("keep"));
});

describe("isValidTimeZone", () => {
  it.each(["UTC", "America/Mexico_City", "Europe/Madrid", "Asia/Calcutta"])("acepta %s", (z) => expect(isValidTimeZone(z)).toBe(true));
  it.each(["No/Zone", "", 5, null, undefined])("rechaza %s", (z) => expect(isValidTimeZone(z)).toBe(false));
});
