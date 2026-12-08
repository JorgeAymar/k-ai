"use server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, authSchema } from "@/lib/db";
import { CONSENT_VERSION } from "@/lib/consent";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";

export async function acceptPolicy() {
  const user = await requireUser();
  await db.update(authSchema.users).set({ consentAt: new Date(), consentVersion: CONSENT_VERSION }).where(eq(authSchema.users.id, user.id));
  await audit(user.id, "consent", CONSENT_VERSION);
  redirect("/");
}
