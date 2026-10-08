import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { EmptyState, PainelLayout, PanelLoader } from "../../components/painel/layout";
import { useToast } from "../../components/ui/toast";
import { currency, durationLabel, errorMessage, parseCurrencyToCents } from "../../lib/format";
import {
  useAllServices,
  useCreateService,
  useRemoveService,
  useUpdateService,
} from "../../queries/services";

type Draft = {
  name: string;
  description: string;
  price: string;
  durationMin: string;
  active: boolean;
};

const EMPTY: Draft = { name: "", description: "", price: "", durationMin: "30", active: true };

export default function ServicosPage() {
  return (
    <PainelLayout
      title="SERVIÇOS E VALORES"
      subtitle="Os serviços ativos aparecem na hora do agendamento com a soma automática."
    >
      {() => <ServicosContent />}
    </PainelLayout>
  );
}

function ServicosContent() {
  const toast = useToast();
  const services = useAllServices();
  const create = useCreateService();
  const update = useUpdateService();
  const remove = useRemoveService();

  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY);
  const [confirmId, setConfirmId] = useState<number | null>(null);

  function validate(value: Draft) {
    if (!value.name.trim()) return "Informe o nome do serviço.";
    const cents = parseCurrencyToCents(value.price);
    if (cents <= 0) return "Informe um valor maior que zero.";
    const minutes = Number(value.durationMin);
    if (!Number.isFinite(minutes) || minutes < 5) return "A duração mínima é de 5 minutos.";
    return null;
  }

  async function submitNew() {
    const error = validate(draft);
    if (error) return toast.push(error, "error");
    try {
      await create.mutateAsync({
        name: draft.name.trim(),
        description: draft.description.trim(),
        priceCents: parseCurrencyToCents(draft.price),
        durationMin: Number(draft.durationMin),
        active: draft.active,
        sortOrder: (services.data?.length ?? 0) + 1,
      });
      setDraft(EMPTY);
      setCreating(false);
      toast.push("Serviço criado.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function submitEdit(id: number) {
    const error = validate(editDraft);
    if (error) return toast.push(error, "error");
    try {
      await update.mutateAsync({
        id,
        name: editDraft.name.trim(),
        description: editDraft.description.trim(),
        priceCents: parseCurrencyToCents(editDraft.price),
        durationMin: Number(editDraft.durationMin),
        active: editDraft.active,
      });
      setEditingId(null);
      toast.push("Serviço atualizado.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function toggleActive(id: number, active: boolean) {
    try {
      await update.mutateAsync({ id, active });
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function destroy(id: number) {
    try {
      await remove.mutateAsync({ id });
      setConfirmId(null);
      toast.push("Serviço removido.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  if (services.isLoading) return <PanelLoader label="Carregando serviços..." />;
  if (services.isError) {
    return <EmptyState text="Não foi possível carregar os serviços. Recarregue a página." />;
  }

  const list = services.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ash">
          {list.length} {list.length === 1 ? "serviço cadastrado" : "serviços cadastrados"}
        </p>
        <button type="button" className="btn-primary" onClick={() => setCreating((v) => !v)}>
          {creating ? <X className="size-4" /> : <Plus className="size-4" />}
          {creating ? "Fechar" : "Novo serviço"}
        </button>
      </div>

      {creating && (
        <div className="card-base rise p-5">
          <h2 className="text-xl text-bone">NOVO SERVIÇO</h2>
          <ServiceForm value={draft} onChange={setDraft} />
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={create.isPending}
              onClick={submitNew}
            >
              {create.isPending ? "Salvando..." : "Salvar serviço"}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setCreating(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState text="Nenhum serviço cadastrado ainda. Crie o primeiro para liberar os agendamentos." />
      ) : (
        <div className="space-y-3">
          {list.map((service) =>
            editingId === service.id ? (
              <div key={service.id} className="card-base p-5">
                <h2 className="text-xl text-bone">EDITAR SERVIÇO</h2>
                <ServiceForm value={editDraft} onChange={setEditDraft} />
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={update.isPending}
                    onClick={() => submitEdit(service.id)}
                  >
                    {update.isPending ? "Salvando..." : "Salvar"}
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setEditingId(null)}>
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div
                key={service.id}
                className="card-base flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium text-bone">{service.name}</p>
                    {!service.active && (
                      <span className="rounded border border-ash/40 bg-ash/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-ash">
                        Inativo
                      </span>
                    )}
                  </div>
                  {service.description && (
                    <p className="mt-0.5 truncate text-sm text-ash">{service.description}</p>
                  )}
                  <p className="mt-1 text-sm">
                    <span className="font-semibold text-flame">
                      {currency(service.priceCents)}
                    </span>
                    <span className="text-ash"> · {durationLabel(service.durationMin)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-ghost px-3"
                    title={service.active ? "Desativar" : "Ativar"}
                    disabled={update.isPending}
                    onClick={() => toggleActive(service.id, !service.active)}
                  >
                    {service.active ? <X className="size-4" /> : <Check className="size-4" />}
                    <span className="hidden sm:inline">
                      {service.active ? "Desativar" : "Ativar"}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-3"
                    title="Editar"
                    onClick={() => {
                      setEditingId(service.id);
                      setEditDraft({
                        name: service.name,
                        description: service.description ?? "",
                        price: (service.priceCents / 100).toFixed(2).replace(".", ","),
                        durationMin: String(service.durationMin),
                        active: service.active,
                      });
                    }}
                  >
                    <Pencil className="size-4" />
                  </button>
                  {confirmId === service.id ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn-danger px-3"
                        disabled={remove.isPending}
                        onClick={() => destroy(service.id)}
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-3"
                        onClick={() => setConfirmId(null)}
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-danger px-3"
                      title="Excluir"
                      onClick={() => setConfirmId(service.id)}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}

function ServiceForm({
  value,
  onChange,
}: {
  value: Draft;
  onChange: (value: Draft) => void;
}) {
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label-base" htmlFor="svc-name">
          Nome
        </label>
        <input
          id="svc-name"
          className="field"
          value={value.name}
          placeholder="Corte + Barba"
          onChange={(event) => onChange({ ...value, name: event.target.value })}
        />
      </div>
      <div className="sm:col-span-2">
        <label className="label-base" htmlFor="svc-desc">
          Descrição (opcional)
        </label>
        <input
          id="svc-desc"
          className="field"
          value={value.description}
          placeholder="Combo completo com toalha quente"
          onChange={(event) => onChange({ ...value, description: event.target.value })}
        />
      </div>
      <div>
        <label className="label-base" htmlFor="svc-price">
          Valor (R$)
        </label>
        <input
          id="svc-price"
          className="field"
          inputMode="decimal"
          value={value.price}
          placeholder="40,00"
          onChange={(event) => onChange({ ...value, price: event.target.value })}
        />
      </div>
      <div>
        <label className="label-base" htmlFor="svc-duration">
          Duração (minutos)
        </label>
        <input
          id="svc-duration"
          className="field"
          inputMode="numeric"
          value={value.durationMin}
          onChange={(event) => onChange({ ...value, durationMin: event.target.value })}
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-ash sm:col-span-2">
        <input
          type="checkbox"
          className="size-4 accent-flame"
          checked={value.active}
          onChange={(event) => onChange({ ...value, active: event.target.checked })}
        />
        Disponível para agendamento
      </label>
    </div>
  );
}
