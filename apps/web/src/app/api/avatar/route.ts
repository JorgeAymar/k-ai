import { getUser } from "@/lib/session";
import { svcRaw } from "@/lib/svc";

/** Foto de perfil del usuario de la sesión (nunca la de otro: vision-svc usa el sub del JWT). */
export async function GET() {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const r = await svcRaw(user, "vision", "/v1/avatar");
  if (!r.ok) return new Response(null, { status: 404 });
  // La URL lleva ?v={avatarUpdatedAt}: al cambiar la foto cambia la URL, por eso se puede cachear.
  return new Response(r.body, { headers: { "content-type": "image/webp", "cache-control": "private, max-age=86400" } });
}
