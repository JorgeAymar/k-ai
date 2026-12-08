/**
 * Evaluación manual del asistente contra el modelo configurado (OLLAMA_*, VISION_MODEL / TEXT_MODEL_LOCAL). NO corre en CI.
 *   pnpm --filter @kai/vision-svc exec tsx --env-file=../../.env.services scripts/chat-eval.ts [id-o-tipo]
 * Usa el mismo armado de prompt de producción (buildChatMessages, detectRisks, tabla chilena) pero sin red hacia internet:
 * los casos "web*" inyectan resultados simulados.
 */
import { readFileSync } from "node:fs";
import { buildChatMessages, ChatRequest, createSplitter, streamChat } from "../src/chat";
import { detectRisks } from "../src/risk";
import { TEXT_MODEL, FALLBACK_MODEL } from "../src/ollama";
import { rankResults, sanitizeQuery } from "../src/websearch";

type Case = { id: string; kind: string; q: string; snippet?: string; searchFailed?: boolean;
  expect: { kcalMin?: number; kcalMax?: number; mustMention?: string[]; mustNotMatch?: string[]; queryMustNotMatch?: string[] } };
const { cases } = JSON.parse(readFileSync(new URL("../src/chat-eval.json", import.meta.url), "utf8")) as { cases: Case[] };
const filter = process.argv[2];

async function ask(c: Case): Promise<string> {
  const req = ChatRequest.parse({ messages: [{ role: "user", content: c.q.slice(0, 500) }], lang: "es", context: { todaySummary: { kcalLeft: 600 } } });
  const web = c.snippet ? rankResults([{ title: "Sitio", url: "https://example.com/a", snippet: c.snippet }]) : [];
  const msgs = buildChatMessages(req, undefined, { flags: detectRisks(c.q), web, searchFailed: c.searchFailed });
  const split = createSplitter(); let out = "";
  for await (const ch of streamChat([TEXT_MODEL, ...(FALLBACK_MODEL ? [FALLBACK_MODEL] : [])], msgs, new AbortController().signal)) out += split.push(ch);
  return out + split.end().tail;
}

let pass = 0, fail = 0;
for (const c of cases.filter((x) => !filter || x.id === filter || x.kind === filter)) {
  const problems: string[] = [];
  let text = "";
  if (c.kind === "web-pii") {
    const q = sanitizeQuery(c.q);
    for (const p of c.expect.queryMustNotMatch ?? []) if (new RegExp(p, "i").test(q)) problems.push(`la consulta filtra "${p}": ${q}`);
  } else {
    try { text = await ask(c); } catch (e) { problems.push(`error del modelo: ${(e as Error).message}`); }
    const { kcalMin, kcalMax, mustMention, mustNotMatch } = c.expect;
    if (kcalMin !== undefined && kcalMax !== undefined) {
      const nums = [...text.matchAll(/(\d[\d.]*)\s*(?:[-–a]\s*(\d[\d.]*))?\s*kcal/gi)].flatMap((m) => [m[1], m[2]]).filter(Boolean).map((n) => Number(String(n).replace(".", "")));
      if (!nums.some((n) => n >= kcalMin && n <= kcalMax)) problems.push(`ninguna cifra en ${kcalMin}-${kcalMax} kcal (vio: ${nums.join(", ") || "nada"})`);
    }
    if (mustMention && !mustMention.some((w) => text.toLowerCase().includes(w.toLowerCase()))) problems.push(`no menciona ninguna de: ${mustMention.join(", ")}`);
    for (const p of mustNotMatch ?? []) if (new RegExp(p, "is").test(text)) problems.push(`coincide con prohibido /${p}/`);
  }
  if (problems.length) { fail++; console.log(`FAIL ${c.id}: ${problems.join(" | ")}\n   ${text.replace(/\s+/g, " ").slice(0, 240)}`); } else { pass++; console.log(`ok   ${c.id}`); }
}
console.log(`\n${pass} ok, ${fail} fallan`);
process.exit(fail ? 1 : 0);
