import "server-only";
import { svc } from "./svc";
import { findCurated } from "./chilean-foods";
import { extractTopic } from "./chat-food";
import type { User } from "./session";

type ResolveRes = { items: ({ found: false } | { found: true; food_ref: string; per_g: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } })[] };
export type GroundingItem = { name: string; per100: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }; portion?: { label: string; g: number }; source: "base" | "estimate" };

/**
 * Datos nutricionales para la última pregunta: 1) tabla chilena propia (estimación), 2) base nutricional (nutrition-svc: local + USDA + caché).
 * Solo se consulta por NOMBRE de alimento; nunca datos de la persona. Si nada calza, la IA debe decir que no tiene el dato.
 */
export async function groundingFor(user: User, lastUser: string): Promise<{ grounding: GroundingItem[]; topic?: string }> {
  const topic = extractTopic(lastUser);
  const curated = findCurated(lastUser).map<GroundingItem>((c) => ({ name: c.id, per100: c.per100, portion: c.portion, source: "estimate" }));
  if (curated.length || !topic) return { grounding: curated, topic };
  const r = await svc<ResolveRes>(user, "nutrition", "/v1/resolve", { method: "POST", json: { items: [{ name_en: topic, name_es: topic }] } }).catch(() => null);
  const hit = r?.items[0];
  if (hit?.found) {
    const p = hit.per_g;
    return { topic, grounding: [{ name: topic, source: "base", per100: { kcal: Math.round(p.kcal * 100), protein_g: Math.round(p.protein_g * 1000) / 10, carbs_g: Math.round(p.carbs_g * 1000) / 10, fat_g: Math.round(p.fat_g * 1000) / 10 } }] };
  }
  return { grounding: [], topic };
}
