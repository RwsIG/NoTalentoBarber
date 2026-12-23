import {
  CalendarPlus,
  CircleSlash,
  Crown,
  MessageCircle,
  Phone,
  Scissors,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { EmptyState, PainelLayout, PanelLoader } from "../../components/painel/layout";
import { currency, dateBr } from "../../lib/format";
import { useAnonymizeClient, useClientDetail, useClients } from "../../queries/clients";
import { errorMessage } from "../../lib/format";

const STATUS_LABEL: Record<string, string> = {
  done: "Atendido",
  confirmed: "Marcado",
  cancelled: "Cancelado",
  no_show: "Faltou",
};

const STATUS_STYLE: Record<string, string> = {
  done: "border-leaf/40 bg-leaf/10 text-leaf",
  confirmed: "border-flame/40 bg-flame/10 text-flame",
  cancelled: "border-rust/40 bg-rust/10 text-rust",
  no_show: "border-ash/40 bg-ash/10 text-ash",
};

function StatusTag({ status }: { status: string }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
        STATUS_STYLE[status] ?? STATUS_STYLE.confirmed
      }`}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export default function ClientesPage() {
  return (
    <PainelLayout
      title="CLIENTES"
      subtitle="Quem já cortou aqui, o histórico de cada um e encaixe em dois toques."
    >
      {(staff) => <ClientesContent role={staff.role} isAdmin={staff.isAdmin} />}
    </PainelLayout>
  );
}

function ClientesContent({ role, isAdmin }: { role: "owner" | "barber"; isAdmin: boolean }) {
  const [, navigate] = useLocation();
  const [query, setQuery] = useState("");
  const [barberFilter, setBarberFilter] = useState<number | null>(null);
  const [openPhone, setOpenPhone] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<{ name: string; phone: string } | null>(null);
  const [notice, setNotice] = useState("");

  const list = useClients({ query, staffId: barberFilter });
  const data = list.data;

  function fitIn(name: string, phone: string) {
    navigate(
      `/painel/agenda?cliente=${encodeURIComponent(phone)}&nome=${encodeURIComponent(name)}`,
    );
  }

  return (
    <div className="space-y-5">
      <div className="card-base p-4 sm:p-5">
        <label className="label-base" htmlFor="client-search">
          Buscar cliente
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ash" />
          <input
            id="client-search"
            className="field pl-10"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nome, sobrenome ou telefone"
            autoComplete="off"
          />
        </div>

        {role === "owner" && (data?.barbers.length ?? 0) > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setBarberFilter(null)}
              className={barberFilter === null ? "chip-active" : "chip"}
            >
              Todos
            </button>
            {(data?.barbers ?? []).map((barber) => (
              <button
                key={barber.id}
                type="button"
                onClick={() => setBarberFilter(barber.id)}
                className={barberFilter === barber.id ? "chip-active" : "chip"}
              >
                {barber.name}
              </button>
            ))}
          </div>
        )}

        <p className="mt-3 text-xs text-ash">
          {role === "owner"
            ? "Entra na lista todo cliente com pelo menos um atendimento marcado ou concluído."
            : "Aqui aparecem só os clientes que já foram atendidos por você."}
        </p>
      </div>

      {notice && (
        <p className="rounded-md border border-leaf/40 bg-leaf/10 px-4 py-3 text-sm text-leaf" role="status">
          {notice}
        </p>
      )}
      {list.isLoading ? (
        <PanelLoader label="Carregando clientes..." />
      ) : (data?.clients.length ?? 0) === 0 ? (
        <EmptyState
          text={
            query
              ? "Nenhum cliente encontrado com esse nome ou telefone."
              : "Nenhum cliente na lista ainda. Eles entram automaticamente depois do primeiro agendamento."
          }
        />
      ) : (
        <>
          <p className="text-xs uppercase tracking-[0.18em] text-ash">
            {data?.matched} {data?.matched === 1 ? "cliente" : "clientes"}
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            {(data?.clients ?? []).map((client) => (
              <div key={client.key} className="card-base min-w-0 p-4">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setOpenPhone(client.phone)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate font-display text-xl text-bone">
                      {client.firstName}{" "}
                      <span className="text-ash">{client.lastName}</span>
                    </p>
                    <span className="mt-1 flex items-center gap-1.5 text-xs text-ash">
                      <Phone className="size-3.5" /> {client.phone}
                    </span>
                  </button>
                  <div className="text-right">
                    <p className="font-display text-2xl leading-none text-flame">
                      {client.visits}
                    </p>
                    <p className="text-[10px] uppercase tracking-[0.14em] text-ash">
                      {client.visits === 1 ? "corte" : "cortes"}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {client.scheduled > 0 && (
                    <span className="tag-mini border-flame/40 bg-flame/10 text-flame">
                      {client.scheduled} marcado{client.scheduled > 1 ? "s" : ""}
                    </span>
                  )}
                  {client.cancelled > 0 && (
                    <span className="tag-mini border-rust/40 bg-rust/10 text-rust">
                      {client.cancelled} cancelado{client.cancelled > 1 ? "s" : ""}
                    </span>
                  )}
                  {client.noShow > 0 && (
                    <span className="tag-mini border-ash/40 bg-ash/10 text-ash">
                      {client.noShow} falta{client.noShow > 1 ? "s" : ""}
                    </span>
                  )}
                  {client.visits > 0 && (
                    <span className="tag-mini border-border bg-ink-3/60 text-ash">
                      {currency(client.spentCents)} gastos
                    </span>
                  )}
                </div>

                {client.topServices.length > 0 && (
                  <p className="mt-3 truncate text-xs text-ash">
                    <Scissors className="mr-1 inline size-3 text-flame" />
                    {client.topServices.map((s) => `${s.name} (${s.count}x)`).join(" · ")}
                  </p>
                )}

                {role === "owner" && client.barbers.some((b) => b.visits > 0) && (
                  <p className="mt-2 text-xs text-ash">
                    {client.barbers
                      .filter((b) => b.visits > 0)
                      .map(
                        (b) =>
                          `${b.name}${b.role === "owner" ? " (dono)" : ""}: ${b.visits} corte${
                            b.visits === 1 ? "" : "s"
                          }`,
                      )
                      .join(" · ")}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border pt-3">
                  <p className="text-xs text-ash">
                    {client.nextDate ? (
                      <>
                        Próximo:{" "}
                        <span className="text-bone">
                          {dateBr(client.nextDate)} às {client.nextTime}
                        </span>
                      </>
                    ) : (
                      <>
                        Último: <span className="text-bone">{dateBr(client.lastDate)}</span>
                      </>
                    )}
                  </p>
                  <div className="ml-auto flex gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotice("");
                          setToDelete({ name: client.name, phone: client.phone });
                        }}
                        className="btn-ghost h-9 px-2.5 text-xs hover:text-rust"
                        aria-label={`Apagar dados de ${client.name}`}
                        title="Apagar dados (LGPD)"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpenPhone(client.phone)}
                      className="btn-ghost h-9 px-3 text-xs"
                    >
                      Histórico
                    </button>
                    <button
                      type="button"
                      onClick={() => fitIn(client.name, client.phone)}
                      className="btn-primary h-9 px-3 text-xs"
                    >
                      <CalendarPlus className="size-3.5" /> Encaixar
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {toDelete && (
        <ConfirmForget
          client={toDelete}
          onClose={() => setToDelete(null)}
          onDone={() => {
            setToDelete(null);
            setNotice("Dados do cliente apagados.");
          }}
        />
      )}

      {openPhone && (
        <HistoryModal
          phone={openPhone}
          role={role}
          onClose={() => setOpenPhone(null)}
          onFitIn={(name, phone) => fitIn(name, phone)}
        />
      )}
    </div>
  );
}

function HistoryModal({
  phone,
  role,
  onClose,
  onFitIn,
}: {
  phone: string;
  role: "owner" | "barber";
  onClose: () => void;
  onFitIn: (name: string, phone: string) => void;
}) {
  const detail = useClientDetail(phone);
  const data = detail.data;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-5">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-xl border border-border bg-ink-2 p-5 sm:rounded-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-eyebrow">Histórico do cliente</p>
            <h2 className="mt-1 truncate font-display text-2xl text-bone">
              {data ? `${data.firstName} ${data.lastName}`.trim() : "Carregando..."}
            </h2>
            <p className="text-sm text-ash">{data?.phone ?? phone}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-md border border-border text-ash hover:text-bone"
            aria-label="Fechar"
          >
            <X className="size-4" />
          </button>
        </div>

        {detail.isLoading ? (
          <PanelLoader />
        ) : detail.isError || !data ? (
          <EmptyState text="Não encontramos histórico desse cliente." />
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Cortes feitos" value={String(data.summary.visits)} tone="leaf" />
              <Stat label="Marcados" value={String(data.summary.scheduled)} tone="flame" />
              <Stat label="Cancelados" value={String(data.summary.cancelled)} tone="rust" />
              <Stat label="Faltas" value={String(data.summary.noShow)} tone="ash" />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ash">
              <span className="tag-mini border-border bg-ink-3/60 text-ash">
                Total gasto: {currency(data.summary.spentCents)}
              </span>
              <span className="tag-mini border-border bg-ink-3/60 text-ash">
                Cliente desde {dateBr(data.summary.firstDate)}
              </span>
              {data.scope === "mine" && (
                <span className="tag-mini border-flame/40 bg-flame/10 text-flame">
                  Só os seus atendimentos
                </span>
              )}
            </div>

            {role === "owner" && data.barbers.length > 0 && (
              <div className="mt-6">
                <p className="text-eyebrow">Com quem ele cortou</p>
                <div className="mt-2 space-y-2">
                  {data.barbers.map((barber) => (
                    <div
                      key={barber.staffId}
                      className="flex items-center justify-between gap-3 rounded-md border border-border bg-ink-3/50 px-4 py-3"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-sm text-bone">
                        {barber.role === "owner" ? (
                          <Crown className="size-3.5 text-flame" />
                        ) : (
                          <Scissors className="size-3.5 text-flame" />
                        )}
                        <span className="truncate">{barber.name}</span>
                        {barber.role === "owner" && (
                          <span className="text-[10px] uppercase tracking-[0.14em] text-ash">
                            Proprietário
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-3 text-xs text-ash">
                        <span className="text-bone">
                          {barber.visits} corte{barber.visits === 1 ? "" : "s"}
                        </span>
                        {barber.cancelled > 0 && <span>{barber.cancelled} canc.</span>}
                        {barber.noShow > 0 && <span>{barber.noShow} falta</span>}
                        <span className="text-flame">{currency(barber.spentCents)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.services.length > 0 && (
              <div className="mt-6">
                <p className="text-eyebrow">Serviços que ele já fez</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {data.services.map((service) => (
                    <span
                      key={service.name}
                      className="tag-mini border-border bg-ink-3/60 text-ash"
                    >
                      {service.name} · {service.count}x · {currency(service.cents)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6">
              <p className="text-eyebrow">Todos os agendamentos</p>
              <div className="mt-2 space-y-2">
                {data.history.map((row) => (
                  <div key={row.id} className="rounded-md border border-border bg-ink-3/40 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-bone">
                        {dateBr(row.date)} · {row.startTime}
                      </span>
                      <StatusTag status={row.status} />
                    </div>
                    <p className="mt-1 text-xs text-ash">
                      {row.barberName}
                      {row.barberRole === "owner" ? " (proprietário)" : ""} ·{" "}
                      {row.services.map((s) => s.name).join(", ") || "sem serviço"} ·{" "}
                      <span className="text-flame">{currency(row.totalCents)}</span>
                    </p>
                    {(row.notes || row.cancelledBy) && (
                      <p className="mt-1 text-xs text-ash">
                        {row.cancelledBy === "client" && (
                          <span className="mr-2">
                            <CircleSlash className="mr-1 inline size-3" />
                            cancelado pelo cliente
                          </span>
                        )}
                        {row.cancelledBy === "staff" && (
                          <span className="mr-2">
                            <CircleSlash className="mr-1 inline size-3" />
                            cancelado pela barbearia
                          </span>
                        )}
                        {row.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onFitIn(data.name, data.phone)}
                className="btn-primary w-full"
              >
                <CalendarPlus className="size-4" /> Encaixar esse cliente
              </button>
              <a
                href={`https://wa.me/${data.phone.replace(/\D/g, "").length > 11 ? data.phone.replace(/\D/g, "") : `55${data.phone.replace(/\D/g, "")}`}`}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost w-full"
              >
                <MessageCircle className="size-4" /> Abrir WhatsApp
              </a>
            </div>

            {role === "owner" && <ForgetClient phone={data.phone} onDone={onClose} />}
          </>
        )}
      </div>
    </div>
  );
}

/** LGPD: o proprietário apaga os dados pessoais do cliente a pedido dele. */
function ForgetClient({ phone, onDone }: { phone: string; onDone: () => void }) {
  const anonymize = useAnonymizeClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-6 w-full text-center text-xs text-ash underline underline-offset-4 hover:text-rust"
      >
        O cliente pediu para apagar os dados dele (LGPD)
      </button>
    );
  }

  async function run() {
    setError("");
    try {
      await anonymize.mutateAsync({ phone, confirm: "APAGAR" });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="mt-6 rounded-md border border-rust/40 bg-rust/10 p-4 text-sm text-ash">
      <p className="font-semibold text-bone">Apagar dados pessoais deste cliente</p>
      <p className="mt-1 text-xs leading-relaxed">
        O nome, o WhatsApp e as observações somem de todos os agendamentos. Fica só o registro
        anônimo (data, serviço e valor) para o financeiro. Horários futuros dele serão cancelados.
        Não tem como desfazer. Digite <strong className="text-bone">APAGAR</strong> para confirmar.
      </p>
      <input
        className="field mt-3"
        value={typed}
        onChange={(event) => setTyped(event.target.value.toUpperCase())}
        placeholder="APAGAR"
        aria-label="Digite APAGAR para confirmar"
      />
      {error && <p className="mt-2 text-xs text-rust">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost flex-1">
          Voltar
        </button>
        <button
          type="button"
          disabled={typed !== "APAGAR" || anonymize.isPending}
          onClick={run}
          className="btn-danger flex-1 disabled:opacity-40"
        >
          {anonymize.isPending ? "Apagando..." : "Apagar dados"}
        </button>
      </div>
    </div>
  );
}

/** Confirmação rápida sem abrir o histórico do cliente. */
function ConfirmForget({
  client,
  onClose,
  onDone,
}: {
  client: { name: string; phone: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const anonymize = useAnonymizeClient();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function run() {
    setError("");
    try {
      await anonymize.mutateAsync({ phone: client.phone, confirm: "APAGAR" });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="forget-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!anonymize.isPending) onClose();
      }}
      className="fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-xl border border-rust/40 bg-ink-2 p-5 text-bone backdrop:bg-black/70 sm:inset-y-0 sm:my-auto sm:w-[calc(100%-2rem)] sm:rounded-xl sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rust/15 text-rust">
          <Trash2 className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 id="forget-title" className="font-display text-2xl">APAGAR DADOS?</h2>
          <p className="mt-1 text-sm text-ash">Confirme se este é o cliente certo:</p>
        </div>
      </div>
      <div className="mt-4 rounded-md border border-border bg-ink-3/40 p-3 text-sm">
        <p className="break-words">{client.name}</p>
        <p className="mt-1 text-ash">{client.phone}</p>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ash">
        Nome, WhatsApp e observações somem de todos os agendamentos. O Financeiro mantém os
        registros sem identificar o cliente. Horários futuros serão cancelados.{" "}
        <strong className="text-rust">Não tem como desfazer.</strong>
      </p>
      {error && <p className="mt-2 text-xs text-rust" role="alert">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button type="button" autoFocus onClick={onClose} className="btn-ghost flex-1" disabled={anonymize.isPending}>
          Voltar
        </button>
        <button type="button" onClick={run} disabled={anonymize.isPending} className="btn-danger flex-1 disabled:opacity-40">
          {anonymize.isPending ? "Apagando..." : "Sim, apagar"}
        </button>
      </div>
    </dialog>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "leaf" | "flame" | "rust" | "ash";
}) {
  const color =
    tone === "leaf"
      ? "text-leaf"
      : tone === "flame"
        ? "text-flame"
        : tone === "rust"
          ? "text-rust"
          : "text-ash";
  return (
    <div className="rounded-md border border-border bg-ink-3/50 px-4 py-3">
      <p className="text-[10px] uppercase tracking-[0.14em] text-ash">{label}</p>
      <p className={`mt-1 font-display text-2xl leading-none ${color}`}>{value}</p>
    </div>
  );
}
