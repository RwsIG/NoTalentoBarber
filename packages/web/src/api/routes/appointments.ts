import { ORPCError } from "@orpc/server";
import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { base } from "../__core/app";
import { db } from "../lib/db";
import * as schema from "../database/schema";
import { getEffectiveDayHours, getSettings, getShopHours, resolveDayHours } from "../lib/shop";
import {
  addDays,
  buildSlots,
  dayOfWeekOf,
  daysBetween,
  generateCode,
  nowInTimezone,
  toMinutes,
  toTime,
} from "../lib/time";
import { buildWhatsappMessages } from "../lib/whatsapp";
import { blocked, clientIp, hit, hitLocal } from "../lib/rate-limit";
import { withLock } from "../lib/security";
import { staffOnly } from "../middleware/auth";
import { clientKey } from "./clients";
import { loadCalendar } from "../lib/agenda";
import { isHiddenRole, isManager, visibleStaff } from "../lib/roles";

const dateSchema = z.iso.date({ error: "Data inválida" });
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido");

/** Limites de tamanho dos campos que o cliente digita. */
const nameSchema = (message: string) =>
  z.string().trim().min(2, message).max(80, "Nome muito longo (máx. 80 letras).");
const phoneSchema = (min: number, message: string) =>
  z.string().trim().min(min, message).max(20, "Telefone inválido.");
const notesSchema = z.string().max(500, "Observação muito longa (máx. 500 letras).").default("");
const serviceIdsSchema = (message?: string) =>
  z.array(z.number().int()).min(1, message).max(20);

/** Quantos agendamentos o mesmo WhatsApp pode fazer pelo site num mesmo mês. */
export const MAX_CLIENT_BOOKINGS_PER_MONTH = 4;
/** Freio extra contra robôs: agendamentos por aparelho (IP) por hora. */
const MAX_BOOKINGS_PER_IP_PER_HOUR = 8;

/**
 * Conta os agendamentos que esse telefone já fez pelo site no mês da data escolhida
 * (cancelados não contam — o horário voltou a ficar livre).
 */
async function clientBookingsInMonth(phone: string, date: string) {
  const month = date.slice(0, 7);
  const rows = await db
    .select({ clientPhone: schema.appointments.clientPhone })
    .from(schema.appointments)
    .where(
      and(
        gte(schema.appointments.date, `${month}-01`),
        lte(schema.appointments.date, `${month}-31`),
        eq(schema.appointments.createdBy, "client"),
        ne(schema.appointments.status, "cancelled"),
      ),
    );
  const key = clientKey(phone);
  return rows.filter((row) => clientKey(row.clientPhone) === key).length;
}

type Quote = {
  items: Array<{ id: number; name: string; priceCents: number; durationMin: number }>;
  totalCents: number;
  totalMin: number;
};

async function quoteServices(serviceIds: number[]): Promise<Quote> {
  const rows = await db
    .select()
    .from(schema.services)
    .where(inArray(schema.services.id, serviceIds));
  if (new Set(serviceIds).size !== serviceIds.length ||
      rows.length !== serviceIds.length || rows.some((row) => !row.active)) {
    throw new ORPCError("BAD_REQUEST", { message: "Escolha serviços ativos e sem repetição." });
  }
  const items = serviceIds
    .map((id) => rows.find((r) => r.id === id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  if (items.length === 0) {
    throw new ORPCError("BAD_REQUEST", { message: "Escolha pelo menos um serviço." });
  }
  return {
    items,
    totalCents: items.reduce((sum, s) => sum + s.priceCents, 0),
    totalMin: items.reduce((sum, s) => sum + s.durationMin, 0),
  };
}

async function requireBarber(staffId: number) {
  const [member] = await db.select().from(schema.staff).where(eq(schema.staff.id, staffId));
  if (!member || !member.active || isHiddenRole(member.role)) {
    throw new ORPCError("NOT_FOUND", { message: "Barbeiro não encontrado." });
  }
  return member;
}

async function busyOf(staffId: number, date: string) {
  return db
    .select({ startTime: schema.appointments.startTime, endTime: schema.appointments.endTime })
    .from(schema.appointments)
    .where(
      and(
        eq(schema.appointments.staffId, staffId),
        eq(schema.appointments.date, date),
        ne(schema.appointments.status, "cancelled"),
      ),
    );
}

/**
 * Horários livres de um barbeiro num dia.
 * `minLeadMin` = 0 quando é o barbeiro encaixando alguém; para o cliente vem das configurações.
 */
async function availabilityFor(options: {
  staffId: number;
  date: string;
  serviceIds: number[];
  asStaff: boolean;
}) {
  const [settings, , quote] = await Promise.all([
    getSettings(), requireBarber(options.staffId), quoteServices(options.serviceIds),
  ]);
  const now = nowInTimezone(settings.timezone);

  const daysAhead = daysBetween(now.date, options.date);
  const tooFar = !options.asStaff && daysAhead > settings.maxAdvanceDays;
  const outsideWindow = tooFar || daysAhead < 0;
  const [hours, busy] = await Promise.all([
    getEffectiveDayHours(options.staffId, dayOfWeekOf(options.date)),
    outsideWindow ? [] : busyOf(options.staffId, options.date),
  ]);

  const slots =
    outsideWindow
      ? []
      : buildSlots({
          date: options.date,
          hours,
          busy,
          durationMin: quote.totalMin,
          gapMin: settings.gapMin,
          stepMin: settings.slotStepMin,
          now: { date: now.date, minutes: now.minutes },
          minLeadMin: options.asStaff ? 0 : settings.minLeadMin,
        });

  return {
    date: options.date,
    slots,
    hours,
    now,
    totalCents: quote.totalCents,
    totalMin: quote.totalMin,
    items: quote.items,
    closed: !hours.isOpen,
    shopClosed: hours.shopClosed === true,
    tooFar,
  };
}

async function servicesOf(appointmentIds: number[]) {
  if (appointmentIds.length === 0) return [];
  return db
    .select()
    .from(schema.appointmentServices)
    .where(inArray(schema.appointmentServices.appointmentId, appointmentIds));
}

async function fullAppointment(id: number, options: { fitIn?: boolean } = {}) {
  const [appointment] = await db
    .select()
    .from(schema.appointments)
    .where(eq(schema.appointments.id, id));
  if (!appointment) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado." });
  const [barber] = await db
    .select()
    .from(schema.staff)
    .where(eq(schema.staff.id, appointment.staffId));
  const items = await servicesOf([id]);
  const settings = await getSettings();
  const whatsapp = buildWhatsappMessages({
    shopName: settings.shopName,
    clientName: appointment.clientName,
    clientPhone: appointment.clientPhone,
    barberName: barber?.name ?? "Barbeiro",
    // `||` e não `??`: telefone cadastrado em branco ("") também precisa cair no
    // WhatsApp da barbearia, senão o cliente fica sem o botão para avisar o barbeiro.
    barberPhone: barber?.phone?.trim() || settings.shopPhone.trim(),
    date: appointment.date,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    services: items,
    totalCents: appointment.totalCents,
    code: appointment.code,
    cancelled: appointment.status === "cancelled",
    fitIn: options.fitIn ?? false,
  });
  return {
    ...appointment,
    barberName: barber?.name ?? "Barbeiro",
    services: items,
    whatsapp,
    now: nowInTimezone(settings.timezone),
  };
}

async function createAppointmentUnsafe(input: {
  staffId: number;
  date: string;
  startTime: string;
  serviceIds: number[];
  clientName: string;
  clientPhone: string;
  notes: string;
  asStaff: boolean;
}) {
  const availability = await availabilityFor({
    staffId: input.staffId,
    date: input.date,
    serviceIds: input.serviceIds,
    asStaff: input.asStaff,
  });

  if (availability.closed) {
    throw new ORPCError("CONFLICT", {
      message: availability.shopClosed
        ? "Loja fechada nesse dia."
        : "Esse barbeiro não atende nesse dia.",
    });
  }
  if (!availability.slots.includes(input.startTime)) {
    throw new ORPCError("CONFLICT", {
      message: "Esse horário não está mais disponível. Escolha outro.",
    });
  }

  const endTime = toTime(toMinutes(input.startTime) + availability.totalMin);

  let code = generateCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [existing] = await db
      .select({ id: schema.appointments.id })
      .from(schema.appointments)
      .where(eq(schema.appointments.code, code));
    if (!existing) break;
    code = generateCode();
  }

  const [created] = await db
    .insert(schema.appointments)
    .values({
      code,
      clientName: input.clientName.trim(),
      clientPhone: input.clientPhone.trim(),
      staffId: input.staffId,
      date: input.date,
      startTime: input.startTime,
      endTime,
      durationMin: availability.totalMin,
      totalCents: availability.totalCents,
      status: "confirmed",
      notes: input.notes,
      createdBy: input.asStaff ? "staff" : "client",
    })
    .returning();

  await db.insert(schema.appointmentServices).values(
    availability.items.map((item) => ({
      appointmentId: created.id,
      serviceId: item.id,
      name: item.name,
      priceCents: item.priceCents,
      durationMin: item.durationMin,
    })),
  );

  return fullAppointment(created.id, { fitIn: input.asStaff });
}

/**
 * Um agendamento por vez por barbeiro/dia: sem isso, dois pedidos simultâneos passavam
 * os dois pela checagem de horário livre e o mesmo horário era vendido duas vezes.
 */
function createAppointment(input: Parameters<typeof createAppointmentUnsafe>[0]) {
  return withLock(`booking:${input.staffId}:${input.date}`, () => createAppointmentUnsafe(input));
}

const LOOKUP_WINDOW_MS = 15 * 60 * 1000;
const LOOKUP_MAX_FAILS_PER_IP = 10;
const LOOKUP_MAX_FAILS_PER_PHONE = 6;

/**
 * Busca um agendamento por código + telefone, com freio contra quem tenta adivinhar
 * códigos: poucas falhas por aparelho e por telefone, depois bloqueia por 15 minutos.
 */
async function findByCodeAndPhone(
  input: { phone: string; code: string },
  headers: Headers,
  notFoundMessage: string,
) {
  const ipKey = `lookup:ip:${clientIp(headers)}`;
  const phoneKey = `lookup:phone:${clientKey(input.phone)}`;
  if (
    await blocked(ipKey, LOOKUP_MAX_FAILS_PER_IP, LOOKUP_WINDOW_MS) ||
    await blocked(phoneKey, LOOKUP_MAX_FAILS_PER_PHONE, LOOKUP_WINDOW_MS)
  ) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Muitas tentativas. Aguarde 15 minutos ou fale com a barbearia pelo WhatsApp.",
    });
  }
  const [found] = await db
    .select()
    .from(schema.appointments)
    .where(eq(schema.appointments.code, input.code.trim().toUpperCase()));
  const digits = (value: string) => clientKey(value);
  if (!found || digits(found.clientPhone) !== digits(input.phone)) {
    await hit(ipKey, LOOKUP_MAX_FAILS_PER_IP, LOOKUP_WINDOW_MS);
    await hit(phoneKey, LOOKUP_MAX_FAILS_PER_PHONE, LOOKUP_WINDOW_MS);
    throw new ORPCError("NOT_FOUND", { message: notFoundMessage });
  }
  return found;
}

/** Freio para consultas públicas pesadas (horários livres). */
async function throttle(headers: Headers, name: string, max: number) {
  if (!hitLocal(`${name}:${clientIp(headers)}`, max, 60_000)) {
    throw new ORPCError("TOO_MANY_REQUESTS", { message: "Muitas consultas seguidas. Aguarde um instante." });
  }
}

/** Agendamentos: disponibilidade, criação, consulta, cancelamento e encaixe. */
export const appointments = {
  /** Horários livres para o cliente (respeita a antecedência mínima). */
  availability: base
    .input(
      z.object({
        staffId: z.number().int(),
        date: dateSchema,
        serviceIds: serviceIdsSchema(),
      }),
    )
    .handler(async ({ input, context }) => {
      await throttle(context.headers, "availability", 60);
      return availabilityFor({ ...input, asStaff: false });
    }),

  /** Horários livres para o barbeiro encaixar (sem antecedência mínima). */
  availabilityForStaff: staffOnly
    .input(
      z.object({
        staffId: z.number().int(),
        date: dateSchema,
        serviceIds: serviceIdsSchema(),
      }),
    )
    .handler(({ input, context }) => {
      if (!isManager(context.staff.role) && context.staff.id !== input.staffId) {
        throw new ORPCError("FORBIDDEN", { message: "Você só pode mexer na sua agenda." });
      }
      return availabilityFor({ ...input, asStaff: true });
    }),

  /** Quais dos próximos dias têm algum horário livre (para o calendário). */
  openDays: base
    .input(
      z.object({
        staffId: z.number().int(),
        serviceIds: serviceIdsSchema(),
        days: z.number().int().min(1).max(31).default(21),
      }),
    )
    .handler(async ({ input, context }) => {
      await throttle(context.headers, "open-days", 20);
      const [settings, , quote] = await Promise.all([
        getSettings(),
        requireBarber(input.staffId),
        quoteServices(input.serviceIds),
      ]);
      const now = nowInTimezone(settings.timezone);
      const last = addDays(now.date, Math.min(input.days - 1, settings.maxAdvanceDays));
      // Leia o período inteiro de uma vez, sem recarregar a equipe e os horários a cada dia.
      const [shopHours, ownHours, bookings] = await Promise.all([
        getShopHours(),
        db.select().from(schema.businessHours).where(eq(schema.businessHours.staffId, input.staffId)),
        db.select({ date: schema.appointments.date, startTime: schema.appointments.startTime, endTime: schema.appointments.endTime })
          .from(schema.appointments)
          .where(and(
            eq(schema.appointments.staffId, input.staffId),
            gte(schema.appointments.date, now.date), lte(schema.appointments.date, last),
            ne(schema.appointments.status, "cancelled"),
          )),
      ]);
      const hoursByWeekday = Array.from({ length: 7 }, (_, weekday) => resolveDayHours(
        shopHours.find(h => h.dayOfWeek === weekday), ownHours.find(h => h.dayOfWeek === weekday),
      ));
      const busyByDate = new Map<string, typeof bookings>();
      for (const booking of bookings) {
        const group = busyByDate.get(booking.date);
        if (group) group.push(booking);
        else busyByDate.set(booking.date, [booking]);
      }
      const days = Array.from({ length: input.days }, (_, i) => {
        const date = addDays(now.date, i);
        const hours = hoursByWeekday[dayOfWeekOf(date)];
        const slotCount = i > settings.maxAdvanceDays ? 0 : buildSlots({
          date, hours, busy: busyByDate.get(date) ?? [], durationMin: quote.totalMin,
          gapMin: settings.gapMin, stepMin: settings.slotStepMin, now, minLeadMin: settings.minLeadMin,
        }).length;
        return { date, hasSlots: slotCount > 0, slotCount, shopClosed: hours.shopClosed === true };
      });
      return { days, now };
    }),

  /** Cliente finaliza o agendamento (sem cadastro: nome + WhatsApp). */
  create: base
    .input(
      z.object({
        staffId: z.number().int(),
        date: dateSchema,
        startTime: timeSchema,
        serviceIds: serviceIdsSchema("Escolha pelo menos um serviço"),
        clientName: nameSchema("Informe seu nome"),
        clientPhone: phoneSchema(10, "Informe um WhatsApp válido"),
        notes: notesSchema,
      }),
    )
    .handler(async ({ input, context }) => {
      const digits = clientKey(input.clientPhone);
      if (digits.length < 10 || digits.length > 11) {
        throw new ORPCError("BAD_REQUEST", {
          message: "WhatsApp inválido. Use DDD + número, ex.: (11) 91234-5678.",
        });
      }
      return withLock(`booking-month:${digits}:${input.date.slice(0, 7)}`, async () => {
      const used = await clientBookingsInMonth(input.clientPhone, input.date);
      if (used >= MAX_CLIENT_BOOKINGS_PER_MONTH) {
        throw new ORPCError("TOO_MANY_REQUESTS", {
          message: `Esse WhatsApp já tem ${MAX_CLIENT_BOOKINGS_PER_MONTH} agendamentos neste mês, que é o limite pelo site. Para marcar mais, fale com a barbearia pelo WhatsApp.`,
        });
      }
      if (!await hit(`booking:ip:${clientIp(context.headers)}`, MAX_BOOKINGS_PER_IP_PER_HOUR, 60 * 60 * 1000)) {
        throw new ORPCError("TOO_MANY_REQUESTS", {
          message: "Muitos agendamentos seguidos deste aparelho. Aguarde um pouco ou fale com a barbearia.",
        });
      }
      return createAppointment({ ...input, asStaff: false });
      });
    }),

  /** Barbeiro encaixa alguém num horário livre (inclusive um que acabou de ser cancelado). */
  createByStaff: staffOnly
    .input(
      z.object({
        staffId: z.number().int(),
        date: dateSchema,
        startTime: timeSchema,
        serviceIds: serviceIdsSchema(),
        clientName: nameSchema("Informe o nome do cliente"),
        clientPhone: phoneSchema(8, "Informe o telefone"),
        notes: notesSchema,
      }),
    )
    .handler(({ input, context }) => {
      if (!isManager(context.staff.role) && context.staff.id !== input.staffId) {
        throw new ORPCError("FORBIDDEN", { message: "Você só pode encaixar na sua agenda." });
      }
      return createAppointment({ ...input, asStaff: true });
    }),

  /** Consulta pública por telefone + código. */
  lookup: base
    .input(z.object({ phone: z.string().min(8).max(20), code: z.string().min(4).max(10) }))
    .handler(async ({ input, context }) => {
      const found = await findByCodeAndPhone(
        input,
        context.headers,
        "Não encontramos esse agendamento. Confira o telefone e o código.",
      );
      return fullAppointment(found.id);
    }),

  /** Cliente cancela — o horário volta a ficar livre na hora. */
  cancelByClient: base
    .input(z.object({ phone: z.string().min(8).max(20), code: z.string().min(4).max(10) }))
    .handler(async ({ input, context }) => {
      const found = await findByCodeAndPhone(input, context.headers, "Agendamento não encontrado.");
      return withLock(`appointment:${found.id}`, async () => {
      const [current] = await db.select().from(schema.appointments).where(eq(schema.appointments.id, found.id));
      Object.assign(found, current);
      if (found.status === "cancelled") {
        throw new ORPCError("CONFLICT", { message: "Esse agendamento já está cancelado." });
      }
      if (found.status === "done") {
        throw new ORPCError("CONFLICT", { message: "Esse atendimento já foi concluído." });
      }
      await db
        .update(schema.appointments)
        .set({ status: "cancelled", cancelledBy: "client", cancelledAt: new Date() })
        .where(eq(schema.appointments.id, found.id));
      return fullAppointment(found.id);
      });
    }),

  /** Barbeiro cancela um agendamento da agenda. */
  cancelByStaff: staffOnly
    .input(z.object({ id: z.number().int() }))
    .handler(({ input, context }) => withLock(`appointment:${input.id}`, async () => {
      const [found] = await db
        .select()
        .from(schema.appointments)
        .where(eq(schema.appointments.id, input.id));
      if (!found) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado." });
      if (!isManager(context.staff.role) && found.staffId !== context.staff.id) {
        throw new ORPCError("FORBIDDEN", { message: "Esse agendamento não é da sua agenda." });
      }
      if (found.status === "cancelled") {
        throw new ORPCError("CONFLICT", { message: "Já está cancelado." });
      }
      await db
        .update(schema.appointments)
        .set({ status: "cancelled", cancelledBy: "staff", cancelledAt: new Date() })
        .where(eq(schema.appointments.id, input.id));
      return fullAppointment(input.id);
    })),

  /** Marca como concluído (entra no faturamento) ou como falta. */
  setStatus: staffOnly
    .input(z.object({ id: z.number().int(), status: z.enum(["confirmed", "done", "no_show"]) }))
    .handler(({ input, context }) => withLock(`appointment:${input.id}`, async () => {
      const [found] = await db
        .select()
        .from(schema.appointments)
        .where(eq(schema.appointments.id, input.id));
      if (!found) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado." });
      if (!isManager(context.staff.role) && found.staffId !== context.staff.id) {
        throw new ORPCError("FORBIDDEN", { message: "Esse agendamento não é da sua agenda." });
      }
      // reabrir um cancelado ocuparia de novo um horário que pode já ter sido vendido
      if (found.status === "cancelled") {
        throw new ORPCError("CONFLICT", {
          message: "Esse agendamento está cancelado. Faça um novo encaixe no horário.",
        });
      }
      await db
        .update(schema.appointments)
        .set({ status: input.status, cancelledBy: null, cancelledAt: null })
        .where(eq(schema.appointments.id, input.id));
      return fullAppointment(input.id);
    })),

  /**
   * Conclui o atendimento. Se houve serviço adicional na cadeira, os extras
   * entram como itens do agendamento e o total é recalculado (é esse total
   * que vai para o financeiro).
   */
  complete: staffOnly
    .input(
      z.object({
        id: z.number().int(),
        extras: z
          .array(
            z.object({
              serviceId: z.number().int().nullable().default(null),
              name: z.string().min(1, "Informe o nome do serviço").max(80),
              priceCents: z.number().int().min(0, "Informe o valor").max(1_000_000, "Valor alto demais."),
              durationMin: z.number().int().min(0).max(480).default(0),
            }),
          )
          .max(10)
          .default([]),
      }),
    )
    .handler(({ input, context }) => withLock(`appointment:${input.id}`, async () => {
      const [found] = await db
        .select()
        .from(schema.appointments)
        .where(eq(schema.appointments.id, input.id));
      if (!found) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado." });
      if (!isManager(context.staff.role) && found.staffId !== context.staff.id) {
        throw new ORPCError("FORBIDDEN", { message: "Esse agendamento não é da sua agenda." });
      }
      if (found.status === "cancelled") {
        throw new ORPCError("CONFLICT", { message: "Esse agendamento está cancelado." });
      }

      if (found.status === "done" && input.extras.length > 0) {
        throw new ORPCError("CONFLICT", { message: "Esse atendimento já foi concluído." });
      }

      if (input.extras.length > 0) {
        await db.insert(schema.appointmentServices).values(
          input.extras.map((extra) => ({
            appointmentId: found.id,
            serviceId: extra.serviceId ?? 0,
            name: extra.name.trim(),
            priceCents: extra.priceCents,
            durationMin: extra.durationMin,
            addedByStaff: true,
          })),
        );
      }

      const items = await servicesOf([found.id]);
      const totalCents = items.reduce((sum, item) => sum + item.priceCents, 0);
      const durationMin = items.reduce((sum, item) => sum + item.durationMin, 0);

      await db
        .update(schema.appointments)
        .set({
          status: "done",
          totalCents,
          durationMin: durationMin || found.durationMin,
          cancelledBy: null,
          cancelledAt: null,
        })
        .where(eq(schema.appointments.id, found.id));

      return fullAppointment(found.id);
    })),

  /** Agenda de um dia: agendamentos + horários livres, por barbeiro. */
  day: staffOnly
    .input(
      z.object({
        date: dateSchema,
        staffId: z.number().int().nullable().default(null),
      }),
    )
    .handler(async ({ input, context }) => {
      const settings = await getSettings();
      const now = nowInTimezone(settings.timezone);
      const visibleStaffId =
        isManager(context.staff.role) ? input.staffId : context.staff.id;

      const barbers = await db
        .select()
        .from(schema.staff)
        .where(and(eq(schema.staff.active, true), visibleStaff))
        .orderBy(asc(schema.staff.id));
      const scope = visibleStaffId
        ? barbers.filter((b) => b.id === visibleStaffId)
        : isManager(context.staff.role)
          ? barbers
          : barbers.filter((b) => b.id === context.staff.id);

      const rows = await db
        .select()
        .from(schema.appointments)
        .where(eq(schema.appointments.date, input.date))
        .orderBy(asc(schema.appointments.startTime));
      const items = await servicesOf(rows.map((r) => r.id));

      const agenda = await Promise.all(
        scope.map(async (barber) => {
          const hours = await getEffectiveDayHours(barber.id, dayOfWeekOf(input.date));
          const busy = rows
            .filter((r) => r.staffId === barber.id && r.status !== "cancelled")
            .map((r) => ({ startTime: r.startTime, endTime: r.endTime }));
          // grade livre considerando o corte mais curto ativo
          const activeServices = await db
            .select()
            .from(schema.services)
            .where(eq(schema.services.active, true));
          const shortest = activeServices.length
            ? Math.min(...activeServices.map((s) => s.durationMin))
            : 30;
          const freeSlots = buildSlots({
            date: input.date,
            hours,
            busy,
            durationMin: shortest,
            gapMin: settings.gapMin,
            stepMin: settings.slotStepMin,
            now: { date: now.date, minutes: now.minutes },
            minLeadMin: 0,
          });
          return {
            barber: { id: barber.id, name: barber.name, phone: barber.phone, role: barber.role },
            hours,
            freeSlots,
            appointments: rows
              .filter((r) => r.staffId === barber.id)
              .map((r) => ({
                ...r,
                services: items.filter((i) => i.appointmentId === r.id),
                isPast:
                  daysBetween(now.date, r.date) < 0 ||
                  (r.date === now.date && toMinutes(r.startTime) <= now.minutes),
              })),
          };
        }),
      );

      // não devolve userId, comissão nem e-mail para quem não é dono
      const safeBarbers = barbers.map((b) => ({
        id: b.id,
        name: b.name,
        phone: b.phone,
        role: b.role,
        photoUrl: b.photoUrl,
        active: b.active,
      }));
      return { date: input.date, now, agenda, barbers: safeBarbers, settings };
    }),

  /** Calendário: período limitado e escopo aplicado no servidor. */
  calendar: staffOnly.input(z.object({
    from: dateSchema,
    to: dateSchema,
    staffId: z.number().int().nullable().default(null),
  })).handler(({ input, context }) => loadCalendar(input, context.staff)),

  /** Próximos agendamentos (dias futuros). */
  upcoming: staffOnly
    .input(
      z.object({
        from: dateSchema,
        to: dateSchema,
        staffId: z.number().int().nullable().default(null),
      }),
    )
    .handler(async ({ input, context }) => {
      const targetStaffId = isManager(context.staff.role) ? input.staffId : context.staff.id;
      const conditions = [
        gte(schema.appointments.date, input.from),
        lte(schema.appointments.date, input.to),
      ];
      if (targetStaffId) conditions.push(eq(schema.appointments.staffId, targetStaffId));
      const rows = await db
        .select()
        .from(schema.appointments)
        .where(and(...conditions))
        .orderBy(asc(schema.appointments.date), asc(schema.appointments.startTime));
      const items = await servicesOf(rows.map((r) => r.id));
      const barbers = await db.select().from(schema.staff);
      return rows.map((row) => ({
        ...row,
        barberName: barbers.find((b) => b.id === row.staffId)?.name ?? "Barbeiro",
        services: items.filter((i) => i.appointmentId === row.id),
      }));
    }),
};
