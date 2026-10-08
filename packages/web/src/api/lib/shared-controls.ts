import { createHash, createPrivateKey, randomUUID, sign, type KeyObject } from "node:crypto";
import { ORPCError } from "@orpc/server";

/**
 * Controles compartilhados (travas de agendamento e limites de tentativas) no
 * Cloud Firestore, via API REST oficial. Turso, Better Auth e as fotos continuam
 * onde estão: aqui ficam só pequenos documentos temporários de coordenação.
 *
 * Os endereços do Google são fixos de propósito: não existe variável que aponte o
 * servidor de produção para um emulador ou outro host.
 */
const FIRESTORE_API = "https://firestore.googleapis.com/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/datastore";
const REQUEST_TIMEOUT_MS = 5000;
/** Maior que o tempo máximo de uma Function síncrona da Netlify (60 s). */
export const LOCK_LEASE_MS = 120_000;
const LOCK_ATTEMPTS = 5;
const WINDOW_ATTEMPTS = 6;

type Settings = { projectId: string; databaseId: string; collection: string; clientEmail: string; key: KeyObject };
let cachedSettings: { signature: string; settings: Settings } | undefined;
let cachedToken: { value: string; expiresAt: number } | undefined;
let pendingToken: Promise<string> | undefined;

function unavailable() {
  return new ORPCError("SERVICE_UNAVAILABLE", {
    message: "Serviço temporariamente indisponível. Tente novamente em instantes.",
  });
}

function required() {
  return process.env.SHARED_CONTROLS_REQUIRED === "true" || process.env.NETLIFY === "true";
}

/** Firestore configurado? Na Netlify (ou com SHARED_CONTROLS_REQUIRED=true) é obrigatório. */
export function sharedControlsEnabled(): boolean {
  const enabled = Boolean(
    process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY,
  );
  if (!enabled && required()) throw unavailable();
  return enabled;
}

function settings(): Settings {
  const projectId = process.env.FIREBASE_PROJECT_ID ?? "";
  const databaseId = process.env.FIREBASE_DATABASE_ID || "(default)";
  const collection = process.env.FIRESTORE_CONTROLS_COLLECTION ?? "";
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL ?? "";
  const rawKey = process.env.FIREBASE_PRIVATE_KEY ?? "";
  const signature = createHash("sha256")
    .update([projectId, databaseId, collection, clientEmail, rawKey].join("\0"))
    .digest("hex");
  if (cachedSettings?.signature === signature) return cachedSettings.settings;
  if (
    !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(projectId) ||
    !(databaseId === "(default)" || /^[a-z][a-z0-9-]{2,61}[a-z0-9]$/.test(databaseId)) ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(collection) ||
    !/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(clientEmail)
  ) {
    throw unavailable();
  }
  let key: KeyObject;
  try {
    // Aceita a chave colada com quebras reais ou com "\n" literais (como vem no JSON).
    const pem = rawKey.trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
    key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== "rsa") throw new Error("unsupported");
  } catch {
    throw unavailable();
  }
  const value = { projectId, databaseId, collection, clientEmail, key };
  cachedSettings = { signature, settings: value };
  cachedToken = undefined;
  pendingToken = undefined;
  return value;
}

const base64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

async function fetchToken(config: Settings): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: config.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 }));
  const assertion = `${header}.${claims}.${base64url(sign("RSA-SHA256", Buffer.from(`${header}.${claims}`), config.key))}`;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw unavailable();
  const body = await response.json() as { access_token?: unknown; expires_in?: unknown };
  if (typeof body.access_token !== "string" || !body.access_token) throw unavailable();
  const lifetime = Math.min(Math.max(Number(body.expires_in) || 0, 120), 3600);
  cachedToken = { value: body.access_token, expiresAt: Date.now() + (lifetime - 60) * 1000 };
  return body.access_token;
}

async function accessToken(config: Settings): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  pendingToken ??= fetchToken(config).finally(() => {
    pendingToken = undefined;
  });
  return pendingToken;
}

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
};
type FirestoreDocument = { name: string; fields?: Record<string, FirestoreValue>; updateTime: string };
type Outcome<T> = { kind: "ok"; body: T } | { kind: "missing" } | { kind: "conflict" };

/** Toda falha vira a mesma mensagem genérica: nunca expõe URL, projeto ou credencial. */
async function firestore<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Outcome<T>> {
  try {
    const config = settings();
    const token = await accessToken(config);
    const response = await fetch(`${FIRESTORE_API}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return { kind: "ok", body: await response.json() as T };
    const error = await response.json().catch(() => ({})) as { error?: { status?: string } };
    const status = error.error?.status;
    if (response.status === 401) cachedToken = undefined;
    if (response.status === 404 && status === "NOT_FOUND") return { kind: "missing" };
    // Pré-condição falhou: outro servidor gravou o mesmo documento ao mesmo tempo.
    if (["FAILED_PRECONDITION", "ALREADY_EXISTS", "ABORTED"].includes(status ?? "") && [400, 409].includes(response.status)) {
      return { kind: "conflict" };
    }
    throw unavailable();
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    throw unavailable();
  }
}

function databasePath(config: Settings) {
  return `projects/${config.projectId}/databases/${config.databaseId}/documents`;
}

/** Nome do documento: tipo + SHA-256. Nunca guarda e-mail, telefone ou IP em texto. */
export function controlDocument(kind: "rate" | "lock", value: string): string {
  const config = settings();
  const id = `${kind}_${createHash("sha256").update(value).digest("hex")}`;
  return `${databasePath(config)}/${config.collection}/${id}`;
}

async function readDocument(name: string) {
  const result = await firestore<FirestoreDocument>("GET", name);
  if (result.kind === "ok") return result.body;
  if (result.kind === "missing") return null;
  throw unavailable();
}

type Write =
  | { update: { name: string; fields: Record<string, FirestoreValue> }; currentDocument: { exists: false } | { updateTime: string } }
  | { delete: string; currentDocument?: { updateTime: string } };

/** Uma escrita atômica condicionada: grava só se o documento não mudou desde a leitura. */
async function commit(write: Write | Write[]): Promise<string | null> {
  const result = await firestore<{ writeResults?: { updateTime?: string }[]; commitTime?: string }>(
    "POST", `${databasePath(settings())}:commit`, { writes: Array.isArray(write) ? write : [write] },
  );
  if (result.kind === "conflict") return null;
  if (result.kind !== "ok") throw unavailable();
  const time = result.body.writeResults?.[0]?.updateTime ?? result.body.commitTime;
  if (!time) throw unavailable();
  return time;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const jitter = (attempt: number) => pause(40 * (attempt + 1) + Math.floor(Math.random() * 120));
const timestamp = (ms: number) => new Date(ms).toISOString();

export type WindowResult = { allowed: boolean; retryAt?: number };

/**
 * Janela deslizante: o documento guarda no máximo `max` horários (ms).
 * "hit" registra uma tentativa; "check" só consulta. Escrita com pré-condição de
 * `updateTime`, então dois servidores nunca contam a mesma vaga duas vezes.
 */
export async function sharedWindow(key: string, max: number, windowMs: number, mode: "hit" | "check"): Promise<WindowResult> {
  const name = controlDocument("rate", key.slice(0, 200));
  for (let attempt = 0; attempt < WINDOW_ATTEMPTS; attempt++) {
    const now = Date.now();
    const current = await readDocument(name);
    const hits = (current?.fields?.hits?.arrayValue?.values ?? [])
      .map((value) => Number(value.integerValue))
      .filter((value) => Number.isFinite(value) && value > now - windowMs)
      .sort((a, b) => a - b);
    if (hits.length >= max) return { allowed: false, retryAt: hits[hits.length - max]! + windowMs };
    if (mode === "check") return { allowed: true };
    const next = [...hits, now].slice(-max);
    const written = await commit({
      update: {
        name,
        fields: {
          hits: { arrayValue: { values: next.map((value) => ({ integerValue: String(value) })) } },
          // Campo pronto para uma política TTL opcional; a validade nunca depende dela.
          expireAt: { timestampValue: timestamp(now + windowMs) },
        },
      },
      currentDocument: current ? { updateTime: current.updateTime } : { exists: false },
    });
    if (written) return { allowed: true };
    await jitter(attempt);
  }
  // Disputa intensa demais: falha fechada em vez de liberar sem contar.
  throw unavailable();
}

export async function sharedClear(key: string) {
  const result = await commit({ delete: controlDocument("rate", key.slice(0, 200)) });
  if (!result) throw unavailable();
}

/**
 * Trava com dono: cria o documento só se ele não existir. Uma trava vencida (servidor
 * que caiu) é retomada com pré-condição de `updateTime`. A liberação apaga apenas a
 * versão gravada por este pedido, então um servidor atrasado não solta a trava alheia.
 */
export async function sharedLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const name = controlDocument("lock", key);
  const owner = randomUUID();
  let version: string | null = null;
  for (let attempt = 0; attempt < LOCK_ATTEMPTS && !version; attempt++) {
    const now = Date.now();
    const fields = {
      owner: { stringValue: owner },
      expireAt: { timestampValue: timestamp(now + LOCK_LEASE_MS) },
    };
    version = await commit({ update: { name, fields }, currentDocument: { exists: false } });
    if (version) break;
    const current = await readDocument(name);
    if (!current) continue;
    const expiresAt = Date.parse(current.fields?.expireAt?.timestampValue ?? "");
    if (!Number.isFinite(expiresAt) || expiresAt <= now) {
      version = await commit({ update: { name, fields }, currentDocument: { updateTime: current.updateTime } });
      if (version) break;
    }
    // Espera curta e limitada; depois disso, falha fechada para o cliente tentar de novo.
    if (attempt < LOCK_ATTEMPTS - 1) await pause(80 + Math.floor(Math.random() * 170));
  }
  if (!version) throw unavailable();
  try {
    return await task();
  } finally {
    await commit({ delete: name, currentDocument: { updateTime: version } }).catch(() => undefined);
  }
}

/** Limpeza limitada de documentos vencidos (sem depender do TTL pago). */
export async function cleanupExpired(maxDeletes = 500): Promise<number> {
  const config = settings();
  let deleted = 0;
  while (deleted < maxDeletes) {
    const limit = Math.min(100, maxDeletes - deleted);
    const result = await firestore<{ document?: FirestoreDocument }[]>("POST", `${databasePath(config)}:runQuery`, {
      structuredQuery: {
        from: [{ collectionId: config.collection }],
        where: { fieldFilter: { field: { fieldPath: "expireAt" }, op: "LESS_THAN", value: { timestampValue: timestamp(Date.now()) } } },
        limit,
      },
    });
    if (result.kind !== "ok") throw unavailable();
    const documents = result.body.flatMap((row) => row.document ? [row.document] : []);
    if (!documents.length) break;
    // Pré-condição: se o documento foi renovado depois da consulta, fica intacto.
    const deletes = documents.map((document): Write => ({ delete: document.name, currentDocument: { updateTime: document.updateTime } }));
    if (await commit(deletes)) {
      deleted += deletes.length;
    } else {
      // Algum foi renovado no meio: apaga um a um (o lote é atômico).
      for (const write of deletes) if (await commit(write)) deleted++;
    }
    if (documents.length < limit) break;
  }
  return deleted;
}
