"use server";
import { CONSENT_VERSION } from "@/lib/consent";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { ProfileUpsert } from "@kai/contracts";
import { db, authSchema } from "@/lib/db";
import { audit, requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { todayIn } from "@/lib/dates";
import { sendWelcome } from "@/lib/mail";


export async function saveOnboarding(input: unknown) {
  const user = await requireUser();
  const { name, ...rest } = input as { name?: string };
  const data = ProfileUpsert.parse({ ...rest, local_date: todayIn(user.timezone) });
  const cleanName = typeof name === "string" ? name.trim().slice(0, 40) : "";
  const { target } = await svc<{ target?: { kcal?: number } }>(user, "profile", "/v1/profile", { method: "PUT", json: data });
  if (cleanName) await db.update(authSchema.users).set({ name: cleanName }).where(eq(authSchema.users.id, user.id));
  if (!user.consentAt) {
    await db.update(authSchema.users).set({ consentAt: new Date(), consentVersion: CONSENT_VERSION })
      .where(eq(authSchema.users.id, user.id));
    await audit(user.id, "consent", CONSENT_VERSION);
    // Primera vez que completa el onboarding = cuenta lista: correo de bienvenida (si falla, no bloquea).
    if (await sendWelcome(user.email, cleanName || user.name, target?.kcal)) await audit(user.id, "welcome_email");
  }
  redirect("/");
}
