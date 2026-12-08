/** Historial del asistente: validación, pertenencia, tope por persona y registro de actividad sin contenido. */
const results: unknown[][] = [];
const writes: { op: string; values?: Record<string, unknown> }[] = [];
const chain = (rec: { op: string; values?: Record<string, unknown> }): unknown => {
  const p: unknown = new Proxy(function () {}, {
    get: (_t, k) => k === "then"
      ? (res: (v: unknown) => unknown) => Promise.resolve(results.shift() ?? []).then(res)
      : (...a: unknown[]) => { if (k === "values" || k === "set") rec.values = a[0] as Record<string, unknown>; return p; },
  });
  return p;
};
const op = (name: string) => () => { const rec = { op: name }; writes.push(rec); return chain(rec); };
jest.mock("@/lib/db", () => ({
  db: Object.fromEntries(["select", "insert", "update", "delete"].map((n) => [n, (...a: unknown[]) => (op(n) as (...x: unknown[]) => unknown)(...a)])),
  authSchema: jest.requireActual("@kai/db/schema/auth"),
}));
const audit = jest.fn();
jest.mock("@/lib/audit", () => ({ audit: (...a: unknown[]) => audit(...a) }));
jest.mock("@/lib/session", () => ({ getUser: jest.fn(async () => ({ id: "u1" })) }));
jest.mock("@/i18n/server", () => ({ getI18n: jest.fn(async () => ({ t: jest.requireActual("@/i18n").getDictFor("es") })) }));

import { chatHistoryEnabled, chatTitle, cleanSources, createSseCollector, parseChatMeta, RenameBody } from "@/lib/chat";
import { enforceCap, HistoryNotFound, saveAssistant, startTurn } from "@/lib/chat-history";
import { DELETE as clearAll } from "@/app/api/chat/conversations/route";
import { DELETE as deleteOne } from "@/app/api/chat/conversations/[id]/route";

const ID = "0190a000-0000-7000-8000-000000000001";
const env = process.env;
beforeEach(() => { process.env = { ...env, CHAT_ENABLED: "true" }; results.length = 0; writes.length = 0; audit.mockClear(); });
afterAll(() => { process.env = env; });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = new Request("http://x", { method: "DELETE" });

it("encendido por defecto solo si el chat está encendido", () => {
  expect(chatHistoryEnabled()).toBe(true);
  process.env.CHAT_HISTORY_ENABLED = "false"; expect(chatHistoryEnabled()).toBe(false);
  delete process.env.CHAT_HISTORY_ENABLED; process.env.CHAT_ENABLED = "false"; expect(chatHistoryEnabled()).toBe(false);
});

it("valida id, título y fuentes", () => {
  expect(parseChatMeta({ conversationId: "no" })).toBeUndefined();
  expect(parseChatMeta({ conversationId: ID })).toEqual({ conversationId: ID, redo: false });
  expect(chatTitle("  hola\n\n mundo " + "a".repeat(100)).length).toBe(60);
  expect(RenameBody.safeParse({ title: "a".repeat(81) }).success).toBe(false);
  expect(cleanSources([{ title: "a", url: "javascript:x" }, { title: "b", url: "https://b.cl", extra: 1 }])).toEqual([{ title: "b", url: "https://b.cl" }]);
});

it("junta el texto aunque los eventos lleguen cortados y marca el error", () => {
  const c = createSseCollector(); const e = new TextEncoder();
  c.push(e.encode('data: {"t":"delta","v":"Ho')); c.push(e.encode('la"}\n\ndata: {"t":"error"}\n\n'));
  expect(c.result()).toMatchObject({ text: "Hola", errored: true });
});

it("no escribe en una conversación ajena", async () => {
  results.push([]);
  await expect(startTurn("u1", { conversationId: ID, content: "x", hadPhoto: false })).rejects.toBeInstanceOf(HistoryNotFound);
  expect(writes.map((w) => w.op)).toEqual(["select"]);
});

it("recorta a 8000 y no guarda respuestas vacías", async () => {
  expect(await saveAssistant("u1", ID, "  ", [])).toBe(false);
  expect(writes).toHaveLength(0);
  await saveAssistant("u1", ID, "a".repeat(9000), []);
  expect(String(writes[0]!.values!.content)).toHaveLength(8000);
});

it("borra las más antiguas al pasar el tope", async () => {
  results.push([{ n: 3 }], [{ id: ID }]);
  expect(await enforceCap("u1", 2)).toBe(1);
  expect(writes.at(-1)!.op).toBe("delete");
});

it("borrar registra solo el evento y la cantidad", async () => {
  results.push([{ id: ID }], [{ id: ID }, { id: "b" }]);
  expect((await deleteOne(req, ctx(ID))).status).toBe(200);
  expect((await clearAll()).status).toBe(200);
  expect(audit.mock.calls).toEqual([
    ["u1", "chat_conversation_delete", undefined, { meta: { count: 1 } }],
    ["u1", "chat_history_clear", undefined, { meta: { count: 2 } }],
  ]);
});

it("ajena: 404 sin auditar; apagado: 404 sin tocar la base", async () => {
  expect((await deleteOne(req, ctx(ID))).status).toBe(404);
  process.env.CHAT_ENABLED = "false"; writes.length = 0;
  expect((await clearAll()).status).toBe(404);
  expect(writes).toHaveLength(0);
  expect(audit).not.toHaveBeenCalled();
});
