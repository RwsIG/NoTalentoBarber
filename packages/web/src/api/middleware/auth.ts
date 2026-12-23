import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { base } from "../__core/app";
import { auth } from "../auth";
import { db } from "../lib/db";
import * as schema from "../database/schema";
import { isManager } from "../lib/roles";

/** Auth opcional — `context.user` é o usuário da sessão ou null. */
export const withUser = base.use(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers });
  return next({ context: { user: session?.user ?? null } });
});

/** Só funcionários cadastrados (dono ou barbeiro) passam. */
export const staffOnly = base.use(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers });
  if (!session) throw new ORPCError("UNAUTHORIZED", { message: "Faça login para continuar." });
  const [member] = await db
    .select()
    .from(schema.staff)
    .where(eq(schema.staff.userId, session.user.id));
  if (!member || !member.active) {
    throw new ORPCError("FORBIDDEN", { message: "Sua conta não tem acesso ao painel." });
  }
  return next({ context: { user: session.user, staff: member, sessionId: session.session.id } });
});

/** Só o dono da barbearia. */
export const ownerOnly = staffOnly.use(async ({ context, next }) => {
  if (!isManager(context.staff.role)) {
    throw new ORPCError("FORBIDDEN", { message: "Apenas o dono pode fazer isso." });
  }
  return next({ context });
});
