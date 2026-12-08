"use server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, authSchema } from "@/lib/db";
import { verifyUnsubscribeToken } from "@/lib/digest";
import { audit } from "@/lib/audit";

/** Baja del correo diario con el enlace firmado del correo (POST: los escáneres de correo no la ejecutan). */
export async function unsubscribe(form: FormData) {
  const userId = await verifyUnsubscribeToken(String(form.get("t") ?? ""));
  if (!userId) {
    await audit(null, "unsubscribe", undefined, { outcome: "denied", meta: { reason: "invalid_link" } });
    redirect("/baja?estado=invalido");
  }
  await db.update(authSchema.users).set({ dailyEmail: false }).where(eq(authSchema.users.id, userId));
  await audit(userId, "unsubscribe", undefined, { meta: { via: "email_link" } });
  redirect("/baja?estado=ok");
}
