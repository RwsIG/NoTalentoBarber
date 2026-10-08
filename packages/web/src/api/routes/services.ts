import { ORPCError } from "@orpc/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { base } from "../__core/app";
import { db } from "../lib/db";
import * as schema from "../database/schema";
import { ownerOnly, staffOnly } from "../middleware/auth";

const serviceInput = z.object({
  name: z.string().min(1, "Informe o nome do serviço").max(80, "Nome muito longo (máx. 80 letras)."),
  description: z.string().max(300, "Descrição muito longa (máx. 300 letras).").default(""),
  priceCents: z.number().int().min(0).max(1_000_000),
  durationMin: z.number().int().min(5).max(480),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(-1000).max(1000).default(0),
});

/** Serviços e valores. Leitura pública, escrita só do dono. */
export const services = {
  /** Lista completa (inclui serviços desativados) — só para a equipe, no painel. */
  list: staffOnly.handler(() =>
    db
      .select()
      .from(schema.services)
      .orderBy(asc(schema.services.sortOrder), asc(schema.services.id)),
  ),

  active: base.handler(async () => {
    const rows = await db
      .select()
      .from(schema.services)
      .where(eq(schema.services.active, true))
      .orderBy(asc(schema.services.sortOrder), asc(schema.services.id));
    return rows;
  }),

  create: ownerOnly.input(serviceInput).handler(async ({ input }) => {
    const [created] = await db.insert(schema.services).values(input).returning();
    return created;
  }),

  update: ownerOnly
    .input(serviceInput.partial().extend({ id: z.number().int() }))
    .handler(async ({ input }) => {
      const { id, ...rest } = input;
      const [updated] = await db
        .update(schema.services)
        .set(rest)
        .where(eq(schema.services.id, id))
        .returning();
      if (!updated) throw new ORPCError("NOT_FOUND", { message: "Serviço não encontrado." });
      return updated;
    }),

  remove: ownerOnly.input(z.object({ id: z.number().int() })).handler(async ({ input }) => {
    await db.delete(schema.services).where(eq(schema.services.id, input.id));
    return { ok: true };
  }),

  /** Soma de preço e duração — usada no resumo antes de finalizar o agendamento. */
  quote: staffOnly
    .input(z.object({ serviceIds: z.array(z.number().int()).min(1).max(20) }))
    .handler(async ({ input }) => {
      const rows = await db.select().from(schema.services);
      const chosen = rows.filter((s) => input.serviceIds.includes(s.id));
      return {
        items: chosen,
        totalCents: chosen.reduce((sum, s) => sum + s.priceCents, 0),
        totalMin: chosen.reduce((sum, s) => sum + s.durationMin, 0),
      };
    }),
};
