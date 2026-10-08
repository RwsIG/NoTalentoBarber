import { formatCurrencyBr, formatDateBr, normalizePhone, WEEKDAY_NAMES, dayOfWeekOf } from "./time";

export type ConfirmationData = {
  shopName: string;
  clientName: string;
  clientPhone: string;
  barberName: string;
  barberPhone: string;
  date: string;
  startTime: string;
  endTime: string;
  services: Array<{ name: string; priceCents: number }>;
  totalCents: number;
  code: string;
  cancelled?: boolean;
  /** true quando o atendimento foi um encaixe feito pela equipe. */
  fitIn?: boolean;
};

function buildText(data: ConfirmationData, audience: "client" | "barber"): string {
  const list = data.services.map((s) => `• ${s.name} — ${formatCurrencyBr(s.priceCents)}`).join("\n");
  const weekday = WEEKDAY_NAMES[dayOfWeekOf(data.date)];
  const header = data.cancelled
    ? `❌ *Agendamento CANCELADO* — ${data.shopName}`
    : audience === "client"
      ? data.fitIn
        ? `✅ *Encaixe confirmado* — ${data.shopName}`
        : `✅ *Agendamento confirmado* — ${data.shopName}`
      : data.fitIn
        ? `✂️ *Encaixe feito* — ${data.shopName}`
        : `✂️ *Novo agendamento* — ${data.shopName}`;

  const intro =
    data.fitIn && !data.cancelled && audience === "client"
      ? "Conseguimos seu encaixe! Está tudo certo:"
      : undefined;

  return [
    header,
    "",
    ...(intro ? [intro, ""] : []),
    `*Cliente:* ${data.clientName}`,
    `*Telefone:* ${data.clientPhone}`,
    `*Barbeiro:* ${data.barberName}`,
    `*Data:* ${weekday}, ${formatDateBr(data.date)}`,
    `*Horário:* ${data.startTime} às ${data.endTime}`,
    "",
    "*Serviços:*",
    list,
    `*Total: ${formatCurrencyBr(data.totalCents)}*`,
    "",
    `*Código do agendamento:* ${data.code}`,
    data.cancelled ? "" : "Para consultar ou cancelar, use o código no site.",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

/** Mensagens e links wa.me prontos para o cliente e para o barbeiro. */
export function buildWhatsappMessages(data: ConfirmationData) {
  const clientText = buildText(data, "client");
  const barberText = buildText(data, "barber");
  return {
    client: {
      phone: normalizePhone(data.clientPhone),
      text: clientText,
      link: `https://wa.me/${normalizePhone(data.clientPhone)}?text=${encodeURIComponent(clientText)}`,
    },
    barber: {
      phone: data.barberPhone ? normalizePhone(data.barberPhone) : "",
      text: barberText,
      link: data.barberPhone
        ? `https://wa.me/${normalizePhone(data.barberPhone)}?text=${encodeURIComponent(barberText)}`
        : "",
    },
  };
}
