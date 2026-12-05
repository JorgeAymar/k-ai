// K-AI documentation -> PDF builder (cover, table of contents with real page numbers,
// running header, "Page X of Y" footer, Mermaid diagrams rendered as SVG).
//
// Usage (from the repository root):
//   node scripts/docs-pdf/build.mjs                 # rebuild every PDF in docs/pdf/
//   node scripts/docs-pdf/build.mjs tech guide      # only some jobs (see JOBS below; names or output files)
//   node scripts/docs-pdf/build.mjs --files docs/qa/a.md docs/qa/b.md [--lang es|en] [--out-dir docs/pdf/qa] [--series "K-AI · QA"]
//                                                    # any Markdown files, one PDF each (<name>.pdf)
//
// Requirements:
//   - npm packages: playwright, marked, mermaid, @fontsource/inter. They are resolved from this folder upward,
//     or from DOCS_PDF_DEPS (a folder that contains node_modules/), e.g.
//       mkdir -p /tmp/docs-pdf && cd /tmp/docs-pdf && npm i playwright marked mermaid @fontsource/inter
//       DOCS_PDF_DEPS=/tmp/docs-pdf node scripts/docs-pdf/build.mjs
//   - Chromium: CHROME_PATH=<executable>, or Playwright's default browser (npx playwright install chromium).
//   - poppler (pdfinfo, pdftotext) and qpdf on PATH (macOS: brew install poppler qpdf).
// Optional env: DOCS_REPO (repository root, default: two folders above this script), DOCS_DATE (default: today).
//
// How page numbers work: the body is printed once with invisible markers inside each heading, the markers are
// located with pdftotext, and the body is printed again with those numbers in the table of contents.
// The cover is printed separately (no header/footer) and merged in front with qpdf, so page 1 is the TOC.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const SCRIPT_DIR = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(process.env.DOCS_REPO || path.join(SCRIPT_DIR, "..", ".."));
const DOCS = path.join(REPO, "docs");
const require_ = createRequire(path.join(process.env.DOCS_PDF_DEPS || SCRIPT_DIR, "_resolve.js"));
const pw = await import(pathToFileURL(require_.resolve("playwright")).href);
const chromium = pw.chromium || pw.default.chromium;
const mk = await import(pathToFileURL(require_.resolve("marked")).href);
const marked = mk.marked || mk.default.marked;
const MERMAID = path.join(path.dirname(require_.resolve("mermaid/package.json")), "dist", "mermaid.min.js");
let FONTDIR = null;
try { FONTDIR = path.join(path.dirname(require_.resolve("@fontsource/inter/package.json")), "files"); } catch { /* falls back to Helvetica */ }
const LOGO = fs.readFileSync(path.join(REPO, "apps/web/public/logo.svg"), "utf8");
const DATE = process.env.DOCS_DATE || new Date().toISOString().slice(0, 10);
const TMP = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "kai-docs-pdf-"));

// ---------- i18n of the PDF chrome ----------
const L = {
  en: { page: "Page", of: "of", toc: "Contents", version: "Version", chapter: "Chapter", appendix: "Appendix", docs: "Documentation", tech: "Technical documentation" },
  es: { page: "Página", of: "de", toc: "Índice", version: "Versión", chapter: "Capítulo", appendix: "Anexo", docs: "Documentación", tech: "Documentación técnica" },
};

// ---------- jobs ----------
const TECH_CHAPTERS = ["architecture.md", "api.md", "data-model.md", "auth.md", "meal-logging.md", "i18n.md", "emails.md", "privacy-security.md", "operations.md"];
const single = (file, extra = {}) => ({ mode: "single", file: path.join(DOCS, file), out: file.replace(/\.md$/, ".pdf"), lang: "es", ...extra });
const JOBS = {
  tech: {
    mode: "book", out: "K-AI-Documentacion-tecnica.pdf", lang: "es",
    cover: { kicker: "Documentación", title: "K-AI", subtitle: "Documentación técnica",
      blurb: "Arquitectura, API, modelo de datos, autenticación, registro de comidas, internacionalización, correos, privacidad y seguridad, y operación de la aplicación web progresiva K-AI." },
    header: "K-AI · Documentación técnica",
    chapters: [{ file: "README.md", title: "Acerca de esta documentación" }, ...TECH_CHAPTERS.map((file) => ({ file })), { file: "CREDITS.md", appendix: "A" }],
    external: { "user-guide-es.md": "K-AI-Guia-de-usuario.pdf" },
  },
  guide: single("user-guide-es.md", { out: "K-AI-Guia-de-usuario.pdf",
    cover: { kicker: "Documentación", title: "K-AI", subtitle: "Guía de usuario",
      blurb: "Cómo entrar, registrar y revisar comidas, seguir tu progreso, configurar tu perfil y administrar el acceso en K-AI." },
    header: "K-AI · Guía de usuario" }),
  readme: single("README.md", { title: "Índice de documentación", header: "K-AI · Índice de documentación" }),
  ...Object.fromEntries(TECH_CHAPTERS.map((f) => [f.replace(/\.md$/, ""), single(f)])),
  "user-guide-es": single("user-guide-es.md", { kicker: "K-AI · Documentación" }),
  credits: single("CREDITS.md"),
  "readme-proyecto": { mode: "single", file: path.join(REPO, "README.md"), out: "README-proyecto.pdf", lang: "en",
    cover: { kicker: "Project overview", title: "K-AI", subtitle: "Snap a photo. Know what you eat." }, header: "K-AI · Project overview" },
};

// ---------- helpers ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const slug = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const chId = (file) => "ch-" + slug(path.basename(file).replace(/\.md$/, ""));
const fontFaces = () => !FONTDIR ? "" :
  [400, 500, 600, 700, 800].map((w) => `@font-face{font-family:"InterK";font-style:normal;font-weight:${w};src:url("${pathToFileURL(path.join(FONTDIR, `inter-latin-${w}-normal.woff2`))}") format("woff2");}`).join("")
  + `@font-face{font-family:"InterK";font-style:italic;font-weight:400;src:url("${pathToFileURL(path.join(FONTDIR, "inter-latin-400-italic.woff2"))}") format("woff2");}`;
const absSrc = (html, dir) => html.replace(/(<img\b[^>]*\bsrc=")(?![a-z]+:)([^"]+)"/gi, (_, a, src) => `${a}${pathToFileURL(path.resolve(dir, src))}"`);

const CSS = () => fontFaces() + `
@page { size: A4; margin: 24mm 20mm 22mm 20mm; }
:root { --lime:#9ACD3C; --ink:#141714; --muted:#6B7069; --olive:#3F6B0F; --line:#DDE1DA; --zebra:#F5F7F2; --code:#F3F4F2; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: "InterK", "Helvetica Neue", Arial, sans-serif; color: var(--ink); font-size: 9.8pt; line-height: 1.55; margin: 0; }
a { color: var(--olive); text-decoration: none; border-bottom: 0.5pt solid rgba(63,107,15,.35); }
.mk { position: absolute; font-size: 1px; color: #fff; line-height: 0; white-space: nowrap; }
.final .mk { display: none; }

.toc { page-break-after: always; }
.toc h1 { font-size: 22pt; font-weight: 700; letter-spacing: -.01em; margin: 0 0 2mm; }
.toc .rule { width: 18mm; height: 2.5pt; background: var(--lime); margin: 0 0 8mm; }
.toc ol { list-style: none; padding: 0; margin: 0; }
.toc li { display: flex; align-items: baseline; break-inside: avoid; margin: 0; }
.toc li a { color: inherit; border: 0; display: flex; align-items: baseline; width: 100%; gap: 2mm; }
.toc li .t { flex: 0 1 auto; }
.toc li .dots { flex: 1 1 auto; border-bottom: 0.8pt dotted #B9BEB5; transform: translateY(-1.2mm); min-width: 6mm; }
.toc li .p { flex: 0 0 auto; font-variant-numeric: tabular-nums; min-width: 6mm; text-align: right; }
.toc li.d1 { font-weight: 600; font-size: 10.3pt; margin-top: 3.2mm; }
.toc li.d1 .lbl { color: var(--olive); font-size: 7.6pt; text-transform: uppercase; letter-spacing: .1em; font-weight: 600; flex: 0 0 22mm; }
.toc li.d2 { font-size: 8.9pt; margin-top: 0.6mm; color: var(--muted); }
.toc.book li.d2 { padding-left: 24mm; }
.toc.single li.d1 { font-size: 11pt; margin-top: 0; margin-bottom: 2mm; }
.toc.single li.d2 { font-weight: 600; font-size: 10pt; margin-top: 2.6mm; color: var(--ink); }
.toc li.d3 { font-size: 8.9pt; margin-top: 0.6mm; padding-left: 7mm; color: var(--muted); }
.toc code { font-size: .88em; background: none; padding: 0; }

.chap-kicker { color: var(--olive); font-size: 8pt; font-weight: 600; text-transform: uppercase; letter-spacing: .14em; margin: 0 0 2mm; }
.chapter-wrap + .chapter-wrap { break-before: page; }
.title-spacer { height: 0.5mm; margin: 0; }
h1, h2, h3, h4 { break-after: avoid; position: relative; }
h1.chapter { font-size: 24pt; font-weight: 700; letter-spacing: -.015em; line-height: 1.15; margin: 0 0 9mm; padding-bottom: 4mm; border-bottom: 2.5pt solid var(--lime); }
h2 { font-size: 14.5pt; font-weight: 700; margin: 9mm 0 3mm; padding-left: 3.2mm; border-left: 2.5pt solid var(--olive); line-height: 1.25; }
h1.chapter + h2 { margin-top: 0; }
h3 { font-size: 11pt; font-weight: 600; color: var(--olive); margin: 6.5mm 0 2mm; }
h4 { font-size: 9.8pt; font-weight: 600; margin: 5mm 0 1.5mm; }
h1 code, h2 code, h3 code { font-size: .82em; background: none; padding: 0; color: inherit; }
p { margin: 0 0 2.8mm; orphans: 3; widows: 3; }
ul, ol { margin: 0 0 3mm; padding-left: 5.5mm; }
li { margin: 0 0 1.1mm; }
li::marker { color: var(--olive); }
strong { font-weight: 600; }
hr { border: 0; border-top: 0.8pt solid var(--line); margin: 7mm 0; }
blockquote { margin: 3mm 0 4mm; padding: 3mm 5mm; background: #F4F8EC; border-left: 2.5pt solid var(--lime); color: #2B2F2A; }
blockquote p:last-child { margin-bottom: 0; }
img { max-width: 100%; height: auto; }
p:has(> img) { break-inside: avoid; display: flex; gap: 2.5mm; flex-wrap: wrap; margin: 3mm 0 5mm; }
p > img[width="200"] { width: calc(25% - 2mm); border: 0.6pt solid var(--line); border-radius: 2mm; }
p > img[width="300"] { width: calc(50% - 1.5mm); border: 0.6pt solid var(--line); border-radius: 2mm; }

table { width: 100%; border-collapse: collapse; margin: 2mm 0 5mm; font-size: 8.3pt; line-height: 1.42; page-break-inside: auto; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { text-align: left; font-weight: 600; color: var(--ink); background: #EAF3D8; padding: 1.9mm 2.2mm; border-bottom: 1.2pt solid var(--olive); vertical-align: bottom; }
td { padding: 1.7mm 2.2mm; border-bottom: 0.6pt solid var(--line); vertical-align: top; overflow-wrap: break-word; }
tbody tr:nth-child(even) td { background: var(--zebra); }
td code, th code { font-size: 7.6pt; }
td.nw { white-space: nowrap; }
td.nw code { white-space: normal; }

code { font-family: Menlo, Consolas, monospace; font-size: 8.3pt; background: var(--code); padding: .2mm 1mm; border-radius: 1.2mm; color: #2A2E29; overflow-wrap: break-word; }
pre.code { background: var(--code); border: 0.6pt solid #E3E6E0; border-left: 2pt solid var(--lime); border-radius: 1.5mm; padding: 3mm 3.5mm; margin: 2mm 0 4.5mm;
  font-size: 7.6pt; line-height: 1.45; white-space: pre-wrap; overflow-wrap: break-word; }
pre.code code { background: none; padding: 0; font-size: inherit; border-radius: 0; }
.ext { color: var(--muted); font-size: .9em; }

figure.diagram { margin: 3mm 0 5mm; padding: 4mm; border: 0.6pt solid var(--line); border-radius: 2mm; background: #FBFCFA; text-align: center; break-inside: avoid; }
figure.diagram pre.mermaid { margin: 0; background: none; border: 0; font-size: 9pt; }
figure.diagram svg { max-width: 100% !important; height: auto; max-height: 200mm; }
.diagram-failed { display: none; }
`;

const mermaidInit = () => `
<script src="${pathToFileURL(MERMAID)}"></script>
<script>
  window.__mermaidDone = false;
  mermaid.initialize({ startOnLoad: false, securityLevel: "loose", theme: "base",
    fontFamily: "InterK, 'Helvetica Neue', Arial, sans-serif",
    flowchart: { htmlLabels: true, curve: "basis", useMaxWidth: true },
    sequence: { useMaxWidth: true, mirrorActors: false, wrap: true, width: 160, actorMargin: 60, messageMargin: 28, messageFontSize: 14, actorFontSize: 14, noteFontSize: 14, boxMargin: 6 },
    themeVariables: { primaryColor: "#EEF6DD", primaryBorderColor: "#3F6B0F", primaryTextColor: "#141714", lineColor: "#6B7069",
      secondaryColor: "#F5F7F2", tertiaryColor: "#FFFFFF", fontSize: "13px", actorBkg: "#EEF6DD", actorBorder: "#3F6B0F",
      signalColor: "#141714", noteBkgColor: "#F5F7F2", edgeLabelBackground: "#FFFFFF" } });
  mermaid.run({ querySelector: "pre.mermaid" }).then(() => { window.__mermaidDone = true; })
    .catch((e) => { window.__mermaidError = String(e); window.__mermaidDone = true; });
</script>`;

// ---------- markdown -> html for one job ----------
function buildHtml(job) {
  const t = L[job.lang];
  const toc = []; // {depth, html, id, n, label}
  let mermaidCount = 0;

  function renderDoc(file, { label, titleOverride, idPrefix, chapterId }) {
    let md = fs.readFileSync(file, "utf8");
    const renderer = new marked.Renderer();
    let seenH1 = false;
    const maxDepth = job.mode === "book" ? 2 : 3;
    renderer.heading = function ({ tokens, depth }) {
      let inner = this.parser.parseInline(tokens);
      const plain = inner.replace(/<[^>]+>/g, "");
      if (depth === 1 && !seenH1) {
        seenH1 = true;
        if (titleOverride) inner = esc(titleOverride);
        const n = toc.length;
        toc.push({ depth: 1, html: inner, id: chapterId, n, label });
        return `${label ? `<div class="chap-kicker">${label}</div>` : `<div class="title-spacer"></div>`}<h1 id="${chapterId}" class="chapter">${inner}<span class="mk">@@H${n}@@</span></h1>`;
      }
      const id = idPrefix + slug(plain);
      if (depth <= maxDepth) {
        const n = toc.length;
        toc.push({ depth, html: inner, id, n });
        return `<h${depth} id="${id}">${inner}<span class="mk">@@H${n}@@</span></h${depth}>`;
      }
      return `<h${depth} id="${id}">${inner}</h${depth}>`;
    };
    renderer.code = ({ text, lang }) => {
      if (lang === "mermaid") { mermaidCount++; return `<figure class="diagram"><pre class="mermaid">${esc(text)}</pre></figure>`; }
      return `<pre class="code${lang ? " lang-" + lang : ""}"><code>${esc(text)}</code></pre>`;
    };
    renderer.link = function ({ href, tokens }) {
      const inner = this.parser.parseInline(tokens);
      if (/^(https?|mailto):/.test(href)) return `<a href="${href}">${inner}</a>`;
      const [f, frag] = href.split("#");
      if (f === "" && frag) return `<a href="#${idPrefix}${frag}">${inner}</a>`;
      const ext = job.external || {};
      if (f in ext) return `${inner} <span class="ext">(${ext[f]})</span>`;
      if (job.mode === "book" && f.endsWith(".md") && !f.includes("/") && job.chapters.some((c) => c.file === f)) {
        return `<a href="#${frag ? chId(f) + "--" + frag : chId(f)}">${inner}</a>`;
      }
      if (job.mode === "single" && path.resolve(path.dirname(file), f) === file && frag) return `<a href="#${frag}">${inner}</a>`;
      return inner; // other files: plain text (no dead links in the PDF)
    };
    if (!/^# /m.test(md)) md = `# ${titleOverride || path.basename(file, ".md")}\n\n` + md;
    return absSrc(marked.parse(md, { renderer, gfm: true }), path.dirname(file));
  }

  let body = "";
  if (job.mode === "book") {
    let n = 0;
    for (const ch of job.chapters) {
      const label = ch.appendix ? `${t.appendix} ${ch.appendix}` : `${t.chapter} ${++n}`;
      body += `<article class="chapter-wrap">${renderDoc(path.join(DOCS, ch.file), { label, titleOverride: ch.title, idPrefix: chId(ch.file) + "--", chapterId: chId(ch.file) })}</article>`;
    }
  } else {
    body = `<article class="chapter-wrap">${renderDoc(job.file, { titleOverride: job.title, idPrefix: "", chapterId: "doc-title" })}</article>`;
  }
  const docTitle = toc.find((e) => e.depth === 1)?.html.replace(/<[^>]+>/g, "") || "K-AI";
  const header = job.header || `K-AI · ${docTitle}`;

  const tocHtml = (pages) => `<section class="toc ${job.mode}"><h1>${t.toc}</h1><div class="rule"></div><ol>${toc.map((e) => {
    const lbl = e.depth === 1 && e.label ? `<span class="lbl">${e.label}</span>` : "";
    return `<li class="d${e.depth}"><a href="#${e.id}">${lbl}<span class="t">${e.html}</span><span class="dots"></span><span class="p">${pages ? pages[e.n] ?? "" : "00"}</span></a></li>`;
  }).join("")}</ol></section>`;
  const bodyHtml = (pages, final) => `<!doctype html><html lang="${job.lang}"><head><meta charset="utf-8"><title>${esc(header)}</title><style>${CSS()}</style></head>
<body class="${final ? "final" : ""}">${tocHtml(pages)}${body}<script>document.querySelectorAll("table").forEach((t) => { const c = [...t.querySelectorAll("tbody td:first-child")]; if (c.length && c.every((td) => td.textContent.trim().length <= 24)) c.forEach((td) => td.classList.add("nw")); });</script>${mermaidCount ? mermaidInit() : ""}</body></html>`;

  const c = job.cover || { kicker: job.kicker || "K-AI · " + t.tech, title: docTitle, subtitle: "" };
  const titleSize = c.title.length <= 8 ? 64 : c.title.length <= 18 ? 44 : 36;
  const coverHtml = `<!doctype html><html lang="${job.lang}"><head><meta charset="utf-8"><style>${fontFaces()}
@page { size: A4; margin: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: "InterK", "Helvetica Neue", Arial, sans-serif; color: #141714; }
.cover { width: 210mm; height: 297mm; position: relative; overflow: hidden; background: #fff; }
.band { position: absolute; left: 0; top: 0; bottom: 0; width: 9mm; background: #141714; }
.band::after { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 92mm; background: #9ACD3C; }
.inner { position: absolute; left: 30mm; right: 24mm; top: 36mm; bottom: 26mm; }
.logo { width: 26mm; height: 26mm; } .logo svg { width: 100%; height: 100%; }
.kicker { margin-top: 52mm; font-size: 9pt; font-weight: 600; letter-spacing: .2em; text-transform: uppercase; color: #3F6B0F; }
h1 { font-size: ${titleSize}pt; font-weight: 800; letter-spacing: -.03em; line-height: 1.05; margin: 5mm 0 0; max-width: 150mm; }
.sub { font-size: 22pt; font-weight: 400; margin-top: 4mm; letter-spacing: -.01em; }
.rule { width: 24mm; height: 3pt; background: #9ACD3C; margin: 10mm 0 8mm; }
.blurb { font-size: 11pt; line-height: 1.55; color: #6B7069; max-width: 125mm; }
.meta { position: absolute; left: 0; right: 0; bottom: 0; border-top: 0.8pt solid #DDE1DA; padding-top: 5mm; display: flex; justify-content: space-between; font-size: 9pt; color: #6B7069; }
.meta b { color: #141714; font-weight: 600; }
.leaf { position: absolute; right: -36mm; top: 120mm; width: 150mm; height: 150mm; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #E5F4C8 0%, rgba(229,244,200,.35) 45%, rgba(255,255,255,0) 70%); }
</style></head><body><section class="cover"><div class="leaf"></div><div class="band"></div><div class="inner">
<div class="logo">${LOGO}</div><div class="kicker">${esc(c.kicker)}</div>
<h1>${esc(c.title)}</h1>${c.subtitle ? `<div class="sub">${esc(c.subtitle)}</div>` : ""}<div class="rule"></div>
${c.blurb ? `<div class="blurb">${esc(c.blurb)}</div>` : ""}
<div class="meta"><span><b>${t.version}</b> ${DATE}</span><span>K-AI</span></div></div></section></body></html>`;

  const font = "font-family:'Helvetica Neue',Arial,sans-serif;font-size:7.5pt;color:#6B7069;";
  const pdfOpts = {
    format: "A4", printBackground: true, displayHeaderFooter: true, outline: true, tagged: true,
    margin: { top: "24mm", bottom: "22mm", left: "20mm", right: "20mm" },
    headerTemplate: `<div style="width:100%;margin:0 20mm;padding-top:9mm;${font}display:flex;justify-content:space-between;align-items:center;border-bottom:0.5pt solid #DDE1DA;padding-bottom:2mm;">
      <span style="display:flex;align-items:center;gap:6px;"><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#9ACD3C;"></span><span style="color:#141714;font-weight:600;">${esc(header)}</span></span><span>${DATE}</span></div>`,
    footerTemplate: `<div style="width:100%;margin:0 20mm;padding-bottom:8mm;${font}display:flex;justify-content:space-between;">
      <span>K-AI</span><span>${t.page} <span class="pageNumber"></span> ${t.of} <span class="totalPages"></span></span></div>`,
  };
  return { toc, mermaidCount, bodyHtml, coverHtml, pdfOpts };
}

// ---------- render ----------
function headingPages(pdf) {
  const n = Number(execFileSync("pdfinfo", [pdf]).toString().match(/Pages:\s+(\d+)/)[1]);
  const pages = {};
  for (let i = 1; i <= n; i++) {
    const txt = execFileSync("pdftotext", ["-f", String(i), "-l", String(i), "-raw", pdf, "-"]).toString().replace(/\s+/g, "");
    for (const m of txt.matchAll(/@@H(\d+)@@/g)) if (!(m[1] in pages)) pages[m[1]] = i;
  }
  return { pages, n };
}

async function runJob(page, name, job, outDir) {
  const { toc, mermaidCount, bodyHtml, coverHtml, pdfOpts } = buildHtml(job);
  const base = path.join(TMP, name.replace(/[^a-z0-9-]/gi, "_"));
  const render = async (html, out) => {
    fs.writeFileSync(base + ".html", html);
    await page.goto(pathToFileURL(base + ".html").href, { waitUntil: "load" });
    if (mermaidCount) {
      await page.waitForFunction(() => window.__mermaidDone === true, null, { timeout: 60000 });
      const err = await page.evaluate(() => window.__mermaidError);
      if (err) console.warn(`[${name}] mermaid:`, err);
      // never leave raw Mermaid source visible
      await page.evaluate(() => document.querySelectorAll("pre.mermaid").forEach((p) => { if (!p.querySelector("svg")) p.closest("figure").classList.add("diagram-failed"); }));
    }
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ ...pdfOpts, path: out });
  };
  const p1 = base + "-1.pdf", p2 = base + "-2.pdf", body = base + "-body.pdf", cover = base + "-cover.pdf";
  await render(bodyHtml(null, false), p1);
  const { pages } = headingPages(p1);
  await render(bodyHtml(pages, false), p2);
  const { pages: pages2, n } = headingPages(p2);
  const missing = toc.filter((e) => !(e.n in pages2)).length;
  const drift = toc.filter((e) => pages2[e.n] !== pages[e.n]).length;
  if (missing || drift) console.warn(`[${name}] headings not located: ${missing}, moved between passes: ${drift}`);
  await render(bodyHtml(pages2, true), body);
  fs.writeFileSync(base + "-cover.html", coverHtml);
  await page.goto(pathToFileURL(base + "-cover.html").href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: cover, format: "A4", printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, job.out);
  execFileSync("qpdf", [body, "--pages", cover, body, "--", out]);
  console.log(`${path.relative(REPO, out)}: ${n + 1} pages (cover + ${n}), ${toc.length} TOC entries${mermaidCount ? `, ${mermaidCount} diagrams` : ""}`);
}

// ---------- CLI ----------
const args = process.argv.slice(2);
let selected = [];
let outDir = path.join(DOCS, "pdf");
if (args.includes("--files")) {
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const lang = opt("--lang", "es");
  const series = opt("--series", null);
  if (opt("--out-dir")) outDir = path.resolve(opt("--out-dir"));
  const flags = new Set(["--lang", "--out-dir", "--series"]);
  const files = args.slice(args.indexOf("--files") + 1).filter((a, i, arr) => !a.startsWith("--") && !flags.has(arr[i - 1]));
  selected = files.map((f) => [path.basename(f), { mode: "single", file: path.resolve(f), out: path.basename(f).replace(/\.md$/i, ".pdf"), lang, ...(series ? { kicker: series } : {}) }]);
} else {
  const names = args.length ? args : Object.keys(JOBS);
  selected = names.map((nm) => {
    const key = JOBS[nm] ? nm : Object.keys(JOBS).find((k) => JOBS[k].out === nm || JOBS[k].out === nm + ".pdf");
    if (!key) throw new Error(`unknown job ${nm}; known: ${Object.keys(JOBS).join(", ")}`);
    return [key, JOBS[key]];
  });
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
try {
  for (const [name, job] of selected) await runJob(page, name, job, outDir);
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
