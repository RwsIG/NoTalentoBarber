import { ImagePlus, Save, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EmptyState, PainelLayout, PanelLoader } from "../../components/painel/layout";
import { useToast } from "../../components/ui/toast";
import { errorMessage, maskPhone, WEEKDAYS } from "../../lib/format";
import {
  useShopSettings,
  useStaffHours,
  useUpdateSettings,
  useUpdateShopHours,
  useUpdateStaffHours,
} from "../../queries/shop";
import { useStaffList } from "../../queries/staff";
import { useUploadImage } from "../../queries/uploads";

type DayRow = {
  dayOfWeek: number;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  breakStart: string | null;
  breakEnd: string | null;
};

const DEFAULT_DAYS: DayRow[] = Array.from({ length: 7 }, (_, day) => ({
  dayOfWeek: day,
  isOpen: day !== 0,
  openTime: "09:00",
  closeTime: "19:00",
  breakStart: null,
  breakEnd: null,
}));

export default function HorariosPage() {
  return (
    <PainelLayout
      title="HORÁRIOS E REGRAS"
      subtitle="Abertura, fechamento, intervalo entre cortes e horário próprio de cada barbeiro."
    >
      {() => <HorariosContent />}
    </PainelLayout>
  );
}

function HorariosContent() {
  const settings = useShopSettings();

  if (settings.isLoading) return <PanelLoader label="Carregando configurações..." />;
  if (settings.isError || !settings.data) {
    return <EmptyState text="Não foi possível carregar as configurações." />;
  }

  return (
    <div className="space-y-6">
      <ShopHoursCard days={settings.data.hours} />
      <RulesCard settings={settings.data.settings} />
      <StaffHoursCard />
    </div>
  );
}

function normalize(rows: Array<Record<string, unknown>>): DayRow[] {
  if (!rows.length) return DEFAULT_DAYS;
  return DEFAULT_DAYS.map((fallback) => {
    const found = rows.find((row) => Number(row.dayOfWeek) === fallback.dayOfWeek);
    if (!found) return fallback;
    return {
      dayOfWeek: fallback.dayOfWeek,
      isOpen: Boolean(found.isOpen),
      openTime: String(found.openTime ?? "09:00"),
      closeTime: String(found.closeTime ?? "19:00"),
      breakStart: (found.breakStart as string | null) ?? null,
      breakEnd: (found.breakEnd as string | null) ?? null,
    };
  });
}

function DayEditor({
  days,
  onChange,
}: {
  days: DayRow[];
  onChange: (days: DayRow[]) => void;
}) {
  function patch(index: number, changes: Partial<DayRow>) {
    onChange(days.map((day, i) => (i === index ? { ...day, ...changes } : day)));
  }

  return (
    <div className="mt-4 space-y-2">
      {days.map((day, index) => (
        <div
          key={day.dayOfWeek}
          className="rounded-md border border-border bg-ink-3/40 p-3 sm:flex sm:items-center sm:gap-4"
        >
          <label className="flex w-40 shrink-0 items-center gap-2 text-sm text-bone">
            <input
              type="checkbox"
              className="size-4 accent-flame"
              checked={day.isOpen}
              onChange={(event) => patch(index, { isOpen: event.target.checked })}
            />
            {WEEKDAYS[day.dayOfWeek]}
          </label>

          {day.isOpen ? (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:mt-0 sm:flex sm:flex-1 sm:items-end">
              <div>
                <span className="label-base">Abre</span>
                <input
                  type="time"
                  className="field py-2"
                  value={day.openTime}
                  onChange={(event) => patch(index, { openTime: event.target.value })}
                />
              </div>
              <div>
                <span className="label-base">Fecha</span>
                <input
                  type="time"
                  className="field py-2"
                  value={day.closeTime}
                  onChange={(event) => patch(index, { closeTime: event.target.value })}
                />
              </div>
              <div>
                <span className="label-base">Almoço de</span>
                <input
                  type="time"
                  className="field py-2"
                  value={day.breakStart ?? ""}
                  onChange={(event) =>
                    patch(index, { breakStart: event.target.value || null })
                  }
                />
              </div>
              <div>
                <span className="label-base">até</span>
                <input
                  type="time"
                  className="field py-2"
                  value={day.breakEnd ?? ""}
                  onChange={(event) => patch(index, { breakEnd: event.target.value || null })}
                />
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ash sm:mt-0">Fechado</p>
          )}
        </div>
      ))}
    </div>
  );
}

function ShopHoursCard({ days }: { days: Array<Record<string, unknown>> }) {
  const toast = useToast();
  const save = useUpdateShopHours();
  const [rows, setRows] = useState<DayRow[]>(() => normalize(days));

  async function submit() {
    try {
      await save.mutateAsync({ days: rows });
      toast.push("Horários da barbearia salvos.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  return (
    <section className="card-base p-5">
      <p className="text-eyebrow">Funcionamento</p>
      <h2 className="mt-1.5 text-2xl text-bone">HORÁRIO DA BARBEARIA</h2>
      <p className="mt-1 text-sm text-ash">
        Vale para todos, exceto quem tiver horário próprio configurado abaixo.
      </p>
      <DayEditor days={rows} onChange={setRows} />
      <button type="button" className="btn-primary mt-4" disabled={save.isPending} onClick={submit}>
        <Save className="size-4" />
        {save.isPending ? "Salvando..." : "Salvar horários"}
      </button>
    </section>
  );
}

function RulesCard({ settings }: { settings: Record<string, unknown> }) {
  const toast = useToast();
  const save = useUpdateSettings();
  const [form, setForm] = useState({
    shopName: String(settings.shopName ?? "No Talento"),
    shopPhone: String(settings.shopPhone ?? ""),
    address: String(settings.address ?? ""),
    instagram: String(settings.instagram ?? ""),
    gapMin: String(settings.gapMin ?? 0),
    slotStepMin: String(settings.slotStepMin ?? 30),
    minLeadMin: String(settings.minLeadMin ?? 15),
    maxAdvanceDays: String(settings.maxAdvanceDays ?? 30),
  });
  const [logoUrl, setLogoUrl] = useState<string | null>(
    settings.logoUrl ? String(settings.logoUrl) : null,
  );
  const [heroPhoto, setHeroPhoto] = useState<string | null>(
    settings.heroPhotoUrl ? String(settings.heroPhotoUrl) : null,
  );
  // até 6 fotos na seção Horários; a lista guarda null nos espaços vazios
  const [photos, setPhotos] = useState<Array<string | null>>(() =>
    [
      settings.hoursPhoto1Url,
      settings.hoursPhoto2Url,
      settings.hoursPhoto3Url,
      settings.hoursPhoto4Url,
      settings.hoursPhoto5Url,
      settings.hoursPhoto6Url,
    ].map((value) => (value ? String(value) : null)),
  );
  const setPhotoAt = (index: number, value: string | null) =>
    setPhotos((current) => current.map((item, i) => (i === index ? value : item)));

  async function submit() {
    try {
      await save.mutateAsync({
        shopName: form.shopName.trim() || "No Talento",
        shopPhone: form.shopPhone.replace(/\D/g, ""),
        address: form.address.trim(),
        instagram: form.instagram.trim().replace(/^@/, ""),
        gapMin: Number(form.gapMin) || 0,
        slotStepMin: Number(form.slotStepMin) || 30,
        minLeadMin: Number(form.minLeadMin) || 0,
        maxAdvanceDays: Number(form.maxAdvanceDays) || 30,
        logoUrl,
        heroPhotoUrl: heroPhoto,
        hoursPhoto1Url: photos[0],
        hoursPhoto2Url: photos[1],
        hoursPhoto3Url: photos[2],
        hoursPhoto4Url: photos[3],
        hoursPhoto5Url: photos[4],
        hoursPhoto6Url: photos[5],
      });
      toast.push("Configurações salvas.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  return (
    <section className="card-base p-5">
      <p className="text-eyebrow">Regras</p>
      <h2 className="mt-1.5 text-2xl text-bone">AGENDA E CONTATO</h2>

      <ImagePicker
        value={logoUrl}
        onChange={setLogoUrl}
        folder="logo"
        label="Logo do estabelecimento"
        hint="JPG ou PNG, até 8 MB. Aparece no site e no painel."
      />
      <ImagePicker
        value={heroPhoto}
        onChange={setHeroPhoto}
        folder="site"
        label="Foto do topo do site"
        hint="A foto grande ao lado do título, na primeira tela. JPG ou PNG, até 8 MB."
      />

      <div className="mt-5 rounded-lg border border-white/8 bg-black/20 p-4">
        <p className="text-eyebrow">Galeria da seção Horários</p>
        <p className="mt-1.5 text-sm text-ash">
          Até 6 fotos. O site se ajusta sozinho à quantidade que você colocar — pode usar 1, 2, 3 ou
          todas as 6, sem ficar espaço vazio. Deixe em branco as que não quiser usar.
        </p>
        <div className="mt-1 grid gap-x-5 sm:grid-cols-2">
          {photos.map((photo, index) => (
            <ImagePicker
              key={`hours-photo-${index}`}
              value={photo}
              onChange={(value) => setPhotoAt(index, value)}
              folder="site"
              label={`Foto ${index + 1}`}
              hint={
                index === 0
                  ? "A principal da galeria — aparece em destaque. Até 8 MB."
                  : "JPG ou PNG, até 8 MB."
              }
            />
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label-base" htmlFor="cfg-name">
            Nome da barbearia
          </label>
          <input
            id="cfg-name"
            className="field"
            value={form.shopName}
            onChange={(event) => setForm({ ...form, shopName: event.target.value })}
          />
        </div>
        <div>
          <label className="label-base" htmlFor="cfg-phone">
            WhatsApp da barbearia
          </label>
          <input
            id="cfg-phone"
            className="field"
            inputMode="tel"
            value={maskPhone(form.shopPhone)}
            onChange={(event) => setForm({ ...form, shopPhone: event.target.value })}
          />
        </div>
        <div>
          <label className="label-base" htmlFor="cfg-address">
            Endereço
          </label>
          <input
            id="cfg-address"
            className="field"
            value={form.address}
            onChange={(event) => setForm({ ...form, address: event.target.value })}
          />
        </div>
        <div>
          <label className="label-base" htmlFor="cfg-insta">
            Instagram (sem @)
          </label>
          <input
            id="cfg-insta"
            className="field"
            value={form.instagram}
            onChange={(event) => setForm({ ...form, instagram: event.target.value })}
          />
        </div>
        <div>
          <label className="label-base" htmlFor="cfg-gap">
            Intervalo entre cortes (min)
          </label>
          <input
            id="cfg-gap"
            className="field"
            inputMode="numeric"
            value={form.gapMin}
            onChange={(event) => setForm({ ...form, gapMin: event.target.value })}
          />
          <p className="mt-1 text-xs text-ash">Folga automática depois de cada atendimento.</p>
        </div>
        <div>
          <label className="label-base" htmlFor="cfg-step">
            Grade de horários (min)
          </label>
          <input
            id="cfg-step"
            className="field"
            inputMode="numeric"
            value={form.slotStepMin}
            onChange={(event) => setForm({ ...form, slotStepMin: event.target.value })}
          />
          <p className="mt-1 text-xs text-ash">De quanto em quanto tempo os horários aparecem.</p>
        </div>
        <div>
          <label className="label-base" htmlFor="cfg-lead">
            Antecedência mínima do cliente (min)
          </label>
          <input
            id="cfg-lead"
            className="field"
            inputMode="numeric"
            value={form.minLeadMin}
            onChange={(event) => setForm({ ...form, minLeadMin: event.target.value })}
          />
          <p className="mt-1 text-xs text-ash">
            O encaixe feito pelo barbeiro ignora esse limite — só não pode ter passado.
          </p>
        </div>
        <div>
          <label className="label-base" htmlFor="cfg-adv">
            Agendar com até (dias)
          </label>
          <input
            id="cfg-adv"
            className="field"
            inputMode="numeric"
            value={form.maxAdvanceDays}
            onChange={(event) => setForm({ ...form, maxAdvanceDays: event.target.value })}
          />
        </div>
      </div>
      <button type="button" className="btn-primary mt-4" disabled={save.isPending} onClick={submit}>
        <Save className="size-4" />
        {save.isPending ? "Salvando..." : "Salvar configurações"}
      </button>
    </section>
  );
}

function StaffHoursCard() {
  const toast = useToast();
  const list = useStaffList();
  const [selected, setSelected] = useState<number | null>(null);
  const hours = useStaffHours(selected);
  const save = useUpdateStaffHours();

  const [useShop, setUseShop] = useState(true);
  const [slotStep, setSlotStep] = useState("");
  const [rows, setRows] = useState<DayRow[]>(DEFAULT_DAYS);

  useEffect(() => {
    const members = list.data;
    if (members && members.length > 0 && selected === null) setSelected(members[0].id);
  }, [list.data, selected]);

  useEffect(() => {
    if (!hours.data) return;
    setUseShop(hours.data.usesShopHours);
    setSlotStep(hours.data.slotStepMin?.toString() ?? "");
    setRows(normalize(hours.data.custom.length ? hours.data.custom : hours.data.effective));
  }, [hours.data]);

  async function submit() {
    if (selected === null || !hours.data) return;
    const interval = slotStep.trim() ? Number(slotStep) : null;
    if (!useShop && interval !== null && (!Number.isInteger(interval) || interval < 5 || interval > 120)) {
      toast.push("Informe um intervalo de 5 a 120 minutos.", "error");
      return;
    }
    try {
      await save.mutateAsync({
        staffId: selected,
        useShopHours: useShop,
        days: useShop ? undefined : rows,
        slotStepMin: useShop ? null : interval,
      });
      toast.push("Horário do funcionário salvo.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  const members = list.data ?? [];

  return (
    <section className="card-base p-5">
      <p className="text-eyebrow">Por funcionário</p>
      <h2 className="mt-1.5 text-2xl text-bone">HORÁRIO PRÓPRIO</h2>
      <p className="mt-1 text-sm text-ash">
        Use quando um barbeiro trabalha em horário diferente do da barbearia.
      </p>

      {list.isLoading ? <PanelLoader /> : list.isError ? <EmptyState text="Não foi possível carregar a equipe." /> : members.length === 0 ? (
        <EmptyState text="Cadastre a equipe primeiro." />
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {members.map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => setSelected(member.id)}
                className={`rounded-md border px-3 py-2 text-sm transition ${
                  selected === member.id
                    ? "border-flame/50 bg-flame/15 text-bone"
                    : "border-border bg-ink-3/50 text-ash hover:text-bone"
                }`}
              >
                {member.name}
              </button>
            ))}
          </div>

          {selected === null || hours.isLoading ? (
            <PanelLoader />
          ) : hours.isError || !hours.data ? (
            <EmptyState text="Não foi possível carregar o horário do funcionário." />
          ) : (
            <>
              <label className="mt-4 flex items-center gap-2 text-sm text-bone">
                <input
                  type="checkbox"
                  className="size-4 accent-flame"
                  checked={useShop}
                  onChange={(event) => setUseShop(event.target.checked)}
                />
                Usa o horário da barbearia
              </label>
              {!useShop && (
                <>
                  <div className="mt-4 rounded-lg border border-border bg-ink-3/40 p-3">
                    <label htmlFor="staff-slot-step" className="label-base">Grade individual (min)</label>
                    <input id="staff-slot-step" type="number" inputMode="numeric" min={5} max={120} step={1}
                      value={slotStep} onChange={(event) => setSlotStep(event.target.value)}
                      placeholder="Padrão da barbearia" aria-describedby="staff-slot-hint" className="field mt-1 max-w-56" />
                    <p id="staff-slot-hint" className="mt-2 text-xs text-ash">Ex.: 20 oferece 09:00, 09:20, 09:40. Deixe em branco para usar a grade da barbearia. A duração de cada serviço continua a mesma.</p>
                  </div>
                  <DayEditor days={rows} onChange={setRows} />
                </>
              )}
              <button
                type="button"
                className="btn-primary mt-4"
                disabled={save.isPending || selected === null}
                onClick={submit}
              >
                <Save className="size-4" />
                {save.isPending ? "Salvando..." : "Salvar"}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}

/** Upload de uma imagem do site (logo, fotos da página inicial). */
function ImagePicker({
  value,
  onChange,
  label,
  hint,
  folder,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  label: string;
  hint: string;
  folder: "logo" | "site";
}) {
  const toast = useToast();
  const upload = useUploadImage();
  const inputRef = useRef<HTMLInputElement>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      const url = await upload.mutateAsync({ file, folder });
      onChange(url);
      toast.push("Imagem enviada. Clique em salvar para aplicar.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-4 rounded-md border border-border bg-ink-3/40 p-4">
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-md border border-flame/40 bg-flame/10">
        {value ? (
          <img src={value} alt={label} className="size-full object-cover" />
        ) : (
          <ImagePlus className="size-5 text-flame" />
        )}
      </span>
      <div className="min-w-0">
        <p className="label-base">{label}</p>
        <p className="text-xs text-ash">{hint}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-ghost px-3 py-2 text-xs"
            disabled={upload.isPending}
            onClick={() => inputRef.current?.click()}
          >
            <ImagePlus className="size-3.5" />
            {upload.isPending ? "Enviando..." : value ? "Trocar imagem" : "Escolher imagem"}
          </button>
          {value && (
            <button
              type="button"
              className="btn-ghost px-3 py-2 text-xs text-rust"
              onClick={() => onChange(null)}
            >
              <Trash2 className="size-3.5" /> Remover
            </button>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
