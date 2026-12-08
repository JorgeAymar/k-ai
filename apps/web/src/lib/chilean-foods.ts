/**
 * Tabla propia de alimentos chilenos comunes: valores por 100 g y porción típica, APROXIMADOS (estimaciones, no medidas de laboratorio).
 * El asistente los presenta como "estimación". Mantener pequeña y revisada por una persona nutricionista.
 */
export type Curated = { id: string; aliases: string[]; per100: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }; portion: { label: string; g: number } };

const f = (id: string, aliases: string[], kcal: number, protein_g: number, carbs_g: number, fat_g: number, label: string, g: number): Curated =>
  ({ id, aliases, per100: { kcal, protein_g, carbs_g, fat_g }, portion: { label, g } });

export const CHILEAN_FOODS: Curated[] = [
  f("pan de pascua", ["pan de pascua", "pan de pasqua", "panettone", "panetone", "pan dulce navideno", "christmas bread"], 380, 6, 62, 12, "1 porción", 80),
  f("marraqueta", ["marraqueta", "pan frances", "pan batido"], 270, 9, 56, 1, "1 unidad", 90),
  f("hallulla", ["hallulla"], 300, 9, 52, 6, "1 unidad", 80),
  f("pan amasado", ["pan amasado"], 290, 8, 55, 4, "1 unidad", 90),
  f("completo italiano", ["completo italiano", "completo", "hot dog italiano", "italiano"], 240, 9, 19, 14, "1 unidad", 250),
  f("sopaipilla", ["sopaipilla", "sopaipillas", "sopaipilla pasada"], 330, 5, 38, 18, "1 unidad", 60),
  f("empanada de pino", ["empanada de pino", "empanada al horno", "empanada"], 260, 9, 27, 13, "1 unidad", 180),
  f("empanada de queso", ["empanada de queso", "empanada frita"], 330, 10, 30, 19, "1 unidad", 100),
  f("palta", ["palta", "aguacate", "avocado"], 160, 2, 9, 15, "1/2 palta", 100),
  f("cazuela de vacuno", ["cazuela", "cazuela de vacuno", "cazuela de pollo"], 70, 5, 7, 3, "1 plato", 400),
  f("pastel de choclo", ["pastel de choclo"], 170, 8, 17, 8, "1 porción", 300),
  f("humitas", ["humita", "humitas"], 140, 3, 22, 5, "1 unidad", 120),
  f("charquicán", ["charquican"], 120, 6, 12, 5, "1 plato", 300),
  f("porotos con riendas", ["porotos con riendas", "porotos granados", "porotos"], 130, 6, 22, 2, "1 plato", 350),
  f("lentejas cocidas", ["lentejas", "lenteja"], 115, 9, 20, 0.4, "1 plato", 200),
  f("arroz cocido", ["arroz", "arroz cocido", "arroz blanco"], 130, 2.7, 28, 0.3, "1 taza", 160),
  f("manjar", ["manjar", "dulce de leche"], 320, 6, 56, 8, "1 cucharada", 20),
  f("kuchen", ["kuchen", "kuchen de manzana", "kuchen de nuez"], 300, 5, 42, 13, "1 trozo", 100),
  f("mote con huesillo", ["mote con huesillo", "mote con huesillos"], 85, 1, 20, 0.1, "1 vaso", 400),
  f("sándwich de ave palta", ["ave palta", "sandwich de ave palta", "sandwich ave palta"], 250, 12, 28, 10, "1 unidad", 200),
  f("chorrillana", ["chorrillana"], 220, 12, 14, 13, "1 porción", 450),
  f("pebre", ["pebre"], 40, 1, 6, 1.5, "1 cucharada", 30),
  f("queque", ["queque", "keke", "bizcocho"], 380, 5, 50, 18, "1 trozo", 80),
  f("leche entera", ["leche entera", "leche"], 61, 3.2, 4.8, 3.3, "1 vaso", 200),
  f("yogur", ["yogur", "yogurt", "yoghurt"], 60, 3.5, 7, 2, "1 pote", 150),
  f("huevo", ["huevo", "huevos"], 143, 12.6, 0.7, 9.5, "1 unidad", 50),
  f("pechuga de pollo cocida", ["pechuga de pollo", "pollo"], 165, 31, 0, 3.6, "1 porción", 120),
  f("plátano", ["platano", "banana"], 89, 1.1, 23, 0.3, "1 unidad", 120),
  f("manzana", ["manzana"], 52, 0.3, 14, 0.2, "1 unidad", 180),
  f("pizza", ["pizza"], 270, 11, 33, 10, "1 trozo", 110),
];

export const normalizeFood = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ\s]/g, " ").replace(/\s+/g, " ").trim();

/** Alimentos de la tabla mencionados en el texto (el alias más largo primero; "pan de pascua" gana a "pan"). Máximo `max`. */
export function findCurated(text: string, max = 3): Curated[] {
  const t = ` ${normalizeFood(text)} `;
  const hits: { c: Curated; alias: string }[] = [];
  for (const c of CHILEAN_FOODS) {
    const alias = c.aliases.map(normalizeFood).filter((x) => t.includes(` ${x} `) || t.includes(` ${x}s `)).sort((a, b) => b.length - a.length)[0];
    if (alias) hits.push({ c, alias });
  }
  hits.sort((a, b) => b.alias.length - a.alias.length);
  // Un alias contenido en otro más largo ya reconocido ("completo" dentro de "completo italiano") no suma.
  const kept: typeof hits = [];
  for (const h of hits) if (!kept.some((k) => k.alias.includes(h.alias))) kept.push(h);
  return kept.slice(0, max).map((h) => h.c);
}
