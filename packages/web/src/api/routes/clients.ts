import { ORPCError } from "@orpc/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import * as schema from "../database/schema";
import { db } from "../lib/db";
import { getSettings } from "../lib/shop";
import { nowInTimezone } from "../lib/time";
import { ownerOnly, staffOnly } from "../middleware/auth";
import { isManager, visibleStaff } from "../lib/roles";

type AppointmentRow = typeof schema.appointments.$inferSelect;
type ServiceRow = typeof schema.appointmentServices.$inferSelect;

/**
 * Chave única do cliente: só os dígitos do telefone, sem o 55 do país.
 * É o que junta "(23) 98957-3453", "23989573453" e "+55 23 98957-3453" no mesmo cliente.
 */
export function clientKey(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length > 11 && digits.startsWith("55")) return digits.slice(2);
  return digits;
}

/** Divide "João da Silva" em primeiro nome e sobrenome. */
export function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

type Counters = {
  total: number;
  done: number;
  confirmed: number;
  cancelled: number;
  noShow: number;
  spentCents: number;
};

function emptyCounters(): Counters {
  return { total: 0, done: 0, confirmed: 0, cancelled: 0, noShow: 0, spentCents: 0 };
}

function countInto(counters: Counters, row: AppointmentRow) {
  counters.total += 1;
  if (row.status === "done") {
    counters.done += 1;
    counters.spentCents += row.totalCents;
  }
  if (row.status === "confirmed") counters.confirmed += 1;
  if (row.status === "cancelled") counters.cancelled += 1;
  if (row.status === "no_show") counters.noShow += 1;
}

async function loadScope(role: string, myStaffId: number, filterStaffId: number | null) {
  const barbers = await db.select().from(schema.staff).where(visibleStaff).orderBy(asc(schema.staff.id));
  const rows = await db
    .select()
    .from(schema.appointments)
    .orderBy(desc(schema.appointments.date), desc(schema.appointments.startTime));

  // Barbeiro só vê o histórico dele. Dono vê tudo, com filtro opcional por barbeiro.
  const scopeStaffId = isManager(role) ? filterStaffId : myStaffId;
  const visible = scopeStaffId ? rows.filter((r) => r.staffId === scopeStaffId) : rows;

  const items = visible.length
    ? await db
        .select()
        .from(schema.appointmentServices)
        .where(
          inArray(
            schema.appointmentServices.appointmentId,
            visible.map((r) => r.id),
          ),
        )
    : [];

  const barberName = (id: number) =>
    barbers.find((b) => b.id === id)?.name ?? "Barbeiro que saiu da equipe";
  const barberRole = (id: number) => barbers.find((b) => b.id === id)?.role ?? "barber";
  // Agendamentos de quem já saiu da equipe caem todos no mesmo grupo (id 0).
  const bucketFor = (id: number) => (barbers.some((b) => b.id === id) ? id : 0);
  return { barbers, visible, items, barberName, barberRole, bucketFor, scopeStaffId };
}

function servicesOfRow(items: ServiceRow[], appointmentId: number) {
  return items
    .filter((i) => i.appointmentId === appointmentId)
    .map((i) => ({ name: i.name, priceCents: i.priceCents }));
}

/**
 * Clientes e histórico de atendimentos.
 * A lista é montada a partir dos agendamentos: quem tem pelo menos um atendimento
 * confirmado (marcado ou concluído) entra automaticamente na lista de clientes.
 */
export const clients = {
  /** Lista de clientes com busca por nome, sobrenome ou telefone. */
  list: staffOnly
    .input(
      z.object({
        query: z.string().max(80).default(""),
        staffId: z.number().int().nullable().default(null),
        limit: z.number().int().min(1).max(500).default(200),
      }),
    )
    .handler(async ({ input, context }) => {
      const { visible, items, barberName, barberRole, barbers, bucketFor, scopeStaffId } = await loadScope(
        context.staff.role,
        context.staff.id,
        input.staffId,
      );
      const settings = await getSettings();
      const now = nowInTimezone(settings.timezone);

      type Entry = {
        key: string;
        name: string;
        firstName: string;
        lastName: string;
        phone: string;
        counters: Counters;
        lastDate: string;
        lastTime: string;
        lastStatus: AppointmentRow["status"];
        nextDate: string | null;
        nextTime: string | null;
        perBarber: Map<number, Counters>;
        serviceTally: Map<string, number>;
      };

      const map = new Map<string, Entry>();

      for (const row of visible) {
        const key = clientKey(row.clientPhone);
        if (!key) continue;
        let entry = map.get(key);
        if (!entry) {
          const split = splitName(row.clientName);
          entry = {
            key,
            name: row.clientName.trim(),
            firstName: split.firstName,
            lastName: split.lastName,
            phone: row.clientPhone.trim(),
            counters: emptyCounters(),
            // `visible` já vem da data mais recente para a mais antiga
            lastDate: row.date,
            lastTime: row.startTime,
            lastStatus: row.status,
            nextDate: null,
            nextTime: null,
            perBarber: new Map(),
            serviceTally: new Map(),
          };
          map.set(key, entry);
        }
        countInto(entry.counters, row);

        const barberBucket = bucketFor(row.staffId);
        const perBarber = entry.perBarber.get(barberBucket) ?? emptyCounters();
        countInto(perBarber, row);
        entry.perBarber.set(barberBucket, perBarber);

        for (const service of servicesOfRow(items, row.id)) {
          entry.serviceTally.set(service.name, (entry.serviceTally.get(service.name) ?? 0) + 1);
        }

        // próximo horário marcado (ainda por vir e não cancelado)
        const future = row.status === "confirmed" && row.date >= now.date;
        if (future) {
          if (!entry.nextDate || row.date < entry.nextDate) {
            entry.nextDate = row.date;
            entry.nextTime = row.startTime;
          }
        }
      }

      const term = input.query.trim().toLowerCase();
      const termDigits = term.replace(/\D/g, "");

      const all = [...map.values()]
        // "pelo menos 1 corte confirmado": concluído ou marcado. Só quem cancelou ou
        // faltou em tudo não vira cliente da lista.
        .filter((entry) => entry.counters.done + entry.counters.confirmed > 0)
        .filter((entry) => {
          if (!term) return true;
          if (termDigits.length >= 3) return clientKey(entry.phone).includes(termDigits);
          return entry.name.toLowerCase().includes(term);
        })
        .sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0));

      return {
        total: map.size,
        shown: Math.min(all.length, input.limit),
        matched: all.length,
        scopeStaffId,
        barbers: barbers
          .filter((b) => b.active)
          .map((b) => ({ id: b.id, name: b.name, role: b.role })),
        clients: all.slice(0, input.limit).map((entry) => ({
          key: entry.key,
          name: entry.name,
          firstName: entry.firstName,
          lastName: entry.lastName,
          phone: entry.phone,
          visits: entry.counters.done,
          scheduled: entry.counters.confirmed,
          cancelled: entry.counters.cancelled,
          noShow: entry.counters.noShow,
          totalAppointments: entry.counters.total,
          spentCents: entry.counters.spentCents,
          lastDate: entry.lastDate,
          lastTime: entry.lastTime,
          lastStatus: entry.lastStatus,
          nextDate: entry.nextDate,
          nextTime: entry.nextTime,
          topServices: [...entry.serviceTally.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([name, count]) => ({ name, count })),
          barbers: [...entry.perBarber.entries()]
            .map(([staffId, counters]) => ({
              staffId,
              name: barberName(staffId),
              role: barberRole(staffId),
              visits: counters.done,
              scheduled: counters.confirmed,
              cancelled: counters.cancelled,
              noShow: counters.noShow,
              total: counters.total,
            }))
            .sort((a, b) => b.visits - a.visits || b.total - a.total),
        })),
      };
    }),

  /** Histórico completo de um cliente (o barbeiro vê só os atendimentos dele). */
  detail: staffOnly
    .input(z.object({ phone: z.string().min(3).max(20) }))
    .handler(async ({ input, context }) => {
      const { visible, items, barberName, barberRole, bucketFor } = await loadScope(
        context.staff.role,
        context.staff.id,
        null,
      );
      const key = clientKey(input.phone);
      const rows = visible.filter((row) => clientKey(row.clientPhone) === key);
      if (rows.length === 0) {
        throw new ORPCError("NOT_FOUND", { message: "Cliente não encontrado no seu histórico." });
      }

      const counters = emptyCounters();
      const perBarber = new Map<number, Counters>();
      const serviceTally = new Map<string, { count: number; cents: number }>();
      for (const row of rows) {
        countInto(counters, row);
        const barberBucket = bucketFor(row.staffId);
        const bucket = perBarber.get(barberBucket) ?? emptyCounters();
        countInto(bucket, row);
        perBarber.set(barberBucket, bucket);
        if (row.status === "done") {
          for (const service of servicesOfRow(items, row.id)) {
            const tally = serviceTally.get(service.name) ?? { count: 0, cents: 0 };
            tally.count += 1;
            tally.cents += service.priceCents;
            serviceTally.set(service.name, tally);
          }
        }
      }

      const newest = rows[0];
      const split = splitName(newest.clientName);
      const firstVisit = rows[rows.length - 1];

      return {
        key,
        name: newest.clientName.trim(),
        firstName: split.firstName,
        lastName: split.lastName,
        phone: newest.clientPhone.trim(),
        scope: isManager(context.staff.role) ? "shop" : "mine",
        summary: {
          visits: counters.done,
          scheduled: counters.confirmed,
          cancelled: counters.cancelled,
          noShow: counters.noShow,
          total: counters.total,
          spentCents: counters.spentCents,
          firstDate: firstVisit.date,
          lastDate: newest.date,
        },
        barbers: [...perBarber.entries()]
          .map(([staffId, bucket]) => ({
            staffId,
            name: barberName(staffId),
            role: barberRole(staffId),
            visits: bucket.done,
            scheduled: bucket.confirmed,
            cancelled: bucket.cancelled,
            noShow: bucket.noShow,
            total: bucket.total,
            spentCents: bucket.spentCents,
          }))
          .sort((a, b) => b.visits - a.visits || b.total - a.total),
        services: [...serviceTally.entries()]
          .map(([name, tally]) => ({ name, count: tally.count, cents: tally.cents }))
          .sort((a, b) => b.count - a.count),
        history: rows.map((row) => ({
          id: row.id,
          code: row.code,
          date: row.date,
          startTime: row.startTime,
          endTime: row.endTime,
          status: row.status,
          totalCents: row.totalCents,
          notes: row.notes,
          createdBy: row.createdBy,
          cancelledBy: row.cancelledBy,
          barberName: barberName(row.staffId),
          barberRole: barberRole(row.staffId),
          services: servicesOfRow(items, row.id),
        })),
      };
    }),

  /**
   * LGPD: apaga o nome, o WhatsApp e as observações de um cliente em
   * todos os agendamentos. Fica só o registro anônimo (data, serviço, valor) para
   * o financeiro continuar fechando. Horários futuros dele são cancelados.
   * Só o proprietário/administrador pode fazer isso, e não tem como desfazer.
   */
  anonymize: ownerOnly
    .input(
      z.object({
        phone: z.string().min(3).max(20),
        confirm: z.literal("APAGAR"),
      }),
    )
    .handler(async ({ input }) => {
      const key = clientKey(input.phone);
      if (key.length < 8) {
        throw new ORPCError("BAD_REQUEST", { message: "Telefone inválido." });
      }
      const settings = await getSettings();
      const now = nowInTimezone(settings.timezone);
      const all = await db
        .select({
          id: schema.appointments.id,
          clientPhone: schema.appointments.clientPhone,
          status: schema.appointments.status,
          date: schema.appointments.date,
          startTime: schema.appointments.startTime,
        })
        .from(schema.appointments);
      const rows = all.filter((row) => clientKey(row.clientPhone) === key);
      if (rows.length === 0) {
        throw new ORPCError("NOT_FOUND", { message: "Cliente não encontrado." });
      }
      const future = rows.filter((row) =>
        row.status === "confirmed" && (row.date > now.date || (row.date === now.date && row.startTime > now.time)),
      );
      const ids = (list: typeof rows) =>
        Array.from({ length: Math.ceil(list.length / 400) }, (_, i) => list.slice(i * 400, i * 400 + 400).map((row) => row.id));
      const cancel = ids(future).map((part) => db
        .update(schema.appointments)
        .set({ status: "cancelled", cancelledBy: "staff", cancelledAt: new Date() })
        .where(and(inArray(schema.appointments.id, part), eq(schema.appointments.status, "confirmed"))));
      const scrub = ids(rows).map((part) => db
        .update(schema.appointments)
        .set({ clientName: "Cliente anônimo (LGPD)", clientPhone: "", notes: "" })
        .where(inArray(schema.appointments.id, part)));
      await db.batch([scrub[0], ...scrub.slice(1), ...cancel]);
      return { ok: true };

    }),
};
