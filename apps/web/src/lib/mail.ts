import "server-only";
import nodemailer from "nodemailer";
import { DEFAULT_LOCALE, getDictFor, INTL, isLocale, fmt, LOCALE_COOKIE, type Locale } from "@/i18n";

/*
 * Correos de K-AI en es / en / pt. HTML con tablas y estilos en línea (Gmail, Outlook, iOS Mail),
 * paleta "K-AI Natural" (verde hoja, blanco herbal, tinta verde bosque).
 */
const C = {
  leaf: "#2F7D4F", strong: "#1F5A37", soft: "#E7F3EA", bg: "#F6F8F2", border: "#E3E8DC", ink: "#24302A", muted: "#5F6B63",
  water: "#23766F", waterSoft: "#E3F2F0", grain: "#D9A21B", grainSoft: "#FBF3DC", tomato: "#D25C4D", avocado: "#6E9F3C",
  terracotta: "#C0562F", terracottaSoft: "#FBEDE5",
};
const FONT = "'Plus Jakarta Sans',Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
/** Texto del diccionario escapado, con variables ya en HTML (escápalas antes si vienen del usuario). */
const h = (s: string, vars: Record<string, string | number> = {}) => fmt(esc(s), vars);
const num = (l: Locale, n: number) => new Intl.NumberFormat(INTL[l], { maximumFractionDigits: 0 }).format(n);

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
  `<a href="${href}" style="${block ? "display:block;text-align:center;padding:15px 20px;font-size:16px" : "display:inline-block;padding:13px 22px;font-size:15px"};background:${C.leaf};color:#FFFFFF;border-radius:14px;text-decoration:none;font-weight:700">${esc(label)}</a>`;

/** Marco común: fondo herbal, tarjeta blanca, marca K-AI. `body` son filas <tr> de la tabla interior. */
function shell(l: Locale, title: string, preheader: string, body: string) {
  return `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:28px 12px;font-family:${FONT};color:${C.ink}">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid ${C.border};border-radius:20px">
<tr><td style="padding:28px 28px 0"><span style="font-size:24px;font-weight:800;color:${C.leaf};letter-spacing:-.5px">K-AI</span></td></tr>
${body}
</table></td></tr></table></body></html>`;
}

const footer = (html: string) =>
  `<tr><td style="padding:24px 28px 28px"><p style="margin:0;border-top:1px solid ${C.border};padding-top:16px;font-size:12px;line-height:1.6;color:${C.muted}">${html}</p></td></tr>`;

/**
 * Envía el código de 4 dígitos y el enlace de acceso. Sin SMTP (solo desarrollo) los imprime en la consola
 * y devuelve el enlace para mostrarlo en pantalla. El idioma se resuelve solo si no se pasa `locale`.
 */
export async function sendLoginLink(email: string, url: string, code: string, locale?: Locale): Promise<{ devLink?: string }> {
  if (!process.env.SMTP_URL) {
    // Solo en desarrollo: en producción nunca se escriben códigos ni enlaces en los logs.
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_URL no configurado");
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
  await nodemailer.createTransport(process.env.SMTP_URL).sendMail({
    from: process.env.MAIL_FROM, to: email, subject: fmt(t.subject, { code }), text, html,
  });
  return {};
}

/**
 * Envía la invitación al correo invitado, en el idioma de quien invita (`locale`, por defecto es).
 * Devuelve false si no hay SMTP o si el envío falla.
 */
export async function sendInvite(email: string, link: string, code: string, from?: string | null, locale: Locale = DEFAULT_LOCALE): Promise<boolean> {
  if (!process.env.SMTP_URL) return false;
  const t = getDictFor(locale).email.invite;
  const whoHtml = from ? h(t.whoInvited, { name: `<b>${esc(from)}</b>` }) : h(t.invited);
  const whoText = from ? fmt(t.whoInvited, { name: from }) : t.invited;
  const html = shell(locale, t.subject, t.preheader, `
<tr><td style="padding:24px 28px 0">
  <h1 style="margin:0;font-size:25px;line-height:1.25;font-weight:800;color:${C.ink}">${h(t.title)}</h1>
  <p style="margin:10px 0 0;font-size:16px;line-height:1.5;color:${C.muted}">${whoHtml}</p>
</td></tr>
<tr><td style="padding:22px 28px 0">${button(link, t.button, true)}</td></tr>
<tr><td style="padding:20px 28px 0">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.soft};border-radius:14px"><tr>
    <td style="padding:14px 16px;font-size:14px;color:${C.strong}">${h(t.codeLabel)}</td>
    <td style="padding:14px 16px;text-align:right;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:18px;font-weight:800;letter-spacing:2px;color:${C.strong}">${esc(code)}</td>
  </tr></table>
</td></tr>
${footer(`${h(t.terms)} ${h(t.ignore)}`)}`);
  try {
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({
      from: process.env.MAIL_FROM, to: email, subject: t.subject, html,
      text: `${whoText}\n\n${fmt(t.enterHere, { link })}\n${t.codeLabel}: ${code}\n\n${t.terms}`,
    });
    return true;
  } catch (err) {
    console.error("[K-AI] No se pudo enviar la invitación:", (err as Error).message);
    return false;
  }
}

/** Correo diario: resumen de ayer + 3 recomendaciones. Lanza error si el envío falla (el cron reintenta). */
export async function sendDailyDigest(
  email: string, name: string | null, day: string,
  s: { kcal: number; kcalTarget: number; proteinG: number; proteinTarget: number; carbsG: number; carbsTarget: number; fatG: number; fatTarget: number; waterGlasses: number; waterTarget: number; meals: number; weekKcal: number; weekLimit: number; streak: number },
  tips: { headline: string; tips: string[] }, unsubscribeUrl: string, locale: Locale = DEFAULT_LOCALE,
): Promise<boolean> {
  if (!process.env.SMTP_URL) {
    if (process.env.NODE_ENV !== "production") console.log(`\n[K-AI] Correo diario para ${email} (${day}, ${locale}):`, tips);
    return false;
  }
  const l = locale;
  const t = getDictFor(l).email.digest;
  const n = (x: number) => num(l, x);
  const app = process.env.APP_URL ?? "";
  const dateLabel = new Intl.DateTimeFormat(INTL[l], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
  const pct = s.kcalTarget ? Math.round((s.kcal / s.kcalTarget) * 100) : 0;
  const over = s.kcal > s.kcalTarget;
  const glasses = (g: number) => `${g} ${g === 1 ? t.glassOne : t.glassMany}`;
  const row = (dot: string, label: string, v: string, target: string) =>
    `<tr><td style="padding:8px 0;border-top:1px solid ${C.border};color:${C.muted}"><span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${dot};margin-right:8px"></span>${esc(label)}</td>`
    + `<td style="padding:8px 0;border-top:1px solid ${C.border};text-align:right;font-weight:700;color:${C.ink}">${esc(v)}</td>`
    + `<td style="padding:8px 0 8px 12px;border-top:1px solid ${C.border};text-align:right;color:${C.muted}">${h(t.target, { v: esc(target) })}</td></tr>`;
  const hello = name ? fmt(t.helloName, { name }) : t.hello;
  const meals = s.meals === 0 ? t.noMeals : s.meals === 1 ? t.mealOne : fmt(t.mealMany, { n: s.meals });
  const meta = [meals, fmt(t.week, { kcal: n(s.weekKcal), limit: n(s.weekLimit) }), ...(s.streak > 1 ? [fmt(t.streak, { n: s.streak })] : [])].join(" · ");
  const tipsHtml = tips.tips.map((tip, i) => `<tr><td width="34" style="vertical-align:top;padding:8px 10px 8px 0"><div style="width:24px;height:24px;border-radius:12px;background:${C.soft};color:${C.strong};text-align:center;font-weight:700;font-size:12px;line-height:24px">${i + 1}</div></td><td style="padding:8px 0;font-size:15px;line-height:1.5;color:${C.ink}">${esc(tip)}</td></tr>`).join("");
  const html = shell(l, fmt(t.subject, { kcal: n(s.kcal), target: n(s.kcalTarget) }), tips.headline, `
<tr><td style="padding:18px 28px 0">
  <p style="margin:0 0 4px;color:${C.muted};font-size:13px">${esc(hello)} · ${h(t.summaryOf, { date: esc(dateLabel) })}</p>
  <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:800;color:${C.ink}">${esc(tips.headline)}</h1>
</td></tr>
<tr><td style="padding:16px 28px 0">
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
  ${row(C.water, t.water, glasses(s.waterGlasses), String(s.waterTarget))}
  </table>
</td></tr>
<tr><td style="padding:20px 28px 0">
  <h2 style="margin:0 0 4px;font-size:17px;font-weight:800;color:${C.ink}">${h(t.tipsTitle)}</h2>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${tipsHtml}</table>
</td></tr>
<tr><td style="padding:20px 28px 0">${button(`${app}/`, t.open, true)}</td></tr>
${footer(`${h(t.disclaimer)}<br>${h(t.unsubQuestion)} <a href="${unsubscribeUrl}" style="color:${C.strong}">${h(t.unsubLink)}</a> ${h(t.unsubOr)}`)}`);
  const text = `${hello} · ${fmt(t.summaryOf, { date: dateLabel })}\n${tips.headline}\n\n`
    + `${n(s.kcal)} ${fmt(t.ofTarget, { target: n(s.kcalTarget), pct })}. ${meta}\n`
    + `${t.protein} ${n(s.proteinG)}/${n(s.proteinTarget)} g · ${t.carbs} ${n(s.carbsG)}/${n(s.carbsTarget)} g · ${t.fat} ${n(s.fatG)}/${n(s.fatTarget)} g · ${t.water} ${s.waterGlasses}/${s.waterTarget}\n\n`
    + `${t.tipsTitle}:\n${tips.tips.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\n${t.open}: ${app}/\n\n${t.disclaimerShort}\n${t.unsubLink}: ${unsubscribeUrl}`;
  await nodemailer.createTransport(process.env.SMTP_URL).sendMail({
    from: process.env.MAIL_FROM, to: email, subject: fmt(t.subject, { kcal: n(s.kcal), target: n(s.kcalTarget) }),
    text, html, headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
  });
  return true;
}

/**
 * Correo de bienvenida al crear la cuenta (diseño: Google Stitch, pantalla "Email de bienvenida - K-AI",
 * paleta K-AI Natural). Idioma: `locale` si se pasa; si no, el guardado del usuario con ese correo; si no, es.
 */
export async function sendWelcome(email: string, name: string | null, kcal?: number, locale?: Locale): Promise<boolean> {
  if (!process.env.SMTP_URL) {
    if (process.env.NODE_ENV !== "production") console.log(`\n[K-AI] Correo de bienvenida para ${email}`);
    return false;
  }
  const l = locale ?? (await userLocale(email)) ?? DEFAULT_LOCALE;
  const t = getDictFor(l).email.welcome;
  const app = process.env.APP_URL ?? "";
  const host = app.replace(/^https?:\/\//, "");
  const title = name ? fmt(t.titleName, { name }) : t.title;
  const goal = kcal ? fmt(t.goalKcal, { day: num(l, kcal), week: num(l, kcal * 7) }) : t.goalGeneric;
  const step = (n: number, stepTitle: string, body: string) => `<tr>
<td width="44" style="vertical-align:top;padding:0 14px 18px 0"><div style="width:32px;height:32px;border-radius:16px;background:${C.leaf};color:#FFFFFF;font-weight:700;font-size:15px;line-height:32px;text-align:center">${n}</div></td>
<td style="vertical-align:top;padding:0 0 18px;font-size:15px;line-height:1.5;color:${C.muted}"><b style="color:${C.ink}">${esc(stepTitle)}</b> — ${esc(body)}</td></tr>`;
  const circle = (bg: string, size: number, svg: string, style: string) =>
    `<div style="position:absolute;${style};width:${size}px;height:${size}px;border-radius:${size / 2}px;background:${bg};text-align:center;line-height:${size}px">${svg}</div>`;
  const icon = (d: string, c: string, s = 34) => `<img alt="" width="${s}" height="${s}" style="vertical-align:middle;border:0" src="data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}' viewBox='0 0 24 24' fill='none' stroke='${c}' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'>${d}</svg>`)}">`;
  const html = shell(l, title, t.preheader, `
<tr><td style="padding:20px 28px 0">
  <div style="position:relative;height:170px;border-radius:18px;background:${C.bg};overflow:hidden">
    ${circle(C.soft, 112, icon("<path d='M7 21h10'/><path d='M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z'/><path d='M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1'/><path d='m13 12 4-4'/>", C.leaf, 46), "left:22%;top:22px")}
    ${circle(C.waterSoft, 76, icon("<path d='M12 6.528V3a1 1 0 0 1 1-1h0'/><path d='M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21'/>", C.water, 32), "left:58%;top:14px")}
    ${circle(C.grainSoft, 92, icon("<path d='M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z'/><path d='M7 21h10'/><path d='M19.5 12 22 6'/><path d='M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62'/><path d='M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62'/><path d='M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62'/>", C.grain, 38), "left:47%;top:70px")}
    <div style="position:absolute;left:30%;top:118px;background:#FFFFFF;border-radius:999px;padding:7px 14px;font-size:14px;font-weight:700;color:${C.ink};box-shadow:0 6px 18px rgba(36,48,42,.12)">${icon("<path d='M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z'/>", C.tomato, 15)} 520 kcal</div>
  </div>
</td></tr>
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
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({
      from: process.env.MAIL_FROM, to: email, subject: name ? fmt(t.subjectName, { name }) : t.subject, text, html,
    });
    return true;
  } catch (err) {
    console.error("[K-AI] No se pudo enviar la bienvenida:", (err as Error).message);
    return false;
  }
}
