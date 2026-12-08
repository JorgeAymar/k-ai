import { test, expect } from "../fixtures";
import { chatCounts, seedChatConversation, userRow } from "../support/db";
import { throwawayUser } from "../support/throwaway";

test.skip(process.env.E2E_CHAT !== "1", "needs the chat release (migration 0018); run with E2E_CHAT=1");

test.describe("Historial del chat: ciclo de vida", () => {
  test("aparece en la exportación y se borra con la cuenta", async ({ page, context, run }) => {
    const me = await throwawayUser(run.runId, "chathist", {}, context);
    await seedChatConversation(me.id, { title: "E2E historial", user: "¿Cuántas calorías tiene una manzana?", assistant: "Unas 95 kcal." });
    expect(await chatCounts(me.id)).toEqual({ conversations: 1, messages: 2 });

    const res = await page.request.get("/api/export");
    expect(res.ok()).toBe(true);
    const data = await res.json();
    const conv = data.chat_conversations.find((c: { title: string }) => c.title === "E2E historial");
    expect(conv).toBeTruthy();
    expect(conv.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    expect(conv.messages[0].content).toContain("manzana");
    expect(conv.messages[0].had_photo).toBe(false);

    await page.goto("/perfil/privacidad");
    await page.getByRole("button", { name: "Eliminar mi cuenta y todos mis datos" }).click();
    await page.getByPlaceholder("ELIMINAR").fill("eliminar");
    await page.getByRole("button", { name: "Eliminar cuenta", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 30_000 });
    expect(await userRow(me.email)).toBeUndefined();
    expect(await chatCounts(me.id)).toEqual({ conversations: 0, messages: 0 });
  });
});
