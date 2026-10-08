import path from "node:path";
import app from "./api";
import { securityHeaders } from "./api/lib/headers";

/**
 * Servidor de produção endurecido.
 *
 * Substitui o __server.ts do template (que continua intacto) com:
 *  - cabeçalhos de segurança em TODAS as respostas (CSP, HSTS, anti-clickjacking...);
 *  - proteção real contra path traversal (o `.replaceAll("..", "")` antigo era
 *    contornável com "....//" e deixava servir arquivos fora de dist/);
 *  - sem listar/servir arquivos ocultos, e sem cair no index.html para arquivos inexistentes;
 *  - limite de tamanho do corpo das requisições;
 *  - IP real da conexão repassado para os limites de tentativa;
 *  - erros internos sem vazar detalhes.
 */
const port = Number(process.env.PORT ?? 3000);
const distDir = path.resolve(import.meta.dir, "../dist");
const indexPath = path.join(distDir, "index.html");

const SECURITY_HEADERS = securityHeaders();

function withSecurity(response: Response, extra: Record<string, string> = {}): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries({ ...SECURITY_HEADERS, ...extra })) {
    // a API define os próprios cabeçalhos mais específicos; não sobrescreve
    if (!headers.has(name)) headers.set(name, value);
  }
  headers.delete("X-Powered-By");
  headers.delete("Server");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function text(status: number, body: string, extra: Record<string, string> = {}) {
  return withSecurity(
    new Response(body, {
      status,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra },
    }),
  );
}

/** Resolve o caminho pedido dentro de dist/. Devolve null se tentar sair de lá. */
function resolveStatic(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\") || decoded.split("/").some((p) => p.startsWith("."))) return null;
  const target = path.resolve(distDir, `.${path.posix.normalize(`/${decoded}`)}`);
  if (target !== distDir && !target.startsWith(distDir + path.sep)) return null;
  // nada de arquivos ocultos (.env, .git, .DS_Store...)
  const relative = path.relative(distDir, target);
  if (relative.split(path.sep).some((part) => part.startsWith("."))) return null;
  return target;
}

const server = Bun.serve({
  port,
  hostname: process.env.HOST ?? "0.0.0.0",
  // as imagens vão direto para o storage; a API só recebe JSON pequeno
  maxRequestBodySize: 1024 * 1024,
  idleTimeout: 30,
  async fetch(request, srv) {
    try {
      const url = new URL(request.url);

      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        // grava o IP real da conexão; qualquer x-socket-ip vindo do visitante é descartado
        const headers = new Headers(request.headers);
        headers.delete("x-socket-ip");
        const ip = srv.requestIP(request)?.address;
        if (ip) headers.set("x-socket-ip", ip);
        const forwarded = new Request(request, { headers });
        return withSecurity(await app.fetch(forwarded));
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        return text(405, "Método não permitido.", { Allow: "GET, HEAD" });
      }

      const filePath = resolveStatic(url.pathname);
      if (!filePath) return text(400, "Requisição inválida.");

      if (filePath !== distDir) {
        const file = Bun.file(filePath);
        if (await file.exists()) {
          const hashed = url.pathname.startsWith("/assets/");
          return withSecurity(new Response(request.method === "HEAD" ? null : file), {
            "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "public, max-age=3600",
          });
        }
        // arquivo com extensão que não existe: 404 de verdade (não devolve HTML no lugar de um .js)
        if (path.extname(url.pathname)) return text(404, "Não encontrado.");
      }

      const index = Bun.file(indexPath);
      if (await index.exists()) {
        return withSecurity(new Response(request.method === "HEAD" ? null : index), {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        });
      }
      return text(503, "Site em manutenção. Tente novamente em instantes.");
    } catch (error) {
      console.error("[server]", error);
      return text(500, "Erro interno.");
    }
  },
});

console.log(`Web server listening on http://localhost:${server.port}`);
