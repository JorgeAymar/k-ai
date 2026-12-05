import "server-only";
import type { ResolvedItem, VisionResult } from "@kai/contracts";
import { svc } from "./svc";
import type { User } from "./session";

type Raw = VisionResult["items"][number];
type ResolveRes = { items: ({ found: false } | { found: true; food_ref: string; per_g: ResolvedItem["per_g"] })[] };

/** Marca en food_ref de los alimentos cuyas calorías estimó la IA (no están en la base nutricional). */
export const AI_ESTIMATE_REF = "ai-estimate";

/** Estimación por 100 g de la IA → por gramo, acotada a valores físicamente posibles. */
function fromEstimate(e: Raw["est_100g"]): ResolvedItem["per_g"] | null {
  if (!e || !(e.kcal > 0)) return null;
  const p = Math.min(e.protein_g, 100) / 100, c = Math.min(e.carbs_g, 100) / 100, f = Math.min(e.fat_g, 100) / 100;
  const macros = p + c + f;
  const k = macros > 1 ? 1 / macros : 1; // la suma de macros no puede superar el peso
  return { kcal: Math.min(e.kcal, 900) / 100, protein_g: p * k, carbs_g: c * k, fat_g: f * k };
}

/**
 * Alimentos identificados por la IA → macros por gramo.
 * 1) Base nutricional (nutrition-svc). 2) Si no está, la estimación de la IA, marcada como estimada.
 * Ningún alimento se descarta: si tampoco hay estimación, queda con 0 kcal y marcado `unknown` para que la persona lo complete.
 * `name_es` trae el nombre en el idioma del usuario (el campo conserva su nombre por compatibilidad).
 */
export async function resolveItems(user: User, items: Raw[]) {
  if (!items.length) return [];
  const r = await svc<ResolveRes>(user, "nutrition", "/v1/resolve", {
    method: "POST", json: { items: items.map((i) => ({ name_en: i.name_en, name_es: i.name_es })) },
  }).catch(() => ({ items: [] }) as ResolveRes); // si nutrition-svc falla, igual se registra con la estimación
  return items.map((i, k) => {
    const hit = r.items[k];
    const base = { name: i.name_es, name_en: i.name_en, grams: Math.round(i.grams), confidence: i.confidence };
    if (hit?.found) return { ...base, food_ref: hit.food_ref, per_g: hit.per_g };
    const est = fromEstimate(i.est_100g);
    if (est) return { ...base, food_ref: AI_ESTIMATE_REF, per_g: est, estimated: true };
    return { ...base, unknown: true, per_g: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } };
  });
}
