import { OLLAMA_API_KEY as KEY, WEB_SEARCH_URL, WEB_SEARCH_TIMEOUT_MS, SEARXNG_BASE_URL } from "./config";

/** Búsqueda web del asistente. Solo sale del servidor una consulta de ALIMENTO/TEMA ya sin datos personales; nunca se descargan páginas. */
export type SearchResult = { title: string; url: string; snippet: string };
export type Source = SearchResult & { verified: boolean };
export interface SearchProvider { search(query: string, max: number, signal?: AbortSignal): Promise<SearchResult[]> }

export const MAX_RESULTS = 5;
export const MAX_SNIPPET = 300;

/** Quita datos personales de la consulta: correos, enlaces, @usuarios, teléfonos y números largos. */
export function sanitizeQuery(q: string): string {
  return q
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ").replace(/https?:\/\/\S+|www\.\S+/gi, " ").replace(/@\w+/g, " ")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, " ").replace(/\b\d{5,}\b/g, " ")
    .replace(/[^\p{L}\p{N}\s%-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

const NEEDS = /kcal|calor|prote|grasa|az[uú]car|sodio|\bsal\b|carbohid|nutri|etiqueta|porci|cu[aá]nt|tiene|engorda|saludable|sano|ingredient|calories|protein|sugar|\bfat\b|sodium|how many|does .* have|caloria|gordura|a[cç][uú]car|quanto/i;
/** ¿Vale la pena buscar en internet? Solo si NO hay datos de la base/tabla propia, hay un tema de comida claro y la pregunta es de datos. */
export function needsSearch(o: { topic?: string; lastUser: string; groundingCount: number; hasImage: boolean; risky: boolean }): boolean {
  if (o.risky || o.groundingCount > 0 || o.hasImage) return false;
  const topic = sanitizeQuery(o.topic ?? "");
  return topic.length >= 3 && NEEDS.test(o.lastUser);
}

const TRUSTED = [
  /(^|\.)(minsal|ine|redsalud|inta|achipia|mma)\.(cl|gob\.cl)$/, /(^|\.)gob\.cl$/, /(^|\.)who\.int$/, /(^|\.)fao\.org$/, /(^|\.)usda\.gov$/,
  /(^|\.)nih\.gov$/, /(^|\.)fda\.gov$/, /(^|\.)openfoodfacts\.org$/, /(^|\.)redsalud\.gob\.cl$/, /\.edu(\.[a-z]{2})?$/,
  /(^|\.)(uchile|uc|puc|udec|usach|uai|udp|uandes|uvm|utalca|ufro)\.cl$/,
];
export const isTrusted = (host: string) => TRUSTED.some((r) => r.test(host.toLowerCase()));

const PRIVATE_V4 = /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
/** Solo https público: sin credenciales, puerto raro, IP privada/local ni nombres internos (defensa SSRF; además no se descargan páginas). */
export function isSafeUrl(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h.includes(".") && !h.includes(":")) return null;
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".localhost") || h.endsWith(".lan")) return null;
  if (PRIVATE_V4.test(h) || h.includes(":") /* IPv6 literal */ || /^\d+$/.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h) && PRIVATE_V4.test(h)) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return null;
  return u;
}

const clean = (s: unknown, max: number) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Filtra, limpia, ordena (dominios confiables primero) y recorta. El texto de las páginas es dato no confiable. */
export function rankResults(results: SearchResult[], max = MAX_RESULTS): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const r of results) {
    const u = isSafeUrl(String(r?.url ?? ""));
    if (!u || seen.has(u.href)) continue;
    seen.add(u.href);
    out.push({ title: clean(r.title, 120) || u.hostname, url: u.href, snippet: clean(r.snippet, MAX_SNIPPET), verified: isTrusted(u.hostname) });
  }
  return [...out.keys()].sort((a, b) => Number(out[b]!.verified) - Number(out[a]!.verified) || a - b).map((i) => out[i]!).slice(0, max);
}

/** Proveedor por defecto: API web_search de Ollama (POST {query, max_results} → {results:[{title,url,content}]}). */
export const ollamaProvider: SearchProvider = {
  async search(query, max, signal) {
    if (!KEY) throw new Error("no key");
    const res = await fetch(WEB_SEARCH_URL, {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ query, max_results: Math.min(max, MAX_RESULTS) }),
      signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(WEB_SEARCH_TIMEOUT_MS)]),
    });
    if (!res.ok) throw new Error(`web_search ${res.status}`);
    const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
    return (data.results ?? []).slice(0, 10).map((r) => ({ title: String(r.title ?? ""), url: String(r.url ?? ""), snippet: String(r.content ?? "") }));
  },
};

/**
 * Proveedor por defecto: SearXNG interno (adaptado de orion-chat/src/lib/search.ts: JSON, motores aptos para servidores,
 * un resultado por dominio). Sale solo la consulta, sin identidad.
 */
export const searxngProvider: SearchProvider = {
  async search(query, max, signal) {
    const url = new URL("/search", SEARXNG_BASE_URL);
    url.searchParams.set("q", query); url.searchParams.set("format", "json"); url.searchParams.set("safesearch", "1");
    url.searchParams.set("engines", "duckduckgo,brave,mojeek");
    const res = await fetch(url, {
      headers: { Accept: "text/html,application/json;q=0.9,*/*;q=0.8", "User-Agent": "Mozilla/5.0 (compatible; k-ai-assistant/1.0)" },
      signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(WEB_SEARCH_TIMEOUT_MS)]), cache: "no-store",
    });
    if (!res.ok) throw new Error(`searxng ${res.status}`);
    const data = (await res.json().catch(() => null)) as { results?: { title?: string; url?: string; content?: string }[] } | null;
    if (!data) throw new Error("searxng bad body");
    return dedupeByDomain((data.results ?? []).slice(0, 20).map((r) => ({ title: String(r.title ?? ""), url: String(r.url ?? ""), snippet: String(r.content ?? "") })), max * 2);
  },
};

/** Un resultado por dominio (el primero, que es el mejor posicionado). */
export function dedupeByDomain(results: SearchResult[], max: number): SearchResult[] {
  const seen = new Set<string>(); const out: SearchResult[] = [];
  for (const r of results) {
    let d: string; try { d = new URL(r.url).hostname.replace(/^www\./, ""); } catch { continue; }
    if (seen.has(d)) continue; seen.add(d); out.push(r); if (out.length >= max) break;
  }
  return out;
}

export const defaultProvider = (): SearchProvider => (SEARXNG_BASE_URL ? searxngProvider : ollamaProvider);

export async function webSearch(topic: string, lang: "es" | "en" | "pt", provider: SearchProvider = defaultProvider(), signal?: AbortSignal): Promise<Source[]> {
  const suffix = { es: "información nutricional", en: "nutrition facts", pt: "informação nutricional" }[lang];
  const q = sanitizeQuery(topic);
  if (q.length < 3) return [];
  return rankResults(await provider.search(`${q} ${suffix}`, MAX_RESULTS, signal));
}
