import { CalendarCheck, Clock, Instagram, MapPin, MessageCircle, Scissors, Star, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { Loader, mapsUrl, SiteFooter, SiteHeader } from "../components/site/shell";
import { cachedShopName } from "../lib/shop-name";
import { currency, durationLabel, WEEKDAYS } from "../lib/format";
import { useActiveServices } from "../queries/services";
import { useShopInfo } from "../queries/shop";
import { useBarbers } from "../queries/staff";

const STEPS = [
  {
    icon: Scissors,
    title: "Escolha os serviços",
    text: "Marque corte, barba, sobrancelha — o total em reais aparece na hora.",
  },
  {
    icon: CalendarCheck,
    title: "Escolha barbeiro e horário",
    text: "Só aparecem os horários realmente livres, atualizados a cada instante.",
  },
  {
    icon: MessageCircle,
    title: "Confirmação no WhatsApp",
    text: "Você e o barbeiro recebem a mensagem com todos os detalhes do agendamento.",
  },
];

/** Link do perfil do Instagram a partir do @ guardado no painel. */
function instagramUrl(handle: string) {
  return `https://instagram.com/${encodeURIComponent(handle.replace(/^@/, "").replace(/[^A-Za-z0-9._]/g, ""))}`;
}

/**
 * Visualizador de fotos em tela cheia. Abre ao tocar numa foto da galeria,
 * fecha no X, no fundo ou no Esc, e passa de uma para a outra pelas setas.
 */
function Lightbox({
  photos,
  index,
  onClose,
  onIndex,
}: {
  photos: string[];
  index: number;
  onClose: () => void;
  onIndex: (next: number) => void;
}) {
  const go = useCallback(
    (step: number) => onIndex((index + step + photos.length) % photos.length),
    [index, photos.length, onIndex],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    }
    document.addEventListener("keydown", onKey);
    // trava o rolar da página enquanto a foto está aberta
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [go, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Foto ampliada"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar foto"
        className="absolute right-4 top-4 grid size-11 place-items-center rounded-full border border-white/15 bg-black/60 text-bone transition hover:border-gold/60 hover:text-gold"
      >
        <X className="size-5" />
      </button>

      <img
        src={photos[index]}
        alt={`Foto ${index + 1} da barbearia`}
        className="max-h-[86vh] max-w-full rounded-lg object-contain shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      />

      {photos.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Foto anterior"
            onClick={(event) => {
              event.stopPropagation();
              go(-1);
            }}
            className="absolute left-3 grid size-11 place-items-center rounded-full border border-white/15 bg-black/60 text-2xl text-bone transition hover:border-gold/60 hover:text-gold sm:left-6"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Próxima foto"
            onClick={(event) => {
              event.stopPropagation();
              go(1);
            }}
            className="absolute right-3 grid size-11 place-items-center rounded-full border border-white/15 bg-black/60 text-2xl text-bone transition hover:border-gold/60 hover:text-gold sm:right-6"
          >
            ›
          </button>
          <p className="absolute bottom-5 text-xs uppercase tracking-[0.2em] text-ash">
            {index + 1} / {photos.length}
          </p>
        </>
      )}
    </div>
  );
}

export default function IndexPage() {
  const info = useShopInfo();
  const services = useActiveServices();
  const barbers = useBarbers();
  const [zoom, setZoom] = useState<number | null>(null);

  const settings = info.data?.settings;
  const hours = info.data?.hours ?? [];
  const today = info.data?.now?.dayOfWeek;

  const heroPhoto = settings?.heroPhotoUrl || "/images/corte.jpg";
  // só as fotos preenchidas entram na galeria, então nunca sobra espaço vazio
  const gallery = [
    settings?.hoursPhoto1Url,
    settings?.hoursPhoto2Url,
    settings?.hoursPhoto3Url,
    settings?.hoursPhoto4Url,
    settings?.hoursPhoto5Url,
    settings?.hoursPhoto6Url,
  ].filter((photo): photo is string => Boolean(photo));
  const photos = gallery.length > 0 ? gallery : ["/images/ambiente.jpg", "/images/cadeira.jpg"];
  // com quantidade ímpar a primeira ocupa a linha inteira: o grid fecha sem buraco
  const firstIsWide = photos.length % 2 === 1;

  return (
    <div className="min-h-screen">
      <SiteHeader />

      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0">
          <picture>
            {!settings?.heroPhotoUrl && <source media="(min-width: 768px)" srcSet="/images/hero-1440.webp" />}
            <img
              src={settings?.heroPhotoUrl || "/images/hero-768.webp"}
              fetchPriority="high"
              alt=""
              className="size-full object-cover opacity-35 grayscale"
            />
          </picture>
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/92 to-ink/70" />
          <div className="absolute inset-x-0 bottom-0 h-px rule-gold" />
        </div>

        <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 py-20 sm:px-6 md:py-28 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div className="rise">
            <p className="text-eyebrow">Desde o primeiro corte</p>
            <h1 className="mt-4 text-5xl leading-[0.95] sm:text-7xl">
              <span className="text-chrome">NAVALHA AFIADA,</span>
              <br />
              <span className="text-gilded">HORA MARCADA.</span>
            </h1>
            <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-ash">
              A {settings?.shopName || cachedShopName()} trabalha com agenda aberta no site:
              escolha o serviço, o barbeiro e o horário. Sem fila, sem cadastro, confirmação
              direto no seu WhatsApp.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/agendar" className="btn-primary">
                <CalendarCheck className="size-4" /> Agendar meu horário
              </Link>
              <Link to="/meu-agendamento" className="btn-ghost">
                Consultar ou cancelar
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4 text-sm text-ash">
              <span className="flex items-center gap-2">
                <Star className="size-4 text-gold" /> Barbeiros experientes
              </span>
              <span className="flex items-center gap-2">
                <Clock className="size-4 text-gold" /> Horário garantido
              </span>
              {settings?.address && (
                <a
                  href={mapsUrl(settings.address)}
                  target="_blank"
                  rel="noreferrer"
                  title="Abrir no Google Maps"
                  className="flex items-center gap-2 underline decoration-gold/40 underline-offset-4 transition hover:text-bone"
                >
                  <MapPin className="size-4 text-gold" /> {settings.address}
                </a>
              )}
            </div>
          </div>

          <div className="relative hidden lg:block">
            <img
              src={heroPhoto}
              alt={`Corte na ${settings?.shopName || cachedShopName()}`}
              loading="lazy"
              decoding="async"
              className="aspect-[4/5] w-full rounded-lg border border-border object-cover shadow-2xl"
            />
            <div className="absolute -bottom-6 -left-8 w-52 rounded-lg border border-flame/30 bg-ink-2/95 p-4 backdrop-blur">
              <p className="text-eyebrow">Agenda online</p>
              <p className="mt-1 text-sm text-bone">
                Cancelou? O horário volta a ficar livre no mesmo instante.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section className="border-y border-border bg-ink-2/40">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-14 sm:px-6 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <div key={step.title} className="card-base p-6">
              <div className="flex items-center justify-between">
                <step.icon className="size-6 text-flame" />
                <span className="font-display text-3xl text-ink-3/80 [-webkit-text-stroke:1px_rgba(245,242,236,0.18)]">
                  0{index + 1}
                </span>
              </div>
              <h3 className="mt-4 text-xl text-bone">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ash">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* SERVIÇOS */}
      <section id="servicos" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-eyebrow">Tabela</p>
              <h2 className="mt-2 text-4xl text-bone sm:text-5xl">SERVIÇOS E VALORES</h2>
            </div>
            <Link to="/agendar" className="btn-ghost">
              Agendar agora
            </Link>
          </div>

          {services.isLoading ? (
            <Loader label="Carregando serviços..." />
          ) : services.data && services.data.length > 0 ? (
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {services.data.map((service) => (
                <div
                  key={service.id}
                  className="flex items-start justify-between gap-4 rounded-lg border border-border bg-ink-2/60 p-5 transition hover:border-flame/40"
                >
                  <div>
                    <h3 className="text-lg text-bone">{service.name}</h3>
                    {service.description && (
                      <p className="mt-1 text-sm text-ash">{service.description}</p>
                    )}
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-ash/80">
                      <Clock className="size-3.5" /> {durationLabel(service.durationMin)}
                    </p>
                  </div>
                  <span className="whitespace-nowrap font-display text-2xl text-flame">
                    {currency(service.priceCents)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-8 text-sm text-ash">
              Os serviços aparecem aqui assim que forem cadastrados no painel.
            </p>
          )}
        </div>
      </section>

      {/* EQUIPE */}
      <section id="equipe" className="scroll-mt-20 border-y border-border bg-ink-2/40">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
          <p className="text-eyebrow">Quem cuida do seu visual</p>
          <h2 className="mt-2 text-4xl text-bone sm:text-5xl">NOSSA EQUIPE</h2>

          {barbers.isLoading ? (
            <Loader label="Carregando equipe..." />
          ) : barbers.data && barbers.data.length > 0 ? (
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:mt-8 lg:grid-cols-3 lg:gap-4">
              {barbers.data.map((barber) => {
                const handle = barber.instagram?.trim() ?? "";
                const card = (
                  <>
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-ink-3 sm:size-[72px] lg:aspect-[4/3] lg:h-auto lg:w-full lg:rounded-none">
                      <img
                        src={barber.photoUrl || "/images/cadeira.jpg"}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover grayscale transition duration-500 group-hover:scale-[1.03] group-hover:grayscale-0"
                      />
                      {handle && (
                        <span className="absolute right-3 top-3 hidden items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-bone backdrop-blur lg:flex">
                          <Instagram className="size-3.5 text-gold" /> @{handle}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 lg:p-5">
                      <h3 className="break-words text-lg leading-tight text-bone lg:text-xl">{barber.name}</h3>
                      <p className="mt-0.5 text-[10px] uppercase tracking-[0.14em] text-flame lg:mt-1 lg:text-xs lg:tracking-[0.18em]">
                        {barber.role === "owner" ? "Proprietário" : "Barbeiro"}
                      </p>
                      {barber.bio && <p className="mt-1 line-clamp-2 break-words text-xs text-ash lg:mt-2 lg:line-clamp-none lg:text-sm">{barber.bio}</p>}
                      {handle && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-gold lg:mt-3">
                          <Instagram className="size-3.5" /> Ver o Instagram
                        </p>
                      )}
                    </div>
                  </>
                );

                // com Instagram cadastrado o card inteiro abre o perfil em outra aba
                return handle ? (
                  <a
                    key={barber.id}
                    href={instagramUrl(handle)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir o Instagram de ${barber.name}`}
                    className="card-base group flex items-center gap-3 overflow-hidden p-3 transition hover:border-gold/45 lg:block lg:p-0"
                  >
                    {card}
                  </a>
                ) : (
                  <div key={barber.id} className="card-base group flex items-center gap-3 overflow-hidden p-3 lg:block lg:p-0">
                    {card}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-8 text-sm text-ash">Equipe em cadastro.</p>
          )}
        </div>
      </section>

      {/* HORÁRIOS */}
      <section id="horarios" className="scroll-mt-20">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-eyebrow">Funcionamento</p>
            <h2 className="mt-2 text-4xl text-bone sm:text-5xl">HORÁRIOS</h2>
            {info.isLoading ? (
              <Loader />
            ) : (
              <div className="mt-6 divide-y divide-border overflow-hidden rounded-lg border border-border">
                {hours.map((day) => (
                  <div
                    key={day.dayOfWeek}
                    className={`flex items-center justify-between px-5 py-3.5 text-sm ${
                      today === day.dayOfWeek ? "bg-flame/10" : "bg-ink-2/50"
                    }`}
                  >
                    <span
                      className={today === day.dayOfWeek ? "font-semibold text-bone" : "text-ash"}
                    >
                      {WEEKDAYS[day.dayOfWeek]}
                      {today === day.dayOfWeek && (
                        <span className="ml-2 text-[10px] uppercase tracking-[0.18em] text-flame">
                          hoje
                        </span>
                      )}
                    </span>
                    <span className={day.isOpen ? "text-bone" : "text-ash/60"}>
                      {day.isOpen
                        ? `${day.openTime} – ${day.closeTime}${
                            day.breakStart && day.breakEnd
                              ? ` (pausa ${day.breakStart}–${day.breakEnd})`
                              : ""
                          }`
                        : "Fechado"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {photos.map((photo, index) => (
                <button
                  key={`${photo}-${index}`}
                  type="button"
                  onClick={() => setZoom(index)}
                  aria-label={`Ampliar a foto ${index + 1}`}
                  className={`group relative overflow-hidden rounded-lg border border-border transition hover:border-gold/45 ${
                    index === 0 && firstIsWide ? "col-span-2 aspect-[16/9]" : "aspect-[4/3]"
                  }`}
                >
                  <img
                    src={photo}
                    alt={`Foto ${index + 1} da barbearia`}
                    loading="lazy"
                    className="size-full object-cover transition duration-500 group-hover:scale-[1.04]"
                  />
                  <span className="pointer-events-none absolute inset-0 bg-ink/10 opacity-0 transition group-hover:opacity-100" />
                </button>
              ))}
            </div>

            <div className="card-base mt-4 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-eyebrow">Pronto?</p>
                <p className="mt-1.5 text-sm text-ash">
                  Reserve seu horário em menos de um minuto.
                </p>
              </div>
              <Link to="/agendar" className="btn-primary shrink-0">
                Agendar
              </Link>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter
        phone={settings?.shopPhone}
        address={settings?.address}
        instagram={settings?.instagram}
      />

      {zoom !== null && (
        <Lightbox
          photos={photos}
          index={zoom}
          onClose={() => setZoom(null)}
          onIndex={setZoom}
        />
      )}
    </div>
  );
}
