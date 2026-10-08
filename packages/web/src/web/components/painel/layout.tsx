import {
  CalendarDays,
  ChevronLeft,
  Clock3,
  Images,
  LogOut,
  Menu,
  Scissors,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { authClient, signOut } from "../../lib/auth";
import { useMe } from "../../queries/staff";
import { Logo } from "../site/shell";

const NAV = [
  { href: "/painel/agenda", label: "Agenda", icon: CalendarDays, ownerOnly: false },
  { href: "/painel/clientes", label: "Clientes", icon: UserRound, ownerOnly: false },
  { href: "/painel/financeiro", label: "Financeiro", icon: Wallet, ownerOnly: false },
  { href: "/painel/galeria", label: "Galeria", icon: Images, ownerOnly: false },
  { href: "/painel/servicos", label: "Serviços", icon: Scissors, ownerOnly: true },
  { href: "/painel/equipe", label: "Equipe", icon: Users, ownerOnly: true },
  { href: "/painel/horarios", label: "Horários", icon: Clock3, ownerOnly: true },
];

/** Layout do painel com guarda de sessão. `children` recebe o funcionário logado. */
export function PainelLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: (staff: { id: number; name: string; role: "owner" | "barber" }) => React.ReactNode;
}) {
  const session = authClient.useSession();
  const queryClient = useQueryClient();
  const [location, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const me = useMe(Boolean(session.data?.user), session.data?.user.id);
  const denied = me.isError && ["UNAUTHORIZED", "FORBIDDEN"].includes((me.error as { code?: string } | null)?.code ?? "");

  if (session.isPending || (session.data?.user && me.isLoading)) {
    return (
      <div className="grid min-h-screen place-items-center">
        <span className="size-6 animate-spin rounded-full border-2 border-flame border-t-transparent" />
      </div>
    );
  }

  if (!session.data?.user || denied) {
    return (
      <div className="grid min-h-screen place-items-center px-5">
        <div className="card-base max-w-sm p-7 text-center">
          <h1 className="text-2xl text-bone">ACESSO RESTRITO</h1>
          <p className="mt-2 text-sm text-ash">
            {denied
              ? "Sua conta não tem acesso ao painel."
              : "Faça login com sua conta da equipe para continuar."}
          </p>
          <Link to="/login" className="btn-primary mt-5 w-full">
            Ir para o login
          </Link>
        </div>
      </div>
    );
  }

  // Uma falha temporária de rede não equivale a perder o acesso à conta.
  // Se já há dados em cache, mantém o painel; sem cache, oferece nova tentativa.
  if (me.isError && !me.data) {
    return <div className="grid min-h-screen place-items-center px-5"><div className="card-base max-w-sm p-7 text-center">
      <h1 className="text-2xl text-bone">CONEXÃO INTERROMPIDA</h1>
      <p className="mt-2 text-sm text-ash">Não foi possível carregar seu perfil. Tente novamente sem sair da conta.</p>
      <button type="button" disabled={me.isFetching} onClick={() => me.refetch()} className="btn-primary mt-5 w-full">{me.isFetching ? "Reconectando..." : "Tentar novamente"}</button>
    </div></div>;
  }

  const staff = me.data;
  if (!staff) return null;
  const links = NAV.filter((item) => !item.ownerOnly || staff.role === "owner");

  async function logout() {
    await signOut();
    await queryClient.cancelQueries();
    queryClient.clear();
    navigate("/login");
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      {/* sidebar desktop */}
      <aside className="hidden border-r border-border bg-ink-2/50 lg:flex lg:flex-col">
        <div className="border-b border-border px-5 py-4">
          <Logo />
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {links.map((item) => {
            const active = location === item.href;
            return (
              <Link
                key={item.href}
                to={item.href}
                className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-flame/15 text-bone ring-1 ring-flame/30"
                    : "text-ash hover:bg-ink-3 hover:text-bone"
                }`}
              >
                <item.icon className={`size-4 ${active ? "text-flame" : ""}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-border p-3">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium text-bone">{staff.name}</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-flame">
              {staff.role === "owner" ? "Proprietário" : "Barbeiro"}
            </p>
          </div>
          <Link
            to="/"
            className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-ash transition hover:bg-ink-3 hover:text-bone"
          >
            <ChevronLeft className="size-4" /> Ver o site
          </Link>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm text-ash transition hover:bg-ink-3 hover:text-rust"
          >
            <LogOut className="size-4" /> Sair
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        {/* topbar mobile */}
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border bg-ink/90 px-4 py-3 backdrop-blur lg:hidden">
          <Logo />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="grid size-10 place-items-center rounded-md border border-border text-bone"
            aria-label="Menu do painel"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </header>

        {open && (
          <div className="border-b border-border bg-ink-2 p-3 lg:hidden">
            <div className="grid grid-cols-2 gap-2">
              {links.map((item) => (
                <Link
                  key={item.href}
                  to={item.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-2 rounded-md px-3 py-3 text-sm ${
                    location === item.href
                      ? "bg-flame/15 text-bone ring-1 ring-flame/30"
                      : "bg-ink-3/60 text-ash"
                  }`}
                >
                  <item.icon className="size-4" /> {item.label}
                </Link>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Link to="/" className="btn-ghost flex-1">
                Ver o site
              </Link>
              <button type="button" onClick={logout} className="btn-danger flex-1">
                Sair
              </button>
            </div>
          </div>
        )}

        <main className="px-4 py-7 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-5xl">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-eyebrow">Painel</p>
                <h1 className="mt-1.5 text-3xl text-bone sm:text-4xl">{title}</h1>
                {subtitle && <p className="mt-1.5 text-sm text-ash">{subtitle}</p>}
              </div>
              <p className="hidden text-sm text-ash lg:block">
                Olá, <span className="text-bone">{staff.name.split(" ")[0]}</span>
              </p>
            </div>
            <div className="mt-7">{children(staff)}</div>
          </div>
        </main>
      </div>
    </div>
  );
}

export function PanelLoader({ label = "Carregando..." }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-10 text-sm text-ash">
      <span className="size-4 animate-spin rounded-full border-2 border-flame border-t-transparent" />
      {label}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed border-border bg-ink-2/40 px-5 py-8 text-center text-sm text-ash">
      {text}
    </p>
  );
}
