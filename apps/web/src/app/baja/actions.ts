"use server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, authSchema } from "@/lib/db";
import { verifyUnsubscribeToken } from "@/lib/digest";
import { audit } from "@/lib/session";

/** Baja del correo diario con el enlace firmado del correo (POST: los escáneres de correo no la ejecutan). */
export async function unsubscribe(form: FormData) {
  const userId = await verifyUnsubscribeToken(String(form.get("t") ?? ""));
  if (!userId) redirect("/baja?estado=invalido");
  await db.update(authSchema.users).set({ dailyEmail: false }).where(eq(authSchema.users.id, userId));
  await audit(userId, "daily_email_off");
  redirect("/baja?estado=ok");
}
