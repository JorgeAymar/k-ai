import { chatEnabled, chatLimitFor, chatLimitReached, parseChatMessages, toChatContext } from "@/lib/chat";
import { extractTopic } from "@/lib/chat-food";
import { findCurated } from "@/lib/chilean-foods";
import type { DaySummary } from "@kai/contracts";

const env = process.env;
afterEach(() => { process.env = { ...env }; });

describe("chatEnabled (apagado por defecto)", () => {
  it("solo CHAT_ENABLED=true lo enciende", () => {
    delete process.env.CHAT_ENABLED; expect(chatEnabled()).toBe(false);
    process.env.CHAT_ENABLED = "false"; expect(chatEnabled()).toBe(false);
    process.env.CHAT_ENABLED = "true"; expect(chatEnabled()).toBe(true);
  });
});

describe("topes diarios", () => {
  it("defaults 10 / 20 y valores inválidos caen al default", () => {
    delete process.env.MAX_CHAT_MESSAGES_PER_DAY; delete process.env.MAX_CHAT_MESSAGES_PER_DAY_ADMIN;
    expect(chatLimitFor("user")).toBe(10); expect(chatLimitFor("admin")).toBe(20);
    process.env.MAX_CHAT_MESSAGES_PER_DAY = "5"; process.env.MAX_CHAT_MESSAGES_PER_DAY_ADMIN = "abc";
    expect(chatLimitFor("user")).toBe(5); expect(chatLimitFor("admin")).toBe(20);
  });
  it("llega al tope cuando used >= limit", () => { expect(chatLimitReached(19, 20)).toBe(false); expect(chatLimitReached(20, 20)).toBe(true); });
});

describe("validación de /api/chat", () => {
  const u = (content: string) => ({ role: "user", content });
  it("acepta 1 a 10 turnos terminando en usuario", () => {
    expect(parseChatMessages({ messages: [u("hola")] })).toHaveLength(1);
    expect(parseChatMessages({ messages: [u("a"), { role: "assistant", content: "b" }, u("c")] })).toHaveLength(3);
  });
  it.each([
    ["vacío", { messages: [] }], ["sin messages", {}], ["más de 10", { messages: Array.from({ length: 11 }, () => u("x")) }],
    ["501 caracteres", { messages: [u("x".repeat(501))] }], ["rol system", { messages: [{ role: "system", content: "x" }] }],
    ["termina en asistente", { messages: [{ role: "assistant", content: "x" }] }], ["solo espacios", { messages: [u("   ")] }],
  ])("rechaza %s", (_n, body) => { expect(parseChatMessages(body)).toBeUndefined(); });
  it("recorta espacios", () => { expect(parseChatMessages({ messages: [u("  hola  ")] })![0]!.content).toBe("hola"); });
});

describe("toChatContext (armado en el servidor)", () => {
  const s: DaySummary = { goal: "lose", kcal: 1500, kcalTarget: 1900, proteinG: 80, proteinTarget: 110, carbsG: 150, carbsTarget: 200, fatG: 50, fatTarget: 60,
    waterGlasses: 3, waterTarget: 8, meals: 3, weekKcal: 9000, weekLimit: 13300, daysLeft: 3, streak: 4 };
  it("calcula kcalLeft y no incluye nombre ni correo", () => {
    const c = toChatContext(s, { date: "2026-12-08", kg: 72.4 });
    expect(c.todaySummary.kcalLeft).toBe(400);
    expect(c.targets.kcal).toBe(1900);
    expect(c.weight).toEqual({ kg: 72.4, date: "2026-12-08" });
    expect(JSON.stringify(c)).not.toMatch(/@|email|name/i);
  });
  it("sin peso → null; sin hábitos → no hay clave habits", () => {
    const c = toChatContext(s, null);
    expect(c.weight).toBeNull();
    expect("habits" in c).toBe(false);
  });
});

describe("tabla chilena y tema", () => {
  it("reconoce pan de pascua y no 'pan' suelto", () => {
    expect(findCurated("¿Cuántas kcal tiene una porción de pan de pascua?").map((c) => c.id)).toEqual(["pan de pascua"]);
  });
  it("completo italiano gana a completo", () => {
    expect(findCurated("me comí un completo italiano").map((c) => c.id)).toEqual(["completo italiano"]);
  });
  it("sopaipillas (plural)", () => { expect(findCurated("2 sopaipillas").map((c) => c.id)).toContain("sopaipilla"); });
  it("extractTopic quita palabras de pregunta, números y datos personales", () => {
    expect(extractTopic("¿Cuántas kcal tiene el queso mantecoso?")).toBe("queso mantecoso");
    const t = extractTopic("soy juan@correo.cl y mi fono +56 9 1234 5678, ¿calorías de la chirimoya?")!;
    expect(t).not.toMatch(/@|56|1234/);
    expect(t).toContain("chirimoya");
  });
  it("quita el nombre de la persona", () => { expect(extractTopic("Soy Juan Pérez, ¿cuántas kcal tiene la chirimoya?")).toBe("chirimoya"); });
  it("sin tema útil → undefined", () => { expect(extractTopic("¿cuánto?")).toBeUndefined(); });
});
