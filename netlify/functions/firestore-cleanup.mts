import type { Config } from "@netlify/functions";
import { cleanupExpired } from "../../packages/web/src/api/lib/shared-controls";

/**
 * Limpeza diária e limitada dos controles vencidos no Firestore.
 * Substitui o TTL do Firestore (que exige faturamento ativo). Documentos vencidos
 * já são ignorados pelo app; isto só evita que se acumulem.
 */
export default async function cleanup(): Promise<Response> {
  try {
    process.env.SHARED_CONTROLS_REQUIRED = "true";
    if (process.env.CONTEXT && process.env.CONTEXT !== "production") return new Response(null, { status: 204 });
    const deleted = await cleanupExpired(1000);
    return Response.json({ deleted });
  } catch {
    // Sem detalhes do provedor nos logs.
    return Response.json({ error: "cleanup unavailable" }, { status: 503 });
  }
}

export const config: Config = { schedule: "@daily" };
