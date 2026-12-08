/** Configuración de vision-svc. Todo se puede cambiar por variables de entorno (ver .env.example). */
const num = (v: string | undefined, def: number) => Number(v) || def;

export const OLLAMA_URL = (process.env.OLLAMA_BASE_URL || process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
export const OLLAMA_API_KEY = process.env.OLLAMA_API_KEY;
export const DEFAULT_MODEL = "qwen2.5vl:7b";
/** Modelo de visión: VISION_MODEL (canónico), luego OLLAMA_MODEL (heredado), luego el valor por defecto. */
export const VISION_MODEL_NAME = process.env.VISION_MODEL || process.env.OLLAMA_MODEL || DEFAULT_MODEL;
export const OLLAMA_KEEP_ALIVE = process.env.OLLAMA_KEEP_ALIVE || "30m";
export const VISION_TIMEOUT_MS = num(process.env.VISION_TIMEOUT_MS, 180_000);
export const TEXT_TIMEOUT_MS = num(process.env.TEXT_TIMEOUT_MS, 120_000);
export const TIPS_TIMEOUT_MS = num(process.env.TIPS_TIMEOUT_MS, 90_000);
export const MAX_IMAGE_BYTES = num(process.env.MAX_IMAGE_MB, 10) * 1024 * 1024;
export const MAX_ANALYSES_PER_USER = num(process.env.MAX_ANALYSES_PER_USER, 2);
export const S3_REGION = process.env.S3_REGION || "us-east-1";
/** Modelos opcionales y política de modelos cloud (un modelo cloud envía datos fuera del servidor). */
export const TIPS_MODEL = process.env.TIPS_MODEL || VISION_MODEL_NAME;
export const FALLBACK_MODEL_NAME = process.env.OLLAMA_MODEL_FALLBACK || undefined;
export const TEXT_MODEL_LOCAL = process.env.TEXT_MODEL_LOCAL || undefined;
/** Modelo único del asistente (texto y fotos del chat). Sin respaldo: si falla, el chat responde un error amable. */
export const CHAT_MODEL = process.env.CHAT_MODEL?.trim() || "gemma4:31b-cloud";
export const ALLOW_CLOUD_MODELS = process.env.ALLOW_CLOUD_MODELS === "true";
export const isCloud = (m: string) => m.endsWith(":cloud") || m.includes("-cloud");

/** Entero positivo desde env; si es inválido usa el valor por defecto y avisa en el log. */
export function positiveInt(name: string, raw: string | undefined, def: number): number {
  if (raw === undefined || raw.trim() === "") return def;
  const n = Number(raw);
  if (Number.isInteger(n) && n > 0) return n;
  console.warn(JSON.stringify({ level: "warn", msg: `${name} inválido ("${raw}"): se usa ${def}` }));
  return def;
}
/** Máximo de análisis de foto por usuario y día local (usuarios / administradores). */
export const MAX_PHOTOS_PER_DAY = positiveInt("MAX_PHOTOS_PER_DAY", process.env.MAX_PHOTOS_PER_DAY, 10);
export const MAX_PHOTOS_PER_DAY_ADMIN = positiveInt("MAX_PHOTOS_PER_DAY_ADMIN", process.env.MAX_PHOTOS_PER_DAY_ADMIN, 20);
/** Tiempo máximo de una respuesta del asistente nutricionista (streaming). */
export const CHAT_TIMEOUT_MS = num(process.env.CHAT_TIMEOUT_MS, 120_000);
/** Búsqueda en internet del asistente (proveedor: API web_search de Ollama, con la misma OLLAMA_API_KEY). */
const on = (v: string | undefined) => ["true", "1", "on"].includes((v ?? "").trim().toLowerCase());
/** Apagados por defecto: el asistente y su búsqueda en internet solo se activan con CHAT_ENABLED=true / WEB_SEARCH_ENABLED=true. */
export const CHAT_ENABLED = on(process.env.CHAT_ENABLED);
export const WEB_SEARCH_ENABLED = on(process.env.WEB_SEARCH_ENABLED);
export const WEB_SEARCH_URL = process.env.WEB_SEARCH_URL || "https://ollama.com/api/web_search";
export const WEB_SEARCH_TIMEOUT_MS = num(process.env.WEB_SEARCH_TIMEOUT_MS, 8_000);
export const WEB_SEARCH_MAX_PER_DAY = positiveInt("WEB_SEARCH_MAX_PER_DAY", process.env.WEB_SEARCH_MAX_PER_DAY, 10);
export const WEB_SEARCH_MAX_PER_DAY_ADMIN = positiveInt("WEB_SEARCH_MAX_PER_DAY_ADMIN", process.env.WEB_SEARCH_MAX_PER_DAY_ADMIN, 30);
/** SearXNG interno (proveedor por defecto de la búsqueda); si falta, se usa la API web_search de Ollama. */
export const SEARXNG_BASE_URL = (process.env.SEARXNG_BASE_URL || "").replace(/\/+$/, "");
