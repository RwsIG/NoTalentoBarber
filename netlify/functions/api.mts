import type { Config, Context } from "@netlify/functions";
import { securityHeaders } from "../../packages/web/src/api/lib/headers";

let application: Promise<typeof import("../../packages/web/src/api").default> | undefined;

export default async function handler(request: Request, context: Context): Promise<Response> {
  try {
    // Enforce production protections even if NODE_ENV is missing in the Functions scope.
    process.env.NODE_ENV = "production";
    process.env.SHARED_CONTROLS_REQUIRED = "true";
    process.env.TRUST_PROXY = "none";
    for (const name of ["WEBSITE_URL", "BETTER_AUTH_SECRET", "DATABASE_URL", "DATABASE_AUTH_TOKEN", "S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY", "FIRESTORE_CONTROLS_COLLECTION"]) {
      if (!process.env[name]) throw new Error("Configuration missing");
    }
    if (!process.env.WEBSITE_URL!.startsWith("https://")) throw new Error("HTTPS required");
    // Production data must not be writable from unreviewed PR/deploy-preview code.
    if (process.env.CONTEXT && process.env.CONTEXT !== "production") {
      return new Response(JSON.stringify({ error: "API desativada neste preview. Use o site de produção." }), {
        status: 403, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    const url = new URL(request.url);
    if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    const declaredSize = Number(request.headers.get("content-length") ?? 0);
    if (declaredSize > 1024 * 1024) return new Response("Payload too large", { status: 413 });
    const headers = new Headers(request.headers);
    for (const name of ["x-socket-ip", "cf-connecting-ip", "x-real-ip", "x-forwarded-for", "x-auth-client-ip"]) headers.delete(name);
    headers.set("x-socket-ip", context.ip || "desconhecido");
    headers.set("host", url.host);
    const forwarded = new Request(request, { headers });
    application ??= import("../../packages/web/src/api").then((module) => module.default).catch((error) => {
      application = undefined;
      throw error;
    });
    const app = await application;
    const response = await app.fetch(forwarded);
    const outputHeaders = new Headers(response.headers);
    for (const [name, value] of Object.entries(securityHeaders())) if (!outputHeaders.has(name)) outputHeaders.set(name, value);
    // Headers preserve multiple Set-Cookie values on the web-standard Functions API.
    return new Response(response.body, { status: response.status, headers: outputHeaders });
  } catch {
    // Never log provider errors or configuration values.
    return new Response(JSON.stringify({ error: "Serviço temporariamente indisponível. Confira a configuração do servidor." }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": "5", ...securityHeaders() },
    });
  }
}

export const config: Config = { path: ["/api", "/api/*"], preferStatic: false };