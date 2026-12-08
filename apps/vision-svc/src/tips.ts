import { z } from "zod";
import { DailyTips, type DaySummary } from "@kai/contracts";
import { jsonInstruction, parseModelJson } from "./model-json";
import { OLLAMA_API_KEY as KEY, OLLAMA_URL as OLLAMA, TIPS_TIMEOUT_MS, TIPS_MODEL, FALLBACK_MODEL_NAME, isCloud } from "./config";

const MODEL = TIPS_MODEL;
const FALLBACK = FALLBACK_MODEL_NAME;
// Para el modelo la receta es obligatoria; en el contrato es opcional (respaldo sin IA, compatibilidad).
const schema = z.toJSONSchema(DailyTips.extend({ recipe: DailyTips.shape.recipe.unwrap(), foods: DailyTips.shape.foods.unwrap(), exercise: DailyTips.shape.exercise.unwrap() }));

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
- foods: 2 o 3 sugerencias de comida con platos y porciones concretas, distintas de la receta (respeta los macros ya superados).
- exercise: 1 o 2 actividades suaves y concretas con duración, según su objetivo, sus datos y el momento del día (mañana o durante el día). Sin prometer calorías quemadas, nunca como compensación o castigo por comer.
- Analiza el patrón de "recent" (últimos días) y "recentAvg" en tips, foods y exercise. Un día con logged=false no tiene registro: no saques conclusiones de él ni asumas que no comió; con menos de 2 días con datos, no hables de patrones. partial=true es hoy, incompleto.
- "habits", "recent" con partial=false y sus horarios son de DÍAS ANTERIORES: nunca los atribuyas a hoy (ni a ayer si son promedios) y no menciones horas de comidas de hoy.
Reglas: escribe todo en español; no diagnostiques ni menciones enfermedades, no recomiendes medicamentos ni suplementos,
no sugieras saltarte comidas ni comer menos que el plan seguro, no uses emojis. Di "máximo", nunca "meta", al hablar de kcal o macros. Escribe los miles con punto (1.500). El headline NUNCA anima a comer más porque se comió poco (nada como "vamos con más energía"); si lo registrado es muy bajo, sugiere de forma neutra completar el registro y no saltarse comidas. Si no registró comidas (meals = 0), NO hables de gramos ni vasos que faltaron: da 3 consejos prácticos y distintos para su objetivo (plato con medio de verduras, proteína en el desayuno, planificar la cena, bebidas sin azúcar, caminar) y en uno invita a registrar con una foto.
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
- foods: 2 or 3 food suggestions with concrete dishes and portions, different from the recipe (respect macros already over).
- exercise: 1 or 2 gentle, concrete activities with duration, suited to the goal, their data and the time of day (morning or during the day). No calorie-burn promises, never as compensation or punishment for eating.
- Analyze the pattern in "recent" (last days) and "recentAvg" in tips, foods and exercise. A day with logged=false has no record: draw no conclusions from it and do not assume they did not eat; with fewer than 2 days of data, do not talk about patterns. partial=true is today, incomplete.
- "habits", "recent" days with partial=false and their times are PREVIOUS days: never attribute them to today (nor to yesterday if they are averages) and do not mention meal times for today.
Rules: write everything in English; do not diagnose or mention diseases, do not recommend medication or supplements,
do not suggest skipping meals or eating below the safe plan, do not use emojis. Say "max", never "goal" or "target", for kcal or macros. Write thousands with a comma (1,500). The headline must NEVER encourage eating more because intake was low; if what was logged is very low, neutrally suggest completing the log and not skipping meals. If no meals were logged (meals = 0), do NOT mention missing grams or glasses: give 3 practical, different tips for the goal (half a plate of vegetables, protein at breakfast, plan dinner, sugar-free drinks, walking) and invite them in one to log with a photo.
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
- foods: 2 ou 3 sugestões de comida com pratos e porções concretas, diferentes da receita (respeite os macros já ultrapassados).
- exercise: 1 ou 2 atividades suaves e concretas com duração, conforme o objetivo, os dados e o momento do dia (manhã ou durante o dia). Sem prometer calorias queimadas, nunca como compensação ou castigo por comer.
- Analise o padrão de "recent" (últimos dias) e "recentAvg" em tips, foods e exercise. Um dia com logged=false não tem registro: não tire conclusões dele nem presuma que não comeu; com menos de 2 dias com dados, não fale de padrões. partial=true é hoje, incompleto.
- "habits", "recent" com partial=false e seus horários são de DIAS ANTERIORES: nunca os atribua a hoje (nem a ontem se forem médias) e não mencione horários das refeições de hoje.
Regras: escreva tudo em português; não diagnostique nem mencione doenças, não recomende medicamentos nem suplementos,
não sugira pular refeições nem comer menos que o plano seguro, não use emojis. Diga "máximo", nunca "meta", para kcal ou macros. Escreva os milhares com ponto (1.500). O headline NUNCA incentiva comer mais porque se comeu pouco; se o registro for muito baixo, sugira de forma neutra completar o registro e não pular refeições. Se não registrou refeições (meals = 0), NÃO fale de gramas ou copos que faltaram: dê 3 dicas práticas e diferentes para o objetivo (meio prato de verduras, proteína no café da manhã, planejar o jantar, bebidas sem açúcar, caminhar) e em uma convide a registrar com uma foto.
Objetivo: lose = perder peso, maintain = manter, gain = ganhar.
Se o resumo trouxer "habits" (últimos dias), as 3 dicas DEVEM ser pessoais e citar os dados reais: 1) um hábito (horários, jantares depois das 22h, refeições puladas, fim de semana vs semana, água), 2) um alimento (use topFoods pelo nome, ou a lacuna de proteína avgProteinG vs proteinTarget, ex.: "sua proteína média foi 62 g de 110 g: inclua ovos ou feijão no almoço"), 3) uma pequena ação para amanhã. Mencione a tendência de peso (weightChangeKg) só se ajudar, com carinho e sem pressão. Tom de apoio, nunca culpe, sem afirmações médicas. Duas pessoas com dados diferentes devem receber dicas diferentes: sem frases genéricas se há dados. Se habits.daysWithData for menor que 3, diga com carinho que ainda há poucos dias registrados e dê uma dica inicial simples. O headline pode refletir a semana. Use apenas nomes de alimentos e números; nunca invente dados que não estejam no resumo.
Resumo (JSON): `,
};

/** Variante de la noche: avance de HOY, 3 recomendaciones y una receta de cena. */
export const EVENING_PROMPTS: Record<NonNullable<DaySummary["lang"]>, string> = {
  es: `Eres un nutricionista que escribe un correo breve y amable en español chileno (palta, once, colación), a las 20:00.
Con lo que una persona adulta lleva registrado HOY, escribe:
- headline: una nota personal de máximo 12 palabras sobre su día hasta ahora.
- recipe: una receta de CENA saludable y fácil (title, minutes, kcal por porción, 2 a 8 ingredients con cantidades, 2 a 5 steps), acorde a su objetivo y a las kcal y macros que le quedan (si queda poco o ya pasó el máximo, una cena ligera de al menos 250 kcal).
- Mira cada macro: si uno ya superó su máximo (p. ej. carbohidratos 165 de 128 g), ni los tips ni la receta sugieren alimentos ricos en él (sin pan, arroz, quinoa, pasta, papas ni avena si son carbohidratos; sin frituras ni exceso de aceite, palta o frutos secos si son grasas); prioriza proteína magra y verduras.
- tips: exactamente 3 recomendaciones personales y concretas, de 1 o 2 frases, para la cena o lo que queda del día, basadas en los números y en mealsByType. Si el resumen trae "habits" (días anteriores), personaliza con sus alimentos (topFoods), horarios, agua o peso (con cariño, solo si ayuda).
- foods: 2 o 3 sugerencias de comida con platos y porciones concretas, distintas de la receta (respeta los macros ya superados).
- exercise: 1 o 2 actividades suaves y concretas con duración, según su objetivo, sus datos y el momento del día (noche, p. ej. caminata suave o estiramientos). Sin prometer calorías quemadas, nunca como compensación o castigo por comer.
- Analiza el patrón de "recent" (últimos días) y "recentAvg" en tips, foods y exercise. Un día con logged=false no tiene registro: no saques conclusiones de él ni asumas que no comió; con menos de 2 días con datos, no hables de patrones. partial=true es hoy, incompleto.
- "habits", "recent" con partial=false y sus horarios son de DÍAS ANTERIORES: nunca los atribuyas a hoy (ni a ayer si son promedios) y no menciones horas de comidas de hoy.
Reglas: tono gentil, nunca culpes ni avergüences; nunca la empujes a comer más ni menos que su plan seguro; no sugieras saltarse comidas ni compensar.
Si lo registrado es muy bajo, sugiere de forma neutra completar el registro y no saltarse comidas; el headline nunca anima a comer más.
Si meals = 0, invita con cariño a registrar con una foto y no hables de lo que faltó.
Di "máximo", nunca "meta". Escribe los miles con punto (1.500). Sin diagnósticos, medicamentos, suplementos ni emojis. No inventes datos.
Resumen (JSON): `,
  en: `You are a nutritionist writing a short, friendly email in clear US English at 8 pm.
Using what an adult has logged TODAY, write:
- headline: a personal note of at most 12 words about the day so far.
- recipe: one healthy, easy DINNER recipe (title, minutes, kcal per serving, 2 to 8 ingredients with amounts, 2 to 5 steps) that fits the goal and the remaining kcal and macros (if little is left or the max is passed, a light dinner of at least 250 kcal).
- Check every macro: if one is already over its max (e.g. carbs 165 of 128 g), neither tips nor recipe suggest foods rich in it (no bread, rice, quinoa, pasta, potatoes or oats for carbs; no fried food or extra oil, avocado or nuts for fat); favor lean protein and vegetables.
- tips: exactly 3 personal, concrete recommendations, 1 or 2 sentences each, for dinner or the rest of the day, based on the numbers and mealsByType. If the summary has "habits" (previous days), personalize with their foods (topFoods), meal times, water or weight (kindly, only if helpful).
- foods: 2 or 3 food suggestions with concrete dishes and portions, different from the recipe (respect macros already over).
- exercise: 1 or 2 gentle, concrete activities with duration, suited to the goal, their data and the time of day (evening, e.g. an easy walk or stretching). No calorie-burn promises, never as compensation or punishment for eating.
- Analyze the pattern in "recent" (last days) and "recentAvg" in tips, foods and exercise. A day with logged=false has no record: draw no conclusions from it and do not assume they did not eat; with fewer than 2 days of data, do not talk about patterns. partial=true is today, incomplete.
- "habits", "recent" days with partial=false and their times are PREVIOUS days: never attribute them to today (nor to yesterday if they are averages) and do not mention meal times for today.
Rules: gentle tone, never shaming; never push them to eat more or less than their safe plan; never suggest skipping meals or compensating.
If what was logged is very low, neutrally suggest completing the log and not skipping meals; the headline never encourages eating more.
If meals = 0, kindly invite them to log with a photo and do not mention what was missing.
Say "max", never "goal" or "target". Write thousands with a comma (1,500). No diagnoses, medication, supplements or emojis. Do not invent data.
Summary (JSON): `,
  pt: `Você é um nutricionista que escreve um e-mail breve e gentil em português do Brasil, às 20h.
Com o que uma pessoa adulta registrou HOJE, escreva:
- headline: uma nota pessoal de no máximo 12 palavras sobre o dia até agora.
- recipe: uma receita de JANTAR saudável e fácil (title, minutes, kcal por porção, 2 a 8 ingredients com quantidades, 2 a 5 steps), adequada ao objetivo e às kcal e macros restantes (se sobrar pouco ou já passou o máximo, um jantar leve de pelo menos 250 kcal).
- Veja cada macro: se um já passou do máximo (ex.: carboidratos 165 de 128 g), nem as dicas nem a receita sugerem alimentos ricos nele (sem pão, arroz, quinoa, massa, batata nem aveia para carboidratos; sem frituras nem excesso de óleo, abacate ou castanhas para gorduras); priorize proteína magra e verduras.
- tips: exatamente 3 recomendações pessoais e concretas, de 1 ou 2 frases, para o jantar ou o resto do dia, com base nos números e em mealsByType. Se o resumo trouxer "habits" (dias anteriores), personalize com os alimentos (topFoods), horários, água ou peso (com carinho, só se ajudar).
- foods: 2 ou 3 sugestões de comida com pratos e porções concretas, diferentes da receita (respeite os macros já ultrapassados).
- exercise: 1 ou 2 atividades suaves e concretas com duração, conforme o objetivo, os dados e o momento do dia (noite, ex.: caminhada leve ou alongamento). Sem prometer calorias queimadas, nunca como compensação ou castigo por comer.
- Analise o padrão de "recent" (últimos dias) e "recentAvg" em tips, foods e exercise. Um dia com logged=false não tem registro: não tire conclusões dele nem presuma que não comeu; com menos de 2 dias com dados, não fale de padrões. partial=true é hoje, incompleto.
- "habits", "recent" com partial=false e seus horários são de DIAS ANTERIORES: nunca os atribua a hoje (nem a ontem se forem médias) e não mencione horários das refeições de hoje.
Regras: tom gentil, nunca culpe nem envergonhe; nunca incentive comer mais ou menos que o plano seguro; não sugira pular refeições nem compensar.
Se o registro for muito baixo, sugira de forma neutra completar o registro e não pular refeições; o headline nunca incentiva comer mais.
Se meals = 0, convide com carinho a registrar com uma foto e não fale do que faltou.
Diga "máximo", nunca "meta". Escreva os milhares com ponto (1.500). Sem diagnósticos, remédios, suplementos nem emojis. Não invente dados.
Resumo (JSON): `,
};
const eveningSchema = z.toJSONSchema(DailyTips.omit({ ai: true }).extend({ tips: z.array(z.string().min(5).max(280)).min(3).max(3), recipe: DailyTips.shape.recipe.unwrap(), foods: DailyTips.shape.foods.unwrap(), exercise: DailyTips.shape.exercise.unwrap() }));

/** Recomendaciones del día. Solo recibe números agregados: nunca nombre, correo ni fotos. */
export async function dailyTips(s: DaySummary): Promise<DailyTips> {
  let last: unknown;
  const evening = s.moment === "evening";
  const format = evening ? eveningSchema : schema;
  const prompt = (evening ? EVENING_PROMPTS : PROMPTS)[s.lang ?? "es"];
  for (const model of [MODEL, ...(FALLBACK && FALLBACK !== MODEL ? [FALLBACK] : [])]) {
    try {
      const res = await fetch(`${OLLAMA}/api/chat`, {
        method: "POST", signal: AbortSignal.timeout(TIPS_TIMEOUT_MS),
        headers: { "content-type": "application/json", ...(KEY ? { authorization: `Bearer ${KEY}` } : {}) },
        body: JSON.stringify({
          model, stream: false, format, options: { temperature: 0.4 }, ...(isCloud(model) ? { think: false } : {}),
          messages: [{ role: "user", content: prompt + JSON.stringify(s) + jsonInstruction(format) }],
        }),
      });
      if (!res.ok) throw new Error(`ollama ${model} ${res.status}`);
      const data = (await res.json()) as { message?: { content?: string } };
      const out = DailyTips.parse(parseModelJson(data.message?.content));
      return { headline: out.headline, tips: out.tips.slice(0, 3), ...(out.recipe ? { recipe: out.recipe } : {}), ...(out.foods ? { foods: out.foods.slice(0, 3) } : {}), ...(out.exercise ? { exercise: out.exercise.slice(0, 2) } : {}) };
    } catch (err) { last = err; }
  }
  throw last;
}
