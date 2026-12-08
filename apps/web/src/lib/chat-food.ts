import { normalizeFood } from "./chilean-foods";

const STOP = new Set(("de del la el los las un una unos unas y o a en con sin por para que qué cual cuál cuales cuáles cuanto cuánto cuantas cuántas cuantos cuántos kcal calorias calorías caloria caloría "
  + "tiene tienen tengo porcion porción porciones gramos gramo engorda engordar es son esta está este esto eso como cómo me mi mis te tu si sí hay puedo comer comi comí cuanta cuánta aporta aporte dime dame "
  + "the a an of in with how many much does do is are what calories calorie have has this that my i can eat "
  + "quanto quantas tem tenho calorias porção do da dos das um uma e ou em com sem para por que como meu minha").split(" ").map((w) => normalizeFood(w)));

/** Tema/alimento de la consulta, sin datos personales: es lo único que puede salir hacia la búsqueda en internet. */
export function extractTopic(text: string): string | undefined {
  const cleaned = text
    // "soy Juan Pérez", "me llamo Ana", "my name is Bob": el nombre nunca sale hacia una búsqueda.
    .replace(/\b(soy|me llamo|mi nombre es|i am|i'm|my name is|sou|meu nome [eé]|me chamo)\s+\p{L}+(\s+\p{L}+)?/giu, " ")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ").replace(/https?:\/\/\S+|www\.\S+/gi, " ").replace(/@\w+/g, " ")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, " ").replace(/\d+/g, " ");
  const words = normalizeFood(cleaned).split(" ").filter((w) => w.length >= 3 && !STOP.has(w));
  const topic = words.slice(0, 6).join(" ").slice(0, 80).trim();
  return topic.length >= 3 ? topic : undefined;
}
