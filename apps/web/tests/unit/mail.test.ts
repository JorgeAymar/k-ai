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
    expect(mail.html).not.toContain("/img/email/"); // el correo del código queda simple, sin fotos
  });
});

describe("correo de acceso concedido", () => {
  it.each(LOCALES as readonly Locale[])("se entrega en %s con enlace de la app, quién autoriza y SIN código", async (l) => {
    const { sendAccessGranted } = await loadMail();
    const to = rcpt("access"), link = `${APP}/login`;
    await expect(sendAccessGranted(to, link, "Ana", l)).resolves.toBe(true);
    const { mail, envelopeTo } = last();
    const t = getDictFor(l).email.invite;
    expect(envelopeTo).toEqual([to]);
    expect(mail.subject).toBe(t.subject);
    expect(mail.html).toContain("<b>Ana</b>");
    expect(mail.html).toContain(link);
    expect(mail.html).toContain(`${APP}/img/email/invite.jpg`);
    expect(mail.text).toContain(link);
    expect(`${mail.html}${mail.text}`).not.toMatch(/\b\d{4}\b/); // ningún código de 4 dígitos
    expect(`${mail.html}${mail.text}`).not.toContain("invite=");
  });

  it("escapa el nombre de quien autoriza (sin HTML inyectado)", async () => {
    const { sendAccessGranted } = await loadMail();
    await sendAccessGranted(rcpt("xss"), `${APP}/login`, `<img src=x onerror=alert(1)>`, "es");
    expect(last().mail.html).not.toContain("<img src=x");
    expect(last().mail.html).toContain("&lt;img src=x");
  });

  it("devuelve false (no lanza) si el servidor SMTP no responde", async () => {
    process.env.SMTP_URL = "smtp://127.0.0.1:1"; // puerto cerrado
    const { sendAccessGranted } = await loadMail();
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(sendAccessGranted(rcpt("down"), `${APP}/login`, null, "es")).resolves.toBe(false);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("devuelve false sin SMTP configurado", async () => {
    delete process.env.SMTP_URL;
    const { sendAccessGranted } = await loadMail();
    await expect(sendAccessGranted(rcpt("nosmtp"), `${APP}/login`)).resolves.toBe(false);
    expect(inbox).toHaveLength(0);
  });
});
