import { serve } from "@hono/node-server";
import { zValidator } from "@hono/zod-validator";
import { HTTPException } from "hono/http-exception";
import sharp from "sharp";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { createService, requireUser, log } from "@kai/service-kit";
import { createDb, withUser, eq } from "@kai/db";
import * as schema from "@kai/db/schema/vision";
import { analyzeImage, parseText, VISION_MODEL, Lang, toLang } from "./ollama";
import { dailyTips } from "./tips";
import { DaySummary } from "@kai/contracts";
import { ensureBucket, putPhoto, getPhoto, deletePhoto, deleteUserPhotos, deleteUserPhotosBefore, ownsKey, userPrefix } from "./storage";

const { jobs } = schema;
const db = createDb(process.env.DATABASE_URL_VISION!, schema);
const app = createService("vision-svc");
app.use("/v1/*", requireUser);

const MAX_BYTES = 10 * 1024 * 1024;
const running = new Map<string, number>(); // cola justa: máx. 2 análisis simultáneos por usuario

/**
 * Foto → alimentos identificados + gramos. La foto se re-codifica (sin EXIF/GPS) y se guarda privada.
 * Campo opcional `lang` (es|en|pt, por defecto es): idioma de los nombres de los platos.
 */
app.post("/v1/analyze", async (c) => {
  const userId = c.get("userId");
  if ((running.get(userId) ?? 0) >= 2) throw new HTTPException(429, { message: "Espera a que terminen tus análisis" });
  const form = await c.req.formData();
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) throw new HTTPException(400, { message: "Falta la imagen" });
  if (file.size > MAX_BYTES) throw new HTTPException(413, { message: "Imagen demasiado grande" });

  let webp: Buffer;
  try {
    // sharp valida el formato real (magic bytes) y descarta TODOS los metadatos al re-codificar.
    webp = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 50_000_000 })
      .rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new HTTPException(415, { message: "Formato de imagen no válido" });
  }

  const photoKey = `${userPrefix(userId)}${uuidv7()}.webp`;
  await putPhoto(photoKey, webp);
  running.set(userId, (running.get(userId) ?? 0) + 1);
  try {
    const { result, latencyMs } = await analyzeImage(webp, VISION_MODEL, toLang(form.get("lang")));
    await withUser(db, userId, (tx) => tx.insert(jobs).values({
      userId, status: "done", imageKey: photoKey, result, model: VISION_MODEL, latencyMs,
    }));
    return c.json({ photo_key: photoKey, ...result, model: VISION_MODEL, latency_ms: latencyMs });
  } catch (err) {
    log.error({ err: (err as Error).message }, "analyze failed");
    // La foto no llegará a ninguna comida: se borra para no dejarla huérfana en el almacenamiento.
    await deletePhoto(photoKey).catch((e) => log.warn({ err: (e as Error).message }, "orphan photo delete failed"));
    await withUser(db, userId, (tx) => tx.insert(jobs).values({
      userId, status: "failed", imageKey: photoKey, model: VISION_MODEL, error: (err as Error).message.slice(0, 300),
    }));
    throw new HTTPException(502, { message: "No pudimos analizar la foto. Intenta de nuevo." });
  } finally {
    running.set(userId, (running.get(userId) ?? 1) - 1);
  }
});

/** Texto o voz transcrita → alimentos + gramos. `lang` (es|en|pt, por defecto es): idioma de la descripción y de los nombres. */
app.post("/v1/parse-text", zValidator("json", z.object({ text: z.string().trim().min(2).max(500), lang: Lang.default("es") })), async (c) => {
  const userId = c.get("userId");
  if ((running.get(userId) ?? 0) >= 2) throw new HTTPException(429, { message: "Espera a que terminen tus análisis" });
  running.set(userId, (running.get(userId) ?? 0) + 1);
  try {
    const { text, lang } = c.req.valid("json");
    const { result, latencyMs } = await parseText(text, undefined, lang);
    return c.json({ ...result, latency_ms: latencyMs });
  } catch (err) {
    log.error({ err: (err as Error).message }, "parse-text failed");
    throw new HTTPException(502, { message: "No pudimos entender la descripción. Intenta de nuevo." });
  } finally {
    running.set(userId, (running.get(userId) ?? 1) - 1);
  }
});

/** Recomendaciones diarias a partir de números agregados (para el correo diario). */
app.post("/v1/tips", zValidator("json", DaySummary), async (c) => {
  try {
    return c.json(await dailyTips(c.req.valid("json")));
  } catch (err) {
    log.error({ err: (err as Error).message }, "tips failed");
    throw new HTTPException(502, { message: "No se pudieron generar recomendaciones" });
  }
});

const KeyQuery = z.object({ key: z.string().min(1).max(200) });

/** Devuelve la foto solo si pertenece al usuario del token. */
app.get("/v1/photo", zValidator("query", KeyQuery), async (c) => {
  const { key } = c.req.valid("query");
  if (!ownsKey(c.get("userId"), key)) throw new HTTPException(404);
  try {
    const bytes = await getPhoto(key);
    return c.body(new Uint8Array(bytes), 200, { "content-type": "image/webp", "cache-control": "private, max-age=300" });
  } catch {
    throw new HTTPException(404);
  }
});

app.delete("/v1/photo", zValidator("query", KeyQuery), async (c) => {
  const { key } = c.req.valid("query");
  if (!ownsKey(c.get("userId"), key)) throw new HTTPException(404);
  await deletePhoto(key);
  return c.json({ ok: true });
});

/** Foto de perfil: cuadrada 256×256, WebP sin metadatos, en u/{userId}/avatar.webp (se borra con la cuenta). */
const avatarKey = (userId: string) => `${userPrefix(userId)}avatar.webp`;

app.put("/v1/avatar", async (c) => {
  const form = await c.req.formData();
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) throw new HTTPException(400, { message: "Falta la imagen" });
  if (file.size > MAX_BYTES) throw new HTTPException(413, { message: "Imagen demasiado grande" });
  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 50_000_000 })
      .rotate().resize(256, 256, { fit: "cover", position: "attention" }).webp({ quality: 85 }).toBuffer();
  } catch {
    throw new HTTPException(415, { message: "Formato de imagen no válido" });
  }
  await putPhoto(avatarKey(c.get("userId")), webp);
  return c.json({ ok: true });
});

app.get("/v1/avatar", async (c) => {
  try {
    const bytes = await getPhoto(avatarKey(c.get("userId")));
    return c.body(new Uint8Array(bytes), 200, { "content-type": "image/webp", "cache-control": "private, max-age=86400" });
  } catch {
    throw new HTTPException(404);
  }
});

app.delete("/v1/avatar", async (c) => {
  await deletePhoto(avatarKey(c.get("userId")));
  return c.json({ ok: true });
});

/** Retención "30d": borra las fotos del usuario del token anteriores a `before` (excepto la foto de perfil). */
app.post("/v1/photos/expire", zValidator("json", z.object({ before: z.iso.datetime({ offset: true }) })), async (c) => {
  const userId = c.get("userId");
  const before = new Date(c.req.valid("json").before);
  if (before.getTime() > Date.now() - 86400_000) throw new HTTPException(400, { message: "before demasiado reciente" });
  const deleted = await deleteUserPhotosBefore(userId, before, (k) => k === avatarKey(userId));
  return c.json({ ok: true, deleted });
});

app.delete("/v1/me", async (c) => {
  const userId = c.get("userId");
  const photos = await deleteUserPhotos(userId);
  await withUser(db, userId, (tx) => tx.delete(jobs).where(eq(jobs.userId, userId)));
  return c.json({ ok: true, photos });
});

await ensureBucket();
const port = Number(process.env.PORT ?? 4003);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" });
log.info({ service: "vision-svc", port, model: VISION_MODEL }, "listening");
