import { ORPCError } from "@orpc/server";
import { and, asc, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "../lib/db";
import * as schema from "../database/schema";
import { getSettings } from "../lib/shop";
import { nowInTimezone } from "../lib/time";
import { ownerOnly, staffOnly } from "../middleware/auth";
import { isManager } from "../lib/roles";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");

const expenseInput = z.object({
  date: dateSchema,
  description: z.string().min(1, "Descreva o gasto").max(200, "Descrição muito longa (máx. 200 letras)."),
  category: z.string().max(60).default("Outros"),
  amountCents: z.number().int().min(1, "Informe o valor").max(100_000_000, "Valor alto demais."),
});

/** Financeiro: faturamento, despesas e resultado (lucro ou prejuízo). */
export const finance = {
  /** Resumo de um período: receita, despesas e resultado. */
  summary: staffOnly
    .input(
      z.object({
        from: dateSchema,
        to: dateSchema,
        staffId: z.number().int().nullable().default(null),
      }),
    )
    .handler(async ({ input, context }) => {
      const isOwner = isManager(context.staff.role);
      const scopedStaffId = isOwner ? input.staffId : context.staff.id;

      const conditions = [
        gte(schema.appointments.date, input.from),
        lte(schema.appointments.date, input.to),
        ne(schema.appointments.status, "cancelled"),
        ne(schema.appointments.status, "no_show"),
      ];
      if (scopedStaffId) conditions.push(eq(schema.appointments.staffId, scopedStaffId));

      const rows = await db
        .select()
        .from(schema.appointments)
        .where(and(...conditions))
        .orderBy(asc(schema.appointments.date), asc(schema.appointments.startTime));

      const items = rows.length
        ? await db
            .select()
            .from(schema.appointmentServices)
            .where(
              inArray(
                schema.appointmentServices.appointmentId,
                rows.map((r) => r.id),
              ),
            )
        : [];

      const barbers = await db.select().from(schema.staff);

      const revenueCents = rows.reduce((sum, r) => sum + r.totalCents, 0);
      const doneCents = rows
        .filter((r) => r.status === "done")
        .reduce((sum, r) => sum + r.totalCents, 0);

      // despesas: só o dono enxerga (e só no escopo da barbearia inteira)
      const expenseRows = isOwner
        ? await db
            .select()
            .from(schema.expenses)
            .where(and(gte(schema.expenses.date, input.from), lte(schema.expenses.date, input.to)))
            .orderBy(desc(schema.expenses.date), desc(schema.expenses.id))
        : [];
      const expensesCents = expenseRows.reduce((sum, e) => sum + e.amountCents, 0);

      /**
       * Divisão de cada atendimento entre loja e barbeiro.
       * O proprietário não paga comissão: o que ele fatura entra inteiro na loja.
       * Calculado atendimento por atendimento para que os totais por dia,
       * por barbeiro e do período fechem exatamente no mesmo valor.
       */
      const splitOf = (staffId: number, totalCents: number) => {
        const barber = barbers.find((b) => b.id === staffId);
        const role = barber?.role ?? "barber";
        /**
         * Barbeiro removido do cadastro: não há mais percentual para aplicar, então
         * o movimento antigo conta inteiro como dinheiro da loja em vez de virar R$ 0.
         */
        const paysCommission = barber ? !isManager(role) : false;
        const commissionPct = paysCommission ? (barber?.commissionPct ?? 0) : 0;
        const commissionCents = paysCommission ? Math.round((totalCents * commissionPct) / 100) : 0;
        return {
          role,
          paysCommission,
          commissionPct,
          commissionCents,
          /** Quanto desse atendimento entra na loja. */
          shopCents: paysCommission ? commissionCents : totalCents,
        };
      };

      const dayMap = new Map<
        string,
        { revenueCents: number; count: number; expensesCents: number; shopIncomeCents: number }
      >();
      const emptyDay = () => ({ revenueCents: 0, count: 0, expensesCents: 0, shopIncomeCents: 0 });
      for (const row of rows) {
        const entry = dayMap.get(row.date) ?? emptyDay();
        entry.revenueCents += row.totalCents;
        entry.shopIncomeCents += splitOf(row.staffId, row.totalCents).shopCents;
        entry.count += 1;
        dayMap.set(row.date, entry);
      }
      for (const expense of expenseRows) {
        const entry = dayMap.get(expense.date) ?? emptyDay();
        entry.expensesCents += expense.amountCents;
        dayMap.set(expense.date, entry);
      }
      const byDay = [...dayMap.entries()]
        .map(([date, value]) => ({
          date,
          ...value,
          /** Resultado limpo da loja no dia: o que entrou na loja menos os gastos. */
          resultCents: value.shopIncomeCents - value.expensesCents,
          /** Resultado bruto (movimento total menos gastos), só para referência. */
          grossResultCents: value.revenueCents - value.expensesCents,
        }))
        .sort((a, b) => a.date.localeCompare(b.date));

      const barberMap = new Map<
        number,
        { revenueCents: number; count: number; commissionCents: number }
      >();
      for (const row of rows) {
        const entry = barberMap.get(row.staffId) ?? { revenueCents: 0, count: 0, commissionCents: 0 };
        entry.revenueCents += row.totalCents;
        entry.commissionCents += splitOf(row.staffId, row.totalCents).commissionCents;
        entry.count += 1;
        barberMap.set(row.staffId, entry);
      }
      const byBarber = [...barberMap.entries()]
        .map(([staffId, value]) => {
          const barber = barbers.find((b) => b.id === staffId);
          const split = splitOf(staffId, value.revenueCents);
          return {
            staffId,
            name: barber?.name ?? "Removido",
            role: split.role,
            paysCommission: split.paysCommission,
            commissionPct: split.commissionPct,
            ...value,
            /** Lucro próprio do barbeiro: o que ele faturou menos a comissão da loja. */
            netCents: value.revenueCents - value.commissionCents,
          };
        })
        .sort((a, b) => b.revenueCents - a.revenueCents);

      /** Total de comissões que a loja recebe dos barbeiros. */
      const commissionTotalCents = byBarber
        .filter((b) => b.paysCommission)
        .reduce((sum, b) => sum + b.commissionCents, 0);
      /** Faturamento gerado pelo próprio proprietário (não gera comissão). */
      const ownerRevenueCents = byBarber
        .filter((b) => !b.paysCommission)
        .reduce((sum, b) => sum + b.revenueCents, 0);
      /** Entra na loja: o que o dono faturou + as comissões recebidas dos barbeiros. */
      const shopIncomeCents = ownerRevenueCents + commissionTotalCents;
      /** Fica com os barbeiros (o lucro deles). */
      const barbersPayoutCents = revenueCents - shopIncomeCents;

      const mine = byBarber.find((b) => b.staffId === context.staff.id);

      const serviceMap = new Map<string, { count: number; revenueCents: number }>();
      for (const item of items) {
        const entry = serviceMap.get(item.name) ?? { count: 0, revenueCents: 0 };
        entry.count += 1;
        entry.revenueCents += item.priceCents;
        serviceMap.set(item.name, entry);
      }
      const byService = [...serviceMap.entries()]
        .map(([name, value]) => ({ name, ...value }))
        .sort((a, b) => b.revenueCents - a.revenueCents);

      return {
        from: input.from,
        to: input.to,
        isOwner,
        appointmentCount: rows.length,
        revenueCents,
        doneCents,
        expensesCents,
        commissionTotalCents,
        ownerRevenueCents,
        /** Dinheiro que entra na loja no período (faturamento do dono + comissões). */
        shopIncomeCents,
        /** Dinheiro que fica com os barbeiros. */
        barbersPayoutCents,
        /**
         * Lucro limpo da loja: o que realmente entrou na loja (faturamento do dono
         * + comissões recebidas) menos os gastos. NÃO inclui o que fica com os barbeiros.
         */
        resultCents: shopIncomeCents - expensesCents,
        /** Movimento bruto menos os gastos, só como referência de volume. */
        grossResultCents: revenueCents - expensesCents,
        /** Mesmo valor de resultCents, mantido para compatibilidade. */
        resultAfterCommissionCents: shopIncomeCents - expensesCents,
        /** Visão do barbeiro logado (quando não é proprietário). */
        myRevenueCents: mine?.revenueCents ?? 0,
        myCount: mine?.count ?? 0,
        /** Quanto o barbeiro logado paga de comissão para a loja. */
        myCommissionCents: isOwner ? 0 : (mine?.commissionCents ?? 0),
        myCommissionPct: isOwner ? 0 : context.staff.commissionPct,
        /** Lucro próprio do barbeiro logado: faturou menos a comissão. */
        myNetCents: isOwner ? 0 : (mine?.netCents ?? 0),
        byDay,
        /** Só o proprietário enxerga o desempenho de toda a equipe. */
        byBarber: isOwner ? byBarber : mine ? [mine] : [],
        byService,
        expenses: expenseRows,
        appointments: rows.map((row) => ({
          ...row,
          barberName: barbers.find((b) => b.id === row.staffId)?.name ?? "Removido",
          services: items.filter((i) => i.appointmentId === row.id),
        })),
      };
    }),

  /** Primeira data com movimento (para o seletor "desde o início"). */
  firstDate: staffOnly.handler(async () => {
    const [firstAppointment] = await db
      .select({ date: schema.appointments.date })
      .from(schema.appointments)
      .orderBy(asc(schema.appointments.date))
      .limit(1);
    const [firstExpense] = await db
      .select({ date: schema.expenses.date })
      .from(schema.expenses)
      .orderBy(asc(schema.expenses.date))
      .limit(1);
    const settings = await getSettings();
    const now = nowInTimezone(settings.timezone);
    const dates = [firstAppointment?.date, firstExpense?.date].filter(Boolean) as string[];
    return { firstDate: dates.sort()[0] ?? now.date, today: now.date };
  }),

  addExpense: ownerOnly.input(expenseInput).handler(async ({ input, context }) => {
    const [created] = await db
      .insert(schema.expenses)
      .values({ ...input, createdByStaffId: context.staff.id })
      .returning();
    return created;
  }),

  updateExpense: ownerOnly
    .input(expenseInput.partial().extend({ id: z.number().int() }))
    .handler(async ({ input }) => {
      const { id, ...rest } = input;
      const [updated] = await db
        .update(schema.expenses)
        .set(rest)
        .where(eq(schema.expenses.id, id))
        .returning();
      if (!updated) throw new ORPCError("NOT_FOUND", { message: "Gasto não encontrado." });
      return updated;
    }),

  removeExpense: ownerOnly.input(z.object({ id: z.number().int() })).handler(async ({ input }) => {
    await db.delete(schema.expenses).where(eq(schema.expenses.id, input.id));
    return { ok: true };
  }),
};
