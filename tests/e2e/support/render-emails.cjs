/* Renders the welcome and daily emails from the app's own renderers (apps/web/src/lib/mail.ts) with demo data.
 * Usage: node render-emails.cjs <outDir>  -> writes <outDir>/email-welcome.html and email-daily.html. No network, no SMTP. */
const Module = require("node:module"), fs = require("node:fs"), path = require("node:path");
const WEB = path.resolve(__dirname, "../../../apps/web");
const ts = require(require.resolve("typescript", { paths: [path.resolve(__dirname, "../../..")] }));
process.env.SMTP_HOST = "demo.invalid"; process.env.APP_URL = process.env.APP_URL || "http://localhost:3000"; process.env.APP_ENV = "dev";
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...r) {
  if (req === "server-only") return path.resolve(__dirname, "render-emails-stub.cjs");
  if (req.startsWith("@/")) req = path.join(WEB, "src", req.slice(2));
  if (!req.startsWith(".") && !path.isAbsolute(req) && /^nodemailer/.test(req)) return origResolve.call(this, req, { ...r[0], paths: [path.join(WEB, "node_modules"), path.join(WEB, "..", "..", "node_modules")] }, ...r.slice(1));
  return origResolve.call(this, req, ...r);
};
const compile = (m, file) => m._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX }, fileName: file }).outputText, file);
Module._extensions[".ts"] = compile; Module._extensions[".tsx"] = compile;
const out = process.argv[2];
(async () => {
  let welcome = "";
  const nm = require("nodemailer");
  nm.createTransport = () => ({ sendMail: async (m) => { welcome = m.html; return {}; } });
  const mail = require(path.join(WEB, "src/lib/mail.ts"));
  await mail.sendWelcome("lucia@ejemplo.com", "Lucía Demo", 1850, "es");
  const daily = mail.renderDailyDigest("Lucía Demo", "2026-12-07", {
    kcal: 1760, kcalTarget: 1850, proteinG: 98, proteinTarget: 110, carbsG: 205, carbsTarget: 220, fatG: 58, fatTarget: 62,
    waterGlasses: 7, waterTarget: 8, meals: 4, weekKcal: 11200, weekLimit: 12950, streak: 6, goal: "maintain",
    habits: { windowDays: 7, daysWithData: 6, avgKcal: 1790, avgProteinG: 96 },
  }, {
    headline: "Buen ritmo, Lucía: ayer cerraste muy cerca de tu meta",
    tips: ["Suma una fuente de proteína en la cena para llegar a tu meta.", "Tomaste 7 de 8 vasos: un vaso más y lo cierras.", "Mantén la racha de 6 días con un desayuno ligero."],
    recipe: { title: "Bowl de pollo con aguacate", minutes: 20, kcal: 520, ingredients: ["150 g de pollo a la plancha", "1/2 aguacate", "Arroz integral", "Jitomate y cilantro"], steps: ["Cocina el pollo a la plancha.", "Arma el bowl con arroz, aguacate y jitomate.", "Termina con cilantro y limón."] },
  }, "#", "es");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "email-welcome.html"), welcome);
  fs.writeFileSync(path.join(out, "email-daily.html"), daily.html);
})().catch((e) => { console.error(e); process.exit(1); });
