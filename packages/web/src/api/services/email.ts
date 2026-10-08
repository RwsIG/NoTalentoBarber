import { Resend } from "resend";
import { escapeHtml } from "../lib/security";
import { getSettings } from "../lib/shop";

/**
 * Envio de e-mails transacionais (Resend).
 * Sem `RESEND_API_KEY` no .env nada é enviado — o cadastro continua funcionando
 * normalmente, só não sai o e-mail de boas-vindas.
 */
const FROM = process.env.RESEND_FROM ?? "Barbearia Alerhand <onboarding@resend.dev>";

function client() {
  const apiKey = process.env.RESEND_API_KEY;
  return apiKey ? new Resend(apiKey) : null;
}

export function emailIsConfigured() {
  return Boolean(process.env.RESEND_API_KEY);
}

async function sendEmail(options: { to: string; subject: string; html: string; text: string }) {
  const resend = client();
  if (!resend) return { sent: false, reason: "E-mail não configurado (RESEND_API_KEY)." };
  const { error } = await resend.emails.send({
    from: FROM,
    to: [options.to],
    subject: options.subject,
    html: options.html,
    text: options.text,
  });
  if (error) return { sent: false, reason: error.message };
  return { sent: true, reason: null };
}

/** Boas-vindas para quem acabou de ser cadastrado na equipe. */
export async function sendWelcomeEmail(input: {
  to: string;
  name: string;
  role: "owner" | "barber";
}) {
  const settings = await getSettings();
  const shopName = settings.shopName || "Barbearia Alerhand";
  const siteUrl = process.env.WEBSITE_URL ?? "";
  const loginUrl = siteUrl ? `${siteUrl.replace(/\/$/, "")}/login` : "/login";
  const papel = input.role === "owner" ? "proprietário" : "barbeiro";
  const firstName = input.name.split(" ")[0] ?? input.name;

  const safe = {
    shop: escapeHtml(shopName),
    first: escapeHtml(firstName),
    to: escapeHtml(input.to),
    login: escapeHtml(loginUrl),
  };

  const text = [
    `Bem-vindo à ${shopName}, ${firstName}!`,
    "",
    `Seu acesso como ${papel} já está liberado.`,
    `Endereço: ${loginUrl}`,
    `E-mail: ${input.to}`,
    "",
    "A senha foi definida pelo proprietário da barbearia — peça a ele pessoalmente.",
    "Por segurança, a senha nunca é enviada por e-mail.",
  ].join("\n");

  const html = `
  <div style="margin:0;padding:32px 16px;background:#0d0c0b;font-family:'Helvetica Neue',Arial,sans-serif">
    <div style="max-width:520px;margin:0 auto;background:#141210;border:1px solid #2a2724;border-radius:14px;overflow:hidden">
      <div style="padding:28px 32px;border-bottom:1px solid #2a2724">
        <p style="margin:0;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#8d857c">${safe.shop}</p>
        <h1 style="margin:8px 0 0;font-size:26px;line-height:1.2;color:#f4efe9">Bem-vindo, ${safe.first}!</h1>
      </div>
      <div style="padding:28px 32px;color:#c9c1b8;font-size:15px;line-height:1.6">
        <p style="margin:0 0 18px">
          Você foi cadastrado como <strong style="color:#E3B23C">${papel}</strong> da ${safe.shop}.
          Seu e-mail de acesso está abaixo. A senha foi definida pelo proprietário — peça a ele.
        </p>
        <table style="width:100%;border-collapse:collapse;background:#1b1815;border:1px solid #2a2724;border-radius:10px">
          <tr>
            <td style="padding:12px 16px;color:#8d857c;font-size:12px;text-transform:uppercase;letter-spacing:.14em">E-mail</td>
            <td style="padding:12px 16px;color:#f4efe9;text-align:right">${safe.to}</td>
          </tr>
        </table>
        <p style="margin:22px 0 0">
          <a href="${safe.login}" style="display:inline-block;background:#E3B23C;color:#100d06;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:8px">Entrar no painel</a>
        </p>
        <p style="margin:22px 0 0;font-size:13px;color:#8d857c">
          Se não reconhece este convite, é só ignorar este e-mail.
        </p>
      </div>
    </div>
  </div>`;

  return sendEmail({
    to: input.to,
    subject: `Bem-vindo à ${shopName}, ${firstName}!`,
    html,
    text,
  });
}
