import { resolve } from "node:path";
import { test, expect } from "../fixtures";
import { throwawayUser } from "../support/throwaway";
import type { Page, Route } from "@playwright/test";

/**
 * Asistente nutricionista (/chat) con /api/chat simulado (page.route): sin IA real.
 * El historial también se simula (/api/chat/conversations), así no depende de la migración 0018; requiere CHAT_HISTORY_ENABLED distinto de false.
 * El asistente está APAGADO por defecto: esta spec solo corre con E2E_CHAT=1 y la app levantada con CHAT_ENABLED=true.
 */
test.skip(process.env.E2E_CHAT !== "1", "Asistente apagado: define E2E_CHAT=1 (y CHAT_ENABLED=true en la app)");

const MEAL_JPG = resolve(__dirname, "../fixtures/meal.generated.jpg");
const sse = (events: object[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
const stream = (route: Route, events: object[], headers: Record<string, string> = {}) =>
  route.fulfill({ status: 200, contentType: "text/event-stream", headers: { "x-chat-remaining": "19", ...headers }, body: sse(events) });
const REPLY = [
  { t: "delta", v: "Una porción de pan de pascua de unos 80 g tiene **250–300 kcal** (estimación).\n\n- Carbohidratos: ~45 g\n- Grasas: ~7 g" },
  { t: "done", suggestions: ["Dame una opción más liviana", "¿Y una once con proteína?"], photos: { limit: 10, remaining: 9 } },
];
const input = (p: Page) => p.getByLabel("Mensaje para el nutricionista");
const send = (p: Page) => p.getByRole("button", { name: "Enviar", exact: true });

test.describe("Asistente nutricionista", () => {
  test.beforeEach(async ({ context, run }, testInfo) => { await throwawayUser(run.runId, `ch-${testInfo.workerIndex}`, {}, context); });

  test("estado vacío con tarjetas, enviar, respuesta en streaming con markdown, sugerencias y acciones", async ({ page }) => {
    const bodies: { messages: { role: string; content: string }[] }[] = [];
    await page.route("**/api/chat", (r) => { bodies.push(r.request().postDataJSON()); return stream(r, REPLY); });
    await page.goto("/chat");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Nutricionista K-AI");
    await expect(page.getByText("No reemplaza a un nutricionista")).toBeVisible();
    await expect(page.getByRole("group", { name: "Ideas para empezar" }).getByRole("button")).toHaveCount(4);
    await expect(send(page)).toBeDisabled();
    await input(page).fill("¿Cuántas kcal tiene una porción de pan de pascua?");
    await send(page).click();
    const log = page.getByRole("log");
    await expect(log).toContainText("250–300 kcal");
    await expect(log.locator("strong")).toHaveText("250–300 kcal");
    await expect(log.locator("li")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Copiar" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Regenerar" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Preguntas sugeridas" }).getByRole("button")).toHaveCount(2);
    expect(bodies[0]!.messages).toEqual([{ role: "user", content: "¿Cuántas kcal tiene una porción de pan de pascua?" }]);
    // sin HTML crudo: nada del texto se interpreta como marcado
    await expect(log.locator("script, img[src^='http']")).toHaveCount(0);
  });

  test("una tarjeta de inicio envía su pregunta; regenerar reenvía el último turno", async ({ page }) => {
    let n = 0;
    await page.route("**/api/chat", (r) => { n++; return stream(r, REPLY); });
    await page.goto("/chat");
    await page.getByRole("group", { name: "Ideas para empezar" }).getByRole("button").first().click();
    await expect(page.getByRole("log")).toContainText("estimación");
    await page.getByRole("button", { name: "Regenerar" }).click();
    await expect.poll(() => n).toBe(2);
  });

  test("error: mensaje claro y Reintentar vuelve a enviar", async ({ page, allowConsole, allowRequests }) => {
    allowConsole(/Failed to load resource/); allowRequests(/\/api\/chat 502/);
    let n = 0;
    await page.route("**/api/chat", (r) => (n++ === 0 ? r.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ code: "failed", error: "No pudimos responder. Intenta de nuevo." }) }) : stream(r, REPLY)));
    await page.goto("/chat");
    await input(page).fill("hola");
    await send(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "No pudimos responder" })).toBeVisible();
    await page.getByRole("button", { name: "Reintentar" }).click();
    await expect(page.getByRole("log")).toContainText("250–300 kcal");
  });

  test("error a mitad de la respuesta conserva el texto parcial", async ({ page }) => {
    await page.route("**/api/chat", (r) => stream(r, [{ t: "delta", v: "Respuesta parcial" }, { t: "error" }]));
    await page.goto("/chat");
    await input(page).fill("hola");
    await send(page).click();
    await expect(page.getByRole("log")).toContainText("Respuesta parcial");
    await expect(page.getByRole("alert").filter({ hasText: "No pudimos responder" })).toBeVisible();
  });

  test("tope diario: tarjeta de límite, campo deshabilitado y 'Ir a Hoy'", async ({ page, allowConsole, allowRequests }) => {
    allowConsole(/Failed to load resource/); allowRequests(/\/api\/chat 429/);
    await page.route("**/api/chat", (r) => r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ code: "daily_chat_limit", limit: 20, used: 20, error: "Llegaste al máximo de 20 mensajes de hoy." }) }));
    await page.goto("/chat");
    await input(page).fill("hola");
    await send(page).click();
    await expect(page.getByRole("heading", { name: "Llegaste al máximo de mensajes de hoy" })).toBeVisible();
    await expect(input(page)).toBeDisabled();
    await expect(page.getByRole("link", { name: /Ir a Hoy/ })).toHaveAttribute("href", "/");
  });

  test("Nueva conversación limpia el chat; los controles tienen nombre accesible y 44 px", async ({ page }) => {
    await page.route("**/api/chat", (r) => stream(r, REPLY));
    await page.goto("/chat");
    await input(page).fill("hola");
    await send(page).click();
    await expect(page.getByRole("log")).toContainText("estimación");
    for (const name of ["Volver", "Nueva conversación", "Agregar foto"]) {
      const box = await page.getByRole(name === "Volver" ? "link" : "button", { name }).boundingBox();
      expect(box!.width, name).toBeGreaterThanOrEqual(44); expect(box!.height, name).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole("button", { name: "Nueva conversación" }).click();
    await expect(page.getByRole("log").getByText("estimación")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Ideas para empezar" })).toBeVisible();
  });

  test("foto adjunta: miniatura, se envía como multipart y cuenta fotos restantes", async ({ page }) => {
    let ct = "";
    await page.route("**/api/chat", (r) => { ct = r.request().headers()["content-type"] ?? ""; return stream(r, REPLY); });
    await page.goto("/chat");
    await page.getByRole("button", { name: "Agregar foto" }).click();
    await expect(page.getByRole("button", { name: "Tomar foto" })).toBeVisible();
    await page.locator('input[type=file]:not([capture])').setInputFiles(MEAL_JPG);
    await expect(page.getByRole("img", { name: "Foto adjunta" })).toBeVisible();
    await send(page).click();
    await expect(page.getByRole("log").getByRole("img", { name: "Foto adjunta" })).toBeVisible();
    expect(ct).toContain("multipart/form-data");
    await expect(page.getByRole("link", { name: "Registrar esta comida" })).toBeVisible();
  });

  test("búsqueda en internet: indicador y fuentes con enlace seguro", async ({ page }) => {
    await page.route("**/api/chat", (r) => stream(r, [
      { t: "searching" },
      { t: "search", failed: false, sources: [{ title: "MINSAL", url: "https://www.minsal.cl/x", verified: true }, { title: "Blog", url: "https://blog.example.com/y", verified: false }] },
      ...REPLY,
    ]));
    await page.goto("/chat");
    await input(page).fill("¿cuántas kcal tiene el queso mantecoso?");
    await send(page).click();
    await expect(page.getByText("Buscó en internet")).toBeVisible();
    const link = page.getByRole("link", { name: /MINSAL/ });
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(page.getByRole("link", { name: /Blog/ })).toContainText("fuente no verificada");
  });

  test("voz: reconocedor simulado deja el texto en el campo para revisarlo; permiso denegado muestra aviso", async ({ page }) => {
    await page.addInitScript(() => {
      class SR {
        lang = ""; interimResults = false; continuous = false;
        onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: { error: string }) => void) | null = null;
        start() { setTimeout(() => {
          if ((window as unknown as { __mode?: string }).__mode === "denied") { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }
          else this.onresult?.({ results: [Object.assign([{ transcript: "qué ceno hoy" }], { isFinal: true })] });
        }, 50); }
        stop() { this.onend?.(); }
      }
      const w = window as unknown as { webkitSpeechRecognition: unknown; SpeechRecognition: unknown };
      w.webkitSpeechRecognition = SR; w.SpeechRecognition = SR;
    });
    await page.goto("/chat");
    await page.getByRole("button", { name: "Dictar por voz" }).click();
    await expect(input(page)).toHaveValue("qué ceno hoy");
    await page.evaluate(() => { (window as unknown as { __mode: string }).__mode = "denied"; });
    const voice = page.getByRole("dialog", { name: "Transcripción en vivo" });
    await voice.getByRole("button", { name: "Listo" }).click();
    await expect(input(page)).toHaveValue("qué ceno hoy");
    await page.getByRole("button", { name: /Dictar por voz|Detener dictado/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "No hay permiso para usar el micrófono" })).toBeVisible();
    await expect(voice).toHaveCount(0);
  });

  test("a 320 px no hay desplazamiento horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/chat");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("historial: abrir, continuar con su conversationId, borrar con confirmación y estado vacío", async ({ page }) => {
    const id = "0190a000-0000-7000-8000-000000000001";
    let items = [{ id, title: "Pan de pascua", updatedAt: new Date().toISOString(), messageCount: 2 }];
    const bodies: { conversationId?: string }[] = [];
    await page.route("**/api/chat/conversations**", (r) => {
      const url = new URL(r.request().url());
      if (r.request().method() === "DELETE") { items = []; return r.fulfill({ json: { ok: true } }); }
      if (url.pathname.endsWith(id)) return r.fulfill({ json: { id, messages: [
        { id: "m1", role: "user", content: "¿Y esta foto?", hadPhoto: true },
        { id: "m2", role: "assistant", content: "Son **250 kcal**.", sources: [{ title: "Fuente", url: "https://example.com/a" }] },
      ] } });
      return r.fulfill({ json: { items, hasMore: false, page: 1 } });
    });
    await page.route("**/api/chat", (r) => { bodies.push(r.request().postDataJSON()); return stream(r, [{ t: "conversation", id }, ...REPLY]); });
    await page.goto("/chat");
    const open = page.getByRole("button", { name: "Historial", exact: true });
    await open.click();
    const sheet = page.getByRole("dialog", { name: "Historial de conversaciones" });
    await sheet.getByRole("button", { name: /^Pan de pascua/ }).click();
    const log = page.getByRole("log");
    await expect(log).toContainText("con foto");
    await expect(log.locator("strong")).toHaveText("250 kcal");
    await expect(log.getByRole("link", { name: "Fuente" })).toHaveAttribute("href", "https://example.com/a");
    await input(page).fill("¿Y con palta?");
    await send(page).click();
    await expect.poll(() => bodies[0]?.conversationId).toBe(id);
    await open.click();
    await sheet.getByRole("button", { name: "Borrar conversación: Pan de pascua" }).click();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Borrar conversación: Pan de pascua" }).click();
    await sheet.getByRole("alertdialog").getByRole("button", { name: "Borrar", exact: true }).click();
    await expect(sheet).toContainText("Aún no tienes conversaciones guardadas.");
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
  });
});
