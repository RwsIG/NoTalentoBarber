import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  MessageCircle,
  Scissors,
  User,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { Loader, SiteFooter, SiteHeader } from "../components/site/shell";
import {
  currency,
  dateBr,
  dateShort,
  durationLabel,
  errorMessage,
  maskPhone,
  relativeDayLabel,
  WEEKDAYS_SHORT,
  weekdayOf,
} from "../lib/format";
import { useAvailability, useCreateAppointment, useOpenDays } from "../queries/appointments";
import { useActiveServices } from "../queries/services";
import { useShopInfo } from "../queries/shop";
import { useBarbers } from "../queries/staff";

type Confirmed = Awaited<ReturnType<ReturnType<typeof useCreateAppointment>["mutateAsync"]>>;

const STEP_LABELS = ["Serviços", "Barbeiro", "Data e hora", "Seus dados"];

export default function AgendarPage() {
  const [step, setStep] = useState(0);
  const [serviceIds, setServiceIds] = useState<number[]>([]);
  const [staffId, setStaffId] = useState<number | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);

  const info = useShopInfo();
  const services = useActiveServices();
  const barbers = useBarbers();
  const openDays = useOpenDays({ staffId, serviceIds });
  const availability = useAvailability({ staffId, date, serviceIds });
  const create = useCreateAppointment();

  const chosen = useMemo(
    () => (services.data ?? []).filter((s) => serviceIds.includes(s.id)),
    [services.data, serviceIds],
  );
  const totalCents = chosen.reduce((sum, s) => sum + s.priceCents, 0);
  const totalMin = chosen.reduce((sum, s) => sum + s.durationMin, 0);
  const barber = (barbers.data ?? []).find((b) => b.id === staffId);
  const today = openDays.data?.now.date ?? info.data?.now.date ?? "";

  function toggleService(id: number) {
    setTime(null);
    setServiceIds((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id],
    );
  }

  async function submit() {
    setFormError("");
    if (clientName.trim().length < 2) return setFormError("Informe seu nome completo.");
    if (clientPhone.replace(/\D/g, "").length < 10)
      return setFormError("Informe um WhatsApp válido com DDD.");
    if (!staffId || !date || !time) return setFormError("Escolha barbeiro, data e horário.");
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
      setConfirmed(result);
    } catch (error) {
      setFormError(errorMessage(error));
    }
  }

  if (confirmed) {
    return (
      <div className="min-h-screen">
        <SiteHeader />
        <div className="mx-auto w-full max-w-2xl px-4 py-14 sm:px-6">
          <div className="card-base rise p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-8 text-leaf" />
              <div>
                <h1 className="text-3xl text-bone">AGENDAMENTO CONFIRMADO</h1>
                <p className="text-sm text-ash">Guarde o código abaixo para consultar ou cancelar.</p>
              </div>
            </div>

            <div className="mt-6 rounded-lg border border-flame/40 bg-flame/10 px-5 py-4 text-center">
              <p className="text-eyebrow">Código do agendamento</p>
              <p className="mt-1 font-display text-4xl tracking-[0.24em] text-flame">
                {confirmed.code}
              </p>
            </div>

            <dl className="mt-6 space-y-2.5 text-sm">
              <Row label="Cliente" value={confirmed.clientName} />
              <Row label="WhatsApp" value={confirmed.clientPhone} />
              <Row label="Barbeiro" value={confirmed.barberName} />
              <Row
                label="Data"
                value={`${WEEKDAYS_SHORT[weekdayOf(confirmed.date)]}, ${dateBr(confirmed.date)}`}
              />
              <Row label="Horário" value={`${confirmed.startTime} às ${confirmed.endTime}`} />
              <Row
                label="Serviços"
                value={confirmed.services.map((s) => s.name).join(", ")}
              />
              <div className="flex items-center justify-between border-t border-border pt-3">
                <dt className="text-eyebrow">Total</dt>
                <dd className="font-display text-2xl text-flame">
                  {currency(confirmed.totalCents)}
                </dd>
              </div>
            </dl>

            <div className="mt-7 space-y-3">
              {confirmed.whatsapp.barber.link ? (
                <a
                  href={confirmed.whatsapp.barber.link}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary w-full"
                >
                  <MessageCircle className="size-4" /> Avisar {confirmed.barberName} no WhatsApp
                </a>
              ) : (
                <p className="rounded-lg border border-border bg-ink-2 px-4 py-3 text-center text-xs text-ash">
                  O barbeiro ainda não tem WhatsApp cadastrado — seu horário já está reservado
                  mesmo assim.
                </p>
              )}
              <a
                href={confirmed.whatsapp.client.link}
                target="_blank"
                rel="noreferrer"
                className="btn-primary w-full"
              >
                <MessageCircle className="size-4" /> Enviar confirmação para mim
              </a>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link to="/meu-agendamento" className="btn-ghost w-full">
                  Consultar / cancelar
                </Link>
                <Link to="/" className="btn-ghost w-full">
                  Voltar ao início
                </Link>
              </div>
            </div>
          </div>
        </div>
        <SiteFooter
          phone={info.data?.settings.shopPhone}
          address={info.data?.settings.address}
          instagram={info.data?.settings.instagram}
        />
      </div>
    );
  }

  const canAdvance =
    (step === 0 && serviceIds.length > 0) ||
    (step === 1 && staffId !== null) ||
    (step === 2 && Boolean(date && time));

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-eyebrow">Agendamento</p>
        <h1 className="mt-2 text-4xl text-bone sm:text-5xl">MARQUE SEU HORÁRIO</h1>

        {/* passos */}
        <div className="mt-7 flex items-center gap-2">
          {STEP_LABELS.map((label, index) => (
            <div key={label} className="flex flex-1 items-center gap-2">
              <div className="flex-1">
                <div
                  className={`h-1 rounded-full ${index <= step ? "bg-flame" : "bg-ink-3"}`}
                />
                <p
                  className={`mt-2 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                    index <= step ? "text-bone" : "text-ash/60"
                  }`}
                >
                  {label}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8">
          {/* 1 — serviços */}
          {step === 0 && (
            <section className="rise">
              <h2 className="text-2xl text-bone">O QUE VOCÊ VAI FAZER?</h2>
              <p className="mt-1 text-sm text-ash">
                Pode escolher mais de um — somamos o valor e o tempo.
              </p>
              {services.isLoading ? (
                <Loader />
              ) : (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {(services.data ?? []).map((service) => {
                    const active = serviceIds.includes(service.id);
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => toggleService(service.id)}
                        className={`flex items-start justify-between gap-3 rounded-lg border p-4 text-left transition ${
                          active
                            ? "border-flame bg-flame/10"
                            : "border-border bg-ink-2/60 hover:border-flame/40"
                        }`}
                      >
                        <span>
                          <span className="block text-[15px] font-medium text-bone">
                            {service.name}
                          </span>
                          <span className="mt-1 flex items-center gap-1.5 text-xs text-ash">
                            <Clock className="size-3.5" /> {durationLabel(service.durationMin)}
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-2">
                          <span className="font-display text-xl text-flame">
                            {currency(service.priceCents)}
                          </span>
                          <span
                            className={`grid size-5 place-items-center rounded border ${
                              active ? "border-flame bg-flame" : "border-input"
                            }`}
                          >
                            {active && <Check className="size-3.5 text-[#100d06]" />}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 2 — barbeiro */}
          {step === 1 && (
            <section className="rise">
              <h2 className="text-2xl text-bone">COM QUEM?</h2>
              {barbers.isLoading ? (
                <Loader />
              ) : (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {(barbers.data ?? []).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        setStaffId(option.id);
                        setDate(null);
                        setTime(null);
                      }}
                      className={`flex items-center gap-3 rounded-lg border p-4 text-left transition ${
                        staffId === option.id
                          ? "border-flame bg-flame/10"
                          : "border-border bg-ink-2/60 hover:border-flame/40"
                      }`}
                    >
                      <span className="size-12 shrink-0 overflow-hidden rounded-md bg-ink-3">
                        <img
                          src={option.photoUrl || "/images/cadeira.jpg"}
                          alt={option.name}
                          className="size-full object-cover"
                        />
                      </span>
                      <span>
                        <span className="block text-[15px] font-medium text-bone">
                          {option.name}
                        </span>
                        <span className="text-xs uppercase tracking-[0.16em] text-flame">
                          {option.role === "owner" ? "Proprietário" : "Barbeiro"}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 3 — data e hora */}
          {step === 2 && (
            <section className="rise">
              <h2 className="text-2xl text-bone">QUANDO?</h2>
              {openDays.isLoading ? (
                <Loader label="Buscando dias livres..." />
              ) : (
                <div className="mt-4 -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
                  {(openDays.data?.days ?? []).map((day) => {
                    const active = date === day.date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        disabled={!day.hasSlots}
                        onClick={() => {
                          setDate(day.date);
                          setTime(null);
                        }}
                        className={`min-w-[86px] shrink-0 rounded-lg border px-3 py-3 text-center transition ${
                          active
                            ? "border-flame bg-flame/15"
                            : day.hasSlots
                              ? "border-border bg-ink-2/60 hover:border-flame/40"
                              : "cursor-not-allowed border-border/60 bg-ink-2/30 opacity-45"
                        }`}
                      >
                        <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-ash">
                          {relativeDayLabel(day.date, today)}
                        </span>
                        <span className="mt-1 block font-display text-lg text-bone">
                          {dateShort(day.date)}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-ash">
                          {day.hasSlots ? `${day.slotCount} livres` : "sem vaga"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {date && (
                <div className="mt-6">
                  <p className="text-eyebrow">Horários livres — {dateBr(date)}</p>
                  {availability.isLoading ? (
                    <Loader label="Verificando horários..." />
                  ) : availability.data?.slots.length ? (
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {availability.data.slots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setTime(slot)}
                          className={`rounded-md border py-2.5 text-sm font-medium transition ${
                            time === slot
                              ? "border-flame bg-flame text-[#100d06]"
                              : "border-border bg-ink-2/60 text-bone hover:border-flame/50"
                          }`}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 rounded-md border border-border bg-ink-2/60 px-4 py-3 text-sm text-ash">
                      {availability.data?.closed
                        ? "A barbearia está fechada nesse dia."
                        : "Não há mais horários livres nesse dia. Escolha outra data."}
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 4 — dados */}
          {step === 3 && (
            <section className="rise">
              <h2 className="text-2xl text-bone">SEUS DADOS</h2>
              <p className="mt-1 text-sm text-ash">
                Sem cadastro. Só precisamos do nome e do WhatsApp.
              </p>
              <div className="mt-5 grid gap-4">
                <div>
                  <label className="label-base" htmlFor="nome">
                    Nome completo
                  </label>
                  <input
                    id="nome"
                    className="field"
                    value={clientName}
                    onChange={(event) => setClientName(event.target.value)}
                    placeholder="Seu nome"
                    autoComplete="name"
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="label-base" htmlFor="fone">
                    WhatsApp (com DDD)
                  </label>
                  <input
                    id="fone"
                    className="field"
                    value={clientPhone}
                    onChange={(event) => setClientPhone(maskPhone(event.target.value))}
                    placeholder="(11) 91234-5678"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={20}
                  />
                </div>
                <div>
                  <label className="label-base" htmlFor="obs">
                    Observação (opcional)
                  </label>
                  <textarea
                    id="obs"
                    className="field min-h-20 resize-y"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Alguma preferência de corte?"
                    maxLength={500}
                  />
                </div>
              </div>
            </section>
          )}
        </div>

        {/* resumo */}
        {serviceIds.length > 0 && (
          <div className="mt-8 card-base p-5">
            <p className="text-eyebrow">Resumo</p>
            <div className="mt-3 space-y-2 text-sm">
              {chosen.map((service) => (
                <div key={service.id} className="flex justify-between text-ash">
                  <span className="flex items-center gap-2">
                    <Scissors className="size-3.5 text-flame" /> {service.name}
                  </span>
                  <span className="text-bone">{currency(service.priceCents)}</span>
                </div>
              ))}
              {barber && (
                <div className="flex justify-between text-ash">
                  <span className="flex items-center gap-2">
                    <User className="size-3.5 text-flame" /> Barbeiro
                  </span>
                  <span className="text-bone">{barber.name}</span>
                </div>
              )}
              {date && time && (
                <div className="flex justify-between text-ash">
                  <span className="flex items-center gap-2">
                    <Clock className="size-3.5 text-flame" /> Horário
                  </span>
                  <span className="text-bone">
                    {dateBr(date)} às {time}
                  </span>
                </div>
              )}
            </div>
            <div className="mt-4 flex items-end justify-between border-t border-border pt-3">
              <span className="text-xs text-ash">
                Duração estimada {durationLabel(totalMin)}
              </span>
              <span className="text-right">
                <span className="block text-eyebrow">Total</span>
                <span className="font-display text-3xl text-flame">{currency(totalCents)}</span>
              </span>
            </div>
          </div>
        )}

        {formError && (
          <p className="mt-4 rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
            {formError}
          </p>
        )}

        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (step === 0 ? undefined : setStep((v) => v - 1))}
            disabled={step === 0}
            className="btn-ghost disabled:opacity-40"
          >
            <ArrowLeft className="size-4" /> Voltar
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((v) => v + 1)}
              disabled={!canAdvance}
              className="btn-primary"
            >
              Continuar <ChevronRight className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={create.isPending}
              className="btn-primary"
            >
              {create.isPending ? (
                <>
                  <span className="size-4 animate-spin rounded-full border-2 border-[#100d06] border-t-transparent" />
                  Confirmando...
                </>
              ) : (
                <>Confirmar agendamento</>
              )}
            </button>
          )}
        </div>
      </div>

      <SiteFooter
        phone={info.data?.settings.shopPhone}
        address={info.data?.settings.address}
        instagram={info.data?.settings.instagram}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-ash">{label}</dt>
      <dd className="text-right font-medium text-bone">{value}</dd>
    </div>
  );
}
