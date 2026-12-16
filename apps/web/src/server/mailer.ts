import "server-only";
import nodemailer from "nodemailer";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function loginEmail(url: string) {
  const name = process.env.PLATFORM_NAME ?? "Restaurant OS";
  const color = process.env.EMAIL_BRAND_COLOR ?? "#0F766E";
  const html = `<!doctype html><html><body style="margin:0;background:#faf7f5;font-family:Arial,sans-serif;color:#16181f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:20px;padding:32px">
<tr><td><p style="margin:0 0 4px;font-size:13px;color:#6b6f7b">${esc(name)}</p>
<h1 style="margin:0 0 12px;font-size:22px">Tu enlace para entrar</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:22px">Toca el botón para entrar a tu panel. El enlace vence en 15 minutos y solo sirve una vez.</p>
<a href="${esc(url)}" style="display:inline-block;background:${esc(color)};color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px">Entrar</a>
<p style="margin:24px 0 0;font-size:12px;color:#6b6f7b">Si no pediste este correo, ignóralo: nadie puede entrar sin este enlace.</p></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${name}\n\nEntra a tu panel con este enlace (vence en 15 minutos):\n${url}\n\nSi no lo pediste, ignora este correo.`;
  return { subject: `Tu enlace para entrar a ${name}`, html, text };
}

let transport: nodemailer.Transporter | null = null;

/** Envía por SMTP (EMAIL_SERVER) o Resend (RESEND_API_KEY). Devuelve false si no hay ninguno configurado. */
export async function sendMail(to: string, msg: { subject: string; html: string; text: string }) {
  const from = process.env.EMAIL_FROM ?? "no-reply@example.com";
  if (process.env.EMAIL_SERVER) {
    transport ??= nodemailer.createTransport(process.env.EMAIL_SERVER);
    await transport.sendMail({ from, to, ...msg });
    return true;
  }
  if (process.env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, ...msg }),
    });
    if (!r.ok) throw new Error("No se pudo enviar el correo");
    return true;
  }
  return false;
}
