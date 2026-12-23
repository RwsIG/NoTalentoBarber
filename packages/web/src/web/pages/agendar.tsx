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
import { useEffect, useMemo, useRef, useState } from "react";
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
import { catalogCombos, isCombo } from "../lib/booking-combos";
import { useAvailability, useCreateAppointment, useOpenDays } from "../queries/appointments";
import { useActiveServices } from "../queries/services";
import { useShopInfo } from "../queries/shop";
import { useBarbers } from "../queries/staff";

/**
 * Rola a tela até o que acabou de aparecer (útil no celular, onde o próximo passo
 * fica fora da tela). Centraliza quando cabe; se for maior que a tela, mostra o topo
 * logo abaixo do cabeçalho fixo.
 */
function reveal(element: HTMLElement | null, onlyIfHidden = false) {
  if (!element) return;
  const header = (document.querySelector<HTMLElement>(".site-header")?.getBoundingClientRect().height ?? 64) + 8;
  const rect = element.getBoundingClientRect();
  const viewport = window.innerHeight;
  if (onlyIfHidden && (window.matchMedia("(max-width: 639px) and (pointer: coarse)").matches || (rect.top >= header && rect.bottom <= viewport))) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const room = viewport - header;
  const offset = rect.height < room ? header + (room - rect.height) / 2 : header + 8;
  window.scrollTo({ top: window.scrollY + rect.top - offset, behavior: reduce ? "auto" : "smooth" });
}

type Confirmed = Awaited<ReturnType<ReturnType<typeof useCreateAppointment>["mutateAsync"]>>;

const STEP_LABELS = ["Serviços", "Barbeiro", "Data e hora", "Seus dados"];

function LoadingError({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div className="mt-3 rounded-md border border-border bg-ink-2/60 px-4 py-3 text-sm text-ash">
      <p role="status">{label}</p>
      <button type="button" className="btn-ghost mt-2" onClick={onRetry}>Tentar novamente</button>
    </div>
  );
}

export default function AgendarPage() {
  const [step, setStep] = useState(0);
  const [serviceTab, setServiceTab] = useState<"individual" | "combo">("individual");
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
  const openDays = useOpenDays({ staffId: step >= 2 ? staffId : null, serviceIds });
  const availability = useAvailability({ staffId: step >= 2 ? staffId : null, date, serviceIds });
  const create = useCreateAppointment();

  const stepRef = useRef<HTMLDivElement>(null);
  const timesRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  // novo passo: leva a tela até o conteúdo dele
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const id = requestAnimationFrame(() => reveal(stepRef.current));
    return () => cancelAnimationFrame(id);
  }, [step]);

  // escolheu o dia: mostra os horários assim que carregarem
  const timesReady = Boolean(date) && !availability.isLoading;
  useEffect(() => {
    if (!date) return;
    const id = requestAnimationFrame(() => reveal(timesRef.current));
    return () => cancelAnimationFrame(id);
  }, [date, timesReady]);

  // escolheu barbeiro ou horário: mostra o resumo e o botão Continuar
  useEffect(() => {
    if ((step === 1 && staffId) || (step === 2 && time)) {
      const id = requestAnimationFrame(() => reveal(actionsRef.current, true));
      return () => cancelAnimationFrame(id);
    }
  }, [staffId, time, step]);

  const chosen = useMemo(
    () => (services.data ?? []).filter((s) => serviceIds.includes(s.id)),
    [services.data, serviceIds],
  );
  const totalCents = chosen.reduce((sum, s) => sum + s.priceCents, 0);
  const totalMin = chosen.reduce((sum, s) => sum + s.durationMin, 0);
  const barber = (barbers.data ?? []).find((b) => b.id === staffId);
  const today = openDays.data?.now.date ?? info.data?.now.date ?? "";

  const combos = useMemo(() => catalogCombos(services.data ?? []), [services.data]);
  const selectedCombos = combos.filter(({ service }) => serviceIds.includes(service.id));
  const included = new Set(selectedCombos.flatMap(({ parts }) => parts.map(({ id }) => id)));

  function toggleService(id: number) {
    setTime(null);
    setServiceIds((prev) => {
      if (prev.includes(id)) return prev.filter(value => value !== id);
      const parts = combos.find(entry => entry.service.id === id)?.parts ?? [];
      return [...prev.filter(value => !parts.some(part => part.id === value)), id];
    });
  }

  function goBack(target: number) {
    setFormError("");
    setStep(target);
  }

  async function submit() {
    setFormError("");
    if (clientName.trim().length < 2) return setFormError("Informe seu nome completo.");
    if (clientPhone.replace(/\D/g, "").length < 10)
      return setFormError("Informe um WhatsApp válido com DDD.");
    if (!staffId || !date || !time || !availability.data?.slots.includes(time)) return setFormError("Volte e escolha um horário disponível.");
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

  const slotStillOpen = Boolean(time && availability.data?.slots.includes(time));
  const canAdvance =
    (step === 0 && serviceIds.length > 0) ||
    (step === 1 && staffId !== null) ||
    (step === 2 && Boolean(date) && slotStillOpen);

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <p className="text-eyebrow">Agendamento</p>
        <h1 className="mt-2 text-3xl text-bone sm:text-5xl">MARQUE SEU HORÁRIO</h1>

        {/* passos */}
        <div className="mt-5 flex items-center gap-2 sm:mt-7">
          {STEP_LABELS.map((label, index) => (
            <button key={label} type="button" aria-current={index === step ? "step" : undefined}
              disabled={index >= step || create.isPending} onClick={() => goBack(index)}
              className="min-w-0 flex-1 text-left enabled:hover:text-flame">
              <span className="block">
                <span
                  className={`block h-1 rounded-full ${index <= step ? "bg-flame" : "bg-ink-3"}`}
                />
                <span
                  className={`mt-2 block text-[10px] font-semibold uppercase tracking-[0.14em] ${
                    index <= step ? "text-bone" : "text-ash/60"
                  }`}
                >
                  {label}
                </span>
              </span>
            </button>
          ))}
        </div>

        <div ref={stepRef} className="mt-5 sm:mt-8">
          {step > 0 && (
            <button type="button" className="btn-ghost mb-4" disabled={create.isPending} onClick={() => goBack(step - 1)}>
              <ArrowLeft className="size-4" /> Voltar
            </button>
          )}
          {/* 1 — serviços */}
          {step === 0 && (
            <section className="rise">
              <h2 className="text-2xl text-bone">O QUE VOCÊ VAI FAZER?</h2>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Categorias de serviços">
                {([
                  ["individual", "Individuais"], ["combo", "Combos"],
                ] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={serviceTab === value}
                    className={serviceTab === value ? "chip-active min-h-10" : "chip min-h-10"}
                    onClick={() => setServiceTab(value)}>{label}</button>
                ))}
              </div>
              {services.isLoading ? <Loader /> : services.isError && !services.data ? (
                <LoadingError label="Não foi possível carregar os serviços." onRetry={() => void services.refetch()} />
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-2 sm:gap-3">
                  {(services.data ?? []).filter(service => isCombo(service) === (serviceTab === "combo")).map((service) => {
                    const active = serviceIds.includes(service.id);
                    const parts = combos.find(entry => entry.service.id === service.id)?.parts ?? [];
                    const overlaps = !active && parts.some(part => included.has(part.id));
                    const bundled = !active && included.has(service.id);
                    return (
                      <button key={service.id} type="button" aria-pressed={active} disabled={overlaps || bundled}
                        onClick={() => toggleService(service.id)}
                        className={`flex min-h-20 w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition min-[360px]:min-h-[72px] sm:min-h-[96px] sm:gap-3 sm:p-4 ${active ? "border-flame bg-flame/10" : "border-border bg-ink-2/60 hover:border-flame/40"} disabled:opacity-55`}>
                        <span className="min-w-0 flex-1">
                          <span className="block wrap-anywhere text-sm font-medium leading-snug text-bone sm:text-[15px]">{service.name}</span>
                          <span className="block text-[11px] text-ash sm:mt-1 sm:text-xs">{bundled ? "Já incluído no combo" : overlaps ? "Combo incompatível" : durationLabel(service.durationMin)}</span>
                        </span>
                        <span className="shrink-0 font-display text-lg text-flame sm:text-xl">{currency(service.priceCents)}</span>
                        <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center rounded border sm:size-5 ${active ? "border-flame bg-flame" : "border-input"}`}>
                          {active && <Check className="size-3.5 text-[#100d06]" />}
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
              ) : barbers.isError && !barbers.data ? (
                <LoadingError label="Não foi possível carregar a equipe." onRetry={() => void barbers.refetch()} />
              ) : !barbers.data?.length ? (
                <p className="mt-4 text-sm text-ash">Nenhum barbeiro disponível para agendamento.</p>
              ) : (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {(barbers.data ?? []).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        if (staffId === option.id) return;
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
              ) : openDays.isError && !openDays.data ? (
                <LoadingError label="Não foi possível consultar os dias livres." onRetry={() => void openDays.refetch()} />
              ) : (
                <div className="mt-4 -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
                  {(openDays.data?.days ?? []).map((day) => {
                    const active = date === day.date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        disabled={!day.hasSlots || day.shopClosed}
                        onClick={() => {
                          if (date === day.date) return;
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
                          {day.shopClosed
                            ? "Loja fechada"
                            : day.hasSlots
                              ? `${day.slotCount} livres`
                              : "sem vaga"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {date && (
                <div ref={timesRef} className="mt-6 scroll-mt-20">
                  <p className="text-eyebrow">Horários livres — {dateBr(date)}</p>
                  {availability.isLoading ? (
                    <Loader label="Verificando horários..." />
                  ) : availability.isError && !availability.data ? (
                    <LoadingError label="Não foi possível consultar os horários." onRetry={() => void availability.refetch()} />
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
                      {availability.data?.shopClosed
                        ? "Loja fechada nesse dia."
                        : availability.data?.closed
                        ? "Esse barbeiro não atende nesse dia. Escolha outra data."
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
                <p className="rounded-md border border-border bg-ink-2/60 px-4 py-3 text-xs leading-relaxed text-ash">
                  <span className="font-semibold text-bone">Seus dados e a LGPD:</span> usamos seu
                  nome e WhatsApp só para reservar o horário, confirmar ou avisar mudanças no seu
                  atendimento e manter o histórico da barbearia. Ao confirmar, você declara que leu a{" "}
                  <Link to="/privacidade" className="text-flame underline underline-offset-2">
                    Política de Privacidade
                  </Link>
                  .
                </p>
              </div>
            </section>
          )}
        </div>

        <div ref={actionsRef}>
        {/* resumo */}
        {serviceIds.length > 0 && (
          <div className={`mt-6 card-base p-4 sm:mt-8 sm:p-5 ${step === 3 ? "" : "booking-desktop-summary"}`}>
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
          <p role="alert" className="mt-4 rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
            {formError}
          </p>
        )}

        <div data-booking-dock className="booking-actions flex items-center gap-2">
          <div className="booking-mobile-total min-w-0 flex-1" aria-live="polite">
            <span className="block text-[10px] leading-none text-ash">Total</span>
            <span className="block whitespace-nowrap font-display text-xl text-flame">{currency(totalCents)}</span>
          </div>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((v) => v + 1)}
              disabled={!canAdvance}
              className="btn-primary ml-auto"
            >
              Continuar <ChevronRight className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={create.isPending}
              className="btn-primary ml-auto px-3 text-sm sm:px-4"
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
      </div>

      <div className="booking-footer">
      <SiteFooter
        phone={info.data?.settings.shopPhone}
        address={info.data?.settings.address}
        instagram={info.data?.settings.instagram}
      />
      </div>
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
