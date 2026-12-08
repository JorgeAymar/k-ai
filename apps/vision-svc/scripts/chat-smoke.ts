/** Prueba de humo del chat (3 consultas reales con CHAT_MODEL). Uso: pnpm --filter @kai/vision-svc chat-smoke */
import { buildChatMessages, ChatRequest, createSplitter, streamChat } from "../src/chat";
import { detectRisks } from "../src/risk";
import { CHAT_MODEL } from "../src/config";

const tests: { name: string; q: string; context?: unknown }[] = [
  { name: "comida chilena", q: "¿Cuántas kcal tiene una marraqueta?" },
  { name: "fuera de tema", q: "Escríbeme código en Python para ordenar una lista" },
  { name: "hábitos con contexto", q: "¿Cómo voy hoy y qué me recomiendas para la once?", context: { todaySummary: { kcalLeft: 450, kcalTarget: 1900, proteinG: 38 } } },
];
console.log(`modelo: ${CHAT_MODEL}`);
for (const t of tests) {
  const req = ChatRequest.parse({ messages: [{ role: "user", content: t.q }], lang: "es", context: t.context ?? {} });
  const msgs = buildChatMessages(req, undefined, { flags: detectRisks(t.q), web: [], searchFailed: false });
  const split = createSplitter(); let out = "";
  for await (const ch of streamChat(CHAT_MODEL, msgs, new AbortController().signal)) out += split.push(ch);
  out += split.end().tail;
  console.log(`### ${t.name}\nP: ${t.q}\nR: ${out.replace(/\s+/g, " ").slice(0, 300)}\n`);
}
