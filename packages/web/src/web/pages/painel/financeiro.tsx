import { ArrowDownRight, ArrowUpRight, Plus, Trash2, TrendingDown, TrendingUp, X } from "lucide-react";
import { useState } from "react";
import { EmptyState, PainelLayout, PanelLoader } from "../../components/painel/layout";
import { useToast } from "../../components/ui/toast";
import {
  addDays,
  currency,
  dateBr,
  errorMessage,
  parseCurrencyToCents,
  WEEKDAYS_SHORT,
  weekdayOf,
} from "../../lib/format";
import {
  useAddExpense,
  useFinanceFirstDate,
  useFinanceSummary,
  useRemoveExpense,
} from "../../queries/finance";
import { useShopNow } from "../../queries/shop";

const CATEGORIES = ["Produtos", "Aluguel", "Energia", "Água", "Internet", "Equipamento", "Outros"];

export default function FinanceiroPage() {
  return (
    <PainelLayout
      title="FINANCEIRO"
      subtitle="Faturamento, gastos e o resultado do dia ou de qualquer período."
    >
      {() => <FinanceiroContent />}
    </PainelLayout>
  );
}

function FinanceiroContent() {
  const now = useShopNow();
  const first = useFinanceFirstDate(true);
  const today = now.data?.date ?? new Date().toISOString().slice(0, 10);

  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const from = range?.from ?? today;
  const to = range?.to ?? today;

  const summary = useFinanceSummary({ from, to, staffId: null, enabled: Boolean(now.data) });

  const presets: Array<{ label: string; from: string; to: string }> = [
    { label: "Hoje", from: today, to: today },
    { label: "7 dias", from: addDays(today, -6), to: today },
    { label: "30 dias", from: addDays(today, -29), to: today },
    { label: "Mês atual", from: `${today.slice(0, 7)}-01`, to: today },
    { label: "Desde o início", from: first.data?.firstDate ?? today, to: today },
  ];

  if (now.isLoading || summary.isLoading) return <PanelLoader label="Calculando..." />;
  if (summary.isError || !summary.data) {
    return <EmptyState text="Não foi possível carregar o financeiro." />;
  }

  const data = summary.data;
  const profit = data.resultCents >= 0;

  const periodPicker = (
    <div className="card-base p-4">
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => {
          const active = from === preset.from && to === preset.to;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => setRange({ from: preset.from, to: preset.to })}
              className={`rounded-md border px-3 py-2 text-sm transition ${
                active
                  ? "border-flame/50 bg-flame/15 text-bone"
                  : "border-border bg-ink-3/50 text-ash hover:text-bone"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label-base" htmlFor="fin-from">
            De
          </label>
          <input
            id="fin-from"
            type="date"
            className="field"
            value={from}
            max={to}
            onChange={(event) => setRange({ from: event.target.value || today, to })}
          />
        </div>
        <div>
          <label className="label-base" htmlFor="fin-to">
            Até
          </label>
          <input
            id="fin-to"
            type="date"
            className="field"
            value={to}
            min={from}
            onChange={(event) => setRange({ from, to: event.target.value || today })}
          />
        </div>
      </div>
    </div>
  );

  /** Barbeiro vê apenas o próprio dinheiro: nada da loja. */
  if (!data.isOwner) {
    return (
      <div className="space-y-6">
        {periodPicker}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-ash">
              <ArrowUpRight className="size-4 text-leaf" />
              <p className="text-xs font-semibold uppercase tracking-[0.16em]">Você faturou</p>
            </div>
            <p className="mt-2 font-display text-3xl text-bone">{currency(data.myRevenueCents)}</p>
            <p className="mt-1 text-xs text-ash">
              {data.myCount} {data.myCount === 1 ? "atendimento" : "atendimentos"}
            </p>
          </div>
          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-ash">
              <ArrowDownRight className="size-4 text-rust" />
              <p className="text-xs font-semibold uppercase tracking-[0.16em]">Comissão da loja</p>
            </div>
            <p className="mt-2 font-display text-3xl text-gold">
              {currency(data.myCommissionCents)}
            </p>
            <p className="mt-1 text-xs text-ash">
              {data.myCommissionPct}% do que você faturou
            </p>
          </div>
          <div className="card-base p-5 ring-1 ring-leaf/30">
            <div className="flex items-center gap-2 text-ash">
              <TrendingUp className="size-4 text-leaf" />
              <p className="text-xs font-semibold uppercase tracking-[0.16em]">Seu lucro</p>
            </div>
            <p className="mt-2 font-display text-3xl text-leaf">{currency(data.myNetCents)}</p>
            <p className="mt-1 text-xs text-ash">
              {dateBr(from)} — {dateBr(to)}
            </p>
          </div>
        </div>

        <section className="card-base p-5">
          <h2 className="text-xl text-bone">SEUS ATENDIMENTOS</h2>
          {data.appointments.length === 0 ? (
            <EmptyState text="Nenhum atendimento no período." />
          ) : (
            <ul className="mt-3 space-y-2">
              {data.appointments.map((appointment) => (
                <li
                  key={appointment.id}
                  className="flex flex-wrap items-center gap-3 border-t border-border/70 pt-2 text-sm first:border-0 first:pt-0"
                >
                  <span className="w-20 shrink-0 text-ash">{dateBr(appointment.date)}</span>
                  <span className="w-14 shrink-0 text-ash">{appointment.startTime}</span>
                  <span className="min-w-0 flex-1 truncate text-bone">
                    {appointment.clientName}
                    <span className="text-ash">
                      {" · "}
                      {appointment.services.map((service) => service.name).join(", ")}
                    </span>
                  </span>
                  <span className="shrink-0 font-medium text-flame">
                    {currency(appointment.totalCents)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card-base p-5">
          <h2 className="text-xl text-bone">SEUS SERVIÇOS</h2>
          {data.byService.length === 0 ? (
            <EmptyState text="Sem dados no período." />
          ) : (
            <ul className="mt-3 space-y-2">
              {data.byService.map((service) => (
                <li
                  key={service.name}
                  className="flex items-center justify-between gap-3 border-t border-border/70 pt-2 text-sm first:border-0 first:pt-0"
                >
                  <span className="truncate text-bone">{service.name}</span>
                  <span className="shrink-0 text-ash">
                    {service.count}x ·{" "}
                    <span className="font-medium text-flame">{currency(service.revenueCents)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* período */}
      {periodPicker}

      {/* cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card-base p-5">
          <div className="flex items-center gap-2 text-ash">
            <ArrowUpRight className="size-4 text-leaf" />
            <p className="text-xs font-semibold uppercase tracking-[0.16em]">Receita</p>
          </div>
          <p className="mt-2 font-display text-3xl text-bone">{currency(data.revenueCents)}</p>
          <p className="mt-1 text-xs text-ash">
            {data.appointmentCount} {data.appointmentCount === 1 ? "atendimento" : "atendimentos"} ·
            movimento bruto
          </p>
          <p className="mt-1 text-xs text-ash">
            Entra na loja: <span className="font-medium text-flame">{currency(data.shopIncomeCents)}</span>
          </p>
        </div>
        <div className="card-base p-5">
          <div className="flex items-center gap-2 text-ash">
            <ArrowDownRight className="size-4 text-rust" />
            <p className="text-xs font-semibold uppercase tracking-[0.16em]">Gastos</p>
          </div>
          <p className="mt-2 font-display text-3xl text-bone">{currency(data.expensesCents)}</p>
          <p className="mt-1 text-xs text-ash">
            {data.expenses.length} lançamentos
          </p>
        </div>
        <div
          className={`card-base p-5 ring-1 ${profit ? "ring-leaf/30" : "ring-rust/30"}`}
        >
          <div className="flex items-center gap-2 text-ash">
            {profit ? (
              <TrendingUp className="size-4 text-leaf" />
            ) : (
              <TrendingDown className="size-4 text-rust" />
            )}
            <p className="text-xs font-semibold uppercase tracking-[0.16em]">
              {profit ? "Lucro da loja" : "Prejuízo da loja"}
            </p>
          </div>
          <p
            className={`mt-2 font-display text-3xl ${profit ? "text-leaf" : "text-rust"}`}
          >
            {currency(Math.abs(data.resultCents))}
          </p>
          <p className="mt-1 text-xs text-ash">
            Já sem o que fica com os barbeiros ({currency(data.barbersPayoutCents)}) e sem os gastos
          </p>
          <p className="mt-1 text-xs text-ash">
            {dateBr(from)} — {dateBr(to)}
          </p>
        </div>
      </div>

      {/* por dia */}
      <section className="card-base p-5">
        <h2 className="text-xl text-bone">POR DIA</h2>
        {data.byDay.length === 0 ? (
          <EmptyState text="Nenhum movimento no período." />
        ) : (
          <>
          {/* celular: um cartão por dia, sem espremer os valores */}
          <ul className="mt-3 space-y-3 sm:hidden">
            {data.byDay.map((day) => (
              <li key={day.date} className="rounded-lg border border-border bg-ink-3/40 p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-bone">
                    {dateBr(day.date)}{" "}
                    <span className="text-ash">{WEEKDAYS_SHORT[weekdayOf(day.date)]}</span>
                  </p>
                  <p className="text-xs text-ash">
                    {day.count} {day.count === 1 ? "corte" : "cortes"}
                  </p>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <MoneyRow label="Receita" value={currency(day.revenueCents)} className="text-bone" />
                  <MoneyRow label="Entra na loja" value={currency(day.shopIncomeCents)} className="text-flame" />
                  <MoneyRow label="Gastos" value={currency(day.expensesCents)} className="text-ash" />
                  <MoneyRow
                    label="Lucro da loja"
                    value={currency(day.resultCents)}
                    className={`font-medium ${day.resultCents >= 0 ? "text-leaf" : "text-rust"}`}
                  />
                </dl>
              </li>
            ))}
          </ul>
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.14em] text-ash">
                  <th className="py-2 pr-3 font-semibold">Dia</th>
                  <th className="py-2 pr-3 font-semibold">Cortes</th>
                  <th className="py-2 pr-3 font-semibold">Receita</th>
                  <th className="py-2 pr-3 font-semibold">Entra na loja</th>
                  <th className="py-2 pr-3 font-semibold">Gastos</th>
                  <th className="py-2 font-semibold">Lucro da loja</th>
                </tr>
              </thead>
              <tbody>
                {data.byDay.map((day) => (
                  <tr key={day.date} className="border-t border-border/70">
                    <td className="py-2.5 pr-3 text-bone">
                      {dateBr(day.date)}{" "}
                      <span className="text-ash">{WEEKDAYS_SHORT[weekdayOf(day.date)]}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-ash">{day.count}</td>
                    <td className="py-2.5 pr-3 text-bone">{currency(day.revenueCents)}</td>
                    <td className="py-2.5 pr-3 text-flame">{currency(day.shopIncomeCents)}</td>
                    <td className="py-2.5 pr-3 text-ash">{currency(day.expensesCents)}</td>
                    <td
                      className={`py-2.5 font-medium ${
                        day.resultCents >= 0 ? "text-leaf" : "text-rust"
                      }`}
                    >
                      {currency(day.resultCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card-base p-5">
          <h2 className="text-xl text-bone">POR BARBEIRO</h2>
          {data.byBarber.length === 0 ? (
            <EmptyState text="Sem dados no período." />
          ) : (
            <div className="mt-3">
              <ul className="space-y-3 sm:hidden">
                {data.byBarber.map((barber) => (
                  <li key={barber.staffId} className="rounded-lg border border-border bg-ink-3/40 p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="truncate text-bone">{barber.name}</p>
                      <p className="shrink-0 text-xs text-ash">{barber.count}x</p>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      <MoneyRow label="Receita" value={currency(barber.revenueCents)} className="font-medium text-flame" />
                      <MoneyRow
                        label="Comissão p/ loja"
                        value={barber.paysCommission ? `${currency(barber.commissionCents)} (${barber.commissionPct}%)` : "— dono"}
                        className={barber.paysCommission ? "text-gold" : "text-ash"}
                      />
                      <MoneyRow
                        label="Fica com ele"
                        value={barber.paysCommission ? currency(barber.netCents) : "—"}
                        className="text-bone"
                      />
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.14em] text-ash">
                    <th className="py-2 pr-3 font-semibold">Barbeiro</th>
                    <th className="py-2 pr-3 font-semibold">Cortes</th>
                    <th className="py-2 pr-3 font-semibold">Receita</th>
                    <th className="py-2 pr-3 font-semibold">Comissão p/ loja</th>
                    <th className="py-2 font-semibold">Fica com ele</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byBarber.map((barber) => (
                    <tr key={barber.staffId} className="border-t border-border/70">
                      <td className="py-2.5 pr-3 text-bone">{barber.name}</td>
                      <td className="py-2.5 pr-3 text-ash">{barber.count}x</td>
                      <td className="py-2.5 pr-3 font-medium text-flame">
                        {currency(barber.revenueCents)}
                      </td>
                      <td className="py-2.5 pr-3 text-gold">
                        {barber.paysCommission ? (
                          <>
                            {currency(barber.commissionCents)}
                            <span className="ml-1 text-xs text-ash">({barber.commissionPct}%)</span>
                          </>
                        ) : (
                          <span className="text-ash">— dono</span>
                        )}
                      </td>
                      <td className="py-2.5 text-bone">
                        {barber.paysCommission ? currency(barber.netCents) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              <div className="mt-3 space-y-1 text-xs text-ash">
                <p>
                  Comissões que a loja recebe:{" "}
                  <span className="font-medium text-gold">
                    {currency(data.commissionTotalCents)}
                  </span>{" "}
                  · Fica com os barbeiros:{" "}
                  <span className="font-medium text-bone">
                    {currency(data.barbersPayoutCents)}
                  </span>
                </p>
                <p>
                  Entra na loja (seu faturamento + comissões):{" "}
                  <span className="font-medium text-flame">{currency(data.shopIncomeCents)}</span>{" "}
                  · Resultado da loja depois dos gastos:{" "}
                  <span
                    className={`font-medium ${
                      data.resultAfterCommissionCents >= 0 ? "text-leaf" : "text-rust"
                    }`}
                  >
                    {currency(data.resultAfterCommissionCents)}
                  </span>
                </p>
              </div>
            </div>
          )}
        </section>

        <section className="card-base p-5">
          <h2 className="text-xl text-bone">SERVIÇOS MAIS VENDIDOS</h2>
          {data.byService.length === 0 ? (
            <EmptyState text="Sem dados no período." />
          ) : (
            <ul className="mt-3 space-y-2">
              {data.byService.map((service) => (
                <li
                  key={service.name}
                  className="flex items-center justify-between gap-3 border-t border-border/70 pt-2 text-sm first:border-0 first:pt-0"
                >
                  <span className="truncate text-bone">{service.name}</span>
                  <span className="shrink-0 text-ash">
                    {service.count}x ·{" "}
                    <span className="font-medium text-flame">{currency(service.revenueCents)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Expenses expenses={data.expenses} today={today} />
    </div>
  );
}

function MoneyRow({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ash">{label}</dt>
      <dd className={`mt-0.5 whitespace-nowrap ${className ?? ""}`}>{value}</dd>
    </div>
  );
}

function Expenses({
  expenses,
  today,
}: {
  expenses: Array<{
    id: number;
    date: string;
    description: string;
    category: string;
    amountCents: number;
  }>;
  today: string;
}) {
  const toast = useToast();
  const add = useAddExpense();
  const remove = useRemoveExpense();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: today,
    description: "",
    category: "Produtos",
    amount: "",
  });
  const [confirmId, setConfirmId] = useState<number | null>(null);

  async function submit() {
    if (!form.description.trim()) return toast.push("Descreva o gasto.", "error");
    const cents = parseCurrencyToCents(form.amount);
    if (cents <= 0) return toast.push("Informe um valor válido.", "error");
    try {
      await add.mutateAsync({
        date: form.date,
        description: form.description.trim(),
        category: form.category,
        amountCents: cents,
      });
      setForm({ date: today, description: "", category: form.category, amount: "" });
      setOpen(false);
      toast.push("Gasto lançado.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function destroy(id: number) {
    try {
      await remove.mutateAsync({ id });
      setConfirmId(null);
      toast.push("Gasto removido.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  return (
    <section className="card-base p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl text-bone">GASTOS DO PERÍODO</h2>
        <button type="button" className="btn-primary" onClick={() => setOpen((v) => !v)}>
          {open ? <X className="size-4" /> : <Plus className="size-4" />}
          {open ? "Fechar" : "Lançar gasto"}
        </button>
      </div>

      {open && (
        <div className="rise mt-4 grid gap-4 rounded-md border border-border bg-ink-3/40 p-4 sm:grid-cols-2">
          <div>
            <label className="label-base" htmlFor="exp-date">
              Data
            </label>
            <input
              id="exp-date"
              type="date"
              className="field"
              value={form.date}
              onChange={(event) => setForm({ ...form, date: event.target.value })}
            />
          </div>
          <div>
            <label className="label-base" htmlFor="exp-amount">
              Valor (R$)
            </label>
            <input
              id="exp-amount"
              className="field"
              inputMode="decimal"
              placeholder="120,00"
              value={form.amount}
              onChange={(event) => setForm({ ...form, amount: event.target.value })}
            />
          </div>
          <div>
            <label className="label-base" htmlFor="exp-desc">
              Descrição
            </label>
            <input
              id="exp-desc"
              className="field"
              placeholder="Pomada e navalhas"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>
          <div>
            <label className="label-base" htmlFor="exp-cat">
              Categoria
            </label>
            <select
              id="exp-cat"
              className="field"
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
            >
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="button"
              className="btn-primary"
              disabled={add.isPending}
              onClick={submit}
            >
              {add.isPending ? "Salvando..." : "Salvar gasto"}
            </button>
          </div>
        </div>
      )}

      {expenses.length === 0 ? (
        <EmptyState text="Nenhum gasto lançado no período." />
      ) : (
        <ul className="mt-4 space-y-2">
          {expenses.map((expense) => (
            <li
              key={expense.id}
              className="flex flex-wrap items-center gap-3 border-t border-border/70 pt-2 text-sm first:border-0 first:pt-0"
            >
              <span className="w-20 shrink-0 text-ash">{dateBr(expense.date)}</span>
              <span className="min-w-0 flex-1 truncate text-bone">
                {expense.description}
                <span className="text-ash"> · {expense.category}</span>
              </span>
              <span className="shrink-0 font-medium text-rust">
                -{currency(expense.amountCents)}
              </span>
              {confirmId === expense.id ? (
                <span className="flex gap-2">
                  <button
                    type="button"
                    className="btn-danger px-3 py-1.5"
                    disabled={remove.isPending}
                    onClick={() => destroy(expense.id)}
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-3 py-1.5"
                    onClick={() => setConfirmId(null)}
                  >
                    Não
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="btn-ghost px-2.5 py-1.5"
                  title="Excluir gasto"
                  onClick={() => setConfirmId(expense.id)}
                >
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
