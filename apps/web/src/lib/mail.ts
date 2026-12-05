import "server-only";
import nodemailer from "nodemailer";

/**
 * Envía el enlace de acceso. Sin SMTP configurado (desarrollo) solo lo imprime en la consola
 * del servidor y lo devuelve para mostrarlo en pantalla.
 */
export async function sendLoginLink(email: string, url: string): Promise<{ devLink?: string }> {
  if (!process.env.SMTP_URL) {
    console.log(`\n[K-AI] Enlace de acceso para ${email}:\n${url}\n`);
    // En producción sin SMTP el enlace solo queda en los logs del servidor (docker logs), nunca en pantalla.
    return process.env.NODE_ENV === "production" ? {} : { devLink: url };
  }
  const t = nodemailer.createTransport(process.env.SMTP_URL);
  await t.sendMail({
    from: process.env.MAIL_FROM, to: email, subject: "Tu enlace para entrar a K-AI",
    text: `Toca este enlace para entrar a K-AI (vence en 15 minutos):\n\n${url}\n\nSi no lo pediste, ignora este correo.`,
    html: `<p>Toca el botón para entrar a <b>K-AI</b>. El enlace vence en 15 minutos.</p>
<p><a href="${url}" style="background:#FF6B3D;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">Entrar a K-AI</a></p>
<p style="color:#888;font-size:12px">Si no lo pediste, ignora este correo.</p>`,
  });
  return {};
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Envía la invitación al correo invitado. Devuelve false si no hay SMTP o si el envío falla. */
export async function sendInvite(email: string, link: string, code: string, from?: string | null): Promise<boolean> {
  if (!process.env.SMTP_URL) return false;
  const who = from ? `${esc(from)} te invitó` : "Te invitaron";
  try {
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({
      from: process.env.MAIL_FROM, to: email, subject: "Tu invitación a K-AI",
      text: `${from ? `${from} te invitó` : "Te invitaron"} a K-AI, la app para registrar tus comidas y calorías.\n\nEntra aquí: ${link}\nCódigo de invitación: ${code}\n\nLa invitación es personal, sirve una sola vez y vence en 7 días.`,
      html: `<p>${who} a <b>K-AI</b>, la app para registrar tus comidas y calorías.</p>
<p><a href="${link}" style="background:#FF6B3D;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">Aceptar invitación</a></p>
<p>Código de invitación: <b style="font-family:monospace">${code}</b></p>
<p style="color:#888;font-size:12px">La invitación es personal, sirve una sola vez y vence en 7 días. Si no esperabas este correo, ignóralo.</p>`,
    });
    return true;
  } catch (err) {
    console.error("[K-AI] No se pudo enviar la invitación:", (err as Error).message);
    return false;
  }
}
