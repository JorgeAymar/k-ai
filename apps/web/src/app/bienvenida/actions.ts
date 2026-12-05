"use server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { ProfileUpsert } from "@kai/contracts";
import { db, authSchema } from "@/lib/db";
import { audit, requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { todayIn } from "@/lib/dates";

const CONSENT_VERSION = "1.1";

export async function saveOnboarding(input: unknown) {
  const user = await requireUser();
  const { name, ...rest } = input as { name?: string };
  const data = ProfileUpsert.parse({ ...rest, local_date: todayIn(user.timezone) });
  const cleanName = typeof name === "string" ? name.trim().slice(0, 40) : "";
  await svc(user, "profile", "/v1/profile", { method: "PUT", json: data });
  if (cleanName) await db.update(authSchema.users).set({ name: cleanName }).where(eq(authSchema.users.id, user.id));
  if (!user.consentAt) {
    await db.update(authSchema.users).set({ consentAt: new Date(), consentVersion: CONSENT_VERSION })
      .where(eq(authSchema.users.id, user.id));
    await audit(user.id, "consent", CONSENT_VERSION);
  }
  redirect("/");
}
