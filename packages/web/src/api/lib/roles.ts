import { ne } from "drizzle-orm";
import * as schema from "../database/schema";

/**
 * Papéis do painel:
 * - owner: proprietário da barbearia;
 * - barber: barbeiro;
 * - admin: conta técnica oculta. Tem os mesmos poderes do proprietário, mas não
 *   aparece em lugar nenhum (site, agendamento, agenda, equipe, financeiro, clientes)
 *   e nunca recebe agendamentos.
 */
export type StaffRole = "owner" | "barber" | "admin";

/** Pode tudo o que o proprietário pode. */
export function isManager(role: string | null | undefined) {
  return role === "owner" || role === "admin";
}

/** Conta oculta: fica fora de listas, agendas e relatórios. */
export function isHiddenRole(role: string | null | undefined) {
  return role === "admin";
}

/** Filtro SQL: só quem pode aparecer / atender (exclui a conta oculta). */
export const visibleStaff = ne(schema.staff.role, "admin");
