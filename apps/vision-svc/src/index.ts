import { serve } from "@hono/node-server";
import { zValidator } from "@hono/zod-validator";
import { HTTPException } from "hono/http-exception";
import sharp from "sharp";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { createService, requireUser, log, safeError } from "@kai/service-kit";
import { createDb, withUser, eq, sql, and, gte, inArray, count } from "@kai/db";
import * as schema from "@kai/db/schema/vision";
import { analyzeImage, parseText, VISION_MODEL, TEXT_MODEL, Lang, toLang } from "./ollama";
import { dailyTips } from "./tips";
import { streamSSE } from "hono/streaming";
import { ChatRequest, buildChatMessages, createSplitter, streamChat } from "./chat";
import type { ToolExecutor, ToolResult } from "./chat-tools";
import { randomUUID } from "node:crypto";
import { detectRisks } from "./risk";
import { needsSearch, webSearch, type Source } from "./websearch";
import { FALLBACK_MODEL } from "./ollama";
import { MAX_ANALYSES_PER_USER, MAX_IMAGE_BYTES as MAX_BYTES, MAX_PHOTOS_PER_DAY, MAX_PHOTOS_PER_DAY_ADMIN, CHAT_ENABLED, CHAT_MODEL, WEB_SEARCH_ENABLED, WEB_SEARCH_MAX_PER_DAY, WEB_SEARCH_MAX_PER_DAY_ADMIN } from "./config";
import { resolveDayStart, photoLimitFor, limitReached } from "./limit";
import { DaySummary } from "@kai/contracts";
import { ensureBucket, putPhoto, getPhoto, deletePhoto, deleteUserPhotos, deleteUserPhotosBefore, ownsKey, userPrefix } from "./storage";

const { jobs } = schema;
const db = createDb(process.env.DATABASE_URL_VISION!, schema);
const app = createService("vision-svc");
app.use("/v1/*", requireUser);

const WEB_SEARCH_KEY = "web-search";
const photoInflight = new Map<string, number>(); // análisis de foto en curso por usuario (cuentan para el tope diario)
/** Intentos que llegaron al modelo (done + failed) desde `since`. */
const attemptsSince = (userId: string, since: Date) => withUser(db, userId, async (tx) => {
  const [r] = await tx.select({ n: count() }).from(jobs).where(and(eq(jobs.userId, userId), gte(jobs.createdAt, since), inArray(jobs.status, ["done", "failed"]), sql`${jobs.imageKey} <> ${WEB_SEARCH_KEY}`));
  return Number(r?.n ?? 0);
});
/** Búsquedas web del asistente hoy (filas de jobs con image_key "web-search": no cuentan como fotos). */
const searchesSince = (userId: string, since: Date) => withUser(db, userId, async (tx) => {
  const [r] = await tx.select({ n: count() }).from(jobs).where(and(eq(jobs.userId, userId), gte(jobs.createdAt, since), eq(jobs.imageKey, WEB_SEARCH_KEY)));
  return Number(r?.n ?? 0);
});

const running = new Map<string, number>(); // cola justa: análisis simultáneos por usuario: MAX_ANALYSES_PER_USER

/**
 * Foto → alimentos identificados + gramos. La foto se re-codifica (sin EXIF/GPS) y se guarda privada.
 * Campo opcional `lang` (es|en|pt, por defecto es): idioma de los nombres de los platos.
 */
app.post("/v1/analyze", async (c) => {
  const userId = c.get("userId");
  if ((running.get(userId) ?? 0) >= MAX_ANALYSES_PER_USER) throw new HTTPException(429, { message: "Espera a que terminen tus análisis" });
  // El turno se toma en el mismo paso que la comprobación: peticiones simultáneas no pueden saltarse el tope.
  running.set(userId, (running.get(userId) ?? 0) + 1);
  let slotTaken = false;
  try {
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

    // Tope diario: el turno de foto se toma antes de contar (cuentan también las de otras peticiones en curso).
    const limit = photoLimitFor(c.get("role"), MAX_PHOTOS_PER_DAY, MAX_PHOTOS_PER_DAY_ADMIN);
    photoInflight.set(userId, (photoInflight.get(userId) ?? 0) + 1);
    slotTaken = true;
    const used = (await attemptsSince(userId, resolveDayStart(form.get("day_start")))) + (photoInflight.get(userId)! - 1);
    if (limitReached(used, limit)) return c.json({ code: "daily_photo_limit", limit, used }, 429);

    const photoKey = `${userPrefix(userId)}${uuidv7()}.webp`;
    await putPhoto(photoKey, webp);
    try {
      const { result, latencyMs } = await analyzeImage(webp, VISION_MODEL, toLang(form.get("lang")),
        String(form.get("note") ?? "").trim().slice(0, 500));
      await withUser(db, userId, (tx) => tx.insert(jobs).values({
        userId, status: "done", imageKey: photoKey, result, model: VISION_MODEL, latencyMs,
      }));
      return c.json({ photo_key: photoKey, ...result, model: VISION_MODEL, latency_ms: latencyMs });
    } catch (err) {
      log.error({ requestId: c.get("requestId"), ...safeError(err) }, "analyze failed");
      // La foto no llegará a ninguna comida: se borra para no dejarla huérfana en el almacenamiento.
      await deletePhoto(photoKey).catch((e) => log.warn({ err: (e as Error).message }, "orphan photo delete failed"));
      await withUser(db, userId, (tx) => tx.insert(jobs).values({
        userId, status: "failed", imageKey: photoKey, model: VISION_MODEL, error: (err as Error).message.slice(0, 300),
      }));
      throw new HTTPException(502, { message: "No pudimos analizar la foto. Intenta de nuevo." });
    }
  } finally {
    running.set(userId, (running.get(userId) ?? 1) - 1);
    if (slotTaken) photoInflight.set(userId, (photoInflight.get(userId) ?? 1) - 1);
  }
});

/** Fotos usadas hoy y tope aplicable (para "Te quedan N fotos"). Query `day_start` (ISO) validado igual que en analyze. */
app.get("/v1/photo-quota", async (c) => {
  const userId = c.get("userId");
  const limit = photoLimitFor(c.get("role"), MAX_PHOTOS_PER_DAY, MAX_PHOTOS_PER_DAY_ADMIN);
  const used = (await attemptsSince(userId, resolveDayStart(c.req.query("day_start")))) + (photoInflight.get(userId) ?? 0);
  return c.json({ limit, used, remaining: Math.max(0, limit - used) });
});

/** Texto o voz transcrita → alimentos + gramos. `lang` (es|en|pt, por defecto es): idioma de la descripción y de los nombres. */
app.post("/v1/parse-text", zValidator("json", z.object({ text: z.string().trim().min(2).max(500), lang: Lang.default("es") })), async (c) => {
  const userId = c.get("userId");
  if ((running.get(userId) ?? 0) >= MAX_ANALYSES_PER_USER) throw new HTTPException(429, { message: "Espera a que terminen tus análisis" });
  running.set(userId, (running.get(userId) ?? 0) + 1);
  try {
    const { text, lang } = c.req.valid("json");
    const { result, latencyMs } = await parseText(text, undefined, lang);
    return c.json({ ...result, model: TEXT_MODEL, latency_ms: latencyMs });
  } catch (err) {
    log.error({ requestId: c.get("requestId"), ...safeError(err) }, "parse-text failed");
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
    log.error({ requestId: c.get("requestId"), ...safeError(err) }, "tips failed");
    throw new HTTPException(502, { message: "No se pudieron generar recomendaciones" });
  }
});

/** Peticiones de herramientas que esperan a web (clave: usuario del JWT + turno): nadie más puede responderlas. */
const toolWaits = new Map<string, (r: ToolResult[]) => void>();
const TOOL_WAIT_MS = 20_000;
const ToolResults = z.object({
  turn: z.uuid(),
  results: z.array(z.object({ id: z.string().max(100), content: z.string().max(14_000), is_error: z.boolean().optional() })).max(6),
});
app.post("/v1/chat/tool-results", zValidator("json", ToolResults), (c) => {
  const { turn, results } = c.req.valid("json");
  const key = `${c.get("userId")}:${turn}`;
  const done = toolWaits.get(key);
  if (!done) return c.json({ error: "not_found" }, 404);
  done(results);
  return c.json({ ok: true });
});

/**
 * Asistente nutricionista (streaming SSE). Cuerpo JSON {messages, context, lang} o multipart (`payload` JSON + `image` opcional + `day_start`).
 * La foto se procesa en memoria (sin EXIF, 1024 px), no se guarda y cuenta para el tope diario de fotos (fila en jobs con image_key "chat-photo").
 * Eventos: {t:"delta",v} · {t:"done",suggestions,photos:{limit,remaining}} · {t:"error"}.
 */
app.post("/v1/chat", async (c) => {
  if (!CHAT_ENABLED) return c.json({ error: "not_found" }, 404);
  const userId = c.get("userId");
  if ((running.get(userId) ?? 0) >= MAX_ANALYSES_PER_USER) return c.json({ error: "Espera a que terminen tus análisis" }, 429);
  let payload: unknown, file: unknown, dayStart: unknown;
  if ((c.req.header("content-type") ?? "").includes("multipart/form-data")) {
    const form = await c.req.formData().catch(() => null);
    try { payload = JSON.parse(String(form?.get("payload") ?? "")); } catch { payload = null; }
    file = form?.get("image"); dayStart = form?.get("day_start");
  } else { payload = await c.req.json().catch(() => null); dayStart = c.req.query("day_start"); }
  const parsed = ChatRequest.safeParse(payload);
  if (!parsed.success) throw new HTTPException(400, { message: "Solicitud no válida" });
  const req = parsed.data;
  const image = file instanceof File && file.size > 0 ? file : undefined;
  if (image && image.size > MAX_BYTES) throw new HTTPException(413, { message: "Imagen demasiado grande" });

  // Turno de la cola justa y de la foto (en el mismo paso que la comprobación).
  running.set(userId, (running.get(userId) ?? 0) + 1);
  let hasPhotoSlot = false;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    running.set(userId, Math.max(0, (running.get(userId) ?? 1) - 1));
    if (hasPhotoSlot) { photoInflight.set(userId, Math.max(0, (photoInflight.get(userId) ?? 1) - 1)); hasPhotoSlot = false; }
  };
  try {
    const limit = photoLimitFor(c.get("role"), MAX_PHOTOS_PER_DAY, MAX_PHOTOS_PER_DAY_ADMIN);
    let webp: Buffer | undefined;
    if (image) {
      try {
        webp = await sharp(Buffer.from(await image.arrayBuffer()), { limitInputPixels: 50_000_000 })
          .rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      } catch { release(); throw new HTTPException(415, { message: "Formato de imagen no válido" }); }
      photoInflight.set(userId, (photoInflight.get(userId) ?? 0) + 1);
      hasPhotoSlot = true;
      const used = (await attemptsSince(userId, resolveDayStart(dayStart))) + (photoInflight.get(userId)! - 1);
      if (limitReached(used, limit)) { release(); return c.json({ code: "daily_photo_limit", limit, used }, 429); }
    }
    const usedBefore = (await attemptsSince(userId, resolveDayStart(dayStart))) + (photoInflight.get(userId) ?? 0) - (hasPhotoSlot ? 1 : 0);
    // Un solo modelo para texto y fotos; sin cambio silencioso a otro modelo: si falla, el cliente recibe { t: "error" }.
    const ac = new AbortController();
    const rid = c.get("requestId");
    return streamSSE(c, async (stream) => {
      stream.onAbort(() => ac.abort());
      const t0 = Date.now();
      const split = createSplitter();
      const send = (o: unknown) => stream.writeSSE({ data: JSON.stringify(o) });
      let failed = false;
      try {
        // Búsqueda en internet (opcional): solo el tema de comida, sin datos personales; si no hay datos propios y hay cupo.
        const lastUser = req.messages[req.messages.length - 1]!.content;
        const flags = detectRisks(lastUser);
        let web: Source[] = []; let searchFailed = false;
        if (WEB_SEARCH_ENABLED && needsSearch({ topic: req.topic, lastUser, groundingCount: req.grounding.length, hasImage: !!webp, risky: flags.length > 0 })) {
          const sLimit = photoLimitFor(c.get("role"), WEB_SEARCH_MAX_PER_DAY, WEB_SEARCH_MAX_PER_DAY_ADMIN);
          if ((await searchesSince(userId, resolveDayStart(dayStart))) < sLimit) {
            await send({ t: "searching" });
            try {
              web = await webSearch(req.topic!, req.lang, undefined, ac.signal);
              await withUser(db, userId, (tx) => tx.insert(jobs).values({ userId, status: "done", imageKey: WEB_SEARCH_KEY, model: "web-search", latencyMs: Date.now() - t0 }));
            } catch (e) { searchFailed = true; log.warn({ requestId: rid, ...safeError(e) }, "chat web search failed"); }
            await send({ t: "search", failed: searchFailed, sources: web.map((w) => ({ title: w.title, url: w.url, verified: w.verified })) });
          }
        }
        const messages = buildChatMessages(req, webp?.toString("base64"), { flags, web, searchFailed });
        // Las herramientas las ejecuta web: se le pide por el mismo flujo y se espera su respuesta.
        const execute: ToolExecutor = async (calls) => {
          const turn = randomUUID();
          const key = `${userId}:${turn}`;
          let timer: ReturnType<typeof setTimeout> | undefined;
          const answer = new Promise<ToolResult[]>((resolve) => {
            toolWaits.set(key, resolve);
            timer = setTimeout(() => resolve([]), TOOL_WAIT_MS);
            // Si la persona corta, se libera el turno de inmediato.
            if (ac.signal.aborted) resolve([]); else ac.signal.addEventListener("abort", () => resolve([]), { once: true });
          });
          try { await send({ t: "tool_use", turn, calls }); const r = await answer; ac.signal.throwIfAborted(); return r; }
          finally { clearTimeout(timer); toolWaits.delete(key); }
        };
        for await (const chunk of streamChat(CHAT_MODEL, messages, ac.signal, req.tools ? execute : undefined)) {
          const out = split.push(chunk);
          if (out) await send({ t: "delta", v: out });
        }
        const end = split.end();
        if (end.tail) await send({ t: "delta", v: end.tail });
        if (!end.reply) throw new Error("empty reply");
        const used = usedBefore + (webp ? 1 : 0);
        await send({ t: "done", suggestions: end.suggestions, photos: { limit, remaining: Math.max(0, limit - used) }, model: CHAT_MODEL, latency_ms: Date.now() - t0 });
      } catch (err) {
        failed = true;
        if (!ac.signal.aborted) {
          log.error({ requestId: rid, ...safeError(err) }, "chat failed");
          await send({ t: "error" }).catch(() => undefined);
        }
      } finally {
        // La foto del chat cuenta como intento (done/failed) igual que un análisis; no se guarda ninguna imagen.
        if (webp) {
          await withUser(db, userId, (tx) => tx.insert(jobs).values({
            userId, status: failed && !ac.signal.aborted ? "failed" : "done", imageKey: "chat-photo", model: CHAT_MODEL, latencyMs: Date.now() - t0,
          })).catch((e) => log.warn({ err: (e as Error).message }, "chat job insert failed"));
        }
        release();
      }
    });
  } catch (e) { release(); throw e; }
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
