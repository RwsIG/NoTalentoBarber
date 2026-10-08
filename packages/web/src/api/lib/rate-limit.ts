/**
 * Limite de tentativas (janela deslizante simples).
 * - `hit`/`blocked`/`clear`: compartilhados entre servidores pelo Firestore quando ele
 *   está configurado (obrigatório na Netlify); em memória num servidor Bun único.
 * - `hitLocal`: sempre em memória, por instância. Usado nos freios por minuto que
 *   rodam em quase toda requisição, para não gastar a cota diária do Firestore.
 */
import { sharedClear, sharedControlsEnabled, sharedWindow } from "./shared-controls";

const buckets = new Map<string, number[]>();
/** Bloqueios já confirmados pelo Firestore: evita reler a cota enquanto valem. */
const blockedUntil = new Map<string, number>();

/** Teto de chaves guardadas: impede que um atacante encha a memória inventando chaves. */
const MAX_BUCKETS = 50_000;

function trim(key: string, list: number[]) {
  if (!buckets.has(key) && buckets.size >= MAX_BUCKETS) {
    // descarta a chave mais antiga (Map mantém a ordem de inserção)
    const oldest = buckets.keys().next().value;
    if (oldest !== undefined) buckets.delete(oldest);
  }
  buckets.set(key, list);
}

function cachedBlock(key: string): boolean {
  const until = blockedUntil.get(key);
  if (until === undefined) return false;
  if (until > Date.now()) return true;
  blockedUntil.delete(key);
  return false;
}

function rememberBlock(key: string, until: number | undefined) {
  if (!until || until <= Date.now()) return;
  if (!blockedUntil.has(key) && blockedUntil.size >= MAX_BUCKETS) {
    const oldest = blockedUntil.keys().next().value;
    if (oldest !== undefined) blockedUntil.delete(oldest);
  }
  blockedUntil.set(key, until);
}

async function sharedHit(key: string, max: number, windowMs: number, mode: "hit" | "check") {
  key = key.slice(0, 200);
  if (cachedBlock(key)) return false;
  const result = await sharedWindow(key, max, windowMs, mode);
  if (!result.allowed) rememberBlock(key, result.retryAt);
  return result.allowed;
}

/** Registra uma tentativa e diz se ainda está dentro do limite. */
export async function hit(key: string, max: number, windowMs: number): Promise<boolean> {
  if (sharedControlsEnabled()) return sharedHit(key, max, windowMs, "hit");
  return hitLocal(key, max, windowMs);
}

/** Igual a `hit`, mas sempre na memória desta instância (sem custo de banco). */
export function hitLocal(key: string, max: number, windowMs: number): boolean {
  key = key.slice(0, 200);
  const now = Date.now();
  const list = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    trim(key, list);
    return false;
  }
  list.push(now);
  trim(key, list);
  return true;
}

/** Já estourou o limite? (sem contar nova tentativa) */
export async function blocked(key: string, max: number, windowMs: number): Promise<boolean> {
  if (sharedControlsEnabled()) return !(await sharedHit(key, max, windowMs, "check"));
  key = key.slice(0, 200);
  const now = Date.now();
  const list = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  trim(key, list);
  return list.length >= max;
}

export async function clear(key: string) {
  key = key.slice(0, 200);
  blockedUntil.delete(key);
  if (sharedControlsEnabled()) {
    await sharedClear(key);
    return;
  }
  buckets.delete(key);
}

/**
 * IP do visitante.
 * - `x-socket-ip` é gravado pelo nosso servidor com o IP real da conexão (qualquer
 *   valor que o visitante mande com esse nome é descartado antes).
 * - Atrás da Cloudflare, `cf-connecting-ip` é confiável. Com `TRUST_PROXY=none` só
 *   o IP da conexão é usado (use isso se o site NÃO estiver atrás de proxy).
 * - `x-forwarded-for`: vale a ÚLTIMA entrada (a que o proxy mais próximo acrescentou);
 *   a primeira é escrita pelo próprio visitante e pode ser falsificada.
 */
export function clientIp(headers: Headers): string {
  const socket = headers.get("x-socket-ip") || "";
  if (process.env.TRUST_PROXY === "none") return socket || "desconhecido";
  const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return (
    headers.get("cf-connecting-ip") ||
    headers.get("x-real-ip") ||
    forwarded ||
    socket ||
    "desconhecido"
  );
}

// limpeza periódica
setInterval(() => {
  const now = Date.now();
  for (const [key, list] of buckets) {
    if (list.every((t) => now - t > 60 * 60 * 1000)) buckets.delete(key);
  }
  for (const [key, until] of blockedUntil) if (until <= now) blockedUntil.delete(key);
}, 10 * 60 * 1000).unref?.();
