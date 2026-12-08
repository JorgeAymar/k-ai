import type SMTPTransport from "nodemailer/lib/smtp-transport";

type Env = Record<string, string | undefined>;

/**
 * Configuración SMTP unificada. Nombres canónicos: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.
 * Alias heredados: SMTP_URL (URL de nodemailer) y MAIL_FROM. Primero se lee el canónico y luego el heredado.
 * Nunca se registran las credenciales.
 */
export function smtpTransportOptions(env: Env = process.env): SMTPTransport.Options | string | null {
  const host = env.SMTP_HOST?.trim();
  if (host) {
    const port = Number(env.SMTP_PORT) || 587;
    const user = env.SMTP_USER;
    const opts: SMTPTransport.Options = {
      host, port,
      secure: port === 465,          // 465 = TLS implícito; 587 y otros = STARTTLS si el servidor lo ofrece
      ...(port === 587 ? { requireTLS: true } : {}),
    };
    if (user) opts.auth = { user, pass: env.SMTP_PASS ?? "" };  // objeto: sin codificar caracteres especiales
    return opts;
  }
  return env.SMTP_URL?.trim() || null;
}

export const smtpConfigured = (env: Env = process.env): boolean => smtpTransportOptions(env) !== null;

export const smtpFrom = (env: Env = process.env): string | undefined => env.SMTP_FROM || env.MAIL_FROM || undefined;
