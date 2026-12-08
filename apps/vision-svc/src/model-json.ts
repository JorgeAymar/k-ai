/**
 * Los modelos en la nube pueden ignorar `format` y contestar con texto, con Markdown o con el JSON entre
 * ```. Por eso se pide el JSON también en el prompt y aquí se extrae el objeto de la respuesta.
 */
export const jsonInstruction = (schema: unknown) =>
  `\n\nResponde ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después, sin Markdown, con este JSON Schema:\n${JSON.stringify(schema)}`;

export function parseModelJson(content: string | undefined): unknown {
  const text = content ?? "";
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("la respuesta del modelo no trae JSON");
  return JSON.parse(text.slice(a, b + 1));
}
