import { z } from "zod";
import { DailyTips, type DaySummary } from "@kai/contracts";

const OLLAMA = (process.env.OLLAMA_URL ?? process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434").replace(/\/$/, "");
const KEY = process.env.OLLAMA_API_KEY;
const MODEL = process.env.TIPS_MODEL ?? process.env.VISION_MODEL ?? process.env.OLLAMA_MODEL ?? "qwen2.5vl:7b";
const FALLBACK = process.env.OLLAMA_MODEL_FALLBACK || undefined;
const isCloud = (m: string) => m.endsWith(":cloud") || m.includes("-cloud");
const schema = z.toJSONSchema(DailyTips);

/** Instrucciones en el mismo idioma de salida: los modelos pequeños respetan mejor el idioma así. */
const PROMPTS: Record<NonNullable<DaySummary["lang"]>, string> = {
  es: `Eres un nutricionista que escribe un correo breve y amable en español neutro.
Con el resumen de AYER de una persona adulta, escribe:
- headline: una frase de máximo 12 palabras que resuma cómo le fue (sin juzgar).
- tips: exactamente 3 recomendaciones prácticas para HOY, de 1 o 2 frases cada una, concretas
  (alimentos, porciones, horarios, agua, movimiento), basadas en los números.
Reglas: escribe todo en español; no diagnostiques ni menciones enfermedades, no recomiendes medicamentos ni suplementos,
no sugieras comer menos que la meta mínima, no uses emojis. Si no registró comidas, anímala a registrar.
Objetivo: lose = bajar de peso, maintain = mantener, gain = subir.
Resumen (JSON): `,
  en: `You are a nutritionist writing a short, friendly email in clear US English.
Using YESTERDAY's summary for an adult, write:
- headline: one sentence of at most 12 words summarizing how the day went (non-judgmental).
- tips: exactly 3 practical recommendations for TODAY, 1 or 2 sentences each, concrete
  (foods, portions, meal times, water, movement), based on the numbers.
Rules: write everything in English; do not diagnose or mention diseases, do not recommend medication or supplements,
do not suggest eating below the minimum target, do not use emojis. If no meals were logged, encourage logging.
Goal: lose = lose weight, maintain = maintain weight, gain = gain weight.
Summary (JSON): `,
  pt: `Você é um nutricionista que escreve um e-mail breve e gentil em português do Brasil.
Com o resumo de ONTEM de uma pessoa adulta, escreva:
- headline: uma frase de no máximo 12 palavras que resuma como foi o dia (sem julgar).
- tips: exatamente 3 recomendações práticas para HOJE, de 1 ou 2 frases cada, concretas
  (alimentos, porções, horários, água, movimento), baseadas nos números.
Regras: escreva tudo em português; não diagnostique nem mencione doenças, não recomende medicamentos nem suplementos,
não sugira comer menos que a meta mínima, não use emojis. Se não registrou refeições, incentive o registro.
Objetivo: lose = perder peso, maintain = manter, gain = ganhar.
Resumo (JSON): `,
};

/** Recomendaciones del día. Solo recibe números agregados: nunca nombre, correo ni fotos. */
export async function dailyTips(s: DaySummary): Promise<DailyTips> {
  let last: unknown;
  for (const model of [MODEL, ...(FALLBACK && FALLBACK !== MODEL ? [FALLBACK] : [])]) {
    try {
      const res = await fetch(`${OLLAMA}/api/chat`, {
        method: "POST", signal: AbortSignal.timeout(90_000),
        headers: { "content-type": "application/json", ...(KEY ? { authorization: `Bearer ${KEY}` } : {}) },
        body: JSON.stringify({
          model, stream: false, format: schema, options: { temperature: 0.4 }, ...(isCloud(model) ? { think: false } : {}),
          messages: [{ role: "user", content: PROMPTS[s.lang ?? "es"] + JSON.stringify(s) }],
        }),
      });
      if (!res.ok) throw new Error(`ollama ${model} ${res.status}`);
      const data = (await res.json()) as { message?: { content?: string } };
      const out = DailyTips.parse(JSON.parse(data.message?.content ?? "{}"));
      return { headline: out.headline, tips: out.tips.slice(0, 3) };
    } catch (err) { last = err; }
  }
  throw last;
}
