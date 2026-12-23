import {
  CalendarDays,
  ChevronLeft,
  Clock3,
  Images,
  KeyRound,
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
import { useToast } from "../ui/toast";
import { PasswordDialog } from "./password-dialog";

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
  children: (staff: { id: number; name: string; role: "owner" | "barber"; isAdmin: boolean }) => React.ReactNode;
}) {
  const session = authClient.useSession();
  const queryClient = useQueryClient();
  const [location, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const toast = useToast();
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

  const member = me.data;
  if (!member) return null;
  // A conta oculta de administrador enxerga e pode tudo o que o proprietário pode.
  const isManager = member.role === "owner" || member.role === "admin";
  const staff = { ...member, isAdmin: member.role === "admin", role: (isManager ? "owner" : "barber") as "owner" | "barber" };
  const roleLabel = member.role === "admin" ? "Administrador" : member.role === "owner" ? "Proprietário" : "Barbeiro";
  const links = NAV.filter((item) => !item.ownerOnly || isManager);
  const shortcuts = links.slice(0, 3);
  const moreActive = links.slice(3).some(item => item.href === location);

  async function logout() {
    await signOut();
    await queryClient.cancelQueries();
    queryClient.clear();
    navigate("/login");
  }

  return (
    <div data-panel-app className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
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
              {roleLabel}
            </p>
          </div>
          <Link
            to="/"
            className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-ash transition hover:bg-ink-3 hover:text-bone"
          >
            <ChevronLeft className="size-4" /> Ver o site
          </Link>
          {staff.isAdmin && (
            <button type="button" onClick={() => setPasswordOpen(true)} aria-haspopup="dialog"
              className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm text-ash transition hover:bg-ink-3 hover:text-bone">
              <KeyRound className="size-4" aria-hidden="true" /> Alterar senha
            </button>
          )}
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
        {/* topo mobile fixo: o menu abre pelo botão e acompanha a rolagem */}
        <header className="panel-header sticky top-0 z-40 border-b border-border bg-ink/95 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between px-4 py-2.5">
            <Logo />
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="grid size-11 place-items-center rounded-xl border border-border bg-ink-2 text-bone"
              aria-label="Menu do painel"
              aria-expanded={open}
              aria-controls="mobile-panel-menu"
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
          {open && (
            <div id="mobile-panel-menu" className="max-h-[calc(100dvh-144px)] overflow-y-auto border-t border-border bg-ink-2 p-3">
              <div className="px-1 pb-2.5">
                <p className="truncate text-sm font-medium text-bone">{member.name}</p>
                <p className="text-[10px] uppercase tracking-[0.18em] text-flame">{roleLabel}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {links.map((item) => (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={() => setOpen(false)}
                    aria-current={location === item.href ? "page" : undefined}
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
              {staff.isAdmin && (
                <button type="button" onClick={() => setPasswordOpen(true)} aria-haspopup="dialog" className="btn-ghost mt-2 w-full">
                  <KeyRound className="size-4" aria-hidden="true" /> Alterar senha
                </button>
              )}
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
        </header>

        <main className="panel-main px-3 pt-4 sm:px-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-5xl">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3 lg:border-0 lg:pb-0">
              <div>
                <p className="text-eyebrow"><span className="lg:hidden">{roleLabel}</span><span className="hidden lg:inline">Painel</span></p>
                <h1 className="mt-1.5 text-[1.75rem] leading-tight text-bone sm:text-4xl">{title}</h1>
                {subtitle && <p className="mt-1 text-xs leading-relaxed text-ash sm:text-sm">{subtitle}</p>}
              </div>
              <p className="hidden text-sm text-ash lg:block">
                Olá, <span className="text-bone">{staff.name.split(" ")[0]}</span>
              </p>
            </div>
            <div className="panel-screen mt-4 lg:mt-7">{children(staff)}</div>
          </div>
        </main>

        <nav aria-label="Atalhos do painel" className="panel-tabbar fixed inset-x-0 bottom-0 z-[35] grid grid-cols-4 gap-1 border-t border-border bg-ink-2/95 px-2 pt-1.5 backdrop-blur lg:hidden">
          {shortcuts.map(item => (
            <Link key={item.href} to={item.href} onClick={() => setOpen(false)} aria-current={location === item.href ? "page" : undefined}
              className="panel-tab flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-ash">
              <item.icon className="size-[18px]" /> {item.label}
            </Link>
          ))}
          <button type="button" aria-controls="mobile-panel-menu" aria-expanded={open} data-active={moreActive || open}
            onClick={() => setOpen(value => !value)} className="panel-tab flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium text-ash">
            {open ? <X className="size-[18px]" /> : <Menu className="size-[18px]" />} Mais
          </button>
        </nav>
      </div>
      {staff.isAdmin && passwordOpen && (
        <PasswordDialog
          onClose={() => setPasswordOpen(false)}
          onSaved={async () => {
            setPasswordOpen(false);
            await logout();
            toast.push("Senha alterada. Entre com a nova senha.");
          }}
        />
      )}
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
