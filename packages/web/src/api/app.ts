import { GetObjectCommand } from "@aws-sdk/client-s3";
import { ORPCError, type RouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { securityHeaders } from "./lib/headers";
import type { createApp } from "./__core/app";
import { auth } from "./auth";
import * as schema from "./database/schema";
import { db } from "./lib/db";
import { blocked, clear, clientIp, hit, hitLocal } from "./lib/rate-limit";
import { S3_BUCKET, s3 } from "./lib/s3";
import { isAllowedOrigin, withLock } from "./lib/security";
import { appointments } from "./routes/appointments";
import { clients } from "./routes/clients";
import { finance } from "./routes/finance";
import { gallery } from "./routes/gallery";
import { ping } from "./routes/ping";
import { services } from "./routes/services";
import { shop } from "./routes/shop";
import { staff } from "./routes/staff";
import { uploads } from "./routes/uploads";

export const router = {
  ping,
  shop,
  services,
  staff,
  appointments,
  clients,
  finance,
  gallery,
  uploads,
};

export type AppRouter = typeof router;
/** Typed client for the router — used by the web and mobile api clients. */
export type AppRouterClient = RouterClient<AppRouter>;

/** Tentativas de senha erradas: por e-mail e por aparelho (IP), em 15 minutos. */
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_PER_EMAIL = 5;
const LOGIN_MAX_PER_IP = 15;

/** Limite geral por aparelho: 300 chamadas por minuto (trava robôs e inundação). */
const GLOBAL_MAX_PER_MINUTE = 300;

const INVALID_LOGIN = { message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" };

async function authRequest(request: Request): Promise<Request> {
  const headers = new Headers(request.headers);
  headers.set("x-auth-client-ip", clientIp(request.headers));
  return new Request(request.url, {
    method: request.method,
    headers,
    body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.clone().arrayBuffer(),
  });
}

/**
 * O e-mail digitado tem de ser idêntico ao cadastrado, letra por letra
 * (maiúsculas contam). O Better Auth sozinho ignora maiúsculas, então a
 * comparação exata é feita aqui antes de repassar o login.
 */
async function emailMatchesExactly(typed: string): Promise<boolean> {
  const [row] = await db
    .select({ email: schema.user.email, label: schema.staff.emailLabel })
    .from(schema.user)
    .leftJoin(schema.staff, eq(schema.staff.userId, schema.user.id))
    .where(eq(schema.user.email, typed.toLowerCase()));
  if (!row) return true; // e-mail inexistente: deixa o Better Auth responder o erro padrão
  const saved = row.label?.trim() || row.email;
  return typed === saved;
}

/**
 * Guarda do login. Usa `use` com regex (e não só a rota exata) para que variações
 * como "/sign-in/email/" não contornem o limite de tentativas.
 */
export function createSecureApp(compose: typeof createApp) {
const inner = compose(router);
inner.use("/api/auth/*", async (c, next) => {
  const isSignIn = c.req.method === "POST" && /\/sign-in\/email\/*$/i.test(c.req.path);
  if (!isSignIn) return next();

  const ip = clientIp(c.req.raw.headers);
  let typed = "";
  try {
    const body = (await c.req.raw.clone().json()) as { email?: unknown };
    typed = typeof body.email === "string" ? body.email.trim() : "";
    if (typed.length > 160) return c.json(INVALID_LOGIN, 400);
  } catch {
    return c.json(INVALID_LOGIN, 400);
  }
  const emailKey = `login:email:${typed.toLowerCase()}`;
  const ipKey = `login:ip:${ip}`;

  // Serializa a checagem e a contagem, inclusive em ataques paralelos.
  return withLock(ipKey, () => withLock(emailKey, async () => {
  if (
    await blocked(emailKey, LOGIN_MAX_PER_EMAIL, LOGIN_WINDOW_MS) ||
    await blocked(ipKey, LOGIN_MAX_PER_IP, LOGIN_WINDOW_MS)
  ) {
    return c.json(
      {
        message: "Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.",
        code: "TOO_MANY_ATTEMPTS",
      },
      429,
    );
  }

  const fail = async () => {
    await hit(emailKey, LOGIN_MAX_PER_EMAIL, LOGIN_WINDOW_MS);
    await hit(ipKey, LOGIN_MAX_PER_IP, LOGIN_WINDOW_MS);
  };

  if (!(await emailMatchesExactly(typed))) {
    await fail();
    return c.json(INVALID_LOGIN, 401);
  }

  const response = await auth.handler(await authRequest(c.req.raw));
  if (response.ok) await clear(emailKey);
  else await fail();
  return response;
  }));
});

// Contas só são criadas pelo dono no painel — o cadastro público do Better Auth fica fechado.
inner.all("/api/auth/sign-up/*", (c) =>
  c.json({ message: "Cadastro desativado.", code: "SIGN_UP_DISABLED" }, 403),
);

// Rotas do Better Auth que o site não usa e que ampliam a superfície de ataque.
const UNUSED_AUTH = /\/(change-email|delete-user|update-user|link-social|unlink-account|list-accounts|reset-password|forget-password|request-password-reset|verify-email|send-verification-email)(\/|$)/i;
inner.use("/api/auth/*", async (c, next) => {
  if (UNUSED_AUTH.test(c.req.path)) {
    return c.json({ message: "Indisponível.", code: "DISABLED" }, 404);
  }
  return next();
});

inner.on(["GET", "POST"], "/api/auth/*", async (c) => auth.handler(await authRequest(c.req.raw)));

/** Só estas pastas são públicas. A galeria (galeria/) e qualquer outra chave ficam privadas. */
const PUBLIC_MEDIA = /^(equipe|logo|site)\/[\w.\-]+$/;
const MEDIA_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
};
const MAX_MEDIA_BYTES = 12 * 1024 * 1024;

/** Serve as imagens públicas (logo e fotos da equipe) direto do storage. */
inner.get("/api/media/*", async (c) => {
  let key = "";
  try {
    key = decodeURIComponent(c.req.path.replace("/api/media/", ""));
  } catch {
    return c.json({ error: "Arquivo inválido" }, 400);
  }
  if (!PUBLIC_MEDIA.test(key) || key.includes("..")) {
    return c.json({ error: "Arquivo inválido" }, 400);
  }
  // O tipo vem da extensão (nunca do que foi gravado): SVG/HTML nunca são servidos.
  const type = MEDIA_TYPES[key.split(".").pop()?.toLowerCase() ?? ""];
  if (!type) return c.json({ error: "Arquivo inválido" }, 400);
  try {
    const object = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }));
    if (!object.Body || (object.ContentLength ?? 0) > MAX_MEDIA_BYTES) {
      return c.json({ error: "Arquivo não encontrado" }, 404);
    }
    const bytes = await object.Body.transformToByteArray();
    return c.body(bytes as unknown as ArrayBuffer, 200, {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-site",
      // as chaves têm sufixo aleatório único, então o arquivo nunca muda de conteúdo
      "Cache-Control": "public, max-age=31536000, immutable",
    });
  } catch {
    return c.json({ error: "Arquivo não encontrado" }, 404);
  }
});

/**
 * Camada externa: protege TUDO que passa pela API.
 *  1. limite geral por aparelho;
 *  2. CORS fechado — o `createApp` do template reflete qualquer Origin com credenciais
 *     (qualquer site conseguiria ler dados do painel com o login da vítima). Aqui a
 *     pré-checagem recusa origens estranhas e os cabeçalhos CORS são removidos delas;
 *  3. bloqueio de CSRF: requisição que muda dados vinda de outra origem é recusada;
 *  4. cabeçalhos de segurança e `no-store` nas respostas da API.
 */
const app = new Hono();
app.onError((error, c) => {
  // Shared-control outages are unavailable, never a provider-detail leak or open bypass.
  const status = error instanceof ORPCError && error.code === "SERVICE_UNAVAILABLE" ? 503 : 500;
  for (const [name, value] of Object.entries(securityHeaders())) c.header(name, value);
  c.header("Cache-Control", "no-store");
  return c.json({ error: "Serviço temporariamente indisponível. Tente novamente em instantes." }, status);
});

app.use("*", async (c, next) => {
  for (const [name, value] of Object.entries(securityHeaders())) c.header(name, value);
  c.header("Cache-Control", "no-store");
  c.header("Vary", "Origin");
  if (c.req.path.startsWith("/api/auth/") && /%|\/\/|\\/.test(new URL(c.req.url).pathname)) {
    return c.json({ error: "Caminho inválido." }, 400);
  }
  const origin = c.req.header("origin");
  const host = c.req.header("host");
  const allowed = isAllowedOrigin(origin, host);
  const method = c.req.method;
  // Navegadores enviam Fetch Metadata mesmo quando omitem Origin.
  if (!origin && !["GET", "HEAD", "OPTIONS"].includes(method) &&
      c.req.header("sec-fetch-site") === "cross-site") {
    return c.json({ error: "Origem não autorizada." }, 403);
  }

  if (!hitLocal(`global:${clientIp(c.req.raw.headers)}`, GLOBAL_MAX_PER_MINUTE, 60_000)) {
    return c.json({ error: "Muitas requisições. Aguarde um instante." }, 429, {
      "Retry-After": "60",
    });
  }

  if (!allowed && (method === "OPTIONS" || !["GET", "HEAD"].includes(method))) {
    return c.json({ error: "Origem não autorizada." }, 403);
  }

  await next();

  if (!allowed) {
    for (const name of [...c.res.headers.keys()]) {
      if (name.toLowerCase().startsWith("access-control-")) c.res.headers.delete(name);
    }
  }
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("Referrer-Policy", "no-referrer");
  c.res.headers.set("Vary", "Origin");
  if (!c.req.path.startsWith("/api/media/")) {
    c.res.headers.set("Cache-Control", "no-store");
  }
});

app.use("*", bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: "Requisição muito grande." }, 413) }));
app.route("/", inner);

return app;
}
