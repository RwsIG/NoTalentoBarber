import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { db } from "./lib/db";
import { IS_PROD, isAllowedOrigin } from "./lib/security";

const secret = process.env.BETTER_AUTH_SECRET;
if (IS_PROD && (!secret || secret.length < 32)) {
  throw new Error("BETTER_AUTH_SECRET ausente ou curto demais (mínimo 32 caracteres).");
}

export const auth = betterAuth({
  basePath: "/api/auth",
  baseURL: process.env.WEBSITE_URL,
  database: drizzleAdapter(db, { provider: "sqlite" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
  },
  secret,
  // Só o próprio site (e as origens listadas em ALLOWED_ORIGINS) podem fazer
  // requisições com login. Antes qualquer Origin era aceito, o que desligava a
  // proteção contra CSRF do Better Auth.
  trustedOrigins: (request) => {
    const origin = request?.headers.get("origin");
    const host = request?.headers.get("host");
    const list = [process.env.WEBSITE_URL, ...(process.env.ALLOWED_ORIGINS ?? "").split(",")]
      .map((value) => { try { return new URL(value?.trim() ?? "").origin; } catch { return ""; } })
      .filter((value): value is string => Boolean(value));
    if (origin && isAllowedOrigin(origin, host)) list.push(origin);
    return list;
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 dias
    updateAge: 60 * 60 * 24, // renova a cada 1 dia de uso
    cookieCache: { enabled: false }, // permissão alterada vale na hora
  },
  advanced: {
    // Este cabeçalho é substituído pela camada da API antes de chamar o handler.
    ipAddress: { ipAddressHeaders: ["x-auth-client-ip"] },
    useSecureCookies: (process.env.WEBSITE_URL ?? "").startsWith("https://"),
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: (process.env.WEBSITE_URL ?? "").startsWith("https://") },
  },
  // Camada extra do próprio Better Auth (além do limite do login em index.ts).
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 900, max: 10 },
      "/change-password": { window: 900, max: 5 },
    },
  },
  plugins: [bearer()],
});
