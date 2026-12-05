import "server-only";
import type { ResolvedItem } from "@kai/contracts";
import { svc } from "./svc";
import type { User } from "./session";

type Raw = { name_es: string; name_en: string; grams: number; confidence: number };
type ResolveRes = { items: ({ found: false } | { found: true; food_ref: string; per_g: ResolvedItem["per_g"] })[] };

/**
 * Alimentos identificados por la IA → macros por gramo desde nutrition-svc.
 * `name_es` trae el nombre en el idioma del usuario (el campo conserva su nombre por compatibilidad).
 */
export async function resolveItems(user: User, items: Raw[]) {
  if (!items.length) return [];
  const r = await svc<ResolveRes>(user, "nutrition", "/v1/resolve", {
    method: "POST", json: { items: items.map((i) => ({ name_en: i.name_en, name_es: i.name_es })) },
  });
  return items.map((i, k) => {
    const hit = r.items[k];
    return {
      name: i.name_es, name_en: i.name_en, grams: Math.round(i.grams), confidence: i.confidence,
      ...(hit?.found ? { food_ref: hit.food_ref, per_g: hit.per_g } : { unknown: true, per_g: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } }),
    };
  });
}
