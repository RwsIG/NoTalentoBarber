import { KeyRound } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useChangeOwnPassword } from "../../queries/staff";
import { errorMessage } from "../../lib/format";

const FIELDS = [
  { name: "currentPassword", label: "Senha atual", autoComplete: "current-password" },
  { name: "newPassword", label: "Nova senha", autoComplete: "new-password" },
  { name: "confirmation", label: "Confirme a nova senha", autoComplete: "new-password" },
] as const;

export function PasswordDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const change = useChangeOwnPassword();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function dismiss() {
    if (submitting.current) return;
    dialogRef.current?.close();
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get("currentPassword") ?? "");
    const newPassword = String(fields.get("newPassword") ?? "");
    const confirmation = String(fields.get("confirmation") ?? "");
    setError("");
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError("A nova senha precisa ter pelo menos 8 caracteres, com letras e um número.");
      return;
    }
    if (currentPassword === newPassword) {
      setError("Escolha uma senha diferente da atual.");
      return;
    }
    if (newPassword !== confirmation) {
      setError("A confirmação não coincide com a nova senha.");
      return;
    }

    submitting.current = true;
    try {
      await change.mutateAsync({ currentPassword, newPassword, confirmation });
    } catch (err) {
      setError(errorMessage(err, "Não foi possível alterar a senha. Tente novamente."));
      submitting.current = false;
      return;
    } finally {
      change.reset();
    }
    form.reset();
    await onSaved();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="change-password-title"
      aria-describedby="change-password-info"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-xl border border-border bg-ink-2 p-5 text-bone backdrop:bg-black/70 sm:inset-y-0 sm:my-auto sm:w-[calc(100%-2rem)] sm:rounded-xl sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-flame/15 text-flame">
          <KeyRound className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 id="change-password-title" className="font-display text-2xl">ALTERAR SENHA</h2>
          <p id="change-password-info" className="mt-1 text-sm text-ash">
            Ao salvar, todas as sessões desta conta serão encerradas. Entre novamente com a nova senha.
          </p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-5 grid gap-3">
        {FIELDS.map(({ name, label, autoComplete }) => (
          <div key={name}>
            <label htmlFor={`adm-${name}`} className="label-base">{label}</label>
            <input id={`adm-${name}`} name={name} type="password" autoComplete={autoComplete}
              required maxLength={128} className="field" readOnly={change.isPending}
              aria-describedby={name === "newPassword" ? "change-password-rules" : undefined}
            />
            {name === "newPassword" && (
              <p id="change-password-rules" className="mt-1 text-xs text-ash">No mínimo 8 caracteres, com letras e pelo menos um número.</p>
            )}
          </div>
        ))}
        {error && <p role="alert" className="rounded-md border border-rust/40 bg-rust/10 p-3 text-sm text-rust">{error}</p>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost" disabled={change.isPending} onClick={dismiss}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={change.isPending}>
            {change.isPending ? "Salvando..." : "Salvar senha"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
