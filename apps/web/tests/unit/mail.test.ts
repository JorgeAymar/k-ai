/**
 * Envío de correos (lib/mail.ts) contra un servidor SMTP real levantado en el propio test.
 * Valida el camino completo de nodemailer: conexión SMTP, remitente/destinatario, asunto e idioma,
 * cuerpo HTML + texto, código y enlaces, escape de datos del usuario y manejo de fallos.
 * No sale ningún correo a Internet: el servidor escucha en 127.0.0.1 en un puerto libre.
 */
import { SMTPServer } from "smtp-server";
import { simpleParser, type ParsedMail } from "mailparser";
import type { AddressInfo } from "node:net";
import { getDictFor, fmt, INTL, LOCALES, type Locale } from "@/i18n";

type Captured = { envelopeFrom: string; envelopeTo: string[]; mail: ParsedMail };

const FROM = "K-AI <no-reply@k-ai.test>";
const APP = "https://app.k-ai.test";
const inbox: Captured[] = [];
let server: SMTPServer;
let port = 0;

// Código y enlaces generados en tiempo de ejecución (sin valores fijos).
const code = () => String(Math.floor(1000 + Math.random() * 9000));
const rcpt = (tag: string) => `${tag}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@mail.test`;

async function loadMail() {
  // mail.ts lee APP_ENV al importarse: cada test importa un módulo limpio con el entorno ya fijado.
  let mod!: typeof import("@/lib/mail");
  jest.isolateModules(() => { mod = require("@/lib/mail"); });
  return mod;
}
const last = () => inbox[inbox.length - 1];

beforeAll(async () => {
  server = new SMTPServer({
    authOptional: true, disabledCommands: ["STARTTLS"], logger: false,
    onData(stream, session, cb) {
      simpleParser(stream).then((mail) => {
        inbox.push({
          envelopeFrom: (session.envelope.mailFrom || { address: "" }).address,
          envelopeTo: session.envelope.rcptTo.map((r) => r.address),
          mail,
        });
        cb();
      }, cb);
    },
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  port = (server.server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((ok) => server.close(ok)));

beforeEach(() => {
  inbox.length = 0;
  process.env.SMTP_URL = `smtp://127.0.0.1:${port}`;
  process.env.MAIL_FROM = FROM;
  process.env.APP_URL = APP;
  process.env.APP_ENV = "dev";
});

describe.each(LOCALES as readonly Locale[])("correo de código de acceso (%s)", (l) => {
  it("llega con el código, el enlace y el asunto en el idioma correcto", async () => {
    const { sendLoginLink } = await loadMail();
    const to = rcpt("login"), c = code(), url = `${APP}/auth/verify?t=${Math.random().toString(36).slice(2)}`;
    await expect(sendLoginLink(to, url, c, l)).resolves.toEqual({});
    expect(inbox).toHaveLength(1);
    const { mail, envelopeTo, envelopeFrom } = last();
    const t = getDictFor(l).email.login;
    expect(envelopeTo).toEqual([to]);
    expect(envelopeFrom).toBe("no-reply@k-ai.test");
    expect(mail.subject).toBe(fmt(t.subject, { code: c }));
    expect(mail.html).toContain(`lang="${l}"`);
    expect(mail.html).toContain(c);
    expect(mail.html).toContain(url.replace(/&/g, "&amp;"));
    expect(mail.text).toContain(c);
    expect(mail.text).toContain(url);
  });
});

describe("correo de invitación", () => {
  it.each(LOCALES as readonly Locale[])("se entrega en %s con enlace, código y quién invita", async (l) => {
    const { sendInvite } = await loadMail();
    const to = rcpt("invite"), c = code(), link = `${APP}/login?invite=${c}`;
    await expect(sendInvite(to, link, c, "Ana", l)).resolves.toBe(true);
    const { mail, envelopeTo } = last();
    expect(envelopeTo).toEqual([to]);
    expect(mail.subject).toBe(getDictFor(l).email.invite.subject);
    expect(mail.html).toContain(c);
    expect(mail.html).toContain("<b>Ana</b>");
    expect(mail.text).toContain(link);
  });

  it("escapa el nombre de quien invita (sin HTML inyectado)", async () => {
    const { sendInvite } = await loadMail();
    await sendInvite(rcpt("xss"), `${APP}/login`, code(), `<img src=x onerror=alert(1)>`, "es");
    expect(last().mail.html).not.toContain("<img src=x");
    expect(last().mail.html).toContain("&lt;img src=x");
  });

  it("devuelve false (no lanza) si el servidor SMTP no responde", async () => {
    process.env.SMTP_URL = "smtp://127.0.0.1:1"; // puerto cerrado
    const { sendInvite } = await loadMail();
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(sendInvite(rcpt("down"), `${APP}/login`, code(), null, "es")).resolves.toBe(false);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("devuelve false sin SMTP configurado", async () => {
    delete process.env.SMTP_URL;
    const { sendInvite } = await loadMail();
    await expect(sendInvite(rcpt("nosmtp"), `${APP}/login`, code())).resolves.toBe(false);
    expect(inbox).toHaveLength(0);
  });
});

describe("correo de bienvenida", () => {
  it.each(LOCALES as readonly Locale[])("se entrega en %s con nombre, meta y enlace a la app", async (l) => {
    const { sendWelcome } = await loadMail();
    const kcal = 1500 + Math.floor(Math.random() * 1000);
    await expect(sendWelcome(rcpt("welcome"), "Luz", kcal, l)).resolves.toBe(true);
    const { mail } = last();
    const t = getDictFor(l).email.welcome;
    expect(mail.subject).toBe(fmt(t.subjectName, { name: "Luz" }));
    expect(mail.html).toContain(`${APP}/`);
    const n = (x: number) => new Intl.NumberFormat(INTL[l], { maximumFractionDigits: 0 }).format(x);
    expect(mail.text).toContain(fmt(t.goalKcal, { day: n(kcal), week: n(kcal * 7) }));
  });
});

describe("correo diario", () => {
  const stats = () => ({
    kcal: 1800, kcalTarget: 2000, proteinG: 90, proteinTarget: 120, carbsG: 200, carbsTarget: 220, fatG: 60, fatTarget: 70,
    waterGlasses: 5, waterTarget: 8, meals: 3, weekKcal: 9000, weekLimit: 14000, streak: 4,
  });
  it.each(LOCALES as readonly Locale[])("se entrega en %s con resumen, consejos y baja (List-Unsubscribe)", async (l) => {
    const { sendDailyDigest } = await loadMail();
    const unsub = `${APP}/baja?t=${Math.random().toString(36).slice(2)}`;
    const tips = { headline: "Buen día", tips: ["Consejo A", "Consejo B", "Consejo C"] };
    await expect(sendDailyDigest(rcpt("digest"), "Luz", "2026-12-04", stats(), tips, unsub, l)).resolves.toBe(true);
    const { mail } = last();
    expect(mail.headerLines.find((hl) => hl.key === "list-unsubscribe")?.line).toBe(`List-Unsubscribe: <${unsub}>`);
    for (const x of tips.tips) { expect(mail.html).toContain(x); expect(mail.text).toContain(x); }
    expect(mail.text).toContain(unsub);
  });

  it("lanza error si el envío falla (para que el cron reintente)", async () => {
    process.env.SMTP_URL = "smtp://127.0.0.1:1";
    const { sendDailyDigest } = await loadMail();
    await expect(sendDailyDigest(rcpt("x"), null, "2026-12-04", stats(), { headline: "h", tips: ["a"] }, `${APP}/baja`, "es")).rejects.toThrow();
  });
});

describe("código de acceso sin SMTP", () => {
  it("en dev no envía y devuelve el enlace para mostrarlo en pantalla", async () => {
    delete process.env.SMTP_URL;
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    const { sendLoginLink } = await loadMail();
    const url = `${APP}/auth/verify?t=dev`;
    await expect(sendLoginLink(rcpt("dev"), url, code(), "es")).resolves.toEqual({ devLink: url });
    log.mockRestore();
  });

  it("en prod falla en vez de escribir el código en los logs", async () => {
    delete process.env.SMTP_URL;
    process.env.APP_ENV = "prod";
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    const { sendLoginLink } = await loadMail();
    await expect(sendLoginLink(rcpt("prod"), `${APP}/x`, code(), "es")).rejects.toThrow(/SMTP_URL/);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("si el SMTP falla, el error llega a quien llamó (la pantalla muestra el error, no un falso 'enviado')", async () => {
    process.env.SMTP_URL = "smtp://127.0.0.1:1";
    const { sendLoginLink } = await loadMail();
    await expect(sendLoginLink(rcpt("down"), `${APP}/x`, code(), "es")).rejects.toThrow();
  });
});
