import { describe, it, expect, vi } from "vitest";
import { ChatRequest, MAX_TOOL_ROUNDS, buildChatMessages, chatClient, streamChat } from "./chat";

const msgs = buildChatMessages(ChatRequest.parse({ messages: [{ role: "user", content: "¿qué comí ayer?" }], tools: true, today: "2026-12-08" }));
const toolUse = { type: "tool_use", id: "t1", name: "get_meals", input: { from: "2026-12-07", to: "2026-12-07" } };

/** Cliente del SDK simulado: cada llamada consume una respuesta. */
function fake(replies: { text?: string; content: unknown[]; stop_reason: string }[]) {
  const calls: { tools?: unknown; messages: unknown[] }[] = [];
  const client = { messages: { stream: (p: { tools?: unknown; messages: unknown[] }) => {
    calls.push({ ...p, messages: [...p.messages] });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)]!;
    return {
      async *[Symbol.asyncIterator]() { if (r.text) yield { type: "content_block_delta", delta: { type: "text_delta", text: r.text } }; },
      finalMessage: async () => ({ content: r.content, stop_reason: r.stop_reason }),
    };
  } } };
  return { client: client as unknown as ReturnType<typeof chatClient>, calls };
}
const collect = async (g: AsyncGenerator<string>) => { let s = ""; for await (const c of g) s += c; return s; };
const signal = new AbortController().signal;

describe("streamChat con herramientas", () => {
  it("ejecuta la herramienta, devuelve intactos los bloques del asistente y transmite la respuesta", async () => {
    const f = fake([{ content: [toolUse], stop_reason: "tool_use" }, { text: "Comiste cazuela.", content: [], stop_reason: "end_turn" }]);
    const execute = vi.fn(async () => [{ id: "t1", content: '{"meals":[]}' }]);
    expect(await collect(streamChat("m", msgs, signal, execute, f.client))).toBe("Comiste cazuela.");
    expect(execute).toHaveBeenCalledWith([{ id: "t1", name: "get_meals", input: toolUse.input }]);
    expect(f.calls[1]!.messages.slice(-2)).toEqual([
      { role: "assistant", content: [toolUse] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: '{"meals":[]}' }] },
    ]);
  });
  it(`corta en ${MAX_TOOL_ROUNDS} rondas y la última petición no ofrece herramientas`, async () => {
    const f = fake([{ content: [toolUse], stop_reason: "tool_use" }]);
    const execute = vi.fn(async () => []);
    await collect(streamChat("m", msgs, signal, execute, f.client));
    expect(execute).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS);
    expect(f.calls).toHaveLength(MAX_TOOL_ROUNDS + 1);
    expect(f.calls.at(-1)!.tools).toBeUndefined();
  });
  it("separa el texto de cada ronda y un separador temprano no oculta la respuesta final", async () => {
    const f = fake([{ text: "Reviso. <<<SUGGEST>>> a | b", content: [toolUse], stop_reason: "tool_use" }, { text: "Comiste pan. <<<SUGGEST>>> ¿Y hoy?", content: [], stop_reason: "end_turn" }]);
    const out = await collect(streamChat("m", msgs, signal, async () => [], f.client));
    expect(out).toBe("Reviso. \n\nComiste pan. \n<<<SUGGEST>>> ¿Y hoy?");
  });
  it("sin ejecutor no ofrece herramientas", async () => {
    const f = fake([{ text: "hola", content: [], stop_reason: "end_turn" }]);
    await collect(streamChat("m", msgs, signal, undefined, f.client));
    expect(f.calls[0]!.tools).toBeUndefined();
  });
  it("el cliente nunca apunta a Anthropic ni toma sus credenciales del entorno", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "no-debe-usarse");
    expect(() => chatClient("https://api.anthropic.com")).toThrow();
    expect(() => chatClient("")).toThrow();
    const c = chatClient("http://127.0.0.1:11434", undefined);
    expect(c.apiKey).toBeNull();
    expect(c.baseURL).toBe("http://127.0.0.1:11434");
    vi.unstubAllEnvs();
  });
});
