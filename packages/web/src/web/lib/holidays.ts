/**
 * Feriados e datas especiais mostrados na agenda da equipe (só aviso visual —
 * não muda o horário da loja; quem abre ou fecha continua sendo "Horários").
 * Lista pensada para Louveira/SP: nacionais + estadual de SP + municipais.
 */

export type HolidayTheme = "feriado" | "natal" | "ano-novo" | "carnaval" | "pascoa" | "brasil";

export type Holiday = {
  date: string;
  name: string;
  kind: "Feriado nacional" | "Feriado estadual" | "Feriado municipal" | "Ponto facultativo" | "Data especial";
  theme: HolidayTheme;
};

/** Cor de cada tema. "feriado" é o azul padrão; os outros são temáticos. */
export const HOLIDAY_COLORS: Record<HolidayTheme, { main: string; second: string }> = {
  feriado: { main: "#4ea8ff", second: "#4ea8ff" },
  natal: { main: "#e5484d", second: "#3fa34d" },
  "ano-novo": { main: "#f2c94c", second: "#c7ccd1" },
  carnaval: { main: "#d55cf0", second: "#22c7c7" },
  pascoa: { main: "#b69cff", second: "#f7b2d0" },
  brasil: { main: "#2fb36d", second: "#f2c94c" },
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function shift(base: Date, days: number): string {
  const d = new Date(base.getTime() + days * 86_400_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const cache = new Map<number, Map<string, Holiday>>();

function holidaysOf(year: number): Map<string, Holiday> {
  const hit = cache.get(year);
  if (hit) return hit;
  const fixed = (md: string, name: string, kind: Holiday["kind"], theme: HolidayTheme = "feriado"): Holiday => ({
    date: `${year}-${md}`,
    name,
    kind,
    theme,
  });
  const e = easter(year);
  const list: Holiday[] = [
    fixed("01-01", "Ano Novo", "Feriado nacional", "ano-novo"),
    fixed("01-20", "São Sebastião (padroeiro)", "Feriado municipal"),
    fixed("03-21", "Aniversário de Louveira", "Feriado municipal"),
    fixed("04-21", "Tiradentes", "Feriado nacional"),
    fixed("05-01", "Dia do Trabalho", "Feriado nacional"),
    fixed("07-09", "Revolução Constitucionalista", "Feriado estadual"),
    fixed("09-07", "Independência do Brasil", "Feriado nacional", "brasil"),
    fixed("10-12", "Nossa Senhora Aparecida", "Feriado nacional"),
    fixed("11-02", "Finados", "Feriado nacional"),
    fixed("11-15", "Proclamação da República", "Feriado nacional", "brasil"),
    fixed("11-20", "Consciência Negra", "Feriado nacional"),
    fixed("12-24", "Véspera de Natal", "Data especial", "natal"),
    fixed("12-25", "Natal", "Feriado nacional", "natal"),
    fixed("12-31", "Véspera de Ano Novo", "Data especial", "ano-novo"),
    { date: shift(e, -48), name: "Carnaval", kind: "Ponto facultativo", theme: "carnaval" },
    { date: shift(e, -47), name: "Carnaval", kind: "Ponto facultativo", theme: "carnaval" },
    { date: shift(e, -2), name: "Sexta-feira Santa", kind: "Feriado nacional", theme: "pascoa" },
    { date: shift(e, 0), name: "Páscoa", kind: "Data especial", theme: "pascoa" },
    { date: shift(e, 60), name: "Corpus Christi", kind: "Feriado municipal" },
  ];
  const map = new Map(list.map((h) => [h.date, h]));
  cache.set(year, map);
  return map;
}

/** Feriado ou data especial de um dia "AAAA-MM-DD", se houver. */
export function holidayOf(date: string): Holiday | null {
  const year = Number(date.slice(0, 4));
  if (!Number.isFinite(year)) return null;
  return holidaysOf(year).get(date) ?? null;
}
