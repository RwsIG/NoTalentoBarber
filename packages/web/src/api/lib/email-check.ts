/**
 * Validação de e-mail em camadas, do mais barato para o mais caro:
 *
 * 1. Formato (regex) — pega erro de digitação óbvio.
 * 2. Domínio descartável / temporário — bloqueia mailinator e afins.
 * 3. DNS (MX ou A) via DNS-over-HTTPS — o domínio realmente recebe e-mail?
 *    É o que reprova "akaza@akaza.com": akaza.com existe como site, mas não
 *    tem servidor de e-mail, então nenhum endereço @akaza.com pode existir.
 * 4. Caixa de entrada de verdade — só é possível com um serviço externo
 *    (ZeroBounce). Se `ZEROBOUNCE_API_KEY` estiver no .env, a checagem é feita;
 *    sem a chave o cadastro segue com as três primeiras camadas.
 */

/**
 * E-mail de verdade: nome@dominio.tld, sem espaços, sem pontos seguidos,
 * com TLD de pelo menos 2 letras.
 */
export const EMAIL_RE = /^[\w.+-]+@[a-zA-Z\d-]+(\.[a-zA-Z\d-]+)*\.[a-zA-Z]{2,}$/;

/** Domínios de e-mail temporário — não servem para acessar o painel. */
const DISPOSABLE = new Set([
  "mailinator.com",
  "yopmail.com",
  "tempmail.com",
  "temp-mail.org",
  "guerrillamail.com",
  "10minutemail.com",
  "throwawaymail.com",
  "sharklasers.com",
  "trashmail.com",
  "getnada.com",
  "maildrop.cc",
  "dispostable.com",
  "fakeinbox.com",
  "mytemp.email",
  "emailtemporario.com.br",
]);

export type EmailCheck = { ok: true; email: string } | { ok: false; reason: string };

const dnsCache = new Map<string, { acceptsMail: boolean; at: number }>();
const DNS_TTL_MS = 60 * 60 * 1000;

/** Consulta DNS-over-HTTPS (Google) e diz se o domínio tem registro do tipo pedido. */
async function hasRecord(domain: string, type: "MX" | "A"): Promise<boolean> {
  const response = await fetch(
    `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`,
    { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(6000) },
  );
  if (!response.ok) throw new Error("DNS indisponível");
  const data = (await response.json()) as { Status?: number; Answer?: Array<{ type: number }> };
  if (data.Status !== 0) return false;
  const wanted = type === "MX" ? 15 : 1;
  return (data.Answer ?? []).some((answer) => answer.type === wanted);
}

/**
 * O domínio tem servidor de e-mail (registro MX)?
 * Sem MX nenhum endereço daquele domínio consegue receber mensagem — é o caso
 * de "akaza.com", que tem site mas não tem e-mail.
 */
async function domainAcceptsMail(domain: string): Promise<boolean> {
  const cached = dnsCache.get(domain);
  if (cached && Date.now() - cached.at < DNS_TTL_MS) return cached.acceptsMail;

  const acceptsMail = await hasRecord(domain, "MX");
  dnsCache.set(domain, { acceptsMail, at: Date.now() });
  return acceptsMail;
}

/**
 * Consulta o ZeroBounce, que fala com o servidor do provedor (Gmail, Outlook...)
 * e responde se a caixa existe mesmo. Só roda quando há chave configurada.
 */
async function verifyMailbox(email: string): Promise<EmailCheck | null> {
  const apiKey = process.env.ZEROBOUNCE_API_KEY;
  if (!apiKey) return null;
  try {
    const response = await fetch(
      `https://api.zerobounce.net/v2/validate?api_key=${apiKey}&email=${encodeURIComponent(email)}`,
      { signal: AbortSignal.timeout(9000) },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { status?: string; sub_status?: string };
    switch (data.status) {
      case "invalid":
        return { ok: false, reason: "Esse e-mail não existe. Confira o endereço." };
      case "spamtrap":
      case "abuse":
        return { ok: false, reason: "Esse e-mail está bloqueado para cadastro." };
      case "do_not_mail":
        return { ok: false, reason: "Esse e-mail não aceita mensagens. Use outro." };
      default:
        // valid, catch-all e unknown passam
        return { ok: true, email };
    }
  } catch {
    // fora do ar: não trava o cadastro
    return null;
  }
}

/** Roda todas as camadas e devolve o e-mail normalizado ou o motivo da recusa. */
export async function checkEmail(raw: string): Promise<EmailCheck> {
  const email = raw.trim().toLowerCase();

  if (!EMAIL_RE.test(email) || email.includes("..")) {
    return { ok: false, reason: "E-mail inválido. Use o formato nome@dominio.com" };
  }

  const domain = email.split("@")[1] ?? "";
  if (DISPOSABLE.has(domain)) {
    return { ok: false, reason: "E-mail temporário não é aceito. Use um e-mail pessoal." };
  }

  try {
    if (!(await domainAcceptsMail(domain))) {
      return {
        ok: false,
        reason: `Esse e-mail não é válido: o domínio "${domain}" não recebe e-mails.`,
      };
    }
  } catch {
    // DNS fora do ar: segue com as outras camadas em vez de travar o cadastro
  }

  return (await verifyMailbox(email)) ?? { ok: true, email };
}
