import "server-only";
import nodemailer from "nodemailer";
import { smtpConfigured, smtpFrom, smtpTransportOptions } from "./smtp-config";
import { DEFAULT_LOCALE, getDictFor, INTL, isLocale, fmt, LOCALE_COOKIE, type Locale } from "@/i18n";
import type { Recipe } from "@kai/contracts";
import { APP_ENV } from "./env";

/*
 * Correos de K-AI en es / en / pt. HTML con tablas y estilos en línea (Gmail, Outlook, iOS Mail),
 * paleta "K-AI Natural" (verde hoja, blanco herbal, tinta verde bosque).
 */
const C = {
  leaf: "#9ACD3C", strong: "#3F6B0F", soft: "#E5F4C8", bg: "#F2F3EF", border: "#E9EBE4", ink: "#141714", muted: "#6B7069",
  water: "#2677BD", waterSoft: "#E3F0FB", grain: "#F29A38", grainSoft: "#FDF3DD", tomato: "#EF5B4C", avocado: "#2FBF8D",
  terracotta: "#C2541C", terracottaSoft: "#FDEEE3",
};
const FONT = "Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
/** Los errores SMTP pueden repetir la dirección del destinatario: en los logs va solo el código. */
const smtpCode = (err: unknown) => (err as { responseCode?: number }).responseCode ?? (err as { code?: string }).code ?? (err as Error).name;

/** Texto del diccionario escapado, con variables ya en HTML (escápalas antes si vienen del usuario). */
const h = (s: string, vars: Record<string, string | number> = {}) => fmt(esc(s), vars);
const num = (l: Locale, n: number) => new Intl.NumberFormat(INTL[l], { maximumFractionDigits: 0, useGrouping: "always" }).format(n);

/** Idioma guardado del usuario con ese correo (si existe). */
async function userLocale(email: string): Promise<Locale | null> {
  try {
    const { eq } = await import("drizzle-orm");
    const { db, authSchema } = await import("./db");
    const [u] = await db.select({ locale: authSchema.users.locale }).from(authSchema.users).where(eq(authSchema.users.email, email.toLowerCase())).limit(1);
    return isLocale(u?.locale) ? u.locale : null;
  } catch { return null; }
}

/**
 * Idioma del correo de acceso: la elección explícita (cookie kai_lang) de quien lo pide; si no hay,
 * el idioma guardado de la cuenta; si no, el de la petición (Accept-Language). Fuera de una petición: es.
 */
async function loginLocale(email: string): Promise<Locale> {
  try {
    const { cookies } = await import("next/headers");
    const c = (await cookies()).get(LOCALE_COOKIE)?.value;
    if (isLocale(c)) return c;
  } catch { /* fuera de una petición */ }
  const saved = await userLocale(email);
  if (saved) return saved;
  try {
    const { getLocale } = await import("@/i18n/server");
    return await getLocale();
  } catch { return DEFAULT_LOCALE; }
}

const button = (href: string, label: string, block = false) =>
  `<a href="${href}" style="${block ? "display:block;text-align:center;padding:15px 20px;font-size:16px" : "display:inline-block;padding:13px 22px;font-size:15px"};background:${C.leaf};color:${C.ink};border-radius:14px;text-decoration:none;font-weight:700">${esc(label)}</a>`;

/** Marco común: fondo herbal, tarjeta blanca, marca K-AI. `body` son filas <tr> de la tabla interior. */
function shell(l: Locale, title: string, preheader: string, body: string) {
  return `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:28px 12px;font-family:${FONT};color:${C.ink}">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid ${C.border};border-radius:20px">
<tr><td style="padding:28px 28px 0"><span style="font-size:24px;font-weight:800;color:${C.ink};letter-spacing:-.5px">K-AI</span></td></tr>
${body}
</table></td></tr></table></body></html>`;
}

/**
 * Foto decorativa de comida (Pexels, ver docs/CREDITS.md) servida desde la app: JPG, porque muchos clientes
 * de correo no muestran WebP, SVG ni imágenes data:. alt vacío: es decorativa. Sin APP_URL no se incluye.
 */
const photo = (name: "welcome" | "invite" | "daily", height = 240) => {
  const app = process.env.APP_URL;
  if (!app) return "";
  return `<tr><td style="padding:20px 28px 0"><img src="${esc(app)}/img/email/${name}.jpg" width="544" height="${height}" alt="" style="display:block;width:100%;max-width:544px;height:auto;border:0;border-radius:18px;background:${C.soft}"></td></tr>`;
};
const footer = (html: string) =>
  `<tr><td style="padding:24px 28px 28px"><p style="margin:0;border-top:1px solid ${C.border};padding-top:16px;font-size:12px;line-height:1.6;color:${C.muted}">${html}</p></td></tr>`;

/**
 * Envía el código de 4 dígitos y el enlace de acceso. Sin SMTP (solo desarrollo) los imprime en la consola
 * y devuelve el enlace para mostrarlo en pantalla. El idioma se resuelve solo si no se pasa `locale`.
 */
export async function sendLoginLink(email: string, url: string, code: string, locale?: Locale): Promise<{ devLink?: string }> {
  if (!smtpConfigured()) {
    // Solo en desarrollo local: en QA y producción nunca se muestran ni registran códigos ni enlaces.
    if (APP_ENV !== "dev") throw new Error("SMTP no configurado (SMTP_HOST o SMTP_URL)");
    console.log(`
[K-AI] Acceso para ${email}: código ${code}
${url}
`);
    return { devLink: url };
  }
  const l = locale ?? (await loginLocale(email));
  const t = getDictFor(l).email.login;
  const html = shell(l, fmt(t.subject, { code }), t.preheader, `
<tr><td style="padding:24px 28px 0">
  <p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:${C.ink}">${h(t.intro)}</p>
  <div style="background:${C.soft};border-radius:16px;padding:18px 12px;text-align:center;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:36px;font-weight:800;letter-spacing:12px;color:${C.strong}">${esc(code)}</div>
  <p style="margin:12px 0 0;font-size:15px;line-height:1.5;color:${C.muted}">${h(t.expires)}</p>
</td></tr>
<tr><td style="padding:22px 28px 0">
  <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:${C.muted}">${h(t.orButton)}</p>
  ${button(url, t.button, true)}
</td></tr>
${footer(`${h(t.ignore)} ${h(t.neverAsk)}`)}`);
  const text = `${t.intro} ${code}\n\n${t.expires}\n\n${t.orLink}\n${url}\n\n${t.ignore} ${t.neverAsk}`;
  await nodemailer.createTransport(smtpTransportOptions()!).sendMail({
    from: smtpFrom(), to: email, subject: fmt(t.subject, { code }), text, html,
  });
  return {};
}

/**
 * Avisa a una persona de que el admin le dio acceso. NO lleva código ni enlace de acceso: solo el enlace de
 * la app y "entra con tu correo" (el código de 4 dígitos llega al iniciar sesión). Idioma de quien autoriza.
 * Devuelve false si no hay SMTP o si el envío falla.
 */
export async function sendAccessGranted(email: string, link: string, from?: string | null, locale: Locale = DEFAULT_LOCALE): Promise<boolean> {
  if (!smtpConfigured()) return false;
  const t = getDictFor(locale).email.invite;
  const whoHtml = from ? h(t.whoGranted, { name: `<b>${esc(from)}</b>` }) : h(t.granted);
  const whoText = from ? fmt(t.whoGranted, { name: from }) : t.granted;
  const html = shell(locale, t.subject, t.preheader, `
${photo("invite")}
<tr><td style="padding:24px 28px 0">
  <h1 style="margin:0;font-size:25px;line-height:1.25;font-weight:800;color:${C.ink}">${h(t.title)}</h1>
  <p style="margin:10px 0 0;font-size:16px;line-height:1.5;color:${C.muted}">${whoHtml}</p>
  <p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:${C.muted}">${h(t.howTo)}</p>
</td></tr>
<tr><td style="padding:22px 28px 0">${button(link, t.button, true)}</td></tr>
${footer(`${h(t.ignore)}`)}`);
  try {
    await nodemailer.createTransport(smtpTransportOptions()!).sendMail({
      from: smtpFrom(), to: email, subject: t.subject, html,
      text: `${whoText}\n\n${t.howTo}\n${fmt(t.enterHere, { link })}\n\n${t.ignore}`,
    });
    return true;
  } catch (err) {
    console.error("[K-AI] No se pudo enviar el aviso de acceso:", smtpCode(err));
    return false;
  }
}

/**
 * Aviso de cuenta bloqueada por demasiados códigos incorrectos. Sin código ni enlace de acceso. Devuelve false si no
 * hay SMTP o falla el envío (el bloqueo ya está aplicado; el aviso es informativo).
 */
export async function sendLockNotice(email: string, locale?: Locale): Promise<boolean> {
  if (!smtpConfigured()) return false;
  const l = locale ?? (await loginLocale(email));
  const t = getDictFor(l).email.locked;
  const html = shell(l, t.subject, t.preheader, `
<tr><td style="padding:24px 28px 0">
  <h1 style="margin:0;font-size:25px;line-height:1.25;font-weight:800;color:${C.ink}">${h(t.title)}</h1>
  <p style="margin:10px 0 0;font-size:16px;line-height:1.5;color:${C.muted}">${h(t.body)}</p>
  <p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:${C.muted}">${h(t.wasYou)}</p>
</td></tr>
${footer(h(t.ignore))}`);
  try {
    await nodemailer.createTransport(smtpTransportOptions()!).sendMail({
      from: smtpFrom(), to: email, subject: t.subject, html,
      text: `${t.body}\n\n${t.wasYou}\n\n${t.ignore}`,
    });
    return true;
  } catch (err) {
    console.error("[K-AI] No se pudo enviar el aviso de bloqueo:", smtpCode(err));
    return false;
  }
}

/** Correo diario: resumen de ayer + 3 recomendaciones. Lanza error si el envío falla (el cron reintenta). */
type DigestSummary = Recent & { kcal: number; kcalTarget: number; proteinG: number; proteinTarget: number; carbsG: number; carbsTarget: number; fatG: number; fatTarget: number; waterGlasses: number; waterTarget: number; meals: number; weekKcal: number; weekLimit: number; streak: number; goal?: "lose" | "maintain" | "gain"; habits?: { windowDays: number; daysWithData: number; avgKcal: number; avgProteinG: number } };

const numbered = (tips: string[]) => tips.map((tip, i) => `<tr><td width="34" style="vertical-align:top;padding:8px 10px 8px 0"><div style="width:24px;height:24px;border-radius:12px;background:${C.soft};color:${C.strong};text-align:center;font-weight:700;font-size:12px;line-height:24px">${i + 1}</div></td><td style="padding:8px 0;font-size:15px;line-height:1.5;color:${C.ink}">${esc(tip)}</td></tr>`).join("");

type Extras = { foods?: string[]; exercise?: string[] };
/** Secciones "Ideas de comida" y "Movimiento" (HTML y texto), en ambos correos. */
function extrasBlock(l: Locale, x: Extras) {
  const t = getDictFor(l).email.extras;
  const parts = [{ title: t.foodTitle, items: x.foods ?? [], note: "" }, { title: t.exerciseTitle, items: x.exercise ?? [], note: t.exerciseNote }].filter((p) => p.items.length);
  const extrasHtml = parts.map((p) => `<tr><td style="padding:20px 28px 0">
  <h2 style="margin:0 0 4px;font-size:17px;font-weight:800;color:${C.ink}">${esc(p.title)}</h2>
  <ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.6;color:${C.ink}">${p.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>${p.note ? `
  <p style="margin:6px 0 0;font-size:12px;color:${C.muted}">${esc(p.note)}</p>` : ""}
</td></tr>`).join("");
  const extrasText = parts.map((p) => `\n\n${p.title}:\n${p.items.map((i) => `- ${i}`).join("\n")}${p.note ? `\n${p.note}` : ""}`).join("");
  return { extrasHtml, extrasText };
}

type Recent = {
  recent?: { date: string; partial: boolean; logged: boolean; kcal: number; proteinG: number; carbsG: number; fatG: number; water: number; meals: number }[];
  recentAvg?: { daysWithData: number; completeDays: number; kcal: number; proteinG: number; carbsG: number; fatG: number; water: number };
};
/** Sección "Últimos 3 días" (HTML y texto): cada día y el promedio de los días completos con registro. */
function recentBlock(l: Locale, s: Recent & { kcalTarget: number }) {
  if (!s.recent?.length) return { recentHtml: "", recentText: "" };
  const t = getDictFor(l).email.recent;
  const n = (x: number) => num(l, x);
  const values = (d: { kcal: number; proteinG: number; carbsG: number; fatG: number; water: number }) => ({ kcal: n(d.kcal), p: n(d.proteinG), c: n(d.carbsG), f: n(d.fatG), w: n(d.water) });
  const day = new Intl.DateTimeFormat(INTL[l], { weekday: "long", day: "numeric", timeZone: "UTC" });
  const rows = s.recent.map((d) => [
    `${day.format(new Date(`${d.date}T12:00:00Z`))}${d.partial ? ` (${t.today})` : ""}`,
    d.logged ? fmt(t.line, { ...values(d), target: n(s.kcalTarget), m: d.meals }) : t.none,
  ] as const);
  const a = s.recentAvg;
  const avg = a?.daysWithData ? fmt(t.avg, { ...values(a), n: a.daysWithData, total: a.completeDays }) : t.noAvg;
  const recentHtml = `<tr><td style="padding:20px 28px 0">
  <h2 style="margin:0 0 4px;font-size:17px;font-weight:800;color:${C.ink}">${esc(t.title)}</h2>
  ${rows.map(([d, v]) => `<p style="margin:0;padding:8px 0;border-top:1px solid ${C.border};font-size:13px;line-height:1.5;color:${C.muted}"><b style="color:${C.ink}">${esc(d)}</b><br>${esc(v)}</p>`).join("")}
  <p style="margin:0;background:${C.soft};border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.5;color:${C.strong}">${esc(avg)}</p>
</td></tr>`;
  return { recentHtml, recentText: `\n\n${t.title}:\n${rows.map(([d, v]) => `- ${d}: ${v}`).join("\n")}\n${avg}` };
}

/** Bloque de receta (HTML y texto), igual en los correos de la mañana y de la noche. */
function recipeBlock(l: Locale, r: Recipe | undefined, heading: string, goal?: "lose" | "maintain" | "gain") {
  if (!r) return { recipeHtml: "", recipeText: "" };
  const t = getDictFor(l).email.digest;
  const kcal = num(l, r.kcal);
  const goalName = goal ? getDictFor(l).profile.goals[goal] : null;
  const recipeHtml = `
<tr><td style="padding:22px 28px 0">
  <div style="background:${C.soft};border-radius:18px;padding:18px 18px 8px">
    <p style="margin:0 0 2px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${C.strong}">${h(heading)}</p>
    <h2 style="margin:0;font-size:19px;line-height:1.3;font-weight:800;color:${C.ink}">${esc(r.title)}</h2>
    <p style="margin:4px 0 12px;font-size:13px;color:${C.muted}">${h(t.recipeMeta, { min: r.minutes, kcal })}${goalName ? ` · ${h(t.recipeFor, { goal: esc(goalName) })}` : ""}</p>
    <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:${C.ink}">${h(t.ingredients)}</p>
    <ul style="margin:0 0 12px;padding-left:20px;font-size:14px;line-height:1.6;color:${C.ink}">${r.ingredients.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:${C.ink}">${h(t.steps)}</p>
    <ol style="margin:0 0 10px;padding-left:20px;font-size:14px;line-height:1.6;color:${C.ink}">${r.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
  </div>
</td></tr>`;
  const recipeText = `\n\n${heading}: ${r.title} (${fmt(t.recipeMeta, { min: r.minutes, kcal })})\n`
    + `${t.ingredients}:\n${r.ingredients.map((x) => `- ${x}`).join("\n")}\n${t.steps}:\n${r.steps.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
  return { recipeHtml, recipeText };
}

/** Arma asunto, HTML y texto del correo diario sin enviarlo (también sirve de vista previa para el admin). */
export function renderDailyDigest(
  name: string | null, day: string, s: DigestSummary,
  tips: { headline: string; tips: string[]; recipe?: Recipe } & Extras, unsubscribeUrl: string, locale: Locale = DEFAULT_LOCALE,
): { subject: string; html: string; text: string } {
  const l = locale;
  const t = getDictFor(l).email.digest;
  const n = (x: number) => num(l, x);
  const app = process.env.APP_URL ?? "";
  const dateLabel = new Intl.DateTimeFormat(INTL[l], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
  const pct = s.kcalTarget ? Math.round((s.kcal / s.kcalTarget) * 100) : 0;
  const over = s.kcal > s.kcalTarget;
  const glasses = (g: number) => `${g} ${g === 1 ? t.glassOne : t.glassMany}`;
  const row = (dot: string, label: string, v: string, target: string, caption: string = t.target) =>
    `<tr><td style="padding:8px 0;border-top:1px solid ${C.border};color:${C.muted}"><span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${dot};margin-right:8px"></span>${esc(label)}</td>`
    + `<td style="padding:8px 0;border-top:1px solid ${C.border};text-align:right;font-weight:700;color:${C.ink}">${esc(v)}</td>`
    + `<td style="padding:8px 0 8px 12px;border-top:1px solid ${C.border};text-align:right;color:${C.muted}">${h(caption, { v: esc(target) })}</td></tr>`;
  const first = name?.trim().split(/\s+/)[0] || null;
  const hello = first ? fmt(t.helloName, { name: first }) : t.hello;
  const meals = s.meals === 0 ? t.noMeals : s.meals === 1 ? t.mealOne : fmt(t.mealMany, { n: s.meals });
  const meta = [meals, fmt(t.week, { kcal: n(s.weekKcal), limit: n(s.weekLimit) }), ...(s.streak > 1 ? [fmt(t.streak, { n: s.streak })] : [])].join(" · ");
  const tipsHtml = numbered(tips.tips);
  const hb = s.habits;
  const week = hb && hb.daysWithData >= 3 ? [[n(hb.avgKcal), t.weekKcal], [`${hb.daysWithData}/${hb.windowDays}`, t.weekDays], [n(hb.avgProteinG), t.weekProtein]] : null;
  const weekHtml = week ? `<tr><td style="padding:16px 28px 0">
  <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${C.strong}">${h(t.weekTitle)}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="6" style="border-collapse:separate"><tr>${week.map(([v, lab]) => `<td align="center" style="background:${C.soft};border-radius:14px;padding:12px 6px"><div style="font-size:22px;font-weight:800;color:${C.strong}">${esc(v!)}</div><div style="font-size:12px;color:${C.muted}">${esc(lab!)}</div></td>`).join("")}</tr></table>
</td></tr>` : "";
  const weekText = week ? `${t.weekTitle}: ${week.map(([v, lab]) => `${v} ${lab}`).join(" · ")}\n\n` : "";
  const subject = s.meals === 0 ? t.subjectNoData : s.streak > 1 ? fmt(t.subjectStreak, { kcal: n(s.kcal), target: n(s.kcalTarget), n: s.streak }) : fmt(t.subject, { kcal: n(s.kcal), target: n(s.kcalTarget) });
  const { recipeHtml, recipeText } = recipeBlock(l, tips.recipe, t.recipeTitle, s.goal);
  const { extrasHtml, extrasText } = extrasBlock(l, tips);
  const { recentHtml, recentText } = recentBlock(l, s);
  // Sin comidas registradas, una tabla de ceros no aporta nada: se muestra la meta de hoy.
  const targets = fmt(t.targetsToday, { kcal: n(s.kcalTarget), protein: n(s.proteinTarget), water: s.waterTarget });
  const statsHtml = s.meals === 0 ? `<tr><td style="padding:16px 28px 0">
  <div style="background:${C.soft};border-radius:16px;padding:16px 18px;font-size:16px;line-height:1.5;font-weight:700;color:${C.strong}">${esc(targets)}</div>
</td></tr>` : `<tr><td style="padding:16px 28px 0">
  <div style="background:${over ? C.terracottaSoft : C.soft};border-radius:16px;padding:16px 18px">
    ${over ? `<p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:.3px;text-transform:uppercase;color:${C.terracotta}">${h(t.overBudget)}</p>` : ""}
    <p style="margin:0;font-size:30px;font-weight:800;color:${over ? C.terracotta : C.strong}">${n(s.kcal)} <span style="font-size:14px;font-weight:600;color:${C.muted}">${h(t.ofTarget, { target: n(s.kcalTarget), pct })}</span></p>
    <p style="margin:6px 0 0;font-size:13px;line-height:1.5;color:${C.muted}">${esc(meta)}</p>
  </div>
</td></tr>
<tr><td style="padding:12px 28px 0">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px">
  ${row(C.tomato, t.protein, `${n(s.proteinG)} g`, `${n(s.proteinTarget)} g`)}
  ${row(C.grain, t.carbs, `${n(s.carbsG)} g`, `${n(s.carbsTarget)} g`)}
  ${row(C.avocado, t.fat, `${n(s.fatG)} g`, `${n(s.fatTarget)} g`)}
  ${row(C.water, t.water, glasses(s.waterGlasses), String(s.waterTarget), t.of)}
  </table>
</td></tr>`;
  const html = shell(l, fmt(t.subject, { kcal: n(s.kcal), target: n(s.kcalTarget) }), tips.headline, `
${photo("daily", 200)}
<tr><td style="padding:18px 28px 0">
  <p style="margin:0 0 4px;color:${C.muted};font-size:13px">${esc(hello)} · ${h(t.summaryOf, { date: esc(dateLabel) })}</p>
  <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:800;color:${C.ink}">${esc(tips.headline)}</h1>
</td></tr>
${statsHtml}
${weekHtml}
${recentHtml}
<tr><td style="padding:20px 28px 0">
  <h2 style="margin:0 0 4px;font-size:17px;font-weight:800;color:${C.ink}">${h(t.tipsTitle)}</h2>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${tipsHtml}</table>
</td></tr>
${extrasHtml}
${recipeHtml}
<tr><td style="padding:20px 28px 0">${button(`${app}/`, t.open, true)}</td></tr>
${footer(`${h(t.disclaimer)}<br>${h(t.unsubQuestion)} <a href="${unsubscribeUrl}" style="color:${C.strong}">${h(t.unsubLink)}</a> ${h(t.unsubOr)}`)}`);
  const statsText = s.meals === 0 ? `${targets}\n\n`
    : `${n(s.kcal)} ${fmt(t.ofTarget, { target: n(s.kcalTarget), pct })}. ${meta}\n`
    + `${t.protein} ${n(s.proteinG)}/${n(s.proteinTarget)} g · ${t.carbs} ${n(s.carbsG)}/${n(s.carbsTarget)} g · ${t.fat} ${n(s.fatG)}/${n(s.fatTarget)} g · ${t.water} ${s.waterGlasses}/${s.waterTarget}\n\n`;
  const text = `${hello} · ${fmt(t.summaryOf, { date: dateLabel })}\n${tips.headline}\n\n` + statsText
    + `${weekText}${recentText.trimStart()}${recentText ? "\n\n" : ""}${t.tipsTitle}:\n${tips.tips.map((x, i) => `${i + 1}. ${x}`).join("\n")}${extrasText}${recipeText}\n\n${t.open}: ${app}/\n\n${t.disclaimerShort}\n${t.unsubLink}: ${unsubscribeUrl}`;
  return { subject, html, text };
}

export async function sendDailyDigest(
  email: string, name: string | null, day: string, s: DigestSummary,
  tips: { headline: string; tips: string[]; recipe?: Recipe } & Extras, unsubscribeUrl: string, locale: Locale = DEFAULT_LOCALE,
): Promise<boolean> {
  if (!smtpConfigured()) {
    if (APP_ENV === "dev") console.log(`\n[K-AI] Correo diario para ${email} (${day}, ${locale}):`, tips);
    return false;
  }
  const { subject, html, text } = renderDailyDigest(name, day, s, tips, unsubscribeUrl, locale);
  await nodemailer.createTransport(smtpTransportOptions()!).sendMail({
    from: smtpFrom(), to: email, subject, text, html, headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
  });
  return true;
}

type EveningSummary = DigestSummary & { mealsByType?: Record<"breakfast" | "lunch" | "once" | "dinner" | "snack", number> };

/** Correo de la noche: avance de HOY, comidas por tipo, nota y sugerencias. Mismo marco, pie y baja que el diario. */
export function renderEveningEmail(
  name: string | null, day: string, s: EveningSummary,
  tips: { headline: string; tips: string[]; recipe?: Recipe } & Extras, unsubscribeUrl: string, locale: Locale = DEFAULT_LOCALE,
): { subject: string; html: string; text: string } {
  const d = getDictFor(locale).email;
  const t = d.digest, e = d.evening;
  const n = (x: number) => num(locale, x);
  const app = process.env.APP_URL ?? "";
  const date = new Intl.DateTimeFormat(INTL[locale], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
  const first = name?.trim().split(/\s+/)[0] || null;
  const hello = first ? fmt(t.helloName, { name: first }) : t.hello;
  const subject = s.meals === 0 ? e.subjectNoData : fmt(e.subject, { kcal: n(s.kcal), target: n(s.kcalTarget) });
  const pct = s.kcalTarget ? Math.round((s.kcal / s.kcalTarget) * 100) : 0;
  const kcalLine = `${fmt(t.ofTarget, { target: n(s.kcalTarget), pct })}`;
  const water = fmt(t.of, { v: n(s.waterTarget) });
  const macros: [string, string, string][] = [
    [t.protein, `${n(s.proteinG)} g`, fmt(t.target, { v: `${n(s.proteinTarget)} g` })],
    [t.carbs, `${n(s.carbsG)} g`, fmt(t.target, { v: `${n(s.carbsTarget)} g` })],
    [t.fat, `${n(s.fatG)} g`, fmt(t.target, { v: `${n(s.fatTarget)} g` })],
    [t.water, `${n(s.waterGlasses)} ${s.waterGlasses === 1 ? t.glassOne : t.glassMany}`, water],
  ];
  const types = (Object.keys(e.types) as (keyof typeof e.types)[]).filter((k) => (s.mealsByType?.[k] ?? 0) > 0)
    .map((k): [string, string, string] => [e.types[k], n(s.mealsByType![k]), ""]);
  const meals = s.meals === 0 ? t.noMeals : s.meals === 1 ? t.mealOne : fmt(t.mealMany, { n: s.meals });
  const meta = `${meals} · ${fmt(t.week, { kcal: n(s.weekKcal), limit: n(s.weekLimit) })}${s.streak > 1 ? ` · ${fmt(t.streak, { n: s.streak })}` : ""}`;
  const over = s.kcal > s.kcalTarget;
  const metaHtml = `<p style="margin:6px 0 0;font-size:13px;font-weight:400;line-height:1.5;color:${C.muted}">${esc(meta)}</p>`;
  const { recipeHtml, recipeText } = recipeBlock(locale, tips.recipe, e.recipeTitle, s.goal);
  const { extrasHtml, extrasText } = extrasBlock(locale, tips);
  const { recentHtml, recentText } = recentBlock(locale, s);
  const table = (rows: [string, string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px">${rows.map(([a, b, c]) =>
    `<tr><td style="padding:8px 0;border-top:1px solid ${C.border};color:${C.muted}">${esc(a)}</td><td style="padding:8px 0;border-top:1px solid ${C.border};text-align:right;font-weight:700;color:${C.ink}">${esc(b)}</td><td style="padding:8px 0 8px 12px;border-top:1px solid ${C.border};text-align:right;color:${C.muted}">${esc(c)}</td></tr>`).join("")}</table>`;
  const title = (x: string) => `<h2 style="margin:0 0 4px;font-size:17px;font-weight:800;color:${C.ink}">${esc(x)}</h2>`;
  const section = (x: string) => `<tr><td style="padding:20px 28px 0">${x}</td></tr>`;
  const stats = s.meals === 0
    ? section(`<div style="background:${C.soft};border-radius:16px;padding:16px 18px;font-size:16px;line-height:1.5;color:${C.strong}">${esc(e.noData)}${metaHtml}</div>`)
    : section(`<div style="background:${over ? C.terracottaSoft : C.soft};border-radius:16px;padding:16px 18px;font-size:30px;font-weight:800;color:${over ? C.terracotta : C.strong}">${over ? `<p style="margin:0 0 4px;font-size:12px;font-weight:700;text-transform:uppercase">${h(t.overBudget)}</p>` : ""}${n(s.kcal)} <span style="font-size:14px;font-weight:600;color:${C.muted}">${esc(kcalLine)}</span>${metaHtml}</div>`)
      + section(table(macros)) + section(title(e.mealsTitle) + table(types));
  const html = shell(locale, subject, tips.headline, `
${photo("daily", 200)}
<tr><td style="padding:18px 28px 0">
  <p style="margin:0 0 4px;color:${C.muted};font-size:13px">${esc(hello)} · ${h(e.summaryOf, { date: esc(date) })}</p>
  <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:800;color:${C.ink}">${esc(tips.headline)}</h1>
</td></tr>
${stats}
${recentHtml}
${section(title(e.tipsTitle) + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${numbered(tips.tips)}</table>`)}
${extrasHtml}
${recipeHtml}
${section(button(`${app}/`, t.open, true))}
${footer(`${h(t.disclaimer)}<br>${h(t.unsubQuestion)} <a href="${unsubscribeUrl}" style="color:${C.strong}">${h(t.unsubLink)}</a> ${h(t.unsubOr)}`)}`);
  const list = (rows: [string, string, string][]) => rows.map(([a, b, c]) => `${a}: ${b}${c ? ` (${c})` : ""}`).join("\n");
  const statsText = s.meals === 0 ? `${e.noData}\n${meta}` : `${n(s.kcal)} ${kcalLine}. ${meta}\n${list(macros)}\n\n${e.mealsTitle}:\n${list(types)}`;
  const text = `${hello} · ${fmt(e.summaryOf, { date })}\n${tips.headline}\n\n${statsText}${recentText}\n\n${e.tipsTitle}:\n${tips.tips.map((x, i) => `${i + 1}. ${x}`).join("\n")}${extrasText}${recipeText}\n\n${t.open}: ${app}/\n\n${t.disclaimerShort}\n${t.unsubLink}: ${unsubscribeUrl}`;
  return { subject, html, text };
}

export async function sendEveningEmail(
  email: string, name: string | null, day: string, s: EveningSummary,
  tips: { headline: string; tips: string[]; recipe?: Recipe } & Extras, unsubscribeUrl: string, locale: Locale = DEFAULT_LOCALE,
): Promise<boolean> {
  if (!smtpConfigured()) {
    if (APP_ENV === "dev") console.log(`\n[K-AI] Correo de la noche para ${email} (${day}, ${locale}):`, tips);
    return false;
  }
  const { subject, html, text } = renderEveningEmail(name, day, s, tips, unsubscribeUrl, locale);
  await nodemailer.createTransport(smtpTransportOptions()!).sendMail({
    from: smtpFrom(), to: email, subject, text, html, headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
  });
  return true;
}

/**
 * Correo de bienvenida al crear la cuenta (diseño: Google Stitch, pantalla "Email de bienvenida - K-AI",
 * paleta K-AI Natural). Idioma: `locale` si se pasa; si no, el guardado del usuario con ese correo; si no, es.
 */
export async function sendWelcome(email: string, name: string | null, kcal?: number, locale?: Locale): Promise<boolean> {
  if (!smtpConfigured()) {
    if (APP_ENV === "dev") console.log(`\n[K-AI] Correo de bienvenida para ${email}`);
    return false;
  }
  const l = locale ?? (await userLocale(email)) ?? DEFAULT_LOCALE;
  const t = getDictFor(l).email.welcome;
  const app = process.env.APP_URL ?? "";
  const host = app.replace(/^https?:\/\//, "");
  const title = name ? fmt(t.titleName, { name }) : t.title;
  const goal = kcal ? fmt(t.goalKcal, { day: num(l, kcal), week: num(l, kcal * 7) }) : t.goalGeneric;
  const step = (n: number, stepTitle: string, body: string) => `<tr>
<td width="44" style="vertical-align:top;padding:0 14px 18px 0"><div style="width:32px;height:32px;border-radius:16px;background:${C.leaf};color:${C.ink};font-weight:700;font-size:15px;line-height:32px;text-align:center">${n}</div></td>
<td style="vertical-align:top;padding:0 0 18px;font-size:15px;line-height:1.5;color:${C.muted}"><b style="color:${C.ink}">${esc(stepTitle)}</b> — ${esc(body)}</td></tr>`;
  const html = shell(l, title, t.preheader, `
${photo("welcome")}
<tr><td style="padding:26px 28px 0">
  <h1 style="margin:0;font-size:27px;line-height:1.2;font-weight:800;color:${C.ink}">${esc(title)}</h1>
  <p style="margin:10px 0 22px;font-size:16px;line-height:1.5;color:${C.muted}">${h(t.lead)}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    ${step(1, t.step1Title, t.step1Body)}
    ${step(2, t.step2Title, t.step2Body)}
    ${step(3, t.step3Title, goal)}
  </table>
</td></tr>
<tr><td style="padding:4px 28px 0">
  <div style="background:${C.soft};border-radius:14px;padding:14px 16px;font-size:14px;line-height:1.5;color:${C.strong}">
    <b>${h(t.installLabel)}</b> ${h(t.installBody, { host: `<b>${esc(host)}</b>` })}
  </div>
</td></tr>
<tr><td style="padding:22px 28px 0">${button(`${app}/`, t.open, true)}</td></tr>
<tr><td style="padding:24px 28px 0">
  <p style="margin:0 0 4px;font-size:15px;font-weight:700;color:${C.ink}">${h(t.morningTitle)}</p>
  <p style="margin:0;font-size:14px;line-height:1.5;color:${C.muted}">${h(t.morningBody)}</p>
</td></tr>
${footer(h(t.footer))}`);
  const text = `${title}.\n\n${t.lead}\n1. ${t.step1Title}: ${t.step1Body}\n2. ${t.step2Title}: ${t.step2Body}\n3. ${t.step3Title}: ${goal}\n\n`
    + `${t.installLabel} ${fmt(t.installBody, { host })}\n\n${t.open}: ${app}/\n\n${t.morningTitle}: ${t.morningBody}\n\n${t.disclaimer}`;
  try {
    await nodemailer.createTransport(smtpTransportOptions()!).sendMail({
      from: smtpFrom(), to: email, subject: name ? fmt(t.subjectName, { name }) : t.subject, text, html,
    });
    return true;
  } catch (err) {
    console.error("[K-AI] No se pudo enviar la bienvenida:", smtpCode(err));
    return false;
  }
}
