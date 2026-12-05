import { describe, expect, it } from "vitest";
import { imagePrompt, textPrompt, toLang, toVisionResult } from "./ollama";

const item = (i: number) => ({ name_es: `Alimento ${i}`, name_en: `food ${i}`, grams: 100, confidence: 0.9 });

describe("toVisionResult", () => {
  it("deduplica antes de aplicar el tope de 20 (UT-064)", () => {
    const items = [...Array.from({ length: 20 }, (_, i) => item(i)), item(0)]; // 21 con un repetido
    expect(toVisionResult({ items }).items).toHaveLength(20);
  });
  it("recorta a 20 si hay más elementos distintos", () => {
    expect(toVisionResult({ items: Array.from({ length: 25 }, (_, i) => item(i)) }).items).toHaveLength(20);
  });
  it("sigue rechazando elementos inválidos", () => {
    expect(() => toVisionResult({ items: [{ ...item(1), grams: -5 }] })).toThrow();
  });
});

describe("idioma de los prompts", () => {
  it("por defecto pide los nombres en español", () => {
    expect(imagePrompt()).toContain("name_es: nombre corto en español");
    expect(textPrompt()).toContain("describe lo que comió, en español");
  });
  it("adapta nombres, notas y porciones al idioma pedido", () => {
    expect(imagePrompt("en")).toContain("name_es: nombre corto en inglés");
    expect(textPrompt("en")).toContain("1 slice of bread = 30 g");
    expect(textPrompt("pt")).toContain("name_es: nombre corto en portugués de Brasil");
    expect(textPrompt("pt")).toContain("notes en portugués");
  });
  it("un idioma desconocido o ausente cae a español", () => {
    expect(toLang("fr")).toBe("es");
    expect(toLang(null)).toBe("es");
    expect(toLang("pt")).toBe("pt");
  });
});
