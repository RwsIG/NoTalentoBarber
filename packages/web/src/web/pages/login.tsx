import { Crown, Eye, EyeOff, LogIn, Scissors, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Logo } from "../components/site/shell";
import { useToast } from "../components/ui/toast";
import { client } from "../lib/api";
import { authClient, signOut } from "../lib/auth";
import { errorMessage, isValidEmail, maskPhone } from "../lib/format";
import { useNeedsSetup, useSetupOwner } from "../queries/staff";

export default function LoginPage() {
  const needsSetup = useNeedsSetup();
  const [, navigate] = useLocation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [shopName, setShopName] = useState("No Talento");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [role, setRole] = useState<"owner" | "barber">("owner");

  const setup = useSetupOwner();
  const isSetup = needsSetup.data?.needsSetup === true;

  async function submitLogin(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) {
        throw new Error(
          result.error.status === 429 || result.error.code === "TOO_MANY_ATTEMPTS"
            ? "Muitas tentativas de login. Aguarde 15 minutos e tente de novo."
            : "E-mail ou senha inválidos. Confira as letras maiúsculas e minúsculas do e-mail.",
        );
      }
      await queryClient.cancelQueries();
      queryClient.clear();
      const me = await client.staff.me();
      if (me.role !== "admin" && me.role !== role) {
        await signOut();
        throw new Error(
          me.role === "owner"
            ? "Essa conta é de proprietário. Selecione \"Proprietário\" para entrar."
            : "Essa conta é de barbeiro. Selecione \"Barbeiro\" para entrar.",
        );
      }
      navigate("/painel/agenda");
    } catch (err) {
      setError(errorMessage(err, "E-mail ou senha inválidos."));
    } finally {
      setPending(false);
    }
  }

  async function submitSetup(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!isValidEmail(email)) {
      setError("E-mail inválido. Use o formato nome@dominio.com");
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError("A senha precisa de no mínimo 8 caracteres, com letras e pelo menos um número.");
      return;
    }
    setPending(true);
    try {
      await setup.mutateAsync({
        shopName: shopName.trim() || "No Talento",
        name: name.trim(),
        email: email.trim(),
        phone,
        password,
        setupToken: setupToken.trim(),
      });
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) throw new Error(result.error.message ?? "Conta criada, faça o login.");
      await queryClient.cancelQueries();
      queryClient.clear();
      toast.push("Barbearia configurada. Bem-vindo ao painel!");
      navigate("/painel/agenda");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <img
          src="/images/ambiente.jpg"
          alt="Ambiente da barbearia"
          className="size-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-transparent" />
        <div className="absolute bottom-12 left-12 max-w-sm">
          <h2 className="text-4xl text-bone">ÁREA DA EQUIPE</h2>
          <p className="mt-3 text-sm leading-relaxed text-ash">
            Agenda do dia, encaixes, serviços, horários, financeiro e galeria — tudo em um lugar.
          </p>
        </div>
      </div>

      <div className="flex flex-col justify-center px-5 py-12 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <Logo />

          {needsSetup.isLoading ? (
            <div className="mt-10 flex items-center gap-3 text-sm text-ash">
              <span className="size-4 animate-spin rounded-full border-2 border-flame border-t-transparent" />
              Carregando...
            </div>
          ) : isSetup ? (
            <form onSubmit={submitSetup} className="mt-9">
              <p className="text-eyebrow">Primeiro acesso</p>
              <h1 className="mt-2 text-3xl text-bone">CONFIGURE A BARBEARIA</h1>
              <p className="mt-2 text-sm text-ash">
                Crie a conta do proprietário. Depois você cadastra os barbeiros no painel.
              </p>

              <div className="mt-6 grid gap-4">
                <Field
                  id="shop"
                  label="Nome da barbearia"
                  value={shopName}
                  onChange={setShopName}
                  placeholder="No Talento"
                />
                <Field id="name" label="Seu nome" value={name} onChange={setName} placeholder="Seu nome" />
                <Field
                  id="phone"
                  label="WhatsApp"
                  value={phone}
                  onChange={(value) => setPhone(maskPhone(value))}
                  placeholder="(11) 91234-5678"
                />
                <Field
                  id="email"
                  label="E-mail"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  placeholder="voce@email.com"
                />
                <Field
                  id="setup-token"
                  label="Código de instalação"
                  type="password"
                  value={setupToken}
                  onChange={setSetupToken}
                  placeholder="Fornecido por quem instalou o site"
                />
                <Field
                  id="password"
                  label="Senha (mín. 8, com letras e número)"
                  type="password"
                  value={password}
                  onChange={setPassword}
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <p className="mt-4 rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
                  {error}
                </p>
              )}

              <button type="submit" disabled={pending} className="btn-primary mt-6 w-full">
                {pending ? "Criando..." : <><Sparkles className="size-4" /> Criar minha barbearia</>}
              </button>
            </form>
          ) : (
            <form onSubmit={submitLogin} className="mt-9">
              <p className="text-eyebrow">Equipe</p>
              <h1 className="mt-2 text-3xl text-bone">ENTRAR NO PAINEL</h1>

              <p className="label-base mt-6">Entrar como</p>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <RoleButton
                  active={role === "owner"}
                  onClick={() => setRole("owner")}
                  icon={<Crown className="size-5" />}
                  label="Proprietário"
                  hint="Acesso total"
                />
                <RoleButton
                  active={role === "barber"}
                  onClick={() => setRole("barber")}
                  icon={<Scissors className="size-5" />}
                  label="Barbeiro"
                  hint="Minha agenda"
                />
              </div>

              <div className="mt-5 grid gap-4">
                <Field
                  id="email"
                  label="E-mail"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  placeholder="voce@email.com"
                />
                <Field
                  id="password"
                  label="Senha"
                  type="password"
                  value={password}
                  onChange={setPassword}
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <p className="mt-4 rounded-md border border-rust/40 bg-rust/10 px-4 py-3 text-sm text-rust">
                  {error}
                </p>
              )}

              <button type="submit" disabled={pending} className="btn-primary mt-6 w-full">
                {pending ? "Entrando..." : <><LogIn className="size-4" /> Entrar</>}
              </button>

              <p className="mt-5 flex items-center gap-2 text-xs text-ash">
                <ShieldCheck className="size-3.5 text-flame" /> Acesso restrito aos funcionários.
              </p>
            </form>
          )}

          <Link to="/" className="mt-8 block text-sm text-ash transition hover:text-bone">
            ← Voltar para o site
          </Link>
        </div>
      </div>
    </div>
  );
}

function RoleButton({
  active,
  onClick,
  icon,
  label,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-start gap-1 rounded-lg border px-4 py-3 text-left transition ${
        active
          ? "border-flame bg-flame/10 text-bone"
          : "border-ink-3 bg-ink-2 text-ash hover:border-ash/60 hover:text-bone"
      }`}
    >
      <span className={active ? "text-flame" : "text-ash"}>{icon}</span>
      <span className="text-sm font-medium">{label}</span>
      <span className="text-[11px] text-ash">{hint}</span>
    </button>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  const [show, setShow] = useState(false);
  const isPassword = type === "password";
  return (
    <div>
      <label className="label-base" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && show ? "text" : type}
          className={isPassword ? "field pr-12" : "field"}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setShow((current) => !current)}
            aria-label={show ? "Esconder senha" : "Ver senha"}
            title={show ? "Esconder senha" : "Ver senha"}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        ) : null}
      </div>
    </div>
  );
}
