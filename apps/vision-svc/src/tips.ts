import { z } from "zod";
import { DailyTips, type DaySummary } from "@kai/contracts";
import { jsonInstruction, parseModelJson } from "./model-json";
import { OLLAMA_API_KEY as KEY, OLLAMA_URL as OLLAMA, TIPS_TIMEOUT_MS, TIPS_MODEL, FALLBACK_MODEL_NAME, isCloud } from "./config";

const MODEL = TIPS_MODEL;
const FALLBACK = FALLBACK_MODEL_NAME;
// Para el modelo la receta es obligatoria; en el contrato es opcional (respaldo sin IA, compatibilidad).
const schema = z.toJSONSchema(DailyTips.extend({ recipe: DailyTips.shape.recipe.unwrap() }));

/** Instrucciones en el mismo idioma de salida: los modelos pequeños respetan mejor el idioma así. */
export const PROMPTS: Record<NonNullable<DaySummary["lang"]>, string> = {
  es: `Eres un nutricionista que escribe un correo breve y amable en español neutro.
Con el resumen de AYER de una persona adulta, escribe:
- headline: una frase de máximo 12 palabras que resuma cómo le fue (sin juzgar).
- tips: exactamente 3 recomendaciones prácticas para HOY, de 1 o 2 frases cada una, concretas
  (alimentos, porciones, horarios, agua, movimiento), basadas en los números.
- recipe: una receta saludable, fácil y con ingredientes comunes para HOY, pensada para su objetivo
  (lose: ligera, saciante, alta en proteína y verduras, 300-450 kcal; maintain: equilibrada, 400-600 kcal;
  gain: más energía y proteína, 600-800 kcal) y para lo que le faltó ayer. title corto, minutes de preparación,
  kcal aproximadas por porción, ingredients con cantidades (2 a 8) y steps breves (2 a 5).
Reglas: escribe todo en español; no diagnostiques ni menciones enfermedades, no recomiendes medicamentos ni suplementos,
no sugieras comer menos que la meta mínima, no uses emojis. Si no registró comidas (meals = 0), NO hables de gramos ni vasos que faltaron: da 3 consejos prácticos y distintos para su objetivo (plato con medio de verduras, proteína en el desayuno, planificar la cena, bebidas sin azúcar, caminar) y en uno invita a registrar con una foto.
Objetivo: lose = bajar de peso, maintain = mantener, gain = subir.
Si el resumen trae "habits" (últimos días), los 3 tips DEBEN ser personales y citar sus datos reales: 1) un hábito (horarios, cenas tardías después de las 22:00, comidas que se salta, fin de semana vs semana, agua), 2) un alimento (usa topFoods por su nombre, o la brecha de proteína avgProteinG vs proteinTarget, p. ej. "tu proteína promedio fue 62 g de 110 g: suma huevos o legumbres en la once"), 3) una acción pequeña para mañana. Menciona su tendencia de peso (weightChangeKg) solo si ayuda, con cariño y sin presión. Usa español chileno natural (palta, once, colación), tono cercano y de apoyo, nunca culpes ni regañes, sin afirmaciones médicas. Dos personas con datos distintos deben recibir consejos distintos: no uses frases genéricas si hay datos. Si habits.daysWithData es menor que 3, dilo con cariño (aún hay pocos días registrados) y da un consejo inicial simple. El headline puede reflejar su semana. Usa solo nombres de alimentos y números; nunca inventes datos que no estén en el resumen.
Resumen (JSON): `,
  en: `You are a nutritionist writing a short, friendly email in clear US English.
Using YESTERDAY's summary for an adult, write:
- headline: one sentence of at most 12 words summarizing how the day went (non-judgmental).
- tips: exactly 3 practical recommendations for TODAY, 1 or 2 sentences each, concrete
  (foods, portions, meal times, water, movement), based on the numbers.
- recipe: one healthy, easy recipe with common ingredients for TODAY, suited to the goal
  (lose: light, filling, high in protein and vegetables, 300-450 kcal; maintain: balanced, 400-600 kcal;
  gain: more energy and protein, 600-800 kcal) and to what was missing yesterday. Short title, prep minutes,
  approximate kcal per serving, ingredients with amounts (2 to 8) and short steps (2 to 5).
Rules: write everything in English; do not diagnose or mention diseases, do not recommend medication or supplements,
do not suggest eating below the minimum target, do not use emojis. If no meals were logged (meals = 0), do NOT mention missing grams or glasses: give 3 practical, different tips for the goal (half a plate of vegetables, protein at breakfast, plan dinner, sugar-free drinks, walking) and invite them in one to log with a photo.
Goal: lose = lose weight, maintain = maintain weight, gain = gain weight.
If the summary has "habits" (recent days), the 3 tips MUST be personal and cite their real data: 1) one habit (meal times, dinners after 10 pm, skipped meals, weekend vs weekday, water), 2) one food (use topFoods by name, or the protein gap avgProteinG vs proteinTarget, e.g. "your average protein was 62 g of 110 g: add eggs or beans to lunch"), 3) one small action for tomorrow. Mention the weight trend (weightChangeKg) only if helpful, kindly and without pressure. Supportive, warm tone, never shaming, no medical claims. Two people with different data must get different tips: no generic phrasing when data exists. If habits.daysWithData is below 3, say kindly that there are still few logged days and give a simple starter tip. The headline may reflect their week. Use only food names and numbers; never invent data that is not in the summary.
Summary (JSON): `,
  pt: `Você é um nutricionista que escreve um e-mail breve e gentil em português do Brasil.
Com o resumo de ONTEM de uma pessoa adulta, escreva:
- headline: uma frase de no máximo 12 palavras que resuma como foi o dia (sem julgar).
- tips: exatamente 3 recomendações práticas para HOJE, de 1 ou 2 frases cada, concretas
  (alimentos, porções, horários, água, movimento), baseadas nos números.
- recipe: uma receita saudável, fácil e com ingredientes comuns para HOJE, pensada para o objetivo
  (lose: leve, que sacia, rica em proteína e verduras, 300-450 kcal; maintain: equilibrada, 400-600 kcal;
  gain: mais energia e proteína, 600-800 kcal) e para o que faltou ontem. title curto, minutes de preparo,
  kcal aproximadas por porção, ingredients com quantidades (2 a 8) e steps breves (2 a 5).
Regras: escreva tudo em português; não diagnostique nem mencione doenças, não recomende medicamentos nem suplementos,
não sugira comer menos que a meta mínima, não use emojis. Se não registrou refeições (meals = 0), NÃO fale de gramas ou copos que faltaram: dê 3 dicas práticas e diferentes para o objetivo (meio prato de verduras, proteína no café da manhã, planejar o jantar, bebidas sem açúcar, caminhar) e em uma convide a registrar com uma foto.
Objetivo: lose = perder peso, maintain = manter, gain = ganhar.
Se o resumo trouxer "habits" (últimos dias), as 3 dicas DEVEM ser pessoais e citar os dados reais: 1) um hábito (horários, jantares depois das 22h, refeições puladas, fim de semana vs semana, água), 2) um alimento (use topFoods pelo nome, ou a lacuna de proteína avgProteinG vs proteinTarget, ex.: "sua proteína média foi 62 g de 110 g: inclua ovos ou feijão no almoço"), 3) uma pequena ação para amanhã. Mencione a tendência de peso (weightChangeKg) só se ajudar, com carinho e sem pressão. Tom de apoio, nunca culpe, sem afirmações médicas. Duas pessoas com dados diferentes devem receber dicas diferentes: sem frases genéricas se há dados. Se habits.daysWithData for menor que 3, diga com carinho que ainda há poucos dias registrados e dê uma dica inicial simples. O headline pode refletir a semana. Use apenas nomes de alimentos e números; nunca invente dados que não estejam no resumo.
Resumo (JSON): `,
};

/** Recomendaciones del día. Solo recibe números agregados: nunca nombre, correo ni fotos. */
export async function dailyTips(s: DaySummary): Promise<DailyTips> {
  let last: unknown;
  for (const model of [MODEL, ...(FALLBACK && FALLBACK !== MODEL ? [FALLBACK] : [])]) {
    try {
      const res = await fetch(`${OLLAMA}/api/chat`, {
        method: "POST", signal: AbortSignal.timeout(TIPS_TIMEOUT_MS),
        headers: { "content-type": "application/json", ...(KEY ? { authorization: `Bearer ${KEY}` } : {}) },
        body: JSON.stringify({
          model, stream: false, format: schema, options: { temperature: 0.4 }, ...(isCloud(model) ? { think: false } : {}),
          messages: [{ role: "user", content: PROMPTS[s.lang ?? "es"] + JSON.stringify(s) + jsonInstruction(schema) }],
        }),
      });
      if (!res.ok) throw new Error(`ollama ${model} ${res.status}`);
      const data = (await res.json()) as { message?: { content?: string } };
      const out = DailyTips.parse(parseModelJson(data.message?.content));
      return { headline: out.headline, tips: out.tips.slice(0, 3), ...(out.recipe ? { recipe: out.recipe } : {}) };
    } catch (err) { last = err; }
  }
  throw last;
}
