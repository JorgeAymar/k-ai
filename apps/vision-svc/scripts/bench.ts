/**
 * Compara modelos de visión de Ollama con las mismas fotos y textos.
 * Uso: pnpm --filter @kai/vision-svc bench -- <foto1.jpg> [foto2.jpg ...]
 * Modelos: BENCH_MODELS="modelo1,modelo2" (por defecto VISION_MODEL)
 */
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { analyzeImage, parseText } from "../src/ollama";
import { DEFAULT_MODEL, VISION_MODEL_NAME } from "../src/config";

const models = (process.env.BENCH_MODELS ?? [...new Set([VISION_MODEL_NAME, DEFAULT_MODEL])].join(",")).split(",");
const photos = process.argv.slice(2).filter((a) => a !== "--");
const texts = ["2 huevos revueltos con una tostada y un café con leche", "3 tacos de pastor y una coca", "un plato de arroz con pollo y ensalada"];

for (const model of models) {
  console.log(`\n=== ${model} ===`);
  // Calentamiento: cargar el modelo en memoria para medir latencia real.
  await parseText("una manzana", model).catch((e) => console.log("  calentamiento falló:", e.message));
  for (const p of photos) {
    const webp = await sharp(readFileSync(p)).rotate().resize(1024, 1024, { fit: "inside" }).webp({ quality: 82 }).toBuffer();
    try {
      const { result, latencyMs } = await analyzeImage(webp, model);
      console.log(`  📷 ${p.split("/").pop()} ${(latencyMs / 1000).toFixed(1)} s → ${result.items.map((i) => `${i.name_es} ${i.grams} g (${i.confidence})`).join(" · ")}`);
    } catch (e) { console.log(`  📷 ${p.split("/").pop()} ERROR ${(e as Error).message}`); }
  }
  for (const t of texts) {
    try {
      const { result, latencyMs } = await parseText(t, model);
      console.log(`  ✍️  "${t}" ${(latencyMs / 1000).toFixed(1)} s → ${result.items.map((i) => `${i.name_es} ${i.grams} g`).join(" · ")}`);
    } catch (e) { console.log(`  ✍️  "${t}" ERROR ${(e as Error).message}`); }
  }
}
