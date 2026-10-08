import { z } from "zod";
import { sharedControlsEnabled, sharedLock } from "./shared-controls";

export const IS_PROD = process.env.NODE_ENV === "production";

/** Origens autorizadas a chamar a API com login (site + apps). */
function configuredOrigins(): string[] {
  const list = [process.env.WEBSITE_URL, ...(process.env.ALLOWED_ORIGINS ?? "").split(",")];
  const origins: string[] = [];
  for (const item of list) {
    const value = item?.trim();
    if (!value) continue;
    try {
      origins.push(new URL(value).origin);
    } catch {
      /* valor inválido: ignora */
    }
  }
  return origins;
}

/**
 * A origem pode falar com a API?
 * - mesma origem do próprio site (Host == host da Origin) — funciona em qualquer domínio;
 * - WEBSITE_URL / ALLOWED_ORIGINS;
 * - localhost só fora de produção.
 */
export function isAllowedOrigin(origin: string | null | undefined, host?: string | null): boolean {
  if (!origin) return true; // sem Origin = não é navegador de outro site (app, curl, mesma origem em GET)
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  if (host && parsed.host === host) return true;
  if (configuredOrigins().includes(parsed.origin)) return true;
  if (!IS_PROD && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")) return true;
  return false;
}

/** Fila simples: executa uma tarefa por vez por chave (evita corrida em agendamentos/setup). */
const tails = new Map<string, Promise<unknown>>();
export async function withLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  if (sharedControlsEnabled()) return sharedLock(key, task);
  const previous = tails.get(key) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  tails.set(key, run);
  try {
    return await run;
  } finally {
    if (tails.get(key) === run) tails.delete(key);
  }
}

/**
 * Caminho de imagem aceito nos cadastros: só arquivos nossos (/api/media/... ou /images/...).
 * Bloqueia `javascript:`, `data:` e links externos de rastreamento.
 */
export const imagePathSchema = z
  .string()
  .max(300)
  .regex(
    /^\/(api\/media\/(equipe|logo|site)\/[\w.\-]+|images\/[\w.\-/]+)$/,
    "Imagem inválida. Envie a foto pelo painel.",
  );

/** Tipos de imagem aceitos (SVG fica de fora de propósito: pode carregar script). */
export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};
export const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

/** Nome de arquivo seguro para a chave do storage. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[^\w.\-]+/g, "_").replace(/\.{2,}/g, ".").slice(-80);
  return cleaned || "arquivo";
}

/** Gera 128 bits aleatórios em hexadecimal (chaves imprevisíveis). */
export function randomId(bytes = 12): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return [...data].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const passwordSchema = z
  .string()
  .min(8, "A senha precisa de no mínimo 8 caracteres")
  .max(128)
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
    message: "Use letras e pelo menos um número na senha.",
  });

/** Escapa texto para colocar dentro de HTML. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
