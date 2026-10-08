# Segurança — site da barbearia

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

## Pendências importantes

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