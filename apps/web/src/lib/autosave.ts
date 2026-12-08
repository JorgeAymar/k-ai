import "server-only";
import { revalidatePath } from "next/cache";
import type { ResolvedItem } from "@kai/contracts";
import { svc } from "./svc";
import { audit, errorCode } from "./audit";
import { mealTypeFor, nowIn, zonedIso } from "./dates";
import type { MealType } from "./forms";
import type { User } from "./session";

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Registra la comida en cuanto la IA la analiza (foto, texto o voz), para que nada de lo que la persona
 * come se pierda aunque no llegue a tocar "Guardar". La pantalla de revisión después la ajusta (PUT).
 * Hora: la indicada (`when`, ya validada) o ahora, en la zona del perfil; tipo elegido o según la hora. Devuelve el id, o undefined si no se pudo.
 */
export async function autoSaveMeal(user: User, input: {
  items: (ResolvedItem & { unknown?: boolean })[]; source: "photo" | "text"; photo_key?: string; title?: string; when?: { date: string; time: string }; type?: MealType;
}): Promise<string | undefined> {
  if (!input.items.length) return undefined;
  const now = input.when ?? nowIn(user.timezone);
  // Retención "none": la foto no se conserva (la revisión usa la vista previa local del dispositivo).
  let photo_key = input.photo_key;
  if (photo_key && user.photoRetention === "none") {
    await svc(user, "vision", `/v1/photo?key=${encodeURIComponent(photo_key)}`, { method: "DELETE" }).catch(() => {});
    photo_key = undefined;
  }
  try {
    const { id } = await svc<{ id: string }>(user, "meal_log", "/v1/meals", {
      method: "POST",
      json: {
        eaten_at: zonedIso(user.timezone, now.date, now.time), local_date: now.date,
        type: input.type ?? mealTypeFor(Number(now.time.slice(0, 2)), Number(now.time.slice(3, 5))), source: input.source,
        photo_key, title: input.title?.slice(0, 120),
        items: input.items.slice(0, 30).map((i) => ({
          name: i.name.slice(0, 120), grams: i.grams,
          kcal: r1(i.per_g.kcal * i.grams), protein_g: r1(i.per_g.protein_g * i.grams),
          carbs_g: r1(i.per_g.carbs_g * i.grams), fat_g: r1(i.per_g.fat_g * i.grams),
          food_ref: i.food_ref, ai_confidence: i.confidence, user_edited: false,
        })),
      },
    });
    await audit(user.id, "meal_autosave", id, { meta: { source: input.source, items: input.items.length, photo: !!photo_key } });
    revalidatePath("/");
    return id;
  } catch (e) {
    await audit(user.id, "meal_autosave", undefined, { outcome: "error", meta: { source: input.source, error: errorCode(e) } });
    return undefined; // la revisión seguirá pudiendo guardarla como comida nueva
  }
}
