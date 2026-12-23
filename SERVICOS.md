# Serviços, planos, limites e termos — Site No Talento

Documento simples para o dono da barbearia entender **quais empresas o site usa**, **o que cada uma faz**, **quanto custa (hoje: nada)** e **o que acontece se um limite gratuito acabar**.

> Última revisão: novembro de 2026. Os limites abaixo foram conferidos nos sites oficiais de cada empresa nessa data. Empresas mudam planos de tempos em tempos — se algo parecer diferente no painel delas, vale o que está no painel.
>
> Este documento **não contém senhas nem chaves**. Senhas e chaves ficam só nas configurações da Netlify (variáveis de ambiente), nunca no GitHub.

---

## Resumo em uma tabela

| Serviço | Para que serve no site | Plano | Custo hoje | Se o limite acabar |
|---|---|---|---|---|
| **Netlify** | Coloca o site no ar (endereço notalentobarber.netlify.app) e roda a parte "servidor" | Gratuito | R$ 0 | O site fica fora do ar até o mês virar |
| **Turso** | Banco de dados: agendamentos, clientes, serviços, horários, equipe, financeiro, logins | Gratuito | R$ 0 | O site não consegue salvar/ler até o mês virar |
| **Firebase (Google)** | Só "trancas" para dois clientes não pegarem o mesmo horário e o limite de tentativas contra robôs | Spark (gratuito) | R$ 0 | Agendamentos param até as 4h–5h da manhã (horário de Brasília) |
| **Backblaze B2** | Guarda as fotos (logo, fotos da galeria, fotos dos barbeiros) | Gratuito, sem cartão | R$ 0 | Fotos param de carregar até as 21h (Brasília) |
| **Resend** | Envia e-mails (boas-vindas da equipe, recuperação de senha) | Gratuito | R$ 0 | E-mails param até o dia seguinte |
| **ZeroBounce** | Confere se um e-mail de funcionário existe de verdade antes de criar o login | Gratuito | R$ 0 | O site continua; só pula essa conferência extra |
| **GitHub** | Guarda o "código-fonte" do site; cada atualização enviada para lá vira uma nova versão na Netlify | Gratuito | R$ 0 | Não há limite que afete o site |
| **Google Maps (link)** | Ao tocar no endereço, abre o mapa no celular | Não é serviço contratado | R$ 0 | Não existe limite (é só um link) |

**Nenhum desses serviços está com cartão de crédito cadastrado para cobrança automática** (pelo que foi configurado até agora). Por isso, se um limite gratuito estourar, o serviço **para** — ele **não cobra** nada. Se algum dia você cadastrar um cartão em qualquer um deles, leia a seção daquele serviço de novo antes.

---

## 1. Netlify — hospedagem do site

**O que faz:** é o "endereço" e a "casa" do site. Quando alguém abre notalentobarber.netlify.app, é a Netlify que entrega as páginas. Ela também roda a parte que conversa com o banco de dados (as "funções").

**Ligação com o GitHub:** toda vez que uma atualização é enviada para o GitHub (branch `main`), a Netlify monta e publica a nova versão sozinha em 1–3 minutos.

**Plano:** Gratuito.

Contas criadas **depois de 4 de setembro de 2025** usam o plano gratuito "por créditos". Contas mais antigas ficaram no plano "Legacy". Para saber qual é o seu: Netlify → seu time → **Billing** / **Usage**.

### Plano por créditos (o mais provável)
- **300 créditos por mês**, limite rígido (não cobra a mais; quando acaba, **todos os sites da conta ficam fora do ar** com a mensagem "Site not available" até o mês seguinte).
- Quanto gasta cada coisa:
  - **Cada publicação (deploy) de produção: 15 créditos.** → no máximo ~20 atualizações por mês se não houvesse nenhum outro gasto.
  - Tráfego (bandwidth): 20 créditos por GB.
  - Acessos (web requests): 2 créditos a cada 10.000.
  - Processamento das funções (compute): 10 créditos por GB-hora.
  - Deploy que **falha** e **voltar para uma versão antiga** (rollback) **não** gastam créditos.
- **Dica importante:** junte várias mudanças numa atualização só. Não mande 10 atualizações pequenas no mesmo dia.

### Plano Legacy (se sua conta for antiga)
- 100 GB de tráfego por mês, 300 minutos de montagem (build), 125.000 chamadas de função por mês.

### Função automática de limpeza
- `firestore-cleanup` roda **uma vez por dia** (`@daily`) e apaga as trancas antigas do Firebase, para o Firebase não encher.

**Termos:** https://www.netlify.com/legal/terms-of-use/ · Privacidade: https://www.netlify.com/privacy/

---

## 2. Turso — banco de dados

**O que faz:** guarda tudo o que o site precisa lembrar: agendamentos, nomes e WhatsApp dos clientes, serviços e preços, horários da loja e de cada barbeiro, equipe, gastos/financeiro e os logins (senhas ficam guardadas de forma embaralhada, nunca em texto).

**Plano:** Gratuito.
- Até 100 bancos de dados.
- **5 GB** de armazenamento no total (o site usa uma fração muito pequena disso).
- **500 milhões de leituras de linhas por mês** e **10 milhões de gravações por mês**.
- Se passar da cota do mês, as consultas **falham** (o site não consegue ler/gravar) até o mês virar. Para uma barbearia, isso é praticamente impossível de acontecer.
- Bancos gratuitos sem nenhum uso por muitos dias podem ser "arquivados" pela Turso. Como o site é usado todo dia, isso não deve acontecer; se acontecer, basta reativar no painel da Turso.

**Termos:** https://turso.tech/terms-of-service · Privacidade: https://turso.tech/privacy-policy

---

## 3. Firebase Firestore (Google) — trancas anti-conflito e anti-robô

**O que faz (só isso):**
1. **Tranca de horário:** quando dois clientes tentam marcar o mesmo horário no mesmo segundo, só um consegue.
2. **Limite de tentativas:** barra robôs e excesso de tentativas de login/agendamento.

**Não guarda** agendamentos nem dados de clientes — isso fica na Turso. A coleção usada é `notalentobarber-controls`, no projeto `notalento-barber`.

**Plano:** **Spark (gratuito)** — deve continuar no Spark. **Não mude para o plano Blaze**, que exige cartão e pode cobrar.
- 1 GiB de dados guardados.
- **50.000 leituras por dia.**
- **20.000 gravações por dia** e 20.000 exclusões por dia.
- 10 GiB de saída de dados por mês.
- As cotas diárias zeram por volta de meia-noite no horário do Pacífico (EUA) — mais ou menos **4h ou 5h da manhã em Brasília**, dependendo do horário de verão de lá.
- Se estourar: o Google bloqueia até a cota zerar; não cobra nada no Spark. Na prática, a barbearia usa uma parte muito pequena disso.

**Termos:** https://firebase.google.com/terms · Privacidade: https://firebase.google.com/support/privacy

---

## 4. Backblaze B2 — fotos do site

**O que faz:** guarda o logo, as fotos da galeria, a foto do ambiente e as fotos dos barbeiros. O "balde" (bucket) é **privado**: as fotos passam pelo próprio site, ninguém acessa o balde direto.

**Plano:** gratuito, **sem cartão cadastrado → não há cobrança**.
- **10 GB** de armazenamento grátis.
- Cerca de **1 GB de download por dia** grátis.
- **2.500 operações por dia** em cada tipo de operação ("transações classe B e C").
- O contador diário zera às **00:00 GMT = 21h em Brasília**.
- Se estourar: as fotos param de carregar até as 21h; o resto do site (agendar, painel) continua funcionando.

**Termos:** https://www.backblaze.com/company/policy/terms-of-service · Privacidade: https://www.backblaze.com/company/policy/privacy

---

## 5. Resend — envio de e-mails

**O que faz:** envia e-mails automáticos do site (boas-vindas para funcionário novo, recuperação de senha). Clientes **não** recebem e-mail — a confirmação do cliente é pelo WhatsApp.

**Plano:** Gratuito.
- **3.000 e-mails por mês**, com limite de **100 por dia**.
- Até 3 domínios.
- Se estourar: os e-mails param de sair até o dia/mês seguinte; o site continua funcionando.

**Termos:** https://resend.com/legal/terms-of-service · Privacidade: https://resend.com/legal/privacy-policy

---

## 6. ZeroBounce — conferência de e-mail

**O que faz:** quando o dono cadastra um funcionário, confere se o e-mail existe de verdade (evita erro de digitação). É uma camada **extra**: o site também confere o formato do e-mail, bloqueia e-mails descartáveis e confere o domínio.

**Plano:** Gratuito (Freemium).
- **100 conferências grátis por mês.**
- Se acabar: o site **não trava** — só deixa de fazer essa conferência extra até o mês virar.

**Termos:** https://www.zerobounce.net/terms-of-use/ · Privacidade: https://www.zerobounce.net/privacy-policy/

---

## 7. GitHub — código-fonte

**O que faz:** guarda o código do site no repositório **RwsIG/NoTalentoBarber** (branch `main`). Toda atualização enviada para lá faz a Netlify publicar a nova versão.

**Plano:** Gratuito (repositórios públicos e privados ilimitados). O site não usa "GitHub Actions", então não há minutos sendo gastos.

**Cuidado:** nunca coloque senhas, chaves, o arquivo `.env` ou arquivos do banco no GitHub.

**Termos:** https://docs.github.com/pt/site-policy/github-terms/github-terms-of-service

---

## 8. Google Maps — link do endereço

**O que faz:** ao tocar no endereço da barbearia (no topo da página inicial e no rodapé), abre o Google Maps já no endereço. É só um link — **não é um serviço contratado**, não tem chave, não tem limite e não custa nada. O endereço usado é o que está no painel do dono (Configurações).

---

## LGPD — o que o site faz com os dados dos clientes

- **Quais dados:** nome, WhatsApp, observação (opcional), serviços, barbeiro, data, horário e valor. Não pedimos CPF, endereço, e-mail nem senha de cliente.
- **Para quê:** reservar o horário, confirmar/avisar mudanças pelo WhatsApp, manter o histórico e o controle financeiro da barbearia.
- **Por quanto tempo:** no máximo **5 anos após o último atendimento**.
- **Onde fica:** nos serviços listados acima (alguns fora do Brasil, todos com conexão segura). Nada é vendido ou usado para propaganda.
- **Página pública:** `/privacidade` (link "Privacidade e seus dados" no rodapé). Na etapa "Seus dados" do agendamento aparece um aviso com link para essa página.
- **Pedido de exclusão:** o dono abre **Painel → Clientes → (cliente) → "O cliente pediu para apagar os dados dele (LGPD)"**, digita **APAGAR** e confirma.
  - Nome, WhatsApp e observações somem de todos os agendamentos.
  - Horários futuros dele são cancelados.
  - Fica só o registro anônimo (data, serviço, valor) para o financeiro continuar batendo.
  - **Não tem como desfazer.**

---

## Como atualizar o site oficial com segurança (passo a passo)

O site tem **duas versões**:
- **Site de teste** — a prévia aqui no Runable, com a faixa vermelha **"SITE DE TESTE"** no canto. Usa uma **cópia** do banco; nada do que você fizer nela mexe no site real.
- **Site oficial** — https://notalentobarber.netlify.app (usa o banco real da Turso).

### Passo 1 — Testar
Teste tudo no site de teste, de preferência no celular. Só diga "pode publicar" quando estiver tudo certo.

### Passo 2 — Criar uma chave temporária do GitHub (só você pode fazer)
1. Entre em https://github.com com a conta dona do repositório.
2. Clique na sua foto (canto de cima, à direita) → **Settings**.
3. No menu da esquerda, lá embaixo: **Developer settings**.
4. **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
5. Preencha:
   - **Token name:** `atualizar-site` (qualquer nome).
   - **Expiration:** 7 dias.
   - **Repository access:** **Only select repositories** → escolha **NoTalentoBarber**.
   - **Permissions → Repository permissions → Contents:** **Read and write**. (Não precisa marcar mais nada.)
6. Clique em **Generate token** e copie o código, que começa com **`github_pat_`**.
7. Quando eu abrir o formulário seguro aqui no chat, cole **só o código** (`github_pat_...`), sem nenhuma outra palavra. **Nunca cole o código numa mensagem normal.**

### Passo 3 — Eu envio a atualização
- Confiro se a chave funciona.
- Envio o código novo para o GitHub. A Netlify publica sozinha em 1–3 minutos (gasta 15 créditos no plano por créditos).
- Confiro se o site oficial abriu certinho (página, ícone da aba, título).

### Passo 4 — Depois de publicar
- Crio a conta oculta de administrador no banco real (só depois do código novo estar no ar).
- **Cancelo a chave do GitHub** na hora e apago a cópia dela aqui. Você também pode apagar em GitHub → Settings → Developer settings → Fine-grained tokens → **Delete**.
- Se o ícone antigo da aba ainda aparecer: aperte **Ctrl + F5** no computador (ou limpe o cache do navegador no celular). O ícone da aba acompanha o **logo** que você coloca no painel do dono.

### Se algo der errado — voltar para a versão anterior (1 minuto, sem gastar créditos)
1. Entre em https://app.netlify.com → abra o site **notalentobarber**.
2. Clique em **Deploys**.
3. Clique na publicação **anterior** (a de baixo da mais nova, que estava funcionando).
4. Clique em **Publish deploy**. Pronto: o site volta como era. Os dados (agendamentos etc.) não são perdidos, porque ficam na Turso.
