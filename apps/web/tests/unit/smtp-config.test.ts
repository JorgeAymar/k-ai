import { smtpConfigured, smtpFrom, smtpTransportOptions } from "@/lib/smtp-config";

describe("smtp-config", () => {
  it("canónico: arma opciones con host, puerto y auth", () => {
    expect(smtpTransportOptions({ SMTP_HOST: "smtp.x.com", SMTP_PORT: "587", SMTP_USER: "u", SMTP_PASS: "p" }))
      .toMatchObject({ host: "smtp.x.com", port: 587, secure: false, requireTLS: true, auth: { user: "u", pass: "p" } });
  });
  it("legacy: solo SMTP_URL devuelve la URL", () => {
    expect(smtpTransportOptions({ SMTP_URL: "smtp://a:b@h:587" })).toBe("smtp://a:b@h:587");
    expect(smtpConfigured({ SMTP_URL: "smtp://a:b@h:587" })).toBe(true);
  });
  it("ambos definidos: gana el canónico", () => {
    const o = smtpTransportOptions({ SMTP_HOST: "new.example", SMTP_URL: "smtp://old:1" });
    expect(typeof o).toBe("object");
    expect(o).toMatchObject({ host: "new.example" });
  });
  it("ninguno: no configurado", () => {
    expect(smtpTransportOptions({})).toBeNull();
    expect(smtpConfigured({ SMTP_HOST: "  ", SMTP_URL: "" })).toBe(false);
  });
  it("puerto 465 es secure; 587 usa STARTTLS; por defecto 587", () => {
    expect(smtpTransportOptions({ SMTP_HOST: "h", SMTP_PORT: "465" })).toMatchObject({ port: 465, secure: true });
    expect(smtpTransportOptions({ SMTP_HOST: "h", SMTP_PORT: "587" })).toMatchObject({ port: 587, secure: false, requireTLS: true });
    expect(smtpTransportOptions({ SMTP_HOST: "h" })).toMatchObject({ port: 587, secure: false });
  });
  it("caracteres especiales en la contraseña se conservan tal cual", () => {
    const pass = "p@ss:w/rd#%?&=ñ ";
    const o = smtpTransportOptions({ SMTP_HOST: "h", SMTP_USER: "us@er", SMTP_PASS: pass }) as { auth: { user: string; pass: string } };
    expect(o.auth).toEqual({ user: "us@er", pass });
  });
  it("sin usuario no hay auth", () => {
    expect(smtpTransportOptions({ SMTP_HOST: "h" })).not.toHaveProperty("auth");
  });
  it("remitente: SMTP_FROM, luego MAIL_FROM, luego undefined", () => {
    expect(smtpFrom({ SMTP_FROM: "a", MAIL_FROM: "b" })).toBe("a");
    expect(smtpFrom({ MAIL_FROM: "b" })).toBe("b");
    expect(smtpFrom({})).toBeUndefined();
  });
});
