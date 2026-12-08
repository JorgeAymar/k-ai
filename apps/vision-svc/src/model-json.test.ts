import { describe, expect, it } from "vitest";
import { parseModelJson } from "./model-json";

describe("parseModelJson", () => {
  it.each([
    ['{"a":1}'],
    ['```json\n{"a":1}\n```'],
    ['**Asunto:** hola\n\n{"a":1}\n\nSaludos'],
  ])("extrae el objeto de %j", (s) => expect(parseModelJson(s)).toEqual({ a: 1 }));
  it("falla si no hay JSON", () => {
    expect(() => parseModelJson("Asunto: un buen día")).toThrow();
    expect(() => parseModelJson(undefined)).toThrow();
  });
});
