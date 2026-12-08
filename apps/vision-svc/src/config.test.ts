import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("CHAT_MODEL", () => {
  it("por defecto es gemma4:31b-cloud", async () => {
    vi.stubEnv("CHAT_MODEL", "");
    const c = await import("./config");
    expect(c.CHAT_MODEL).toBe("gemma4:31b-cloud");
    expect(c.isCloud(c.CHAT_MODEL)).toBe(true);
  });
  it("se puede cambiar por entorno", async () => {
    vi.stubEnv("CHAT_MODEL", "otro:7b");
    expect((await import("./config")).CHAT_MODEL).toBe("otro:7b");
  });
});

describe("guardia de modelos cloud", () => {
  it("con el chat activo, CHAT_MODEL cloud exige ALLOW_CLOUD_MODELS=true", async () => {
    vi.stubEnv("CHAT_ENABLED", "true"); vi.stubEnv("ALLOW_CLOUD_MODELS", "false"); vi.stubEnv("VISION_MODEL", "qwen2.5vl:7b");
    await expect(import("./ollama")).rejects.toThrow(/cloud/);
  });
  it("con ALLOW_CLOUD_MODELS=true carga", async () => {
    vi.stubEnv("CHAT_ENABLED", "true"); vi.stubEnv("ALLOW_CLOUD_MODELS", "true"); vi.stubEnv("VISION_MODEL", "qwen2.5vl:7b");
    await expect(import("./ollama")).resolves.toBeTruthy();
  });
});
