import { and, eq, isNull } from "drizzle-orm";
import { db } from "./db";
import * as schema from "../database/schema";
import type { DayHours } from "./time";
import { withLock } from "./security";

/** Configuração da barbearia (cria a linha padrão na primeira chamada). */
export function getSettings() {
  return loadSettings();
}

async function loadSettings() {
  const [ready] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  if (ready) return ready;
  return withLock("settings-init", async () => {
  const [existing] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  if (existing) return existing;
  const [created] = await db.insert(schema.settings).values({ id: 1 }).returning();
  return created;
  });
}

/** Horário da barbearia por dia da semana (cria os padrões na primeira chamada). */
export function getShopHours() {
  return loadShopHours();
}

async function loadShopHours() {
  const ready = await db.select().from(schema.businessHours).where(isNull(schema.businessHours.staffId));
  if (ready.length === 7) return ready.sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  return withLock("hours-init", async () => {
  const rows = await db
    .select()
    .from(schema.businessHours)
    .where(isNull(schema.businessHours.staffId));
  if (rows.length === 7) return rows.sort((a, b) => a.dayOfWeek - b.dayOfWeek);

  const missing = Array.from({ length: 7 }, (_, day) => day).filter(
    (day) => !rows.some((r) => r.dayOfWeek === day),
  );
  if (missing.length > 0) {
    await db.insert(schema.businessHours).values(
      missing.map((day) => ({
        staffId: null,
        dayOfWeek: day,
        isOpen: day !== 0,
        openTime: day === 6 ? "08:00" : "09:00",
        closeTime: day === 6 ? "18:00" : "19:30",
        breakStart: day === 6 ? null : "12:00",
        breakEnd: day === 6 ? null : "13:00",
      })),
    );
  }
  const all = await db
    .select()
    .from(schema.businessHours)
    .where(isNull(schema.businessHours.staffId));
  return all.sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  });
}

/**
 * Horário efetivo de um funcionário num dia: usa o horário próprio dele
 * quando existir, senão o da barbearia.
 */
export async function getEffectiveDayHours(staffId: number, dayOfWeek: number): Promise<DayHours> {
  const [own] = await db
    .select()
    .from(schema.businessHours)
    .where(
      and(eq(schema.businessHours.staffId, staffId), eq(schema.businessHours.dayOfWeek, dayOfWeek)),
    );
  if (own) {
    return {
      isOpen: own.isOpen,
      openTime: own.openTime,
      closeTime: own.closeTime,
      breakStart: own.breakStart,
      breakEnd: own.breakEnd,
    };
  }
  const shop = await getShopHours();
  const day = shop.find((h) => h.dayOfWeek === dayOfWeek);
  return {
    isOpen: day?.isOpen ?? false,
    openTime: day?.openTime ?? "09:00",
    closeTime: day?.closeTime ?? "19:00",
    breakStart: day?.breakStart ?? null,
    breakEnd: day?.breakEnd ?? null,
  };
}
