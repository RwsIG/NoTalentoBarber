import { Instagram, Menu, Phone, Scissors, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useShopInfo } from "../../queries/shop";

export function Logo({ className = "" }: { className?: string }) {
  const info = useShopInfo();
  const logoUrl = info.data?.settings.logoUrl ?? null;
  const shopName = info.data?.settings.shopName ?? "Barbearia Alerhand";
  const displayName = shopName.replace(/^barbearia\s+/i, "") || "Alerhand";

  // título da aba acompanha o nome que o dono configurou
  useEffect(() => {
    if (info.data) document.title = `${shopName} — Agende seu corte`;
  }, [info.data, shopName]);

  return (
    <Link to="/" className={`flex items-center gap-2.5 ${className}`}>
      <span className="grid size-9 place-items-center overflow-hidden rounded-md border border-flame/40 bg-flame/10">
        {logoUrl ? (
          <img src={logoUrl} alt={shopName} className="size-full object-cover" />
        ) : (
          <Scissors className="size-4 text-flame" />
        )}
      </span>
      <span className="leading-none">
        <span className="script text-gilded block text-2xl font-bold">{displayName}</span>
        <span className="block text-[9px] font-semibold uppercase tracking-[0.34em] text-ash">
          Barbearia
        </span>
      </span>
    </Link>
  );
}

const LINKS = [
  { href: "/#servicos", label: "Serviços" },
  { href: "/#equipe", label: "Equipe" },
  { href: "/#horarios", label: "Horários" },
  { href: "/meu-agendamento", label: "Meu agendamento" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [location] = useLocation();

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-ink/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />

        <nav className="hidden items-center gap-7 md:flex">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-ash transition hover:text-bone"
            >
              {link.label}
            </a>
          ))}
          <Link to="/agendar" className="btn-primary px-4 py-2.5 text-xs">
            Agendar
          </Link>
        </nav>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="grid size-10 place-items-center rounded-md border border-border text-bone md:hidden"
          aria-label="Menu"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-border bg-ink-2 px-4 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            {LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-3 text-sm font-medium text-bone hover:bg-ink-3"
              >
                {link.label}
              </a>
            ))}
            <Link
              to="/agendar"
              onClick={() => setOpen(false)}
              className="btn-primary mt-2 w-full"
              aria-current={location === "/agendar" ? "page" : undefined}
            >
              Agendar horário
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function SiteFooter({
  phone,
  address,
  instagram,
}: {
  phone?: string;
  address?: string;
  instagram?: string;
}) {
  const instaHandle = instagram?.replace(/^@/, "").trim().replace(/[^A-Za-z0-9._]/g, "");
  const info = useShopInfo();
  const shopName = info.data?.settings.shopName || "Barbearia Alerhand";
  return (
    <footer className="border-t border-border bg-ink-2/60">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-12 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-ash">
            Corte, barba e acabamento com hora marcada. Agende em segundos e receba a confirmação no
            WhatsApp.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-eyebrow">Contato</p>
            <div className="mt-3 space-y-2 text-sm text-ash">
              {phone && (
                <a
                  href={`https://wa.me/${phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 transition hover:text-bone"
                >
                  <Phone className="size-4 text-flame" /> {phone}
                </a>
              )}
              {instaHandle && (
                <a
                  href={`https://instagram.com/${instaHandle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 transition hover:text-bone"
                >
                  <Instagram className="size-4 text-flame" /> @{instaHandle}
                </a>
              )}
              {address && <p className="leading-relaxed">{address}</p>}
              {!phone && !address && !instaHandle && (
                <p className="text-ash/70">Configure os dados no painel.</p>
              )}
            </div>
          </div>

          <div>
            <p className="text-eyebrow">Atalhos</p>
            <div className="mt-3 flex flex-col gap-2 text-sm text-ash">
              <Link to="/agendar" className="transition hover:text-bone">
                Agendar horário
              </Link>
              <Link to="/meu-agendamento" className="transition hover:text-bone">
                Consultar / cancelar
              </Link>
              <Link to="/login" className="transition hover:text-bone">
                Área da equipe
              </Link>
            </div>
          </div>
        </div>
      </div>
      <div className="border-t border-border px-4 py-5 text-center text-xs text-ash/70">
        © {new Date().getFullYear()} {shopName} — todos os direitos reservados.
      </div>
    </footer>
  );
}

export function Loader({ label = "Carregando..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-sm text-ash">
      <span className="size-4 animate-spin rounded-full border-2 border-flame border-t-transparent" />
      {label}
    </div>
  );
}
