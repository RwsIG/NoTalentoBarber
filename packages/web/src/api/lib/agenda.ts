import { ORPCError } from "@orpc/server";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import * as schema from "../database/schema";
import { db } from "./db";
import { getShopHours, getSettings, resolveDayHours } from "./shop";
import { addDays, buildSlots, dayOfWeekOf, daysBetween, nowInTimezone, toMinutes, type DayHours } from "./time";
import { isManager, visibleStaff } from "./roles";

/** One database range read for the calendar; permission scope enforced server-side. */
export async function loadCalendar(input: { from: string; to: string; staffId: number | null }, member: { id: number; role: string }) {
  const length = daysBetween(input.from, input.to);
  if (!Number.isFinite(length) || length < 0 || length > 41) {
    throw new ORPCError("BAD_REQUEST", { message: "Escolha um período de até 42 dias." });
  }
  const settings = await getSettings();
  const now = nowInTimezone(settings.timezone);
  const target = isManager(member.role) ? input.staffId : member.id;
  const allStaff = await db.select().from(schema.staff).where(and(eq(schema.staff.active, true), visibleStaff)).orderBy(asc(schema.staff.id));
  const scope = target ? allStaff.filter(b => b.id === target) : allStaff;
  const barbers = scope.map(b => ({ id: b.id, name: b.name, photoUrl: b.photoUrl, role: b.role }));
  const rows = scope.length ? await db.select().from(schema.appointments).where(and(
    gte(schema.appointments.date, input.from), lte(schema.appointments.date, input.to),
    inArray(schema.appointments.staffId, scope.map(b => b.id)),
  )).orderBy(asc(schema.appointments.date), asc(schema.appointments.startTime)) : [];
  const items = rows.length ? await db.select().from(schema.appointmentServices)
    .where(inArray(schema.appointmentServices.appointmentId, rows.map(r => r.id))) : [];
  const services = await db.select().from(schema.services).where(eq(schema.services.active, true));
  const shortest = services.length ? Math.min(...services.map(s => s.durationMin)) : 30;
  // Resolve todos os horários em duas leituras, sem uma consulta por dia/profissional.
  const shopHours = await getShopHours();
  const ownHours = scope.length ? await db.select().from(schema.businessHours)
    .where(inArray(schema.businessHours.staffId, scope.map(b => b.id))) : [];
  const effectiveHours = new Map<string, DayHours>();
  for (const barber of scope) for (let weekday = 0; weekday < 7; weekday++) {
    const own = ownHours.find(h => h.staffId === barber.id && h.dayOfWeek === weekday);
    effectiveHours.set(`${barber.id}:${weekday}`, resolveDayHours(shopHours.find(h => h.dayOfWeek === weekday), own));
  }
  const days = Array.from({ length: length + 1 }, (_, index) => {
    const date = addDays(input.from, index);
    const agenda = scope.map(barber => {
      const hours = effectiveHours.get(`${barber.id}:${dayOfWeekOf(date)}`)!;
      const appointments = rows.filter(r => r.date === date && r.staffId === barber.id).map(r => ({
        ...r, services: items.filter(i => i.appointmentId === r.id),
        isPast: date < now.date || (date === now.date && toMinutes(r.startTime) <= now.minutes),
      }));
      const busy = appointments.filter(r => r.status !== "cancelled").map(r => ({ startTime: r.startTime, endTime: r.endTime }));
      const freeSlots = buildSlots({ date, hours, busy, durationMin: shortest, gapMin: settings.gapMin,
        stepMin: settings.slotStepMin, now: { date: now.date, minutes: now.minutes }, minLeadMin: 0 });
      return { barber: barbers.find(b => b.id === barber.id)!, hours, appointments, freeSlots };
    });
    const shopDay = shopHours.find(h => h.dayOfWeek === dayOfWeekOf(date));
    return { date, agenda, shopClosed: !shopDay?.isOpen };
  });
  return { days, barbers, now, settings };
}