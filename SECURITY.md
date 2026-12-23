# Segurança — site da barbearia

## Rodada 30 — instalação automática das ferramentas auxiliares (23/12/2026)

- Os comandos de banco e do servidor alternativo instalam as ferramentas isoladas com `npm ci` quando não estão presentes ou quando o lockfile muda. `bun run tools:install` é opcional, para adiantar a instalação. O build Netlify e a prévia continuam independentes desse passo. Nenhuma versão foi alterada.

## Rodada 29 — correção dos dois alertas das ferramentas auxiliares (23/12/2026)

- Drizzle Kit passou a resolver `esbuild` 0.25.12 na cadeia do carregador antigo ([GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99)); PM2 passou a resolver `semver` 7.8.6 ([GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)). Os overrides valem apenas para essas cadeias, no lockfile auxiliar em `tooling/auxiliary`. O Drizzle ORM do site continua na versão estável 0.45.2.
- Instalações limpas, conferência das versões resolvidas e `npm audit --prefix tooling/auxiliary` confirmaram **zero alertas nas dependências auxiliares isoladas**. `bun audit` ainda retorna 229 registros em 30 nomes no monorepo, incluindo o mesmo aviso de semver em cadeias fora das ferramentas revisadas. Nenhuma correspondência com os avisos no código empacotado web, na API, na função de limpeza ou no servidor alternativo.
- Passaram `db:generate`, `db:migrate` e `db:push` em SQLite descartável; inicialização, reinício, saúde e parada (inclusive repetida) do PM2 local; tipos, builds web/Netlify, grade e bloqueio das 37 rotas privadas sem sessão. `bun run tools:install` instala as ferramentas para quem usa esses comandos; a prévia e o build Netlify não precisam delas. Nada publicado ou aplicado ao banco oficial.

## Rodada 28 — ferramentas auxiliares (23/12/2026)

- Removido o empacotador local `@netlify/zip-it-and-ship-it`, que nenhum script usava. `build:netlify` continua usando esbuild; o empacotamento feito pela plataforma Netlify não mudou.
- Atualizados Drizzle Kit (0.31.11), PM2 (7.1.4), Oxfmt (0.84.0) e semver direto (7.8.6). O SDK S3 da raiz foi alinhado à versão web (3.1113.0). O lockfile também passou a usar `tsx` 4.23.16, `follow-redirects` 1.16.3 e `form-data` 4.0.7 nas cadeias revisadas.
- Após instalação limpa com o lockfile congelado, `bun audit` passou de 260 registros em 40 nomes de pacotes para 230 em 31 no monorepo. O cruzamento final não encontrou correspondências nas ferramentas gerais da raiz, nas dependências web e de compilação da prévia, nem no código empacotado do navegador, da API Netlify, da função de limpeza ou do servidor alternativo. Desktop/mobile ficaram fora da revisão.
- **Dois alertas seguem abertos nas ferramentas auxiliares:** o Drizzle Kit estável ainda traz [`esbuild` 0.18.20](https://github.com/advisories/GHSA-67mh-4wv8-2f99) pelo `@esbuild-kit/core-utils`; a linha candidata do Kit exigiria trocar o ORM estável por uma versão de testes. O PM2 fixa [`semver` 7.7.2](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) mesmo com o semver direto da raiz atualizado. Não foi encontrada atualização compatível que remova esses dois avisos; não foram ocultados nem sobrescritos globalmente.
- Verificados `db:generate`, `db:migrate` e `db:push` em SQLite descartável, além de iniciar, reiniciar e parar o PM2 localmente. O formatador, os builds web/Netlify, os tipos e os testes da grade passaram. As 37 rotas privadas continuaram devolvendo `401` e `no-store` sem sessão na prévia. Sem publicação ou acesso ao banco oficial nesta rodada.

## Rodada 27 — alertas de dependências do site web (23/12/2026)

- Better Auth web e adaptadores atualizados de 1.6.19 para 1.7.31. Nano ID, usado pelo navegador, atualizado de 5.1.9 para 5.1.16. Sharp atualizado de 0.34.5 para 0.35.6; também atualizamos versões transitivas de Babel, Baseline Browser Mapping, Browserslist, semver 6, Source Map JS, parse5 e Undici 7 usadas na compilação e na prévia.
- Após instalação limpa e congelada pelo lockfile, a auditoria do repositório passou de 307 registros em 47 nomes de pacotes para 260 em 40. Cruzamos as versões que contribuíram código para os pacotes com os avisos iniciais e finais: **nenhuma correspondência** no JavaScript do navegador (24 versões), na função Netlify da API (66), na função de limpeza (5) ou na análise da cadeia do servidor alternativo (68). A checagem do grafo das dependências diretas web e das ferramentas que compilam a prévia também não encontrou avisos correspondentes. Quatro referências opcionais externas (`bufferutil`, `utf-8-validate`, `encoding`, `@react-email/render`) não foram incluídas nos pacotes nem resolveram no ambiente examinado.
- Foram aprovados os builds normal e Netlify, a verificação de tipos e os testes unitários da grade. Na prévia isolada: agendamento em três larguras sem gravar reserva, entrada/recarga/permissões/saída de proprietário, ADM e barbeiro, compatibilidade com sessão anterior e bloqueio das 37 operações privadas sem login (`401`, `no-store`). Em banco descartável separado, criação de acesso, troca de senha, revogação da sessão anterior e login com a senha nova passaram sem chamar serviços externos. As contas sintéticas foram removidas da prévia.
- **Fora do pacote do site:** continuam avisos na árvore geral, incluindo desktop/mobile, a CLI de banco (`drizzle-kit`), o lançador alternativo (`pm2`) e o empacotador local `@netlify/zip-it-and-ship-it`, que o build deste projeto não chama. O aviso de depreciação do Node durante o build vem do Tailwind; não é um alerta de segurança. Não foram auditados os serviços externos nem a infraestrutura de produção.
- Não houve migração, publicação ou intervenção no site oficial. Antes de publicar, confira se há duplicatas de `(provider_id, account_id)` na tabela `account`, conforme o [guia de atualização 1.7](https://github.com/better-auth/better-auth/blob/v1.7.31/docs/content/docs/guides/1-7-upgrade-guide.mdx) e as [notas da versão 1.7.31](https://github.com/better-auth/better-auth/releases/tag/v1.7.31). Na cópia de teste, a consulta somente leitura não encontrou duplicatas.

## Rodada 26 — revisão de dependências (23/12/2026)

| Dependência | Resultado |
|---|---|
| Zod | Atualizado de 4.3.6 para 4.6.7. O [aviso de consumo excessivo de memória na validação](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) saiu da auditoria. |
| `ws` | Atualizado de 8.20.0 para 8.23.4 no pacote da API. A versão nova não cai nas faixas dos [três](https://github.com/advisories/GHSA-58qx-3vcg-4xpx) [avisos](https://github.com/advisories/GHSA-96hv-2xvq-fx4p) [anteriores](https://github.com/advisories/GHSA-37g9-w4hg-h9qr). Versões 6/7 ainda aparecem fora desse pacote. |
| Hono | O pacote da API usa 4.13.28, fora das faixas sinalizadas nesta auditoria. O Hono 4.12.10 que gera os avisos do repositório não entrou nas funções Netlify examinadas. |
| Better Auth e adaptadores | Permanecem na versão 1.6.19, fixada pelo template. Os alertas que coincidiram com o pacote da API dizem respeito a recursos não habilitados no fluxo atual (incluindo OAuth e links de acesso), ou ao PostgreSQL, que o site não usa. Não foram tratados como resolvidos. Planejar atualização compatível e repetir os testes de sessão, permissões e login. |
| Outros avisos críticos | `cross-spawn`, `shell-quote`, `tar` e `tinypool` não entraram nas duas funções Netlify examinadas. Isso não os torna seguros nas ferramentas que os usam; revisar separadamente antes de distribuir desktop/mobile ou usar rotinas de build com entrada não confiável. |

Método: `bun audit --json` no repositório inteiro e cruzamento das faixas afetadas com as versões que efetivamente contribuíram código para os dois pacotes Netlify (`api` e `firestore-cleanup`), depois de instalação limpa e congelada pelo lockfile. A contagem global passou de 311 registros em 48 nomes de pacotes para 307 em 47, sem ocultar avisos. Os oito registros remanescentes que coincidiram com a API são da família Better Auth (um aviso de PostgreSQL aparece para mais de um pacote). A função de limpeza não apresentou coincidências. Isso não substitui auditoria da infraestrutura, da cadeia de build ou de dependências opcionais externas.

Typecheck, build Netlify, grade de horários, navegação de agendamento e entrada/saída do painel passaram no ambiente de teste. As 37 operações internas continuaram bloqueadas sem sessão. Sem publicação ou alterações na produção.

## Rodada 25 — check-up na prévia (23/12/2026)

- A API de autenticação expõe apenas entrada por e-mail/senha, consulta de sessão e saída. O autocadastro continua fechado. Os controles existentes de tentativas, sessão e permissões foram mantidos.
- Na prévia isolada, os 37 procedimentos de equipe/administração devolveram `401` e `Cache-Control: no-store` sem sessão. O cadastro público continuou bloqueado e a lista pública da equipe não incluiu dados privados de login ou contato. Acesso ao painel e escopo dos três papéis foram verificados; recarga e logout também passaram para proprietário e ADM. A repetição do teste de logout do barbeiro parou no limite de login (`429`), sem afrouxá-lo.
- A API web passou para Hono 4.13.28. A auditoria do monorepo ainda sinaliza 48 nomes de pacotes, inclusive uma versão anterior de Hono fora do pacote web. Better Auth permanece em 1.6.19, fixado pelo template. Os avisos dessa versão listados na auditoria envolvem funcionalidades de login não habilitadas aqui ou o adaptador PostgreSQL (o site usa SQLite/Turso). A atualização compatível e a triagem das demais dependências continuam pendentes.
- Verificação limitada à prévia e ao build. Não foi feita publicação, rotação de credenciais, auditoria da infraestrutura oficial nem certificação de segurança.

## Complemento — pacote Netlify + Firebase Firestore

Os controles compartilhados (travas de agendamento/login e limites de tentativas) usam o Cloud Firestore pela API REST oficial, com conta de serviço e OAuth assinado (RS256) no servidor. Substituem a Upstash/Redis do pacote anterior; Turso, Better Auth e storage não mudaram.

- Limites: janela deslizante com escrita condicionada (`updateTime`/`exists:false`). Dois servidores não contam a mesma vaga duas vezes; disputa excessiva falha fechado (503).
- Travas: criação somente se não existir, lease de 120 s, retomada só de trava vencida, liberação condicionada à versão gravada pelo próprio pedido. Espera curta e limitada; depois falha fechado.
- Documentos usam SHA-256 no nome; e-mails, telefones e IPs não são gravados em texto.
- No Netlify, Firebase ausente, inválido, sem cota ou fora do ar recusa a operação (503) sem expor mensagens do provedor ou credenciais. Endereços do Google são fixos; não há como apontar produção para emulador por variável.
- Regras do Firestore negam todo acesso direto de clientes (`firebase/firestore.rules`). Use papel mínimo **Cloud Datastore User** na conta de serviço. A chave privada fica só nas variáveis privadas da Netlify.
- O freio geral por minuto e o freio de consulta de horários ficam em memória por instância, para que tráfego comum não gaste a cota diária. Um atacante com muitos IPs ainda pode esgotar a cota gratuita diária e causar 503 em login/reservas até a renovação (risco de disponibilidade, não de acesso indevido).
- Limpeza diária agendada (`firestore-cleanup`) apaga documentos vencidos sem depender do TTL pago.

O adaptador usa o IP confiável do contexto Netlify, descarta cabeçalhos de proxy do visitante, gera cabeçalhos de segurança e bloqueia a API fora do contexto de produção.

Verificação desta rodada: build do monorepo e Netlify, empacotamento oficial das duas Functions (Node 22), 37 testes do módulo contra o emulador oficial do Firestore, 32 testes do bundle em três processos Node 22 com emulador e SQLite isolado, e 74 testes de regressão da API em banco isolado. Não houve teste com projeto Firebase real, OAuth real do Google ou deploy na conta Netlify. Consulte `NETLIFY.md`.

As pendências históricas de dependências abaixo não foram resolvidas nem re-auditadas integralmente nesta adaptação. Nenhuma credencial foi incluída no export ou rotacionada. Banco existente não foi migrado/resetado.

## Resultado

O ZIP foi integrado ao projeto existente, sem substituir os arquivos protegidos do template e sem apagar o banco ou as credenciais do ambiente. **58 verificações de integração passaram**, além dos testes do servidor de produção e da navegação no domínio de preview. Isso reduz riscos identificados; não é uma certificação de segurança nem significa ausência de vulnerabilidades.

## Proteções implementadas

- Primeiro cadastro exige o código privado de instalação, senha com pelo menos 8 caracteres, letras e número. O mínimo foi reduzido de 10 para 8 a pedido do proprietário após a integração do ZIP; a nova rodada passou em 61 verificações, incluindo criação/login e troca de senha com exatamente 8 caracteres e rejeição de 7. Senhas existentes não foram alteradas. A criação simultânea foi testada: apenas um proprietário é criado; depois o cadastro inicial fecha. O código não aparece neste documento nem nos testes.
- Cadastro público alternativo do sistema de autenticação foi bloqueado. Rotas de autenticação não utilizadas foram fechadas.
- Login valida o e-mail conforme cadastrado e limita erros por e-mail e IP. Variações de caminho e tentativas paralelas foram testadas.
- Sessões usam cookies Secure, HttpOnly e SameSite=Lax no endereço HTTPS. Alteração de senha invalida sessões anteriores. O token bearer continua sendo usado pelo aplicativo para compatibilidade com o preview incorporado.
- Correção posterior de perfil: enviar cargo/e-mail inalterados não revoga sessões; foto, nome, bio e comissão preservam o login. Mudança real de credenciais/permissões continua invalidando sessões. Cache de perfil usa identidade da conta e é limpo na troca de login. A rodada de calendário/perfil passou em 74 testes isolados; upload real de foto própria e permanência no painel após reload também foram verificados no navegador.
- Origens externas não autorizadas são recusadas nas operações de alteração. Requisições de navegador cross-site sem Origin também são recusadas quando identificadas pelo Fetch Metadata.
- Dados de clientes e equipe e configurações administrativas exigem autenticação. Permissões de proprietário/barbeiro foram verificadas; contatos e identificadores de login não aparecem na listagem pública.
- Calendário da agenda exige autenticação, limita períodos a 42 dias e impõe o escopo do funcionário no servidor; um barbeiro não consegue consultar a agenda de outro alterando o filtro.
- Agendamentos simultâneos no mesmo horário são serializados. O limite mensal por telefone normalizado também é serializado entre barbeiros. Concluir um agendamento duas vezes não duplica extras; cancelados não podem ser reativados sobre um horário vendido.
- Códigos novos de agendamento têm oito caracteres gerados criptograficamente. Consultas e cancelamentos compartilham proteção contra tentativas de adivinhar códigos.
- Uploads públicos ficam restritos ao proprietário. SVG e imagens acima de 8 MB são recusados. A URL assinada vincula tipo e tamanho; um upload PNG real foi testado e removido ao final. O storage recusou tipo e tamanho divergentes.
- Galeria não é servida pela rota pública de mídia. O registro de arquivo exige chave no formato autorizado e metadados reais do objeto; tamanho e tipo são obtidos do storage, não confiados ao formulário.
- API limitada a 1 MB por corpo de requisição, com respostas privadas sem cache e cabeçalhos de segurança. Servidor de produção bloqueia arquivos ocultos e caminhos maliciosos e retorna 404 para arquivos estáticos inexistentes.
- CSP preserva fontes, storage, analytics e integração com o preview. Em produção não permite scripts inline; o preview de desenvolvimento conserva a exceção exigida pelo Vite.

## Evidências e limites dos testes

| Verificação | Resultado |
|---|---|
| Integração da API | 58 verificações passaram em SQLite isolado |
| Concorrência | Primeiro cadastro, login, horário, quota mensal e conclusão testados |
| Storage real | PNG enviado, consultado e apagado; assinaturas de tipo/tamanho testadas |
| Servidor de produção | 9 cenários passaram: home, login, 404, arquivos ocultos, traversal, mídia privada e método indevido |
| Navegador | Home e login em produção e preview; sem erros de JavaScript/CSP observados; login móvel sem overflow |
| Build | `bun run build` passou; typecheck web passou |
| Banco original | Contagens das tabelas conferidas antes/depois dos testes, sem alteração |
| Lint global | Continua bloqueado por regra preexistente do pacote mobile: espera `components/ErrorBoundary`, mas o template usa `components/__ErrorBoundary`. Esse arquivo protegido não foi alterado |

Os testes não constituem um pentest externo completo. Nenhuma mensagem/e-mail foi enviada pelos testes e nenhum usuário de teste foi criado no banco original. O servidor de produção foi ensaiado temporariamente com o banco isolado; o preview voltou ao banco real e ao comando de desenvolvimento padrão. Não foi executada uma publicação pela interface da plataforma.

## Pendências históricas (versões e contagens da revisão anterior)

1. **Dependências:** a auditoria final `bun audit --json` ainda sinaliza 39 nomes de pacotes no monorepo, incluindo ferramentas e pacotes desktop/mobile. A API web usa Hono 4.13.13, oRPC 1.15.4 e Vite 7.3.7; o monorepo ainda contém Hono/Vite antigos em outros pacotes e Electron 30.5.1. Não foi declarado que todos os alertas foram resolvidos. Existem alertas críticos em ferramentas/transitivas (`shell-quote`, `tar`, `tinypool`), cuja exposição precisa ser triada antes de distribuir outros pacotes ou executar ferramentas sobre entrada não confiável.
2. **Better Auth:** permanece em 1.6.19, versão fixada pelo template. A auditoria aponta GHSA-qq9h-g4jm-xgf3; os plugins magic-link/email-OTP associados a esse alerta não estão habilitados. A atualização compatível do template continua pendente. Referência: https://github.com/advisories/GHSA-qq9h-g4jm-xgf3.
3. **Credenciais:** o documento do ZIP afirma que credenciais já foram expostas. Essa exposição não foi confirmada independentemente. Se houve exposição, rotacione as chaves no provedor; esconder `.env` e corrigir código não revoga chaves antigas. Nenhuma credencial de provedor foi rotacionada nesta rodada.
4. **Proxy/IP:** os limites usam cabeçalhos encaminhados quando o proxy é confiado. O proxy deve substituir cabeçalhos enviados pelo visitante e impedir acesso direto à origem. Em instalação sem proxy, configure `TRUST_PROXY=none` para usar somente o IP da conexão. A configuração da infraestrutura externa não foi auditada.
5. **Múltiplos processos:** limites e filas são em memória e valem por processo; reiniciar limpa esses limites. O arquivo de execução configura uma instância. Para escalar, use controle compartilhado e restrições transacionais no banco.
6. **Arquivos:** tipo declarado, assinatura, extensão e tamanho são validados; não há antivírus nem decodificação completa do conteúdo para provar que todos os bytes representam uma imagem/vídeo válido.
7. **Operação:** WAF, monitoramento, alertas, backups e recuperação não foram configurados nem testados nesta rodada. Confirme que o bucket permanece privado; links assinados da galeria são acessíveis a quem os obtiver enquanto válidos.

## Como acessar

Use `/login` no site. A conta já existente foi preservada. Em uma instalação ainda sem proprietário, o formulário exige o código privado fornecido pelo instalador; depois da criação, esse fluxo fecha automaticamente.

## Rastreabilidade técnica

- Testes: `packages/web/tests/security.test.ts`.
- Resultado da API: `/home/user/alerhand-tests/security-results.json`.
- Resultados do servidor/navegador: `/home/user/alerhand-tests/production-static.json`, `production-browser.json` e `preview-browser.json`.
- Auditoria de dependências: `/tmp/alerhand-dependency-audit-final.json`.
- Backup local do código modificado: `/home/user/alerhand-security-backup` (não inclui banco nem `.env`).