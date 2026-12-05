import { z } from "zod";
import { VisionResult } from "@kai/contracts";

const OLLAMA = (process.env.OLLAMA_URL ?? process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434").replace(/\/$/, "");
const API_KEY = process.env.OLLAMA_API_KEY;
export const VISION_MODEL = process.env.VISION_MODEL ?? process.env.OLLAMA_MODEL ?? "qwen2.5vl:7b";
/** Modelo de respaldo si el principal falla (timeout, 5xx o respuesta inválida). */
export const FALLBACK_MODEL = process.env.OLLAMA_MODEL_FALLBACK || undefined;

// Un modelo cloud envía las fotos al proveedor del modelo: solo se permite si se activa explícitamente
// (y la política de privacidad lo declara).
const isCloud = (m: string) => m.endsWith(":cloud") || m.includes("-cloud");
if (process.env.ALLOW_CLOUD_MODELS !== "true") {
  for (const m of [VISION_MODEL, process.env.TEXT_MODEL_LOCAL ?? "", FALLBACK_MODEL ?? ""]) if (isCloud(m)) {
    throw new Error(`${m} es un modelo cloud: enviaría datos fuera del servidor. Usa un modelo local o define ALLOW_CLOUD_MODELS=true.`);
  }
}

const headers = (): Record<string, string> => ({
  "content-type": "application/json",
  ...(API_KEY ? { authorization: `Bearer ${API_KEY}` } : {}),
});

/** Llama a /api/chat con el modelo dado; si falla y hay respaldo, reintenta con el respaldo. */
async function chat(model: string, body: Record<string, unknown>, timeoutMs: number): Promise<VisionResult> {
  const models = [model, ...(FALLBACK_MODEL && FALLBACK_MODEL !== model ? [FALLBACK_MODEL] : [])];
  let last: unknown;
  for (const m of models) {
    try {
      const res = await fetch(`${OLLAMA}/api/chat`, {
        method: "POST", headers: headers(), signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({ model: m, stream: false, format: schema, options: { temperature: 0 }, keep_alive: "30m", ...(isCloud(m) ? { think: false } : {}), ...body }),
      });
      if (!res.ok) throw new Error(`ollama ${m} ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = (await res.json()) as { message?: { content?: string } };
      return dedupe(VisionResult.parse(JSON.parse(data.message?.content ?? "{}")));
    } catch (err) { last = err; }
  }
  throw last;
}

const PROMPT = `Eres un nutricionista experto analizando la foto de una comida.
Lista los PLATOS o alimentos tal como se sirven, NO los ingredientes de una receta.
- Una pizza es UN elemento "pizza", no harina + queso + salsa + aceite.
- Un sándwich, taco, hamburguesa, sopa o ensalada mixta es UN elemento.
- Solo separa alimentos que están claramente aparte en el plato (ej. pollo, arroz y brócoli separados).
- Nunca incluyas sal, especias, hierbas decorativas ni aceite de cocción.
Máximo 6 elementos. Para cada uno:
- name_es: nombre corto en español (ej. "Pizza margarita").
- name_en: nombre genérico en inglés como en una base de datos nutricional (ej. "pizza", "white rice cooked").
- grams: peso de la porción visible en gramos. Usa escala: un plato estándar mide 26 cm, un tenedor 19 cm, una taza 240 ml. Una pizza individual de 30 cm pesa unos 450 g.
- confidence: 0 a 1, qué tan seguro estás de la identificación y la porción.
Si la imagen no contiene comida, devuelve items vacío y explica en notes.
No calcules calorías.`;

const schema = z.toJSONSchema(VisionResult);

export async function analyzeImage(webp: Buffer, model = VISION_MODEL): Promise<{ result: VisionResult; latencyMs: number }> {
  const t0 = Date.now();
  const result = await chat(model, { messages: [{ role: "user", content: PROMPT, images: [webp.toString("base64")] }] }, 180_000);
  return { result, latencyMs: Date.now() - t0 };
}

/** Modelo para texto: por defecto el mismo de visión (evita cargar dos modelos en memoria). */
export const TEXT_MODEL = process.env.TEXT_MODEL_LOCAL ?? VISION_MODEL;

const TEXT_PROMPT = `Eres un nutricionista. El usuario describe lo que comió, en español.
Convierte la descripción en una lista de alimentos o platos tal como se sirven (no recetas).
Para cada uno:
- name_es: nombre corto en español.
- name_en: nombre genérico en inglés como en una base de datos nutricional.
- grams: gramos totales. Si da unidades, conviértelas con porciones típicas:
  1 huevo = 50 g, 1 tortilla de maíz = 30 g, 1 rebanada de pan = 30 g, 1 taza de arroz cocido = 160 g,
  1 plátano = 120 g, 1 manzana = 180 g, 1 taco = 80 g, 1 vaso de leche = 240 g, 1 cucharada de aceite = 14 g.
  Si no da cantidad, usa una porción normal de adulto.
- confidence: 1 si la cantidad es explícita, 0.6 si la estimaste.
IMPORTANTE: un solo elemento por alimento. "3 tacos de pastor" es UN elemento con grams = 240 (3 × 80 g), nunca tres elementos.
Si el texto no describe comida, devuelve items vacío y explica en notes.
No calcules calorías.

Descripción: `;

export async function parseText(text: string, model = TEXT_MODEL): Promise<{ result: VisionResult; latencyMs: number }> {
  const t0 = Date.now();
  const result = await chat(model, { messages: [{ role: "user", content: TEXT_PROMPT + JSON.stringify(text) }] }, 120_000);
  return { result, latencyMs: Date.now() - t0 };
}

/** Elimina elementos repetidos (mismo alimento y mismos gramos): el modelo a veces lista "3 tacos" tres veces. */
function dedupe(r: VisionResult): VisionResult {
  const seen = new Set<string>();
  return { ...r, items: r.items.filter((i) => {
    const k = `${i.name_en.toLowerCase().trim()}|${Math.round(i.grams)}`;
    if (seen.has(k)) return false; seen.add(k); return true;
  }) };
}
