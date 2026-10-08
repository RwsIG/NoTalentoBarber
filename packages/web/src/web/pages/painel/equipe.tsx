import { Camera, Eye, EyeOff, Instagram, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { EmptyState, PainelLayout, PanelLoader } from "../../components/painel/layout";
import { useToast } from "../../components/ui/toast";
import { errorMessage, isValidEmail, isValidPhone, maskPhone } from "../../lib/format";
import {
  useCreateStaff,
  useRemoveStaff,
  useStaffList,
  useUpdateStaff,
} from "../../queries/staff";
import { useUploadImage } from "../../queries/uploads";

type NewDraft = {
  name: string;
  email: string;
  password: string;
  phone: string;
  bio: string;
  instagram: string;
  role: "owner" | "barber";
  photoUrl: string | null;
  commissionPct: number;
};

const EMPTY: NewDraft = {
  name: "",
  email: "",
  password: "",
  phone: "",
  bio: "",
  instagram: "",
  role: "barber",
  photoUrl: null,
  commissionPct: 0,
};

/** Campo de senha com botão de "ver senha". */
function PasswordField({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="label-base" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          className="field pr-12"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          onClick={() => setShow((current) => !current)}
          aria-label={show ? "Esconder senha" : "Ver senha"}
          title={show ? "Esconder senha" : "Ver senha"}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-2 text-ash transition hover:bg-white/10 hover:text-bone"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {hint ? <p className="mt-1 text-xs text-ash">{hint}</p> : null}
    </div>
  );
}

/** Foto de perfil: escolhe o arquivo, envia para o storage e devolve o caminho. */
function PhotoPicker({
  value,
  name,
  onChange,
}: {
  value: string | null;
  name: string;
  onChange: (url: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useUploadImage();
  const toast = useToast();

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      const url = await upload.mutateAsync({ file, folder: "equipe" });
      onChange(url);
      toast.push("Foto enviada.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="size-16 shrink-0 overflow-hidden rounded-full border border-border bg-flame/10">
        {value ? (
          <img src={value} alt={name || "Foto"} className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center font-display text-xl text-flame">
            {(name || "?").slice(0, 1).toUpperCase()}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => pick(event.target.files?.[0])}
        />
        <button
          type="button"
          className="btn-ghost px-3 py-2 text-xs"
          disabled={upload.isPending}
          onClick={() => inputRef.current?.click()}
        >
          <Camera className="size-3.5 text-flame" />
          {upload.isPending ? "Enviando..." : value ? "Trocar foto" : "Escolher foto"}
        </button>
        {value && (
          <button
            type="button"
            className="btn-ghost px-3 py-2 text-xs"
            onClick={() => onChange(null)}
          >
            Remover
          </button>
        )}
      </div>
    </div>
  );
}

export default function EquipePage() {
  return (
    <PainelLayout
      title="EQUIPE"
      subtitle="Cadastre os barbeiros. Cada um entra no painel com o próprio e-mail e senha."
    >
      {(staff) => <EquipeContent meId={staff.id} />}
    </PainelLayout>
  );
}

function EquipeContent({ meId }: { meId: number }) {
  const toast = useToast();
  const list = useStaffList();
  const create = useCreateStaff();
  const update = useUpdateStaff();
  const remove = useRemoveStaff();

  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<NewDraft>(EMPTY);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState({
    name: "",
    email: "",
    password: "",
    phone: "",
    bio: "",
    instagram: "",
    role: "barber" as "owner" | "barber",
    active: true,
    photoUrl: null as string | null,
    commissionPct: 0,
  });
  const [confirmId, setConfirmId] = useState<number | null>(null);

  async function submitNew() {
    if (!draft.name.trim()) return toast.push("Informe o nome.", "error");
    if (!draft.email.trim()) return toast.push("Informe o e-mail.", "error");
    if (draft.password.length < 8 || !/[A-Za-z]/.test(draft.password) || !/\d/.test(draft.password)) {
      return toast.push("A senha precisa de no mínimo 8 caracteres, com letras e pelo menos um número.", "error");
    }
    if (draft.phone.trim() && !isValidPhone(draft.phone)) {
      return toast.push("WhatsApp inválido. Use DDD + número — ou deixe em branco.", "error");
    }
    try {
      await create.mutateAsync({
        name: draft.name.trim(),
        email: draft.email.trim(),
        password: draft.password,
        phone: draft.phone.replace(/\D/g, ""),
        bio: draft.bio.trim(),
        instagram: draft.instagram.trim(),
        role: draft.role,
        photoUrl: draft.photoUrl,
        commissionPct: draft.commissionPct,
      });
      setDraft(EMPTY);
      setCreating(false);
      toast.push("Funcionário cadastrado.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function submitEdit(id: number, currentEmail: string | null) {
    if (editDraft.phone.trim() && !isValidPhone(editDraft.phone)) {
      return toast.push("WhatsApp inválido. Use DDD + número — ou deixe em branco.", "error");
    }
    const email = editDraft.email.trim();
    // Compara respeitando maiúsculas/minúsculas: trocar só a capitalização também é uma mudança.
    const emailChanged = email !== (currentEmail ?? "").trim();
    if (emailChanged && !isValidEmail(email)) {
      return toast.push("E-mail de acesso inválido.", "error");
    }
    const password = editDraft.password;
    if (password && (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))) {
      return toast.push("A senha precisa de no mínimo 8 caracteres, com letras e pelo menos um número.", "error");
    }
    try {
      await update.mutateAsync({
        id,
        name: editDraft.name.trim(),
        phone: editDraft.phone.replace(/\D/g, ""),
        bio: editDraft.bio.trim(),
        instagram: editDraft.instagram.trim(),
        role: editDraft.role,
        active: editDraft.active,
        photoUrl: editDraft.photoUrl,
        commissionPct: editDraft.commissionPct,
        ...(emailChanged ? { email } : {}),
        ...(password ? { password } : {}),
      });
      setEditingId(null);
      setEditDraft((d) => ({ ...d, password: "" }));
      if (id === meId && (emailChanged || password)) {
        toast.push("Acesso atualizado. Use os novos dados no próximo login.", "success");
      } else if (emailChanged || password) {
        toast.push("Dados de acesso atualizados. Avise o funcionário.", "success");
      } else {
        toast.push("Dados atualizados.", "success");
      }
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function destroy(id: number) {
    try {
      await remove.mutateAsync({ id });
      setConfirmId(null);
      toast.push("Funcionário removido.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  if (list.isLoading) return <PanelLoader label="Carregando equipe..." />;
  if (list.isError) return <EmptyState text="Não foi possível carregar a equipe." />;

  const members = list.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ash">
          {members.length} {members.length === 1 ? "pessoa na equipe" : "pessoas na equipe"}
        </p>
        <button type="button" className="btn-primary" onClick={() => {
            setCreating((v) => {
              if (!v) setDraft(EMPTY);
              return !v;
            });
            setEditingId(null);
          }}>
          {creating ? <X className="size-4" /> : <Plus className="size-4" />}
          {creating ? "Fechar" : "Novo funcionário"}
        </button>
      </div>

      {creating && (
        <div className="card-base rise p-5">
          <h2 className="text-xl text-bone">NOVO FUNCIONÁRIO</h2>
          <div className="mt-4">
            <p className="label-base">Foto de perfil</p>
            <PhotoPicker
              value={draft.photoUrl}
              name={draft.name}
              onChange={(photoUrl) => setDraft({ ...draft, photoUrl })}
            />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="st-name">
                Nome
              </label>
              <input
                id="st-name"
                className="field"
                autoComplete="off"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </div>
            <div>
              <label className="label-base" htmlFor="st-phone">
                WhatsApp
              </label>
              <input
                id="st-phone"
                className="field"
                autoComplete="off"
                inputMode="tel"
                placeholder="(11) 91234-5678"
                value={maskPhone(draft.phone)}
                onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
              />
              <p className="mt-1 text-xs text-ash">
                Opcional — sem ele o cliente fala com a barbearia.
              </p>
            </div>
            <div>
              <label className="label-base" htmlFor="st-email">
                E-mail de acesso
              </label>
              <input
                id="st-email"
                className="field"
                type="email"
                autoComplete="off"
                value={draft.email}
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
              />
            </div>
            <PasswordField
              id="st-pass"
              label="Senha (mín. 8 caracteres)"
              value={draft.password}
              onChange={(password) => setDraft({ ...draft, password })}
            />
            <div className="sm:col-span-2">
              <label className="label-base" htmlFor="st-bio">
                Especialidade (aparece no site)
              </label>
              <input
                id="st-bio"
                className="field"
                autoComplete="off"
                placeholder="Degradê, navalhado e barba"
                value={draft.bio}
                onChange={(event) => setDraft({ ...draft, bio: event.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label-base" htmlFor="st-insta">
                <span className="inline-flex items-center gap-1.5">
                  <Instagram className="size-3.5 text-flame" /> Instagram (opcional)
                </span>
              </label>
              <input
                id="st-insta"
                className="field"
                autoComplete="off"
                placeholder="@seuperfil"
                value={draft.instagram}
                onChange={(event) => setDraft({ ...draft, instagram: event.target.value })}
              />
              <p className="mt-1 text-xs text-ash">
                No site, clicar no card dele abre esse perfil.
              </p>
            </div>
            <div>
              <label className="label-base" htmlFor="st-role">
                Permissão
              </label>
              <select
                id="st-role"
                className="field"
                value={draft.role}
                onChange={(event) =>
                  setDraft({ ...draft, role: event.target.value as "owner" | "barber" })
                }
              >
                <option value="barber">Barbeiro (vê a própria agenda)</option>
                <option value="owner">Proprietário (acesso total)</option>
              </select>
            </div>
            <div>
              <label className="label-base" htmlFor="st-commission">
                Comissão (%)
              </label>
              <input
                id="st-commission"
                className="field"
                type="number"
                min={0}
                max={100}
                value={draft.commissionPct}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    commissionPct: Math.max(0, Math.min(100, Number(event.target.value) || 0)),
                  })
                }
              />
              <p className="mt-1 text-xs text-ash">
                Percentual do que ele fatura que é repassado para a loja. Só o proprietário
                altera.
              </p>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={create.isPending}
              onClick={submitNew}
            >
              {create.isPending ? "Salvando..." : "Cadastrar"}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setCreating(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {members.map((member) =>
          editingId === member.id ? (
            <div key={member.id} className="card-base p-5">
              <h2 className="text-xl text-bone">EDITAR {member.name.toUpperCase()}</h2>
              <div className="mt-4">
                <p className="label-base">Foto de perfil</p>
                <PhotoPicker
                  value={editDraft.photoUrl}
                  name={editDraft.name}
                  onChange={(photoUrl) => setEditDraft({ ...editDraft, photoUrl })}
                />
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-base" htmlFor="ed-name">
                    Nome
                  </label>
                  <input
                    id="ed-name"
                    className="field"
                    value={editDraft.name}
                    onChange={(event) => setEditDraft({ ...editDraft, name: event.target.value })}
                  />
                </div>
                <div>
                  <label className="label-base" htmlFor="ed-phone">
                    WhatsApp
                  </label>
                  <input
                    id="ed-phone"
                    className="field"
                    inputMode="tel"
                    placeholder="(11) 91234-5678"
                    value={maskPhone(editDraft.phone)}
                    onChange={(event) => setEditDraft({ ...editDraft, phone: event.target.value })}
                  />
                  <p className="mt-1 text-xs text-ash">
                    Opcional — sem ele o cliente fala com a barbearia.
                  </p>
                </div>
                <div>
                  <label className="label-base" htmlFor="ed-email">
                    E-mail de acesso
                  </label>
                  <input
                    id="ed-email"
                    className="field"
                    type="email"
                    autoComplete="off"
                    value={editDraft.email}
                    onChange={(event) => setEditDraft({ ...editDraft, email: event.target.value })}
                  />
                </div>
                <PasswordField
                  id="ed-pass"
                  label="Nova senha"
                  placeholder="••••••••"
                  hint="Deixe em branco para manter a senha atual."
                  value={editDraft.password}
                  onChange={(password) => setEditDraft({ ...editDraft, password })}
                />
                <div className="sm:col-span-2">
                  <label className="label-base" htmlFor="ed-bio">
                    Especialidade
                  </label>
                  <input
                    id="ed-bio"
                    className="field"
                    value={editDraft.bio}
                    onChange={(event) => setEditDraft({ ...editDraft, bio: event.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label-base" htmlFor="ed-insta">
                    <span className="inline-flex items-center gap-1.5">
                      <Instagram className="size-3.5 text-flame" /> Instagram (opcional)
                    </span>
                  </label>
                  <input
                    id="ed-insta"
                    className="field"
                    autoComplete="off"
                    placeholder="@seuperfil"
                    value={editDraft.instagram}
                    onChange={(event) =>
                      setEditDraft({ ...editDraft, instagram: event.target.value })
                    }
                  />
                  <p className="mt-1 text-xs text-ash">
                    No site, clicar no card dele abre esse perfil.
                  </p>
                </div>
                <div>
                  <label className="label-base" htmlFor="ed-role">
                    Permissão
                  </label>
                  <select
                    id="ed-role"
                    className="field"
                    value={editDraft.role}
                    onChange={(event) =>
                      setEditDraft({ ...editDraft, role: event.target.value as "owner" | "barber" })
                    }
                  >
                    <option value="barber">Barbeiro</option>
                    <option value="owner">Proprietário</option>
                  </select>
                </div>
                <div>
                  <label className="label-base" htmlFor="ed-commission">
                    Comissão (%)
                  </label>
                  <input
                    id="ed-commission"
                    className="field"
                    type="number"
                    min={0}
                    max={100}
                    value={editDraft.commissionPct}
                    onChange={(event) =>
                      setEditDraft({
                        ...editDraft,
                        commissionPct: Math.max(0, Math.min(100, Number(event.target.value) || 0)),
                      })
                    }
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-ash">
                  <input
                    type="checkbox"
                    className="size-4 accent-flame"
                    checked={editDraft.active}
                    disabled={member.id === meId}
                    onChange={(event) =>
                      setEditDraft({ ...editDraft, active: event.target.checked })
                    }
                  />
                  Ativo (recebe agendamentos)
                </label>
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={update.isPending}
                  onClick={() => submitEdit(member.id, member.email)}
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
              key={member.id}
              className="card-base flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap"
            >
              <div className="size-11 shrink-0 overflow-hidden rounded-full bg-flame/15">
                {member.photoUrl ? (
                  <img
                    src={member.photoUrl}
                    alt={member.name}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="grid size-full place-items-center font-display text-lg text-flame">
                    {member.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-medium text-bone">{member.name}</p>
                  <span className="rounded border border-flame/30 bg-flame/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-flame">
                    {member.role === "owner" ? "Proprietário" : "Barbeiro"}
                  </span>
                  {!member.active && (
                    <span className="rounded border border-ash/40 bg-ash/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-ash">
                      Inativo
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-sm text-ash">
                  {member.email ?? "sem e-mail"}
                  {member.phone ? ` · ${maskPhone(member.phone)}` : ""}
                </p>
                {member.bio && <p className="mt-0.5 truncate text-sm text-ash">{member.bio}</p>}
                <p className="mt-0.5 text-xs text-flame">Comissão: {member.commissionPct}%</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost px-3"
                  title="Editar"
                  onClick={() => {
                    setEditingId(member.id);
                    setEditDraft({
                      name: member.name,
                      email: member.email ?? "",
                      password: "",
                      phone: member.phone ?? "",
                      bio: member.bio ?? "",
                      instagram: member.instagram ?? "",
                      role: member.role as "owner" | "barber",
                      active: member.active,
                      photoUrl: member.photoUrl ?? null,
                      commissionPct: member.commissionPct ?? 0,
                    });
                  }}
                >
                  <Pencil className="size-4" />
                </button>
                {member.id !== meId &&
                  (confirmId === member.id ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn-danger px-3"
                        disabled={remove.isPending}
                        onClick={() => destroy(member.id)}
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
                      title="Remover"
                      onClick={() => setConfirmId(member.id)}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ))}
              </div>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
