import { ORPCError } from "@orpc/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { base } from "../__core/app";
import { db } from "../lib/db";
import * as schema from "../database/schema";
import { getSettings, getShopHours, resolveDayHours } from "../lib/shop";
import { nowInTimezone } from "../lib/time";
import { imagePathSchema } from "../lib/security";
import { ownerOnly, staffOnly } from "../middleware/auth";
import { isManager } from "../lib/roles";

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:MM");

const dayHoursSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  isOpen: z.boolean(),
  openTime: timeSchema,
  closeTime: timeSchema,
  breakStart: timeSchema.nullable(),
  breakEnd: timeSchema.nullable(),
});

function assertRange(openTime: string, closeTime: string) {
  if (openTime >= closeTime) {
    throw new ORPCError("BAD_REQUEST", {
      message: "O horário de fechamento tem de ser depois do de abertura.",
    });
  }
}

/** Configuração, horários de funcionamento e informações públicas da barbearia. */
export const shop = {
  /** Dados públicos usados na landing e no agendamento. */
  info: base.handler(async () => {
    const settings = await getSettings();
    const hours = await getShopHours();
    const now = nowInTimezone(settings.timezone);
    /** Banco local (arquivo) = site de teste. Em produção (Turso) é sempre false. */
    const testSite = (process.env.DATABASE_URL ?? "").startsWith("file:");
    return { settings, hours, now, testSite };
  }),

  /** Hora atual segundo o servidor (fonte de verdade para o que já passou). */
  now: base.handler(async () => {
    const settings = await getSettings();
    return nowInTimezone(settings.timezone);
  }),

  settings: staffOnly.handler(async () => {
    const settings = await getSettings();
    const hours = await getShopHours();
    return { settings, hours };
  }),

  updateSettings: ownerOnly
    .input(
      z.object({
        shopName: z.string().min(1).max(80),
        shopPhone: z.string().max(20).regex(/^[\d\s()+\-]*$/, "Telefone inválido.").default(""),
        address: z.string().max(200).default(""),
        instagram: z.string().max(100).regex(/^@?[A-Za-z0-9._]{0,30}$/, "Instagram inválido. Use só o @ do perfil.").default(""),
        logoUrl: imagePathSchema.nullable().default(null),
        heroPhotoUrl: imagePathSchema.nullable().default(null),
        hoursPhoto1Url: imagePathSchema.nullable().default(null),
        hoursPhoto2Url: imagePathSchema.nullable().default(null),
        hoursPhoto3Url: imagePathSchema.nullable().default(null),
        hoursPhoto4Url: imagePathSchema.nullable().default(null),
        hoursPhoto5Url: imagePathSchema.nullable().default(null),
        hoursPhoto6Url: imagePathSchema.nullable().default(null),
        gapMin: z.number().int().min(0).max(120),
        slotStepMin: z.number().int().min(5).max(120),
        minLeadMin: z.number().int().min(0).max(1440),
        maxAdvanceDays: z.number().int().min(1).max(365),
      }),
    )
    .handler(async ({ input }) => {
      await getSettings();
      const [updated] = await db
        .update(schema.settings)
        .set(input)
        .where(eq(schema.settings.id, 1))
        .returning();
      return updated;
    }),

  /** Salva os horários de funcionamento da barbearia (7 dias). */
  updateShopHours: ownerOnly
    .input(z.object({ days: z.array(dayHoursSchema).length(7) }))
    .handler(async ({ input }) => {
      await getShopHours();
      for (const day of input.days) {
        if (day.isOpen) assertRange(day.openTime, day.closeTime);
        await db
          .update(schema.businessHours)
          .set({
            isOpen: day.isOpen,
            openTime: day.openTime,
            closeTime: day.closeTime,
            breakStart: day.breakStart,
            breakEnd: day.breakEnd,
          })
          .where(
            and(
              isNull(schema.businessHours.staffId),
              eq(schema.businessHours.dayOfWeek, day.dayOfWeek),
            ),
          );
      }
      return getShopHours();
    }),

  /** Horário próprio de um funcionário (vazio = segue o da barbearia). */
  staffHours: staffOnly
    .input(z.object({ staffId: z.number().int() }))
    .handler(async ({ input, context }) => {
      if (!isManager(context.staff.role) && context.staff.id !== input.staffId) {
        throw new ORPCError("FORBIDDEN", { message: "Você só pode ver o seu horário." });
      }
      const own = await db
        .select()
        .from(schema.businessHours)
        .where(eq(schema.businessHours.staffId, input.staffId))
        .orderBy(asc(schema.businessHours.dayOfWeek));
      const shopHours = await getShopHours();
      const effective = Array.from({ length: 7 }, (_, day) => resolveDayHours(
        shopHours.find((row) => row.dayOfWeek === day), own.find((row) => row.dayOfWeek === day),
      ));
      return { custom: own, effective, usesShopHours: own.length === 0, slotStepMin: own[0]?.slotStepMin ?? null };
    }),

  /** Define (ou remove) o horário próprio de um funcionário. */
  updateStaffHours: ownerOnly
    .input(
      z.object({
        staffId: z.number().int(),
        useShopHours: z.boolean(),
        days: z.array(dayHoursSchema).length(7).optional(),
        slotStepMin: z.number().int().min(5).max(120).nullable().optional(),
      }),
    )
    .handler(async ({ input }) => {
      const [member] = await db.select({ id: schema.staff.id }).from(schema.staff).where(eq(schema.staff.id, input.staffId));
      if (!member) throw new ORPCError("NOT_FOUND", { message: "Funcionário não encontrado." });
      const remove = db.delete(schema.businessHours).where(eq(schema.businessHours.staffId, input.staffId));
      if (input.useShopHours) {
        await remove;
      } else {
        if (!input.days || new Set(input.days.map(day => day.dayOfWeek)).size !== 7) {
          throw new ORPCError("BAD_REQUEST", { message: "Preencha os sete dias do horário próprio." });
        }
        for (const day of input.days) {
          if (day.isOpen) assertRange(day.openTime, day.closeTime);
        }
        const insert = db.insert(schema.businessHours).values(input.days.map((day) => ({
          ...day, staffId: input.staffId, slotStepMin: input.slotStepMin ?? null,
        })));
        await db.batch([remove, insert]);
      }
      return { ok: true };
    }),
};
