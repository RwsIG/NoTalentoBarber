# Implantação completa — Netlify + Firebase Firestore

Este pacote publica o frontend React e a API Hono em Netlify Functions (Node 22), sem mudar as rotas públicas `/api/*`.

**O que mudou em relação ao pacote Redis:** a Upstash saiu. As **travas de agendamento** e os **limites de tentativas de login/consulta/reserva** agora ficam no **Cloud Firestore** (Firebase). Todo o resto continua igual:

| Continua onde está | Agora no Firestore |
| --- | --- |
| Turso: equipe, serviços, clientes, agendamentos, contas e sessões | Pequenos documentos temporários de trava e de contagem de tentativas |
| Storage S3 atual: fotos, logo, galeria | — |
| Better Auth (login) | — |

Nada do Turso nem das fotos vai para o Firebase. A grade individual acrescenta apenas uma coluna opcional no Turso (veja a seção 7).

**O ZIP é para extrair e versionar no GitHub. Não arraste o ZIP nem a pasta `dist` no Netlify Drop:** isso publica só arquivos estáticos, sem a API.

## 1. Atualizar o GitHub

Extraia `alerhand/` e substitua o conteúdo do repositório que já está ligado à Netlify. `netlify.toml` e `package.json` devem ficar na **raiz** do repositório (não crie uma pasta `alerhand/` dentro dele). Arquivos que existiam só no pacote Redis podem ser sobrescritos.

```bash
git add -A
git status --short
# Confira: nenhum .env, banco, ou arquivo JSON de conta de serviço na lista.
git commit -m "Controles compartilhados no Firebase Firestore"
git push
```

Dica: configure primeiro as variáveis do passo 4 e só depois faça o push. Se fizer o push antes, a API fica em 503 até você salvar as variáveis e rodar um novo deploy.

## 2. Criar o Firestore (plano gratuito Spark)

1. Abra <https://console.firebase.google.com> → **Criar projeto**. Analytics do Firebase não é necessário. Anote o **ID do projeto** (ex.: `notalento-barber-1a2b3`).
2. Mantenha o plano **Spark (sem custo)**. Não é preciso ativar o Blaze, Firebase Functions, Firebase Storage, Hosting nem TTL.
3. Menu **Criação → Firestore Database → Criar banco de dados**:
   - Edição **Standard** (a cota gratuita e este código foram feitos para ela; não escolha Enterprise).
   - ID do banco: deixe **`(default)`**.
   - Local: o mais próximo das Functions da Netlify (padrão da Netlify: EUA, ex. `us-east1`/`nam5`). O local não pode ser trocado depois.
   - Regras: **modo de produção** (tudo bloqueado).
4. Aba **Regras**: confirme/cole o conteúdo de `firebase/firestore.rules` (nega tudo) e **Publicar**. O servidor usa conta de serviço (IAM) e não depende dessas regras; elas só impedem acesso direto por navegador.

Não use a "config do app Web" do Firebase (`apiKey`, `authDomain`…): ela é para navegador e não serve aqui.

## 3. Criar a conta de serviço (credencial privada do servidor)

Recomendado — acesso mínimo, só ao Firestore:

1. No Firebase: ⚙️ **Configurações do projeto → Contas de serviço → "Gerenciar permissões da conta de serviço"** (abre o Google Cloud Console do mesmo projeto). Ou acesse <https://console.cloud.google.com/iam-admin/serviceaccounts> e selecione o projeto.
2. **Criar conta de serviço** → nome `netlify-controles` → Papel: **Cloud Datastore User** (`roles/datastore.user`) → Concluir. Não dê papéis de Proprietário/Editor.
3. Abra a conta criada → **Chaves → Adicionar chave → Criar nova chave → JSON**. Um arquivo `.json` será baixado.

Alternativa mais simples (permissões amplas, não recomendada): Firebase → Configurações do projeto → Contas de serviço → **Gerar nova chave privada**.

Do arquivo JSON você só precisa de três campos: `project_id`, `client_email` e `private_key`.

**Esse arquivo é uma senha.** Não envie para o GitHub, chat ou e-mail; não coloque dentro do projeto. Depois de copiar os valores para a Netlify, guarde-o em local seguro ou apague-o. Se vazar, apague a chave no Google Cloud e crie outra.

Se a criação de chave for bloqueada por política da organização (`iam.disableServiceAccountKeyCreation`), use uma conta Google pessoal para o projeto ou peça ao administrador.

## 4. Variáveis privadas na Netlify

**Project configuration → Environment variables.** Use o contexto **Production** e o escopo **Functions** para credenciais. `WEBSITE_URL` e `S3_ENDPOINT` também precisam do escopo **Builds**. Nunca use prefixo `VITE_` para segredos.

**Apague** as variáveis antigas da Upstash: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `REDIS_NAMESPACE`, `REDIS_REQUIRED`. Elas não são mais lidas.

**Adicione** (marque como secreta a chave privada, se a interface oferecer):

| Variável | Valor |
| --- | --- |
| `FIREBASE_PROJECT_ID` | `project_id` do JSON |
| `FIREBASE_CLIENT_EMAIL` | `client_email` do JSON (termina em `.iam.gserviceaccount.com`) |
| `FIREBASE_PRIVATE_KEY` | `private_key` do JSON, inteiro, de `-----BEGIN PRIVATE KEY-----` até `-----END PRIVATE KEY-----`. Pode colar com os `\n` literais do JSON ou com quebras de linha reais; sem as aspas externas |
| `FIRESTORE_CONTROLS_COLLECTION` | `notalentobarber-controls` (letras, números, `-` e `_`) |
| `FIREBASE_DATABASE_ID` | Opcional. Deixe sem definir para usar `(default)` |

**Mantenha** as que já existem do pacote anterior, com os mesmos valores:

| Variável | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `WEBSITE_URL` | `https://notalentobarber.netlify.app` (ou o domínio final HTTPS) |
| `DATABASE_URL` / `DATABASE_AUTH_TOKEN` | Turso atual (endereço remoto, não `file:`) |
| `BETTER_AUTH_SECRET` | Mesmo segredo atual (mínimo 32 caracteres); trocar desloga todos |
| `SETUP_TOKEN` | Código privado atual |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Storage atual |
| `TRUST_PROXY` | `none` |
| `APPLICATION_ID` | Identificador atual, quando aplicável |

Opcionais sem mudança: `RESEND_API_KEY`, `RESEND_FROM`, `ZEROBOUNCE_API_KEY`, `ALLOWED_ORIGINS`, `FRAME_ANCESTORS`.

A Function força modo produção, Firestore obrigatório e IP confiável do Netlify. Se qualquer variável obrigatória faltar ou estiver errada, a API responde **503** em vez de funcionar sem proteção. O código só conversa com `firestore.googleapis.com` e `oauth2.googleapis.com`; não existe variável que aponte o servidor para um emulador.

## 5. Build e deploy

As configurações de build continuam as do pacote anterior (definidas no `netlify.toml`):

| Campo | Valor |
| --- | --- |
| Base directory | raiz (vazio) |
| Package directory | vazio (não use `packages/desktop`) |
| Build command | `bun install --frozen-lockfile && bun run build:netlify` |
| Publish directory | `packages/web/dist` |
| Functions directory | `netlify/generated` |

Depois de salvar as variáveis: **Deploys → Trigger deploy → Clear cache and deploy site**.

O deploy terá duas Functions:

- `api` — atende `/api` e `/api/*`.
- `firestore-cleanup` — **agendada, uma vez por dia**: apaga até 1.000 documentos de controle vencidos (em lotes). Substitui o TTL do Firestore, que exige faturamento. Documentos vencidos já são ignorados pelo app; a limpeza só evita acúmulo. Ela roda apenas no deploy de produção publicado.

## 6. Verificar

1. `/` e `/login` abrem; recarregar uma rota interna não dá 404.
2. `/api/health` devolve JSON `status: ok`.
3. Login com a conta existente funciona; equipe e serviços aparecem.
4. Errar a senha algumas vezes de propósito e depois acertar funciona normalmente.
5. Fazer um agendamento de teste autorizado, consultar e cancelar.
6. No Firebase → Firestore → Dados: a coleção `notalentobarber-controls` aparece com documentos `rate_…` (hashes). Não deve haver e-mail, telefone ou IP em texto. Documentos `lock_…` só existem durante uma operação.
7. Trocar uma foto e recarregar: a sessão continua.
8. No dia seguinte, em **Logs → Functions → firestore-cleanup**, deve aparecer uma execução.

| Sintoma | O que conferir |
| --- | --- |
| 503 em toda a API | As 4 variáveis do Firebase, escopo **Functions**, contexto **Production**; chave privada completa; papel **Cloud Datastore User**; banco Firestore criado (Standard, `(default)`); depois um novo deploy |
| 503 só no login/agendamento | Cota diária do Firestore esgotada (veja a seção 8) ou instabilidade do Google; tente de novo |
| 503 em ações simultâneas no mesmo horário | Outra reserva segurando a trava; o cliente tenta de novo em segundos |
| 403 em deploy preview | Bloqueio proposital: a API só roda em produção |
| 404 na home | Publish `packages/web/dist` (não desktop) |
| Upload falha | CORS do bucket, credenciais S3 |

## 7. Troca sem dois sistemas de controle

As travas de horário só funcionam se **todos** os servidores que aceitam reservas usam o **mesmo** Firestore e a mesma coleção.

- Depois deste deploy, o site Netlify antigo (Redis) deixa de existir — o novo deploy o substitui.
- Se outro servidor (por exemplo, o preview da Runable ou uma instalação própria) usa o mesmo Turso e aceita reservas, configure nele as mesmas variáveis do Firebase **ou** pare de usá-lo para reservas durante a troca. Servidor sem Firebase usa trava em memória, que não enxerga as reservas da Netlify.
- A conta Upstash pode ser apagada depois que o deploy Firebase estiver funcionando. Nenhum dado de agenda está nela.
- Antes de publicar a versão com grade individual, faça backup e aplique uma única vez `tooling/migrations/2026-12-staff-slot-step.sql` no banco correspondente. Verifique a coluna com `PRAGMA table_info(business_hours);`. Horários existentes mantêm o padrão da loja (`NULL`). Não rode `db:push` no banco real sem revisão.

## 8. Custos e cotas — leia antes

O plano Spark é gratuito, mas **com limites diários** (reiniciam à meia-noite, horário do Pacífico). Para o Firestore Standard: **50.000 leituras, 20.000 gravações e 20.000 exclusões por dia, 1 GiB armazenado**. No Spark, ao estourar, o Google **não cobra**: as operações são recusadas até o dia seguinte, e o site responde 503 em login, consulta por código e reserva (falha fechada, sem liberar sem proteção). A navegação, a vitrine e a agenda dos horários continuam.

Para gastar pouca cota:

- Só usam Firestore: login (travas + contagem de erros), primeiro acesso, consulta/cancelamento por código e criação/alteração de agendamento.
- O freio geral de 300 requisições/minuto por IP e os freios de consulta de horários livres ficam **na memória de cada instância** (custo zero de Firestore). São um primeiro filtro contra abuso, não um limite global exato.
- Um bloqueio já confirmado (ex.: e-mail com 5 erros) fica guardado na memória da instância até vencer, sem reler o Firestore.

Estimativa aproximada por ação: login certo ≈ 2 gravações + 3 exclusões + 2 leituras; login errado ≈ 4 gravações + 2 exclusões + 4 leituras; agendamento ou consulta por código ≈ poucas leituras, gravações e exclusões (travas + contagens). Disputas simultâneas acrescentam algumas leituras. Uma barbearia típica fica muito abaixo das cotas, mas **não há garantia**: um ataque com muitos IPs pode esgotar a cota do dia e deixar login/reservas em 503 até a meia-noite do Pacífico.

Se você ativar o **Blaze** para ganhar margem, o uso acima da cota passa a ser cobrado: crie um **alerta de orçamento** no Google Cloud Billing antes. Ativar o TTL do Firestore também exige Blaze e não é necessário.

## Testes realizados e limites

- Build do monorepo e `build:netlify` aprovados; typecheck estrito do adaptador.
- No teste original, a ferramenta oficial `@netlify/zip-it-and-ship-it` confirmou `api` com rotas `/api` e `/api/*` e `firestore-cleanup` com agenda `@daily`, ambos em `nodejs22.x`. O projeto não instala mais essa ferramenta auxiliar: `build:netlify` usa esbuild e o empacotamento da plataforma Netlify não mudou.
- 37 verificações do módulo Firestore contra o **emulador oficial do Firestore**: janela deslizante com 30 tentativas simultâneas (exatamente 10 aceitas), trava exclusiva entre pedidos concorrentes, retomada de trava vencida, dono atrasado não apaga trava alheia, limpeza limitada, token OAuth assinado (RS256) e reutilizado, cota esgotada / queda de rede / chave inválida / variável ausente falhando fechado sem expor detalhes.
- 32 verificações do bundle Netlify em três processos Node 22 com o emulador e SQLite isolado: login e sessões entre instâncias, permissões, foto sem logout, disputa de horário (só uma reserva vendida), cotas de login compartilhadas, IP falsificado ignorado, documentos só com hashes, sem travas esquecidas, preview bloqueado, função de limpeza, cota esgotada e queda do Firestore.
- 74 verificações de regressão da API no servidor Bun (modo memória) em banco isolado; contagens do banco real conferidas sem alteração.
- **Não testado:** projeto Firebase real, OAuth real do Google, deploy na sua conta Netlify e Turso remoto pela Lambda. O teste usou um emulador e um interceptador de rede que imita o servidor de tokens do Google. Faça a verificação da seção 6 após o deploy.
- Sob rajadas muito simultâneas na mesma chave, parte dos pedidos recebe 503 ("tente novamente") em vez de esperar — comportamento intencional de falha fechada.
- Travas usam lease de 120 s (maior que o limite de 60 s de uma Function síncrona) e relógio do servidor. Uma Function encerrada no meio pode deixar aquele horário/conta travado até o lease vencer.
- Pendências históricas de dependências em `SECURITY.md` continuam valendo. Este pacote não é uma certificação de segurança.

Referências: [Cotas do Firestore](https://firebase.google.com/docs/firestore/quotas), [Preços](https://firebase.google.com/docs/firestore/pricing), [API REST](https://firebase.google.com/docs/firestore/reference/rest), [IAM do Firestore](https://firebase.google.com/docs/firestore/security/iam), [Netlify Functions](https://docs.netlify.com/build/functions/api/), [Funções agendadas](https://docs.netlify.com/build/functions/scheduled-functions/).
