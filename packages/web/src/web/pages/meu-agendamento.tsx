import { CalendarX2, MessageCircle, Search, Ticket } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { SiteFooter, SiteHeader } from "../components/site/shell";
import { useToast } from "../components/ui/toast";
import { currency, dateBr, errorMessage, maskPhone, WEEKDAYS, weekdayOf } from "../lib/format";
import { useCancelByClient, useLookupAppointment } from "../queries/appointments";
import { useShopInfo } from "../queries/shop";

type Found = Awaited<ReturnType<ReturnType<typeof useLookupAppointment>["mutateAsync"]>>;

const STATUS_LABEL: Record<string, string> = {
  confirmed: "Confirmado",
  done: "Atendido",
  cancelled: "Cancelado",
  no_show: "Não compareceu",
};

export default function MeuAgendamentoPage() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);

  const info = useShopInfo();
  const lookup = useLookupAppointment();
  const cancel = useCancelByClient();
  const toast = useToast();

  async function search(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setConfirmCancel(false);
    try {
      const result = await lookup.mutateAsync({ phone, code: code.trim().toUpperCase() });
      setFound(result);
    } catch (err) {
      setFound(null);
      setError(errorMessage(err, "Não encontramos esse agendamento."));
    }
  }

  async function doCancel() {
    try {
      const result = await cancel.mutateAsync({ phone, code: code.trim().toUpperCase() });
      setFound(result);
      setConfirmCancel(false);
      toast.push("Agendamento cancelado. O horário já está livre para outra pessoa.");
    } catch (err) {
      toast.push(errorMessage(err), "error");
    }
  }

  const isCancelled = found?.status === "cancelled";

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
        <p className="text-eyebrow">Consulta</p>
        <h1 className="mt-2 text-4xl text-bone sm:text-5xl">MEU AGENDAMENTO</h1>
        <p className="mt-3 text-sm text-ash">
          Informe o WhatsApp usado no agendamento e o código de 8 caracteres que você recebeu.
        </p>

        <form onSubmit={search} className="card-base mt-7 grid gap-4 p-5 sm:p-6">
          <div>
            <label className="label-base" htmlFor="phone">
              WhatsApp
            </label>
            <input
              id="phone"
              className="field"
              value={phone}
              onChange={(event) => setPhone(maskPhone(event.target.value))}
              placeholder="(11) 91234-5678"
              inputMode="tel"
            />
          </div>
          <div>
            <label className="label-base" htmlFor="code">
              Código
            </label>
            <input
              id="code"
              className="field font-display text-lg tracking-[0.24em] uppercase"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="AC2345DE"
              maxLength={8}
            />
          </div>
          <button type="submit" disabled={lookup.isPending} className="btn-primary w-full">
            {lookup.isPending ? (
              <>
                <span className="size-4 animate-spin rounded-full border-2 border-[#100d06] border-t-transparent" />
                Buscando...
              </>
            ) : (
              <>
                <Search className="size-4" /> Buscar agendamento
              </>
            )}
          </button>
          {error && (
            <p className="rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
              {error}
            </p>
          )}
        </form>

        {found && (
          <div className="card-base rise mt-6 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm text-ash">
                <Ticket className="size-4 text-flame" />
                <span className="font-display text-xl tracking-[0.2em] text-flame">
                  {found.code}
                </span>
              </span>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] ${
                  isCancelled
                    ? "border-rust/40 bg-rust/10 text-rust"
                    : found.status === "done"
                      ? "border-leaf/40 bg-leaf/10 text-leaf"
                      : "border-flame/40 bg-flame/10 text-flame"
                }`}
              >
                {STATUS_LABEL[found.status] ?? found.status}
              </span>
            </div>

            <dl className="mt-5 space-y-2.5 text-sm">
              <Row label="Cliente" value={found.clientName} />
              <Row label="Barbeiro" value={found.barberName} />
              <Row
                label="Data"
                value={`${WEEKDAYS[weekdayOf(found.date)]}, ${dateBr(found.date)}`}
              />
              <Row label="Horário" value={`${found.startTime} às ${found.endTime}`} />
              <Row label="Serviços" value={found.services.map((s) => s.name).join(", ")} />
              <div className="flex items-center justify-between border-t border-border pt-3">
                <dt className="text-eyebrow">Total</dt>
                <dd className="font-display text-2xl text-flame">{currency(found.totalCents)}</dd>
              </div>
            </dl>

            {!isCancelled && found.status !== "done" && (
              <div className="mt-6 space-y-3">
                <a
                  href={found.whatsapp.client.link}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost w-full"
                >
                  <MessageCircle className="size-4" /> Receber os detalhes no WhatsApp
                </a>

                {found.whatsapp.barber.link && (
                  <a
                    href={found.whatsapp.barber.link}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost w-full"
                  >
                    <MessageCircle className="size-4" /> Falar com {found.barberName} no WhatsApp
                  </a>
                )}

                {confirmCancel ? (
                  <div className="rounded-md border border-rust/40 bg-rust/10 p-4">
                    <p className="text-sm text-bone">
                      Cancelar o agendamento de {found.startTime} em {dateBr(found.date)}? O horário
                      fica livre para outra pessoa na hora.
                    </p>
                    <div className="mt-3 flex gap-3">
                      <button
                        type="button"
                        onClick={doCancel}
                        disabled={cancel.isPending}
                        className="btn-danger flex-1"
                      >
                        {cancel.isPending ? "Cancelando..." : "Sim, cancelar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(false)}
                        className="btn-ghost flex-1"
                      >
                        Manter
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className="btn-danger w-full"
                  >
                    <CalendarX2 className="size-4" /> Cancelar agendamento
                  </button>
                )}
              </div>
            )}

            {isCancelled && (
              <Link to="/agendar" className="btn-primary mt-6 w-full">
                Marcar um novo horário
              </Link>
            )}
          </div>
        )}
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
