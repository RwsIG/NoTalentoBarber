/**
 * Tudo que envolve data/hora da barbearia acontece aqui, sempre no fuso configurado
 * (padrão America/Sao_Paulo). O servidor é a única fonte de verdade: o cliente nunca
 * decide se um horário já passou.
 */

export type DayHours = {
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  breakStart: string | null;
  breakEnd: string | null;
  /** true quando a barbearia inteira está fechada nesse dia da semana. */
  shopClosed?: boolean;
  slotStepMin?: number | null;
};

export type Busy = { startTime: string; endTime: string };

/** "HH:MM" -> minutos desde a meia-noite. */
export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Minutos desde a meia-noite -> "HH:MM". */
export function toTime(minutes: number): string {
  const clamped = Math.max(0, minutes);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Data e hora atuais no fuso da barbearia. */
export function nowInTimezone(timezone: string): {
  date: string;
  time: string;
  minutes: number;
  dayOfWeek: number;
} {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  const hour = get("hour") === "24" ? "00" : get("hour");
  const time = `${hour}:${get("minute")}`;
  return { date, time, minutes: toMinutes(time), dayOfWeek: dayOfWeekOf(date) };
}

/** Dia da semana (0 = domingo) de uma data "YYYY-MM-DD". */
export function dayOfWeekOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

/** Soma dias a uma data "YYYY-MM-DD". */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const base = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** Diferença em dias entre duas datas "YYYY-MM-DD" (b - a). */
export function daysBetween(a: string, b: string): number {
  const parse = (value: string) => {
    const [y, m, d] = value.split("-").map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  return Math.round((parse(b) - parse(a)) / 86_400_000);
}

export const WEEKDAY_NAMES = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
] as const;

/** Formata "YYYY-MM-DD" como "18/08/2026". */
export function formatDateBr(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Gera os horários disponíveis de um dia.
 *
 * Regras:
 * - o corte tem de caber inteiro dentro do horário de funcionamento;
 * - não pode cair na pausa (almoço);
 * - entre dois cortes tem de haver o intervalo configurado (`gapMin`);
 * - horário que já passou nunca aparece (para cliente nem para barbeiro) —
 *   quando um agendamento é cancelado o horário volta a ficar livre na hora,
 *   mas se o horário já passou ele só reaparece no dia seguinte.
 */
export function buildSlots(options: {
  date: string;
  hours: DayHours;
  busy: Busy[];
  durationMin: number;
  gapMin: number;
  stepMin: number;
  /** Data/hora atual no fuso da barbearia. */
  now: { date: string; minutes: number };
  /** Antecedência mínima em minutos (0 para o barbeiro encaixar). */
  minLeadMin: number;
}): string[] {
  const { date, hours, busy, durationMin, gapMin, stepMin, now, minLeadMin } = options;
  if (!hours.isOpen) return [];
  if (daysBetween(now.date, date) < 0) return [];

  const open = toMinutes(hours.openTime);
  const close = toMinutes(hours.closeTime);
  const step = Math.max(5, hours.slotStepMin ?? stepMin);
  const duration = Math.max(5, durationMin);
  const isToday = date === now.date;
  const earliest = isToday ? now.minutes + Math.max(0, minLeadMin) : 0;

  const breaks: Array<[number, number]> = [];
  if (hours.breakStart && hours.breakEnd) {
    breaks.push([toMinutes(hours.breakStart), toMinutes(hours.breakEnd)]);
  }

  const taken = busy.map((b) => [toMinutes(b.startTime), toMinutes(b.endTime)] as const);

  const slots: string[] = [];
  for (let start = open; start + duration <= close; start += step) {
    const end = start + duration;
    if (start < earliest) continue;
    if (breaks.some(([bs, be]) => overlaps(start, end, bs, be))) continue;
    // exige o intervalo configurado entre um corte e outro
    const conflict = taken.some(([ts, te]) => overlaps(start - gapMin, end + gapMin, ts, te));
    if (conflict) continue;
    slots.push(toTime(start));
  }
  return slots;
}

/** Gera um código curto e legível para o cliente cancelar/consultar. */
export function generateCode(): string {
  // alfabeto sem letras parecidas; sorteio criptográfico (Math.random é previsível)
  const alphabet = "ACDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

/** Normaliza telefone para dígitos (formato WhatsApp: 55 + DDD + número). */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 11) return `55${digits}`;
  return digits;
}

export function formatCurrencyBr(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
