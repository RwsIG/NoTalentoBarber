# Barbearia Alerhand — Design

Site de agendamento para a Barbearia Alerhand (web responsivo agora, mobile depois). Visual dark, "old-school street barber": preto grafite, acento laranja quente, fotografia em preto e branco com alto contraste, logo em script. Faz uma coisa muito bem: o cliente agenda em 4 toques e o barbeiro controla agenda, equipe, serviços, horários, financeiro e galeria.

## Brand & Colors

Tokens em `packages/web/src/web/styles.css` (app roda sempre em dark).

| Token | Valor | Uso |
|-------|-------|-----|
| background | #0B0B0C | Fundo da página |
| surface / card | #141416 | Cards, painéis |
| surface-2 | #1C1C20 | Inputs, hover, linhas alternadas |
| foreground | #F5F2EC | Texto principal (off-white quente) |
| muted-foreground | #9A968E | Texto secundário |
| primary (laranja) | #F2762E | CTA, destaques, horários selecionados |
| primary-strong | #D95F14 | Hover do CTA |
| gold | #C9A227 | Detalhes finos, divisores premium |
| success | #3FA36B | Lucro, agendamento confirmado |
| destructive | #E04A3F | Cancelar, prejuízo |
| border | rgba(245,242,236,0.10) | Hairlines |

## Typography

- Display: **Bebas Neue** (títulos de seção, números grandes) + **Dancing Script** para a assinatura "Alerhand".
- Body/UI: **Poppins** (400/500/600).
- Hierarquia: títulos em uppercase com letter-spacing largo; corpo 15–16px, line-height 1.6.

## Pages & Screens (web — `packages/web/src/web/pages/`)

Público:
- `index.tsx` — landing: hero fotográfico, serviços com preço, equipe, horários de funcionamento, CTA "Agendar".
- `agendar.tsx` — wizard: serviços (multi + soma ao vivo) → barbeiro → data → horário → nome/telefone → confirmação com código + botões WhatsApp.
- `meu-agendamento.tsx` — consulta por telefone + código; cancelar.

Staff:
- `login.tsx` — email/senha; cria a conta do dono na primeira vez (setup).
- `painel/agenda.tsx` — agenda do dia/dias futuros, filtro por barbeiro (dono), cancelar / concluir / encaixar.
- `painel/servicos.tsx` — CRUD de serviços (nome, preço, duração).
- `painel/equipe.tsx` — CRUD de funcionários (login próprio, papel dono/barbeiro).
- `painel/horarios.tsx` — abertura/fechamento por dia, pausa, intervalo entre cortes, antecedência mínima.
- `painel/financeiro.tsx` — receita por dia/período, despesas, resultado (lucro/prejuízo).
- `painel/galeria.tsx` — upload de fotos, grid, download individual e .zip.

## Key User Flows

1. **Agendar**: escolhe serviços (total em R$ e duração somados) → barbeiro → data → slot livre → nome + WhatsApp → confirmação com código; botão abre WhatsApp com a mensagem pronta (cliente e barbeiro).
2. **Cancelar**: cliente (telefone + código) ou barbeiro no painel. O slot volta a ficar livre no mesmo instante.
3. **Encaixe**: barbeiro cria agendamento em slot livre, inclusive um que acabou de ser cancelado — desde que o horário ainda não tenha passado (fuso America/Sao_Paulo, servidor é a fonte da verdade). Horário passado desaparece para cliente e barbeiro até o dia seguinte.
4. **Financeiro**: soma dos agendamentos concluídos/confirmados do período − despesas lançadas = lucro ou prejuízo.

## Architecture

- API oRPC em `packages/web/src/api/routes/`: `settings`, `services`, `staff`, `hours`, `appointments` (inclui disponibilidade), `finance`, `gallery`, `upload`.
- Auth: Better Auth email/senha só para staff; cliente agenda sem cadastro (nome + telefone + código do agendamento).
- Regras de horário 100% no servidor (`api/lib/time.ts`) — o cliente nunca decide se um slot é válido.
- Storage: Tigris (S3) via URL pré-assinada para a galeria.

## Agenda — referência de calendário enviada pelo proprietário
- Faixa compacta do mês com dias selecionáveis e indicadores de disponibilidade reais.
- Grade vertical de horas, colunas por profissional no Dia e por data na Semana; pausas/fechamento hachurados.
- Navegação Hoje/anterior/próximo, seletor de data e modos Dia/Semana/Mês/Lista.
- Manter grafite, Poppins e laranja do painel; verde para vagas e atendimentos concluídos. Não copiar a marca/fundo claro do exemplo.
- Eventos clicáveis levam às ações existentes (concluir, falta, cancelar); horários livres abrem o encaixe existente.
- Mesma experiência para proprietário e barbeiro, respeitando no servidor o escopo de agenda de cada conta.

## No Talento — refinamento mobile
- Preservar preto, dourado, Poppins e títulos atuais. No mobile, manter o menu de três linhas e incluir atalhos de Agenda, Clientes e Financeiro, mantendo as permissões. Usar cabeçalho compacto e áreas de toque confortáveis nas telas do painel; desktop mantém a barra lateral.
- No agendamento: Voltar junto ao início da etapa. Barra de total e ação fixa somente em telas estreitas com ponteiro de toque; no computador, resumo e ações dentro do conteúdo.
- Nossa Equipe: retrato quadrado pequeno e descrição compacta no celular; no desktop, restaurar os cartões verticais com foto grande e selo sobre a foto quando houver Instagram.
- Agendamento: manter apenas Individuais e Combos, com cartões de serviço de altura base uniforme e espaço para títulos em duas linhas. Combos cadastrados estão na própria aba, sem sugestões de adicional ou mudanças nos serviços, preços ou layout aprovado.
