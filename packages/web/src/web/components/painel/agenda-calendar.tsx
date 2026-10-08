import { CalendarDays, ChevronLeft, ChevronRight, List, Plus, UserRound } from "lucide-react";
import { useMemo } from "react";
import { addDays, currency, dateBr, WEEKDAYS_SHORT, weekdayOf } from "../../lib/format";
import { useCalendarAgenda } from "../../queries/appointments";
import { EmptyState, PanelLoader } from "./layout";

export type CalendarView = "day" | "week" | "month" | "list";
type CalendarData = NonNullable<ReturnType<typeof useCalendarAgenda>["data"]>;
type Day = CalendarData["days"][number];
type Block = Day["agenda"][number];
type Appointment = Block["appointments"][number];
const VIEWS: Array<{ value: CalendarView; label: string }> = [
  { value: "day", label: "Dia" }, { value: "week", label: "Semana" },
  { value: "month", label: "Mês" }, { value: "list", label: "Lista" },
];
const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const time = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
const monthLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
const weekStart = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));
const total = (day?: Day) => day?.agenda.reduce((sum, b) => sum + b.appointments.filter(a => a.status !== "cancelled").length, 0) ?? 0;

export function AgendaCalendar({ date, today, staffId, view, onView, onSelect, onFit, onAppointment }: {
  date: string; today: string; staffId: number | null; view: CalendarView;
  onView: (view: CalendarView) => void; onSelect: (date: string) => void;
  onFit: (date: string, staffId: number, name: string, time: string) => void;
  onAppointment: (date: string, id: number) => void;
}) {
  const first = `${date.slice(0, 7)}-01`;
  const from = weekStart(first);
  const to = addDays(from, 41);
  const calendar = useCalendarAgenda({ from, to, staffId });
  const days = calendar.data?.days ?? [];
  const monthDays = days.filter(day => day.date.slice(0, 7) === date.slice(0, 7));
  const selected = days.find(day => day.date === date);
  const startWeek = weekStart(date);
  const weekDays = Array.from({ length: 7 }, (_, i) => days.find(d => d.date === addDays(startWeek, i))).filter((d): d is Day => Boolean(d));
  function choose(value: string) { onSelect(value); onView("day"); }
  function move(direction: number) {
    if (view === "month") {
      const d = new Date(`${first}T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + direction);
      onSelect(d.toISOString().slice(0, 10));
    } else onSelect(addDays(date, direction * (view === "week" ? 7 : 1)));
  }
  const nextFree = selected?.agenda.flatMap(b => b.freeSlots.map(slot => ({ block: b, slot }))).sort((a, b) => a.slot.localeCompare(b.slot))[0];
  return <section className="space-y-4" aria-label="Calendário da agenda">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="relative">
        <span className="pointer-events-none absolute -top-7 left-0 font-display text-6xl text-bone/5" aria-hidden="true">{date.slice(0, 4)}</span>
        <h2 className="relative font-display text-3xl capitalize text-bone">{monthLabel(date)} {view === "month" ? date.slice(0, 4) : Number(date.slice(8))}</h2>
        <p className="mt-0.5 text-xs text-ash">{view === "week" ? `${dateBr(startWeek)} — ${dateBr(addDays(startWeek, 6))}` : `${WEEKDAYS_SHORT[weekdayOf(date)]} · ${dateBr(date)}`}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost h-9 px-3 text-xs" onClick={() => choose(today)}><span className="size-1.5 rounded-full bg-flame" />Hoje</button>
        <div className="flex gap-1">
          <button type="button" className="grid size-9 place-items-center rounded-full border border-border text-bone hover:border-flame" aria-label="Período anterior" onClick={() => move(-1)}><ChevronLeft className="size-4" /></button>
          <button type="button" className="grid size-9 place-items-center rounded-full border border-border text-bone hover:border-flame" aria-label="Próximo período" onClick={() => move(1)}><ChevronRight className="size-4" /></button>
        </div>
        <button type="button" className="btn-primary h-9 px-3 text-xs disabled:opacity-40" disabled={!nextFree || calendar.isFetching} onClick={() => nextFree && onFit(date, nextFree.block.barber.id, nextFree.block.barber.name, nextFree.slot)}><Plus className="size-3.5" />Encaixar</button>
        <div className="flex rounded-full border border-border bg-ink-2 p-1" role="group" aria-label="Visualização da agenda">
          {VIEWS.map(item => <button type="button" key={item.value} aria-pressed={view === item.value} onClick={() => onView(item.value)} className={`rounded-full px-3 py-1.5 text-xs transition ${view === item.value ? "bg-bone text-ink" : "text-ash hover:text-bone"}`}>{item.label}</button>)}
        </div>
        <input type="date" aria-label="Selecionar data da agenda" className="h-9 max-w-[150px] rounded-md border border-border bg-ink-2 px-2 text-xs text-bone [color-scheme:dark]" value={date} onChange={e => e.target.value && choose(e.target.value)} />
      </div>
    </div>

    <div className="overflow-x-auto rounded-xl border border-border bg-ink-2/40">
      <div className="grid min-w-[640px] grid-cols-16 sm:grid-cols-16" style={{ gridTemplateColumns: "repeat(16, minmax(0, 1fr))" }}>
        {Array.from({ length: new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0).getDate() }, (_, i) => {
          const value = `${date.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`;
          const day = monthDays.find(d => d.date === value);
          const available = day?.agenda.some(b => b.freeSlots.length > 0);
          const count = total(day);
          return <button type="button" key={value} onClick={() => choose(value)} aria-label={`${dateBr(value)}, ${count} agendamentos`} aria-pressed={value === date} className={`relative flex h-14 flex-col justify-between border-r border-b border-border px-2 py-1.5 text-left text-[10px] transition ${value === date ? "rounded-md bg-flame/10 ring-1 ring-inset ring-flame text-flame" : "text-ash hover:bg-ink-3"}`}>
            <span className="flex justify-between text-[8px] uppercase text-ash/60"><span>{WEEKDAYS_SHORT[weekdayOf(value)].slice(0, 1)}</span>{value === today && <span className="size-1 rounded-full bg-flame" />}</span>
            <span>{i + 1}</span>
            <span className={`h-1 w-full rounded-sm ${available ? "bg-leaf/75" : count ? "bg-flame/60" : "bg-border"}`} />
          </button>;
        })}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-ash">
      <div className="flex items-center gap-4"><span className="flex items-center gap-1.5"><span className="h-1 w-3 rounded bg-leaf" />Com vagas</span><span className="flex items-center gap-1.5"><span className="h-1 w-3 rounded bg-flame" />Agendamentos</span><span>Pausas hachuradas</span></div>
      <span aria-live="polite">{calendar.isFetching ? "Atualizando..." : "Atualização automática"}</span>
    </div>

    {calendar.isLoading ? <PanelLoader label="Carregando calendário..." /> : calendar.isError ? <div className="space-y-3"><EmptyState text="Não foi possível carregar o calendário." /><button type="button" className="btn-ghost" onClick={() => calendar.refetch()}>Tentar novamente</button></div> : view === "month" ? <MonthGrid days={days} date={date} today={today} onSelect={choose} onAppointment={onAppointment} /> : view === "list" ? <div className="flex items-center gap-2 text-sm text-ash"><List className="size-4 text-flame" />Lista de atendimentos de {dateBr(date)}</div> : <TimeGrid days={view === "week" ? weekDays : selected ? [selected] : []} week={view === "week"} now={calendar.data?.now} onFit={onFit} onAppointment={onAppointment} step={calendar.data?.settings.slotStepMin ?? 15} />}
  </section>;
}

function MonthGrid({ days, date, today, onSelect, onAppointment }: { days: Day[]; date: string; today: string; onSelect: (date: string) => void; onAppointment: (date: string, id: number) => void }) {
  return <div className="overflow-x-auto rounded-xl border border-border bg-ink-2/40">
    <div className="grid min-w-[680px] grid-cols-7">
      {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map(day => <div key={day} className="border-b border-border p-3 text-center text-[10px] uppercase tracking-wider text-ash">{day}</div>)}
      {days.map(day => <div key={day.date} className={`min-h-32 border-b border-r border-border p-2 ${day.date.slice(0, 7) !== date.slice(0, 7) ? "opacity-45" : ""}`}>
        <button type="button" onClick={() => onSelect(day.date)} aria-label={`Abrir agenda de ${dateBr(day.date)}`} className={`mb-2 grid size-7 place-items-center rounded-full text-xs ${day.date === today ? "bg-flame text-ink" : day.date === date ? "ring-1 ring-flame text-flame" : "text-bone hover:bg-ink-3"}`}>{Number(day.date.slice(8))}</button>
        <div className="space-y-1">
          {day.agenda.flatMap(b => b.appointments.filter(a => a.status !== "cancelled").map(a => ({ a, barber: b.barber.name }))).slice(0, 3).map(({ a, barber }) => <button key={a.id} type="button" title={`${barber} · ${a.clientName}`} onClick={() => onAppointment(day.date, a.id)} className={`w-full truncate rounded border-l-2 px-2 py-1 text-left text-[10px] ${a.status === "done" ? "border-leaf bg-leaf/10 text-leaf" : "border-flame bg-flame/10 text-bone"}`}>{a.startTime} {a.clientName}</button>)}
          {total(day) > 3 && <button type="button" onClick={() => onSelect(day.date)} className="text-[10px] text-flame">+{total(day) - 3} atendimentos</button>}
          {total(day) === 0 && <button type="button" onClick={() => onSelect(day.date)} className="text-[10px] text-ash/70">{day.agenda.some(b => b.hours.isOpen) ? "Sem agendamentos" : "Fechado"}</button>}
        </div>
      </div>)}
    </div>
  </div>;
}

function TimeGrid({ days, week, now, step, onFit, onAppointment }: { days: Day[]; week: boolean; now?: CalendarData["now"]; step: number; onFit: (date: string, staffId: number, name: string, time: string) => void; onAppointment: (date: string, id: number) => void }) {
  const columns = useMemo(() => week ? days.map(day => ({ date: day.date, label: `${WEEKDAYS_SHORT[weekdayOf(day.date)]} ${Number(day.date.slice(8))}`, blocks: day.agenda })) : days.flatMap(day => day.agenda.map(b => ({ date: day.date, label: b.barber.name, blocks: [b] }))), [days, week]);
  if (!columns.length) return <EmptyState text="Nenhum profissional disponível para esta agenda." />;
  const allBlocks = days.flatMap(d => d.agenda);
  const open = allBlocks.filter(b => b.hours.isOpen);
  const starts = open.map(b => minutes(b.hours.openTime));
  const ends = open.map(b => minutes(b.hours.closeTime));
  const events = allBlocks.flatMap(b => b.appointments.filter(a => a.status !== "cancelled"));
  const start = Math.floor(Math.min(...starts, ...events.map(a => minutes(a.startTime)), 9 * 60) / 60) * 60;
  const end = Math.ceil(Math.max(...ends, ...events.map(a => minutes(a.endTime)), 19 * 60) / 60) * 60;
  const unit = 1.6;
  const interval = Math.max(5, Math.min(60, step));
  const height = (end - start) * unit;
  const slots = Array.from({ length: Math.ceil((end - start) / interval) }, (_, i) => start + i * interval);
  return <div className="overflow-hidden rounded-xl border border-border bg-ink-2/30">
    <div className="max-h-[650px] overflow-auto" tabIndex={0} aria-label="Grade de horários">
      <div style={{ minWidth: Math.max(560, columns.length * (week ? 160 : 220) + 52) }}>
        <div className="sticky top-0 z-20 grid border-b border-border bg-ink-2" style={{ gridTemplateColumns: `52px repeat(${columns.length}, minmax(0, 1fr))` }}>
          <span className="grid place-items-center text-ash"><ClockIcon /></span>
          {columns.map((col, i) => <div key={`${col.date}-${i}`} className="flex items-center justify-center gap-2 border-l border-border px-3 py-3 text-center text-xs text-bone">
            {!week && (col.blocks[0].barber.photoUrl ? <img src={col.blocks[0].barber.photoUrl} alt="" className="size-7 rounded-full object-cover" /> : <UserRound className="size-5 text-ash" />)}
            <span><span className="block font-medium">{col.label}</span><span className="mt-0.5 block text-[9px] text-ash">{week ? `${total(days.find(d => d.date === col.date))} agendamentos` : `${col.blocks[0].appointments.filter(a => a.status !== "cancelled").length} agendamentos`}</span></span>
          </div>)}
        </div>
        <div className="grid" style={{ gridTemplateColumns: `52px repeat(${columns.length}, minmax(0, 1fr))` }}>
          <div className="relative" style={{ height }}>{Array.from({ length: (end - start) / 60 }, (_, i) => <span key={i} className="absolute right-2 text-[10px] tabular-nums text-ash" style={{ top: i * 60 * unit + 3 }}>{time(start + i * 60)}</span>)}</div>
          {columns.map((col, index) => <div key={`${col.date}-${index}`} className="relative border-l border-border" style={{ height }}>
            {slots.map(slot => <div key={slot} className={`absolute w-full ${slot % 60 === 0 ? "border-t border-border" : "border-t border-dashed border-bone/5"}`} style={{ top: (slot - start) * unit, height: interval * unit }} />)}
            {col.blocks.length === 0 && <div className="absolute inset-0 bg-ink-3/50" />}
            {col.blocks.map((block, lane) => <div key={block.barber.id} className="absolute inset-y-0" style={{ left: `${lane * 100 / col.blocks.length}%`, width: `${100 / col.blocks.length}%` }}>
              {slots.map(slot => {
                const h = block.hours;
                const pause = !h.isOpen || slot < minutes(h.openTime) || slot >= minutes(h.closeTime) || Boolean(h.breakStart && h.breakEnd && slot >= minutes(h.breakStart) && slot < minutes(h.breakEnd));
                const free = block.freeSlots.includes(time(slot));
                return pause ? <div key={slot} className="absolute w-full" style={{ top: (slot - start) * unit, height: interval * unit, backgroundImage: "repeating-linear-gradient(135deg,transparent,transparent 3px,rgba(154,150,142,.08) 3px,rgba(154,150,142,.08) 4px)" }} /> : free ? <button key={slot} type="button" aria-label={`Encaixar ${block.barber.name}, ${dateBr(col.date)}, ${time(slot)}`} onClick={() => onFit(col.date, block.barber.id, block.barber.name, time(slot))} className="group absolute w-full text-left text-[10px] text-transparent transition hover:bg-leaf/10 hover:text-leaf focus:bg-leaf/10 focus:text-leaf" style={{ top: (slot - start) * unit, height: interval * unit }}><span className="px-2">+ {time(slot)}</span></button> : null;
              })}
              {block.appointments.filter(a => a.status !== "cancelled").map(a => <Event key={a.id} appointment={a} barber={block.barber.name} start={start} unit={unit} week={week} onClick={() => onAppointment(col.date, a.id)} />)}
            </div>)}
            {now && col.date === now.date && now.minutes >= start && now.minutes <= end && <div className="pointer-events-none absolute z-10 w-full border-t border-flame" style={{ top: (now.minutes - start) * unit }}><span className="absolute -left-1 -top-1 size-2 rounded-full bg-flame" /></div>}
          </div>)}
        </div>
      </div>
    </div>
    <p className="border-t border-border px-4 py-3 text-[10px] text-ash">Clique em um horário livre para encaixar ou em um atendimento para ver os detalhes.</p>
  </div>;
}

function ClockIcon() { return <CalendarDays className="size-4" />; }
function Event({ appointment: a, barber, start, unit, week, onClick }: { appointment: Appointment; barber: string; start: number; unit: number; week: boolean; onClick: () => void }) {
  const height = Math.max(20, (minutes(a.endTime) - minutes(a.startTime)) * unit - 2);
  return <button type="button" aria-label={`${a.startTime}, ${a.clientName}, ${barber}`} title={`${a.startTime}–${a.endTime} · ${a.clientName} · ${barber} · ${a.services.map(s => s.name).join(", ")}`} onClick={onClick} className={`absolute inset-x-1 z-[5] overflow-hidden rounded border-l-[3px] px-2 text-left transition hover:brightness-125 ${a.status === "done" ? "border-leaf bg-[#173025] text-bone" : a.status === "no_show" ? "border-ash bg-ink-3 text-ash" : "border-flame bg-[#402717] text-bone"}`} style={{ top: (minutes(a.startTime) - start) * unit + 1, height }}>
    <span className="block truncate text-[10px] font-medium">{a.startTime} {a.clientName}</span>
    {height > 35 && <span className="block truncate text-[9px] text-bone/70">{week ? barber : a.services.map(s => s.name).join(", ")}</span>}
    {height > 55 && <span className="block text-[9px] text-bone/70">{currency(a.totalCents)} · {a.status === "done" ? "Atendido" : a.status === "no_show" ? "Faltou" : "Confirmado"}</span>}
  </button>;
}