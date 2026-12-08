import { describe, expect, it } from "vitest";
import { createService, safeError } from "./app";

describe("request id", () => {
  const app = createService("t");
  app.get("/x", (c) => c.json({ ok: true }));
  app.get("/boom", () => { throw new Error("params: secret"); });

  it("echoes a valid x-request-id, also on errors", async () => {
    for (const path of ["/x", "/boom"]) {
      const res = await app.request(path, { headers: { "x-request-id": "abcdef12-3456" } });
      expect(res.headers.get("x-request-id")).toBe("abcdef12-3456");
    }
  });

  it("replaces an invalid or missing one", async () => {
    const res = await app.request("/x", { headers: { "x-request-id": "bad id!" } });
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("safeError never includes the message", () => {
    expect(JSON.stringify(safeError(new Error("params: secret")))).not.toContain("secret");
  });
});
