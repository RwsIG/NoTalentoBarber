import {
  Ban,
  CalendarPlus,
  Check,
  Clock,
  MessageCircle,
  Phone,
  Plus,
  Search,
  UserRound,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { EmptyState, PainelLayout, PanelLoader } from "../../components/painel/layout";
import { AgendaCalendar, type CalendarView } from "../../components/painel/agenda-calendar";
import { useToast } from "../../components/ui/toast";
import {
  WEEKDAYS_SHORT,
  addDays,
  currency,
  dateBr,
  durationLabel,
  errorMessage,
  maskPhone,
  weekdayOf,
} from "../../lib/format";
import { useBarbers } from "../../queries/staff";
import {
  useCancelByStaff,
  useCompleteAppointment,
  useCreateByStaff,
  useDayAgenda,
  useSetAppointmentStatus,
  useStaffAvailability,
} from "../../queries/appointments";
import { useClients } from "../../queries/clients";
import { useActiveServices } from "../../queries/services";
import { useFinanceSummary } from "../../queries/finance";
import { parseCurrencyToCents } from "../../lib/format";

const STATUS: Record<string, { label: string; className: string }> = {
  confirmed: { label: "Confirmado", className: "border-flame/40 bg-flame/10 text-flame" },
  done: { label: "Atendido", className: "border-leaf/40 bg-leaf/10 text-leaf" },
  cancelled: { label: "Cancelado", className: "border-rust/40 bg-rust/10 text-rust" },
  no_show: { label: "Faltou", className: "border-ash/40 bg-ash/10 text-ash" },
};

export default function AgendaPage() {
  return (
    <PainelLayout title="AGENDA" subtitle="Hoje e os próximos dias, com encaixe em horário livre.">
      {(staff) => <AgendaContent role={staff.role} staffId={staff.id} />}
    </PainelLayout>
  );
}

/** Cliente escolhido na lista de clientes (chega por ?cliente=&nome=). */
function usePrefillFromUrl() {
  const [location] = useLocation();
  const [prefill, setPrefill] = useState<{ name: string; phone: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const phone = params.get("cliente");
    const name = params.get("nome");
    if (phone && name) {
      setPrefill({ name, phone });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [location]);

  return { prefill, clear: () => setPrefill(null) };
}

function AgendaContent({ role, staffId }: { role: "owner" | "barber"; staffId: number }) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [view, setView] = useState<CalendarView>("day");
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const { prefill, clear: clearPrefill } = usePrefillFromUrl();
  const [filterStaff, setFilterStaff] = useState<number | null>(null);
  const [fit, setFit] = useState<{ date: string; staffId: number | null; time: string | null } | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [completing, setCompleting] = useState<{
    id: number;
    clientName: string;
    startTime: string;
    bookedCents: number;
    services: string[];
  } | null>(null);

  const toast = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const cancel = useCancelByStaff();
  const setStatus = useSetAppointmentStatus();

  // primeiro carrega hoje para descobrir a data do servidor, depois navega a partir dela
  const base = useDayAgenda({ date: today, staffId: role === "owner" ? null : staffId });
  const serverToday = base.data?.now.date ?? today;
  const date = selectedDate ?? serverToday;
  const agenda = useDayAgenda({
    date,
    staffId: role === "owner" ? filterStaff : staffId,
  });

  const data = agenda.data;
  useEffect(() => {
    if (focusedId && data?.date === date) document.getElementById("appointment-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusedId, data, date]);

  async function doCancel(id: number) {
    try {
      await cancel.mutateAsync({ id });
      setConfirmCancelId(null);
      toast.push("Agendamento cancelado. O horário voltou a ficar livre.");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function mark(id: number, status: "done" | "no_show" | "confirmed") {
    try {
      await setStatus.mutateAsync({ id, status });
      toast.push(
        status === "done"
          ? "Atendimento concluído — entrou no financeiro."
          : status === "no_show"
            ? "Marcado como falta."
            : "Voltou para confirmado.",
      );
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  return (
    <div className="space-y-6">
      {prefill && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-flame/40 bg-flame/10 px-4 py-3">
          <p className="text-sm text-bone">
            <UserRound className="mr-1.5 inline size-4 text-flame" />
            Encaixando <span className="font-semibold">{prefill.name}</span> — escolha um horário
            livre abaixo.
          </p>
          <button type="button" onClick={clearPrefill} className="btn-ghost h-9 px-3 text-xs">
            Cancelar
          </button>
        </div>
      )}

      {role === "barber" && <MyDayCard date={date} data={data} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {role === "owner" && data && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
                onClick={() => { setFilterStaff(null); setFocusedId(null); }}
              className={`rounded-md border px-3 py-2 text-xs font-medium transition ${
                filterStaff === null
                  ? "border-flame bg-flame/15 text-bone"
                  : "border-border text-ash hover:text-bone"
              }`}
            >
              Todos
            </button>
            {data.barbers.map((barber) => (
              <button
                key={barber.id}
                type="button"
                onClick={() => { setFilterStaff(barber.id); setFocusedId(null); }}
                className={`rounded-md border px-3 py-2 text-xs font-medium transition ${
                  filterStaff === barber.id
                    ? "border-flame bg-flame/15 text-bone"
                    : "border-border text-ash hover:text-bone"
                }`}
              >
                {barber.name.split(" ")[0]}
              </button>
            ))}
          </div>
        )}
      </div>

      <AgendaCalendar
        date={date}
        today={serverToday}
        staffId={role === "owner" ? filterStaff : staffId}
        view={view}
        onView={(value) => { setView(value); setFocusedId(null); }}
        onSelect={(value) => { setSelectedDate(value); setFocusedId(null); setConfirmCancelId(null); }}
        onFit={(value, id, _name, time) => setFit({ date: value, staffId: id, time })}
        onAppointment={(value, id) => { setSelectedDate(value); setFocusedId(id); setConfirmCancelId(null); }}
      />

      {focusedId && <div id="appointment-details" className="flex scroll-mt-5 items-center justify-between"><h2 className="text-xl text-bone">DETALHES DO ATENDIMENTO</h2><button type="button" aria-label="Fechar detalhes" className="btn-ghost px-3 py-2" onClick={() => setFocusedId(null)}><X className="size-4" /></button></div>}

      {(view === "list" || focusedId !== null) && (agenda.isLoading ? (
        <PanelLoader label="Carregando agenda..." />
      ) : !data ? (
        <EmptyState text="Não foi possível carregar a agenda." />
      ) : (
        <div className="space-y-6">
          {data.agenda.map((block) => {
            if (focusedId && !block.appointments.some(a => a.id === focusedId)) return null;
            const active = block.appointments.filter((a) => a.status !== "cancelled" && (!focusedId || a.id === focusedId));
            const cancelled = block.appointments.filter((a) => a.status === "cancelled");
            const revenue = active
              .filter((a) => a.status !== "no_show")
              .reduce((sum, a) => sum + a.totalCents, 0);

            return (
              <section key={block.barber.id} className="card-base overflow-hidden">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                  <div>
                    <h2 className="text-xl text-bone">{block.barber.name}</h2>
                    <p className="text-xs text-ash">
                      {block.hours.isOpen
                        ? `${block.hours.openTime} – ${block.hours.closeTime}`
                        : block.hours.shopClosed
                          ? "Loja fechada"
                          : "Sem atendimento nesse dia"}
                      {" · "}
                      {active.length} agendamento(s)
                    </p>
                  </div>
                  <span className="text-right">
                    <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-ash">
                      Previsto
                    </span>
                    <span className="font-display text-2xl text-flame">{currency(revenue)}</span>
                  </span>
                </header>

                <div className="divide-y divide-border">
                  {active.length === 0 && (
                    <p className="px-5 py-6 text-sm text-ash">Nenhum agendamento nesse dia.</p>
                  )}
                  {active.map((appointment) => {
                    const status = STATUS[appointment.status];
                    return (
                      <div key={appointment.id} className="px-5 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2.5">
                              <span className="font-display text-2xl text-bone">
                                {appointment.startTime}
                              </span>
                              <span className="text-xs text-ash">
                                até {appointment.endTime} ·{" "}
                                {durationLabel(appointment.durationMin)}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${status?.className}`}
                              >
                                {status?.label}
                              </span>
                              {appointment.isPast && appointment.status === "confirmed" && (
                                <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-gold">
                                  já passou
                                </span>
                              )}
                            </div>
                            <p className="mt-1.5 truncate text-[15px] font-medium text-bone">
                              {appointment.clientName}
                            </p>
                            <p className="text-sm text-ash">
                              {appointment.services.map((s) => s.name).join(", ")}
                            </p>
                            {appointment.notes && (
                              <p className="mt-1 text-xs italic text-ash/80">
                                “{appointment.notes}”
                              </p>
                            )}
                          </div>

                          <div className="text-right">
                            <p className="font-display text-2xl text-flame">
                              {currency(appointment.totalCents)}
                            </p>
                            <a
                              href={`https://wa.me/${appointment.clientPhone.replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 flex items-center justify-end gap-1.5 text-xs text-ash transition hover:text-leaf"
                            >
                              <Phone className="size-3.5" /> {appointment.clientPhone}
                            </a>
                          </div>
                        </div>

                        {confirmCancelId === appointment.id ? (
                          <div className="mt-3 rounded-md border border-rust/40 bg-rust/10 p-3">
                            <p className="text-sm text-bone">
                              Cancelar {appointment.clientName} às {appointment.startTime}?
                            </p>
                            <div className="mt-3 flex gap-2">
                              <button
                                type="button"
                                onClick={() => doCancel(appointment.id)}
                                disabled={cancel.isPending}
                                className="btn-danger flex-1"
                              >
                                {cancel.isPending ? "Cancelando..." : "Sim, cancelar"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="btn-ghost flex-1"
                              >
                                Voltar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {appointment.status !== "done" && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCompleting({
                                    id: appointment.id,
                                    clientName: appointment.clientName,
                                    startTime: appointment.startTime,
                                    bookedCents: appointment.totalCents,
                                    services: appointment.services.map((s) => s.name),
                                  })
                                }
                                className="btn-ghost px-3 py-2 text-xs"
                              >
                                <Check className="size-3.5 text-leaf" /> Concluir
                              </button>
                            )}
                            {appointment.status === "confirmed" && (
                              <button
                                type="button"
                                onClick={() => mark(appointment.id, "no_show")}
                                className="btn-ghost px-3 py-2 text-xs"
                              >
                                <UserX className="size-3.5 text-ash" /> Faltou
                              </button>
                            )}
                            {appointment.status !== "confirmed" && (
                              <button
                                type="button"
                                onClick={() => mark(appointment.id, "confirmed")}
                                className="btn-ghost px-3 py-2 text-xs"
                              >
                                Reabrir
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(appointment.id)}
                              className="btn-ghost px-3 py-2 text-xs"
                            >
                              <Ban className="size-3.5 text-rust" /> Cancelar
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* horários livres para encaixe */}
                {!focusedId && <div className="border-t border-border bg-ink-3/30 px-5 py-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ash">
                    Horários livres — toque para encaixar
                  </p>
                  {block.freeSlots.length === 0 ? (
                    <p className="mt-2 text-sm text-ash/80">
                      {block.hours.isOpen
                        ? "Nenhum horário livre restante nesse dia."
                        : block.hours.shopClosed
                          ? "Loja fechada nesse dia."
                          : "Fechado nesse dia."}
                    </p>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {block.freeSlots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() =>
                            setFit({ date, staffId: block.barber.id, time: slot })
                          }
                          className="rounded-md border border-border bg-ink-2/70 px-3 py-2 text-xs font-medium text-bone transition hover:border-flame/60 hover:text-flame"
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  )}
                </div>}

                {!focusedId && cancelled.length > 0 && (
                  <div className="border-t border-border px-5 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ash">
                      Cancelados
                    </p>
                    <div className="mt-2 space-y-1">
                      {cancelled.map((appointment) => (
                        <p key={appointment.id} className="text-xs text-ash/80 line-through">
                          {appointment.startTime} — {appointment.clientName} (
                          {appointment.cancelledBy === "client" ? "pelo cliente" : "pela equipe"})
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ))}

      {completing && (
        <CompleteModal
          appointment={completing}
          onClose={() => setCompleting(null)}
        />
      )}

      {fit && (
        <FitModal
          date={fit.date}
          time={fit.time}
          staffId={fit.staffId}
          today={serverToday}
          role={role}
          myStaffId={staffId}
          prefill={prefill}
          onClose={() => {
            setFit(null);
            clearPrefill();
          }}
        />
      )}
    </div>
  );
}

function FitModal({
  date: initialDate,
  time: initialTime,
  staffId: initialStaffId,
  today,
  role,
  myStaffId,
  prefill,
  onClose,
}: {
  date: string;
  time: string | null;
  staffId: number | null;
  today: string;
  role: "owner" | "barber";
  myStaffId: number;
  prefill?: { name: string; phone: string } | null;
  onClose: () => void;
}) {
  const barbers = useBarbers();
  // barbeiro só encaixa na própria agenda; dono/admin escolhe qualquer um
  const barberOptions = useMemo(
    () => (barbers.data ?? []).filter((b) => role === "owner" || b.id === myStaffId),
    [barbers.data, role, myStaffId],
  );
  const [staffId, setStaffId] = useState<number | null>(
    role === "owner" ? initialStaffId : myStaffId,
  );
  const [date, setDate] = useState(initialDate < today ? today : initialDate);
  const [time, setTime] = useState<string | null>(initialTime);
  const barberName = barberOptions.find((b) => b.id === staffId)?.name ?? "";
  const quickDays = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);

  const [serviceIds, setServiceIds] = useState<number[]>([]);
  const [clientName, setClientName] = useState(prefill?.name ?? "");
  const [clientPhone, setClientPhone] = useState(prefill ? maskPhone(prefill.phone) : "");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [whatsappLink, setWhatsappLink] = useState("");
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState(!prefill);

  // Lista de clientes para encaixe rápido: busca por nome, sobrenome ou telefone.
  const clientList = useClients({ query: search, enabled: picking });
  const found = useMemo(() => (clientList.data?.clients ?? []).slice(0, 8), [clientList.data]);

  const services = useActiveServices();
  const create = useCreateByStaff();
  const toast = useToast();
  const availability = useStaffAvailability({
    staffId,
    date,
    serviceIds,
    enabled: serviceIds.length > 0 && staffId !== null,
  });
  const slots = availability.data?.slots ?? [];

  const chosen = (services.data ?? []).filter((s) => serviceIds.includes(s.id));
  const totalCents = chosen.reduce((sum, s) => sum + s.priceCents, 0);
  const totalMin = chosen.reduce((sum, s) => sum + s.durationMin, 0);
  const slotStillFree = !time || !availability.data ? true : availability.data.slots.includes(time);

  async function submit() {
    setError("");
    if (!staffId) return setError("Escolha o barbeiro.");
    if (serviceIds.length === 0) return setError("Escolha pelo menos um serviço.");
    if (!time) return setError("Escolha o horário.");
    if (clientName.trim().length < 2) return setError("Informe o nome do cliente.");
    if (clientPhone.replace(/\D/g, "").length < 8) return setError("Informe o telefone.");
    try {
      const result = await create.mutateAsync({
        staffId,
        date,
        startTime: time,
        serviceIds,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        notes,
      });
      setWhatsappLink(result.whatsapp.client.link);
      toast.push(`Encaixe confirmado às ${time}.`);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-5">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-xl border border-border bg-ink-2 p-5 sm:rounded-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-eyebrow">Encaixe</p>
            <h2 className="mt-1 text-2xl text-bone">
              {time ?? "--:--"} · {dateBr(date)}
            </h2>
            <p className="text-sm text-ash">{barberName || "Escolha o barbeiro"}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-md border border-border text-ash hover:text-bone"
            aria-label="Fechar"
          >
            <X className="size-4" />
          </button>
        </div>

        {whatsappLink ? (
          <div className="mt-6">
            <p className="rounded-md border border-leaf/40 bg-leaf/10 px-4 py-3 text-sm text-bone">
              Encaixe criado para {clientName}. A mensagem de confirmação já está pronta — toque
              abaixo e só dar enviar no WhatsApp dele.
            </p>
            <a
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="btn-primary mt-4 w-full"
            >
              <MessageCircle className="size-4" /> Enviar confirmação do encaixe
            </a>
            <button type="button" onClick={onClose} className="btn-ghost mt-3 w-full">
              Fechar
            </button>
          </div>
        ) : (
          <>
            <div className="mt-5">
              <p className="label-base">Barbeiro</p>
              {barbers.isLoading ? (
                <PanelLoader />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {barberOptions.map((barber) => (
                    <button
                      key={barber.id}
                      type="button"
                      disabled={role !== "owner"}
                      onClick={() => {
                        setStaffId(barber.id);
                        setTime(null);
                      }}
                      className={`rounded-md border px-3 py-2 text-sm transition ${
                        staffId === barber.id
                          ? "border-flame bg-flame/10 text-bone"
                          : "border-border bg-ink-3/50 text-ash hover:text-bone"
                      }`}
                    >
                      {barber.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5">
              <p className="label-base">Dia</p>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {quickDays.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      setDate(day);
                      setTime(null);
                    }}
                    className={`shrink-0 rounded-md border px-3 py-2 text-center text-xs transition ${
                      date === day
                        ? "border-flame bg-flame/10 text-bone"
                        : "border-border bg-ink-3/50 text-ash hover:text-bone"
                    }`}
                  >
                    <span className="block text-[10px] uppercase tracking-[0.12em]">
                      {day === today ? "Hoje" : WEEKDAYS_SHORT[weekdayOf(day)]}
                    </span>
                    <span className="block font-display text-lg leading-none">
                      {day.slice(8, 10)}/{day.slice(5, 7)}
                    </span>
                  </button>
                ))}
              </div>
              <input
                type="date"
                className="field mt-2"
                min={today}
                value={date}
                onChange={(event) => {
                  if (event.target.value) {
                    setDate(event.target.value < today ? today : event.target.value);
                    setTime(null);
                  }
                }}
                aria-label="Outra data"
              />
            </div>

            <div className="mt-5">
              <p className="label-base">Serviços</p>
              {services.isLoading ? (
                <PanelLoader />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {(services.data ?? []).map((service) => {
                    const active = serviceIds.includes(service.id);
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() =>
                          setServiceIds((prev) =>
                            prev.includes(service.id)
                              ? prev.filter((id) => id !== service.id)
                              : [...prev, service.id],
                          )
                        }
                        className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-left text-sm transition ${
                          active
                            ? "border-flame bg-flame/10 text-bone"
                            : "border-border bg-ink-3/50 text-ash hover:text-bone"
                        }`}
                      >
                        <span className="truncate">{service.name}</span>
                        <span className="whitespace-nowrap text-flame">
                          {currency(service.priceCents)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-5">
              <p className="label-base">Horário</p>
              {!staffId ? (
                <p className="text-sm text-ash">Escolha o barbeiro primeiro.</p>
              ) : serviceIds.length === 0 ? (
                <p className="text-sm text-ash">
                  Escolha os serviços para ver os horários livres{time ? ` (selecionado: ${time})` : ""}.
                </p>
              ) : availability.isLoading ? (
                <PanelLoader />
              ) : availability.data?.shopClosed ? (
                <p className="rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
                  Loja fechada nesse dia. Escolha outro dia.
                </p>
              ) : availability.data?.closed ? (
                <p className="text-sm text-ash">Esse barbeiro não atende nesse dia.</p>
              ) : slots.length === 0 ? (
                <p className="text-sm text-ash">Nenhum horário livre nesse dia.</p>
              ) : (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                  {slots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setTime(slot)}
                      className={`rounded-md border px-2 py-2 text-sm font-medium transition ${
                        time === slot
                          ? "border-flame bg-flame text-ink"
                          : "border-border bg-ink-3/50 text-bone hover:border-flame/60"
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between gap-3">
                <p className="label-base mb-0">Cliente</p>
                <button
                  type="button"
                  onClick={() => setPicking((v) => !v)}
                  className="text-xs font-semibold uppercase tracking-[0.12em] text-flame"
                >
                  {picking ? "Digitar na mão" : "Buscar na lista"}
                </button>
              </div>

              {picking && (
                <div className="mt-2 rounded-md border border-border bg-ink-3/40 p-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ash" />
                    <input
                      className="field pl-10"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Nome, sobrenome ou telefone"
                      autoComplete="off"
                    />
                  </div>
                  <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                    {clientList.isLoading ? (
                      <p className="py-3 text-center text-xs text-ash">Carregando...</p>
                    ) : found.length === 0 ? (
                      <p className="py-3 text-center text-xs text-ash">
                        {search
                          ? "Nenhum cliente com esse nome ou telefone."
                          : "Nenhum cliente na lista ainda."}
                      </p>
                    ) : (
                      found.map((client) => (
                        <button
                          key={client.key}
                          type="button"
                          onClick={() => {
                            setClientName(client.name);
                            setClientPhone(maskPhone(client.phone));
                            setPicking(false);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-md border border-border bg-ink-2/70 px-3 py-2.5 text-left transition hover:border-flame/60"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-bone">
                              {client.firstName}{" "}
                              <span className="text-ash">{client.lastName}</span>
                            </span>
                            <span className="block truncate text-xs text-ash">{client.phone}</span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-display text-lg leading-none text-flame">
                              {client.visits}
                            </span>
                            <span className="block text-[10px] uppercase tracking-[0.12em] text-ash">
                              {client.visits === 1 ? "corte" : "cortes"}
                            </span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 grid gap-4">
              <div>
                <label className="label-base" htmlFor="fit-name">
                  Nome do cliente
                </label>
                <input
                  id="fit-name"
                  className="field"
                  value={clientName}
                  onChange={(event) => setClientName(event.target.value)}
                  placeholder="Nome"
                />
              </div>
              <div>
                <label className="label-base" htmlFor="fit-phone">
                  WhatsApp
                </label>
                <input
                  id="fit-phone"
                  className="field"
                  value={clientPhone}
                  onChange={(event) => setClientPhone(maskPhone(event.target.value))}
                  placeholder="(11) 91234-5678"
                  inputMode="tel"
                />
              </div>
              <div>
                <label className="label-base" htmlFor="fit-notes">
                  Observação
                </label>
                <input
                  id="fit-notes"
                  className="field"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Opcional"
                />
              </div>
            </div>

            {serviceIds.length > 0 && (
              <div className="mt-4 flex items-center justify-between rounded-md border border-border bg-ink-3/50 px-4 py-3">
                <span className="flex items-center gap-2 text-xs text-ash">
                  <Clock className="size-3.5 text-flame" /> {durationLabel(totalMin)}
                </span>
                <span className="font-display text-2xl text-flame">{currency(totalCents)}</span>
              </div>
            )}

            {!slotStillFree && (
              <p className="mt-3 rounded-md border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold">
                Com esses serviços o atendimento não cabe nesse horário. Ajuste os serviços ou
                escolha outro horário.
              </p>
            )}

            {error && (
              <p className="mt-3 rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={submit}
              disabled={create.isPending || !slotStillFree}
              className="btn-primary mt-5 w-full"
            >
              {create.isPending ? (
                "Encaixando..."
              ) : (
                <>
                  <CalendarPlus className="size-4" /> Confirmar encaixe
                </>
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Antes de concluir, pergunta se houve serviço adicional na cadeira.
 * Os extras entram no agendamento e o total recalculado é o que vai
 * para o financeiro.
 */
function CompleteModal({
  appointment,
  onClose,
}: {
  appointment: {
    id: number;
    clientName: string;
    startTime: string;
    bookedCents: number;
    services: string[];
  };
  onClose: () => void;
}) {
  const [step, setStep] = useState<"ask" | "extras">("ask");
  const [extraIds, setExtraIds] = useState<number[]>([]);
  const [customName, setCustomName] = useState("");
  const [customValue, setCustomValue] = useState("");
  const [error, setError] = useState("");

  const services = useActiveServices();
  const complete = useCompleteAppointment();
  const toast = useToast();

  const chosen = (services.data ?? []).filter((s) => extraIds.includes(s.id));
  const customCents = parseCurrencyToCents(customValue);
  const hasCustom = customName.trim().length > 0 || customCents > 0;
  const extrasCents = chosen.reduce((sum, s) => sum + s.priceCents, 0) + (hasCustom ? customCents : 0);
  const totalCents = appointment.bookedCents + extrasCents;

  async function finish(withExtras: boolean) {
    setError("");
    const extras = withExtras
      ? [
          ...chosen.map((s) => ({
            serviceId: s.id,
            name: s.name,
            priceCents: s.priceCents,
            durationMin: s.durationMin,
          })),
          ...(hasCustom
            ? [
                {
                  serviceId: null,
                  name: customName.trim() || "Serviço adicional",
                  priceCents: customCents,
                  durationMin: 0,
                },
              ]
            : []),
        ]
      : [];
    if (withExtras && extras.length === 0) {
      return setError("Escolha um serviço da lista ou descreva o serviço adicional.");
    }
    if (withExtras && hasCustom && customCents <= 0) {
      return setError("Informe o valor do serviço adicional.");
    }
    try {
      await complete.mutateAsync({ id: appointment.id, extras });
      toast.push(
        extras.length > 0
          ? `Atendimento concluído com adicional — ${currency(totalCents)} no financeiro.`
          : "Atendimento concluído — entrou no financeiro.",
      );
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-5">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-xl border border-border bg-ink-2 p-5 sm:rounded-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-eyebrow">Concluir atendimento</p>
            <h2 className="mt-1 text-2xl text-bone">{appointment.clientName}</h2>
            <p className="text-sm text-ash">
              {appointment.startTime} · {appointment.services.join(", ")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-md border border-border text-ash hover:text-bone"
            aria-label="Fechar"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between rounded-md border border-border bg-ink-3/50 px-4 py-3">
          <span className="text-xs text-ash">O cliente havia marcado</span>
          <span className="font-display text-2xl text-bone">
            {currency(appointment.bookedCents)}
          </span>
        </div>

        {step === "ask" ? (
          <>
            <p className="mt-5 text-[15px] text-bone">
              Houve algum serviço adicional que não estava marcado?
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setStep("extras")}
                className="btn-ghost py-3"
                disabled={complete.isPending}
              >
                <Plus className="size-4 text-flame" /> Sim, adicionar
              </button>
              <button
                type="button"
                onClick={() => finish(false)}
                className="btn-primary py-3"
                disabled={complete.isPending}
              >
                {complete.isPending ? (
                  "Concluindo..."
                ) : (
                  <>
                    <Check className="size-4" /> Não, concluir
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mt-5">
              <p className="label-base">Serviços adicionais</p>
              {services.isLoading ? (
                <PanelLoader />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {(services.data ?? []).map((service) => {
                    const active = extraIds.includes(service.id);
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() =>
                          setExtraIds((prev) =>
                            prev.includes(service.id)
                              ? prev.filter((id) => id !== service.id)
                              : [...prev, service.id],
                          )
                        }
                        className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-left text-sm transition ${
                          active
                            ? "border-flame bg-flame/10 text-bone"
                            : "border-border bg-ink-3/50 text-ash hover:text-bone"
                        }`}
                      >
                        <span className="truncate">{service.name}</span>
                        <span className="whitespace-nowrap text-flame">
                          {currency(service.priceCents)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_140px]">
              <div>
                <label className="label-base" htmlFor="extra-name">
                  Outro serviço (opcional)
                </label>
                <input
                  id="extra-name"
                  className="field"
                  value={customName}
                  onChange={(event) => setCustomName(event.target.value)}
                  placeholder="Ex.: pigmentação"
                />
              </div>
              <div>
                <label className="label-base" htmlFor="extra-value">
                  Valor
                </label>
                <input
                  id="extra-value"
                  className="field"
                  value={customValue}
                  onChange={(event) => setCustomValue(event.target.value)}
                  placeholder="R$ 0,00"
                  inputMode="decimal"
                />
              </div>
            </div>

            <div className="mt-4 space-y-1.5 rounded-md border border-border bg-ink-3/50 px-4 py-3 text-sm">
              <div className="flex justify-between text-ash">
                <span>Marcado</span>
                <span>{currency(appointment.bookedCents)}</span>
              </div>
              <div className="flex justify-between text-ash">
                <span>Adicionais</span>
                <span>{currency(extrasCents)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2">
                <span className="text-bone">Total do atendimento</span>
                <span className="font-display text-2xl text-flame">{currency(totalCents)}</span>
              </div>
            </div>

            {error && (
              <p className="mt-3 rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
                {error}
              </p>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setStep("ask")}
                className="btn-ghost flex-1"
                disabled={complete.isPending}
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => finish(true)}
                className="btn-primary flex-1"
                disabled={complete.isPending}
              >
                {complete.isPending ? "Concluindo..." : "Concluir atendimento"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Cabeçalho exclusivo do barbeiro: resumo do próprio dia e comissão. */
function MyDayCard({
  date,
  data,
}: {
  date: string;
  data: ReturnType<typeof useDayAgenda>["data"];
}) {
  const finance = useFinanceSummary({ from: date, to: date, staffId: null });
  const block = data?.agenda[0];
  const active = (block?.appointments ?? []).filter((a) => a.status !== "cancelled");
  const doneList = active.filter((a) => a.status === "done");
  const doneCents = doneList.reduce((sum, a) => sum + a.totalCents, 0);
  const nextOne = active.find((a) => a.status === "confirmed" && !a.isPast);
  const pct = finance.data?.myCommissionPct ?? 0;
  /** Comissão que o barbeiro paga para a loja sobre o que faturou. */
  const commissionCents = finance.data?.myCommissionCents ?? Math.round((doneCents * pct) / 100);
  /** Lucro do dia: o que faturou menos a comissão da loja. */
  const profitCents = (finance.data?.myRevenueCents ?? doneCents) - commissionCents;

  return (
    <section className="card-base overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <p className="text-eyebrow">Meu dia</p>
          <h2 className="mt-1 text-2xl text-bone">{block?.barber.name ?? "Minha agenda"}</h2>
        </div>
        <p className="text-sm text-ash">
          {nextOne ? (
            <>
              Próximo: <span className="text-bone">{nextOne.startTime}</span> · {nextOne.clientName}
            </>
          ) : (
            "Nenhum atendimento pendente hoje."
          )}
        </p>
      </header>

      <div className="grid gap-px bg-border sm:grid-cols-5">
        <MyStat label="Agendados" value={String(active.length)} />
        <MyStat label="Atendidos" value={String(doneList.length)} />
        <MyStat label="Faturei" value={currency(doneCents)} accent />
        <MyStat
          label={`Comissão a pagar (${pct}%)`}
          value={finance.isLoading ? "..." : currency(commissionCents)}
        />
        <MyStat
          label="Lucro do dia"
          value={finance.isLoading ? "..." : currency(profitCents)}
          accent
        />
      </div>
    </section>
  );
}

function MyStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="bg-ink-2/40 px-5 py-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ash">{label}</p>
      <p className={`font-display text-2xl ${accent ? "text-flame" : "text-bone"}`}>{value}</p>
    </div>
  );
}
