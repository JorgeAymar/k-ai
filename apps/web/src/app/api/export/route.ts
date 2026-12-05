import { NextResponse } from "next/server";
import { getUser, audit } from "@/lib/session";
import { svc } from "@/lib/svc";
import { getI18n } from "@/i18n/server";

/** Exporta todos los datos del usuario (derecho de acceso/portabilidad). */
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { t } = await getI18n();
  const [profile, meals] = await Promise.all([svc(user, "profile", "/v1/export"), svc(user, "meal_log", "/v1/export")]);
  await audit(user.id, "export");
  const body = JSON.stringify({
    exported_at: new Date().toISOString(),
    account: { email: user.email, name: user.name, timezone: user.timezone, created_at: user.createdAt, consent_version: user.consentVersion, photo_retention: user.photoRetention },
    profile, meals,
  }, null, 2);
  return new Response(body, { headers: {
    "content-type": "application/json", "content-disposition": `attachment; filename="${t.log.api.exportFile}-${new Date().toISOString().slice(0, 10)}.json"`,
  } });
}
