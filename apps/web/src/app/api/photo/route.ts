import { getUser } from "@/lib/session";
import { svcRaw } from "@/lib/svc";

/** Sirve la foto solo a su dueño (vision-svc verifica que la clave esté bajo u/{userId}/). */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const r = await svcRaw(user, "vision", `/v1/photo?key=${encodeURIComponent(key)}`);
  if (!r.ok) return new Response(null, { status: 404 });
  return new Response(r.body, { headers: { "content-type": "image/webp", "cache-control": "private, max-age=300" } });
}
