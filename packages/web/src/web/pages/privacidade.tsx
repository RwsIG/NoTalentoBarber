import { Instagram, MessageCircle, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { mapsUrl, SiteFooter, SiteHeader } from "../components/site/shell";
import { cachedShopName } from "../lib/shop-name";
import { useShopInfo } from "../queries/shop";

/** Política de Privacidade (LGPD — Lei 13.709/2018) em linguagem simples. */
export default function PrivacidadePage() {
  const info = useShopInfo();
  const settings = info.data?.settings;
  const shopName = settings?.shopName?.trim() || cachedShopName();
  const phoneDigits = (settings?.shopPhone ?? "").replace(/\D/g, "");
  const instaHandle = (settings?.instagram ?? "").replace(/^@/, "").trim().replace(/[^A-Za-z0-9._]/g, "");
  const whatsapp = phoneDigits
    ? `https://wa.me/${phoneDigits.length <= 11 ? `55${phoneDigits}` : phoneDigits}?text=${encodeURIComponent(
        `Olá! Quero fazer um pedido sobre meus dados pessoais (LGPD) na ${shopName}.`,
      )}`
    : "";

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <article className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <p className="text-eyebrow">LGPD</p>
        <h1 className="mt-2 text-4xl text-bone sm:text-5xl">POLÍTICA DE PRIVACIDADE</h1>
        <p className="mt-3 text-sm text-ash">
          Como a {shopName} usa os seus dados. Texto simples, sem letra miúda. Atualizada em
          novembro de 2026.
        </p>

        <div className="mt-8 space-y-8 text-[15px] leading-relaxed text-ash">
          <Section title="1. Quem cuida dos seus dados">
            <p>
              A <strong className="text-bone">{shopName}</strong>
              {settings?.address ? (
                <>
                  {" "}(
                  <a href={mapsUrl(settings.address)} target="_blank" rel="noreferrer" className="text-flame underline underline-offset-2">
                    {settings.address}
                  </a>
                  )
                </>
              ) : null}{" "}
              é a responsável (controladora) pelos dados coletados neste site.
            </p>
          </Section>

          <Section title="2. Quais dados coletamos">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong className="text-bone">Ao agendar:</strong> seu nome, seu WhatsApp, a
                observação que você escrever (opcional), os serviços, o barbeiro, a data, o horário e
                o valor.
              </li>
              <li>
                <strong className="text-bone">Segurança:</strong> o endereço de internet (IP) do
                aparelho, guardado de forma embaralhada (criptografada) e só por algumas horas, para
                barrar robôs e excesso de tentativas.
              </li>
              <li>
                <strong className="text-bone">Estatística de visitas:</strong> contagem anônima de
                acessos às páginas, sem cookies de propaganda e sem identificar você.
              </li>
            </ul>
            <p className="mt-3">
              Não pedimos CPF, endereço, e-mail nem senha de clientes. Não há cadastro de cliente.
            </p>
          </Section>

          <Section title="3. Para que usamos">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Reservar o seu horário e impedir que duas pessoas fiquem com o mesmo horário.</li>
              <li>Confirmar, lembrar, remarcar ou avisar mudanças no seu atendimento pelo WhatsApp.</li>
              <li>Deixar você consultar ou cancelar o agendamento com o código.</li>
              <li>Manter o histórico de atendimentos e o controle financeiro da barbearia.</li>
            </ul>
            <p className="mt-3">
              Base legal (LGPD, art. 7º): execução do serviço que você pediu (inciso V), legítimo
              interesse da barbearia em organizar a agenda e evitar fraudes (inciso IX) e
              cumprimento de obrigações legais e contábeis (inciso II).{" "}
              <strong className="text-bone">
                Não vendemos, não alugamos e não usamos seus dados para propaganda de terceiros.
              </strong>
            </p>
          </Section>

          <Section title="4. Com quem os dados ficam guardados">
            <p>
              Os dados ficam em serviços de tecnologia contratados para o site funcionar, que só os
              guardam e processam a nosso pedido: hospedagem do site (Netlify), banco de dados
              (Turso), controle anti-abuso (Google Firebase) e armazenamento de fotos do site
              (Backblaze). Alguns desses serviços ficam fora do Brasil; todos usam conexão
              protegida (HTTPS). Só a equipe da barbearia, com login e senha, acessa a agenda.
              Cada barbeiro vê apenas os próprios clientes.
            </p>
          </Section>

          <Section title="5. Por quanto tempo">
            <p>
              Guardamos o agendamento e o histórico pelo tempo necessário para o atendimento e o
              controle financeiro da barbearia, por no máximo 5 anos após o último atendimento
              (prazo usado para registros contábeis). Antes disso você pode pedir a exclusão: o
              seu nome e WhatsApp são apagados e fica só o registro financeiro anônimo
              (data, serviço e valor), sem identificar você.
            </p>
          </Section>

          <Section title="6. Seus direitos">
            <p>
              Você pode, a qualquer momento e sem custo: saber quais dados temos sobre você, pedir
              uma cópia, corrigir, pedir a exclusão ou anonimização, e tirar dúvidas sobre o uso
              (LGPD, art. 18). Respondemos em até 15 dias. Para confirmar que é você, pediremos o
              número de WhatsApp usado no agendamento.
            </p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              {whatsapp && (
                <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-primary">
                  <MessageCircle className="size-4" /> Pedir pelo WhatsApp
                </a>
              )}
              {instaHandle && (
                <a href={`https://instagram.com/${instaHandle}`} target="_blank" rel="noreferrer" className="btn-ghost">
                  <Instagram className="size-4" /> Falar no Instagram @{instaHandle}
                </a>
              )}
              {!whatsapp && !instaHandle && (
                <p className="text-sm">Fale com a equipe pessoalmente na barbearia.</p>
              )}
            </div>
            <p className="mt-3 text-sm">
              Se não ficar satisfeito, você também pode procurar a Autoridade Nacional de Proteção
              de Dados (ANPD), em gov.br/anpd.
            </p>
          </Section>

          <Section title="7. Cookies">
            <p>
              O site não usa cookies de propaganda nem de rastreamento. Só a área da equipe usa um
              cookie de login, necessário para manter o funcionário conectado.
            </p>
          </Section>

          <Section title="8. Segurança">
            <p>
              Conexão criptografada, senhas da equipe guardadas de forma irreversível, limite de
              tentativas contra robôs e acesso à agenda só com login. Se acontecer algum incidente
              que possa causar risco a você, avisaremos e comunicaremos a ANPD como manda a lei.
            </p>
          </Section>

          <div className="card-base flex items-start gap-3 p-5 text-sm">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-flame" />
            <p>
              Resumo: usamos seu nome e WhatsApp só para cuidar do seu horário. Quer que a gente
              apague? É só pedir.{" "}
              <Link to="/agendar" className="text-flame underline underline-offset-2">
                Voltar ao agendamento
              </Link>
            </p>
          </div>
        </div>
      </article>
      <SiteFooter phone={settings?.shopPhone} address={settings?.address} instagram={settings?.instagram} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-xl text-bone">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}
