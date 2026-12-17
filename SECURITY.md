# Segurança — LouvorPro

Documento de segurança do produto, atualizado na **Fase 17 da
evolução** (auditoria OWASP/LGPD completa, decisão D26). Privacidade
e direitos do titular: [`docs/PRIVACY.md`](docs/PRIVACY.md) e a
página `/privacidade` no app.

## Como reportar uma vulnerabilidade

Não abra issue pública com detalhes de uma vulnerabilidade ainda não
corrigida.

- Fale diretamente com o mantenedor (David, dono do repositório
  `david25112510/LouvorPro`) pelo canal privado que vocês já usam, ou use o
  recurso de relato privado de vulnerabilidades do GitHub
  (*Security → Report a vulnerability*), se estiver habilitado no repositório.
- Inclua: o que você encontrou, como reproduzir, impacto provável e, se
  tiver, uma sugestão de correção. Não acesse dados de outras contas nem
  derrube o serviço para provar o problema.
- Você recebe confirmação de recebimento e, depois da correção publicada, o
  crédito no changelog se quiser.

## Auditoria da Fase 17 — achados por severidade

Revisão completa de autenticação/sessões, autorização rota a rota,
injeção, XSS (letra, temas, mídia, importações), CSRF, uploads, URLs
externas, vazamento entre contas/igrejas, segredos no repositório e
dependências. **Nenhum achado crítico ou alto** foi encontrado — a
base das Fases 1–16 já tinha bcrypt, tokens só como hash, matriz de
permissões no servidor, isolamento por `churchId: null` e validação
zod em toda rota. O que havia era endurecimento e direitos LGPD
ausentes:

| Severidade | Achado | Correção (Fase 17) |
| --- | --- | --- |
| Médio | Rate limit só em memória do processo (não valia entre instâncias serverless) e ausente nas APIs de escrita e na confirmação de e-mail | Rate limit **distribuído no PostgreSQL** (`RateLimitBucket`, incremento atômico, chave hasheada) com reserva em memória sem banco; limites em login, cadastro, recuperação, redefinição, confirmação, reenvio, troca de senha/e-mail, pareamento, convites, escrita autenticada, exportação e exclusão (`lib/security.ts`, `lib/server/rate-limit.ts`) |
| Médio | Link de e-mail montado sobre a origem da requisição (Host forjado = token para domínio do atacante) | `APP_URL` válida vence; origem só é aceita em rede local; produção sem `APP_URL` **não envia** e declara o limite. Webhook de e-mail só https (http só local) |
| Médio | Sem direitos LGPD executáveis: sem exportação, sem exclusão, sem página de privacidade, sem retenção definida | Página `/privacidade`, inventário de dados, exportação JSON completa, exclusão com confirmação forte + 30 dias de graça cancelável, retenção definida e limpeza oportunista, aceite versionado, canal do encarregado por ambiente (`lib/privacy.ts`, `docs/PRIVACY.md`) |
| Médio | CSRF só mitigado por `sameSite=lax`; corpo JSON sem teto nem tipo conferido | Proxy nas mutações `/api/*`: Origin de outro host recusada (403), corpo não-JSON recusado (415), teto de 10 MB (413 no declarado e na leitura real) |
| Baixo | CSP bloqueava a mídia externa que o próprio produto aceita (fundo https, mídia do plano http da rede local) e `X-Frame-Options: DENY` valia também para a projeção | Headers por classe de rota: administrativo não emoldurável; projeção incorporável só pela própria origem (captura OBS/vMix é navegação de topo, não muda); API sem cache e CSP fechada; `img/media-src` com https/http declarados; HSTS, COOP/CORP, Permissions-Policy completa, sem `X-Powered-By` |
| Baixo | Service worker cacheava navegação com `?token=`/`?codigo=` (token persistia no Cache Storage) | SW nunca cacheia URL com token/código; precache recusa `//host`; cache `louvorpro-v8` |
| Baixo | Log de erro podia trazer e-mail/credencial embutida em URL | Redação de log (`redactLogText`) em banco e provedor de e-mail |
| Baixo | Sessão válida por 30 dias sem morte por inatividade | Inatividade máxima de 14 dias encerra a sessão |
| Baixo | `x-forwarded-for` aceito sem validar formato | IP validado; inválido vira balde único e os limites por e-mail/conta seguem valendo |
| Baixo | Este documento afirmava "sem headers de segurança" (desatualizado desde a Fase 1) | Documento reescrito com o estado real |

Aceitos e declarados (não corrigidos de propósito): cadastro
responde 409 para e-mail já cadastrado (enumeração em troca de UX
clara; login e recuperação não vazam); `script-src 'unsafe-inline'`
do runtime do Next (nonce exigiria renderização dinâmica e
quebraria o shell offline; nenhum script de terceiro é aceito);
dados locais em `localStorage` sem criptografia (quem tem o
navegador lê — modo local é do aparelho da igreja); servidor local
do remoto em HTTP na rede da igreja (nunca expor à internet).

## Práticas atuais

- **Senha:** bcrypt 12 rounds; política para senha **nova** (10+
  caracteres com letras e números, máx. 72); login aceita a senha
  antiga. Trocar/redefinir encerra as outras sessões.
- **Sessão:** token aleatório de 32 bytes em cookie `httpOnly`,
  `sameSite=lax`, `secure` sob HTTPS, 30 dias de validade e 14 de
  inatividade; no banco só SHA-256 com `SESSION_SECRET` (mín. 32).
  Listável/revogável por aparelho (rótulo grosseiro, sem IP/UA cru).
- **Conta completa:** confirmação (48h), recuperação (1h, resposta
  genérica, encerra sessões), troca de e-mail reverificada, tokens
  de uso único só como hash com invalidação do anterior. E-mail só
  pelo provedor configurado por ambiente; sem provedor ou sem
  `APP_URL` segura, o limite é declarado e nada trava.
- **Autorização:** matriz única de papéis (`lib/accounts.ts`)
  conferida no servidor em toda rota de igreja — sem vínculo 404
  (não vaza existência), sem permissão 403. Escopo pessoal filtra
  `churchId: null` em toda leitura/escrita: snapshot de uma conta
  nunca apaga nem vaza o compartilhado da igreja, e vice-versa.
  Teste estático garante que toda rota mutável exige autenticação
  (ou é pública declarada com rate limit) e que rota de igreja
  chama `requireChurchPermission`.
- **Headers/CSP:** por classe de rota (`lib/security.ts` +
  `next.config.ts`), testados. Decisões: mídia externa https/http
  porque o operador informa a URL (o host vê o IP da projeção —
  declarado na privacidade); sem `upgrade-insecure-requests` para
  não quebrar o servidor local http; HSTS sem `includeSubDomains`.
- **CSRF:** `sameSite=lax` + JSON obrigatório + checagem de Origin
  no proxy (`proxy.ts`) em toda mutação `/api/*`.
- **Rate limit e bloqueio:** distribuído no PostgreSQL quando há
  banco (chave hasheada, sem IP/e-mail em claro), reserva em memória
  sem banco; bloqueio progressivo de login por conta no banco
  (5ª falha em diante: 1/5/15/30/60 min). Políticas em
  `RATE_LIMIT_POLICIES` — escrita autenticada é generosa para nunca
  travar o culto.
- **Validação e XSS:** zod com limites em toda entrada; letra e
  versículo renderizados como texto pelo React; sem
  `dangerouslySetInnerHTML`/`eval` (teste estático); CSS de tema
  importado por lista branca sem `url()`; mídia só https (tema) ou
  http(s) (plano), esquema perigoso removido na leitura; uploads de
  mídia/logo só como data URL validado por tipo e tamanho, guardados
  no navegador — nenhum arquivo sobe para o servidor. Biblioteca de
  mídia local (D33 + movimento): PNG/JPG/WebP/GIF animado e vídeo
  MP4/WebM conferidos por magic bytes/container (SVG e MOV/MKV/AVI
  recusados), tetos por tipo/total/quantidade/dimensões/duração,
  IndexedDB isolado por conta/igreja, referência do plano sem
  arquivo, público (`/acompanhar`) e remoto nunca recebem a mídia;
  única abertura nova de CSP é `media-src data:` para o vídeo local
  validado/saneado, sem host novo e sem autoplay com som sem o item
  pedir (mudo por padrão).
- **Injeção:** Prisma parametrizado; único SQL manual é o incremento
  atômico do rate limit e o `SELECT 1` do health, ambos
  parametrizados/fixos. `db:check` usa SQL fixo do próprio script.
- **Segredos:** só por variável de ambiente; `.env` no `.gitignore`;
  repositório só com `.env.example` fictício; teste estático procura
  chave privada/token conhecido no código. Trocar `SESSION_SECRET`
  invalida sessões, tokens e pareamentos (botão de emergência).
- **Erros e logs:** resposta em pt-BR simples sem host/SQL/
  credencial; log de servidor redigido (sem e-mail/token/credencial
  em URL); `/api/health` não expõe dado nem contagem; API com
  `Cache-Control: no-store`.
- **Auditoria:** eventos sensíveis de conta/equipe no `AuditLog`
  (login, bloqueio, senha, e-mail, convite, papel, exportação,
  exclusão, aceite) com metadados saneados e retenção de 365 dias;
  comandos remotos auditados por 7 dias. Auditoria é melhor esforço
  e nunca derruba a ação principal.
- **Controle remoto:** opt-in, código temporário de uso único +
  aprovação do operador com papel + sessão expirável/revogável,
  token só como hash, checagem de origem, idempotência e sequência;
  pareamento com rate limit distribuído na nuvem.
- **Transmissão:** nenhuma chave de plataforma guardada; captura
  OBS/vMix é da janela na máquina da igreja.
- **Letra no celular (D31):** superfície pública somente leitura
  (`/acompanhar`), desligada por padrão e só com opt-in do operador
  (no servidor local, opt-in explícito do servidor também — nunca
  exposição acidental). O público recebe apenas o estado público em
  lista branca revalidado por schema: biblioteca, plano, conta,
  remoto, APIs internas e mensagem do palco não têm campo para
  entrar (isolamento provado por teste). Código curto opcional de 6
  dígitos derivado por HMAC (nunca em claro), sessão pública em
  cookie `httpOnly` revogável — desligar, girar código/endereço ou
  alternar a exigência corta a leitura na hora; entrada com código
  tem rate limit por IP e por sala e resposta genérica que não
  revela a sala. Teto de 300 leitores por sala e rate limit por
  leitor contêm flood; nenhum dado pessoal do público é coletado
  (id efêmero de aba, sem analytics, sem IP em log além do já
  existente). Página com CSP fechada e `noindex, nofollow`, fora do
  cache do service worker; QR gerado localmente, sem serviço
  externo.
- **Busca de música online (D32):** única chamada a terceiro do
  produto, direto do navegador do operador (sem proxy), só quando
  ele busca, com o termo digitado e o IP da máquina visíveis para a
  fonte escolhida (declarado em `docs/PRIVACY.md` e na página
  `/privacidade`): **Vagalume** (padrão —
  `GET https://api.vagalume.com.br/search.php` documentado, com a
  chave de API pessoal do operador) ou **LRCLIB**
  (`GET https://lrclib.net/api/search`, sem chave). CSP:
  `https://api.vagalume.com.br` e `https://lrclib.net` nomeados só
  no `connect-src` administrativo e do desktop (a imagem do captcha
  do Vagalume, `www.vagalume.com.br`, cabe no `img-src https:`
  existente); projeção e API seguem fechadas. A chave do Vagalume
  fica só neste aparelho (chave de armazenamento própria, sem
  namespace de conta, fora de Settings/backup/sync/nuvem/
  exportação/espelho IndexedDB), nunca no código-fonte, nunca em
  log, nunca ecoada em erro e nunca como chave de cache; a tela
  oferece remover e quem acessa o navegador do aparelho pode lê-la
  (chave pessoal, gratuita e revogável no Vagalume). Resposta de
  terceiro é tratada como hostil: sanitização total (HTML/script
  vira texto puro), link só do domínio da fonte, tetos de tamanho,
  timeout/cancelamento, cache curto, intervalo mínimo entre buscas,
  pausa honrando `Retry-After` (429/503) e captcha do Vagalume
  resolvido pelo operador (imagem validada + `serial`/`udig`).
  Importar abre rascunho para revisão — nada da fonte entra na
  biblioteca sem o operador salvar; origem registrada com data e,
  no Vagalume, com o link da música (termo de uso da API). Sem
  scraping, sem endpoint não documentado e sem redistribuir acervo.
- **Banco:** pool pequeno com timeouts, migrations aditivas com
  guardião schema × migrations, seed só de desenvolvimento com
  travas, dump sem imprimir URL e sem sobrescrever.
- **Offline/PWA:** `/api/*` nunca é cacheado; link com token nunca
  entra no cache; atualização só com confirmação do operador.

## Matriz de permissões (equipe da igreja)

Fonte única: `PERMISSION_MATRIX` em `lib/accounts.ts`, conferida no
servidor. Conta pessoal: o dono pode tudo nos próprios dados. Modo
local sem conta: sem papéis, tudo no aparelho.

| Permissão | Administrador | Operador | Editor de biblioteca | Somente leitura |
| --- | --- | --- | --- | --- |
| igreja.ver | ✓ | ✓ | ✓ | ✓ |
| igreja.editar | ✓ | — | — | — |
| equipe.ver | ✓ | ✓ | ✓ | ✓ |
| equipe.convidar | ✓ | — | — | — |
| equipe.gerenciar | ✓ | — | — | — |
| biblioteca.ver | ✓ | ✓ | ✓ | ✓ |
| biblioteca.editar | ✓ | — | ✓ | — |
| plano.ver | ✓ | ✓ | ✓ | ✓ |
| plano.editar | ✓ | ✓ | — | — |
| projecao.operar | ✓ | ✓ | — | — |

## Limites de rate limit (janela fixa)

| Ação | Limite |
| --- | --- |
| Login / cadastro (por IP+e-mail e por e-mail) | 10 / 15 min |
| Recuperação de senha | 5 / 15 min |
| Redefinição / confirmação de e-mail | 10 / 15 min |
| Reenvio de confirmação | 3 / 15 min |
| Troca de senha / troca de e-mail | 5 / 15 min |
| Pareamento remoto (por IP) | 10 / 15 min |
| Código da letra no celular (por IP · por sala) | 15 / 15 min · 30 / 15 min |
| Leitura da letra no celular (por leitor, em memória) | teto de 300 leitores/sala + limite por leitor |
| Criar convite / aceitar-recusar convite | 30 / 15 min · 20 / 15 min |
| Escrita autenticada (por conta) | 300 / min |
| Sync de snapshot (por conta) | 60 / min |
| Exportação de dados / exclusão de conta | 10 / h · 5 / h |
| Comandos remotos (por dispositivo, processo) | 120 / min |
| Busca online Vagalume/LRCLIB (por navegador) | intervalo mínimo de 600 ms entre buscas por fonte, cache de 5 min, pausa pelo `Retry-After` (429/503) e captcha do Vagalume resolvido pelo operador (limites por IP) |

## Resposta a incidente (esboço operacional)

1. **Conter:** trocar `SESSION_SECRET` (invalida sessões, tokens de
   conta, convites e pareamentos), revogar sessões/dispositivos
   remotos e, se preciso, desligar a nuvem (remover `DATABASE_URL`
   — o app segue em modo local e o culto não para).
2. **Avaliar:** `AuditLog` (quem/quando/o quê), logs do provedor de
   hospedagem/banco e `npm run db:check`; identificar contas e
   igrejas afetadas sem acessar dado além do necessário.
3. **Comunicar:** mantenedor decide com apoio jurídico a
   comunicação à ANPD e aos titulares (LGPD art. 48) — canal e
   prazos no checklist de `docs/PRIVACY.md`.
4. **Corrigir e registrar:** correção em branch com teste de
   regressão, entrada no CHANGELOG e, se o relato veio de fora,
   crédito a quem reportou.

## Aplicativo Windows (Fase 20)

Superfície nova, mínima e declarada (detalhe em `docs/DESKTOP.md`):
casca Tauri v2 sem comando nativo customizado, **capabilities por
janela** — o operador pode criar/focar/fechar saídas, listar
monitores, usar diálogo de arquivo com leitura/escrita de texto só
no arquivo escolhido e registrar atalhos globais opt-in; as janelas
de projeção só têm o canal de eventos (sem diálogo, arquivos,
atalhos ou criação de janela). CSP restritiva no `tauri.conf.json`
espelhando a da web, com `connect-src` só `'self'` + `ipc:` (API
remota futura entra nomeada, nunca curinga). Sem updater publicado,
sem endpoint inventado e **sem assinatura de código** (certificado
é despesa do David): o SmartScreen pode avisar na primeira
instalação. Conta no desktop depende da nuvem e de desenho de
sessão cross-origin — o cookie httpOnly da web não é reutilizado
por improviso.

## Auditoria OWASP do saneamento (P1-6, 2026-12-14)

Revisão sobre a base da Fase 17, com correções onde havia lacuna:

| Área | Estado encontrado | Ação no saneamento |
| --- | --- | --- |
| Controle de acesso / IDOR / multi-igreja | Permissão conferida no servidor, 404 sem vínculo, filtros repetem dono/igreja | Mantido; isolamento local por conta/igreja (P0-2) e fila remota cancelada na revogação (P0-1) |
| XSS | Sem `dangerouslySetInnerHTML`/`eval`; React escapa; CSP por classe de rota | Mantido e travado por teste; `unsafe-inline` de script segue declarado (runtime do Next + shell offline) |
| CSRF | Origin conferida no proxy + sameSite=lax + JSON | Mantido |
| SQLi | Prisma parametrizado; `$queryRaw` só com SQL fixo | Mantido |
| Enumeração de contas | Cadastro respondia 409 confirmando e-mail existente | **Corrigido**: resposta genérica 202 + tempo equalizado; login já era genérico com hash descartável |
| Rate limit | Distribuído (PostgreSQL) + bloqueio progressivo | Mantido; MFA entra no mesmo limite |
| Upload/mídia | Data URL com tipo e tamanho real conferidos; URL externa só https (tema) | Mantido; conteúdo externo identificado no preparo offline (P1-5) |
| Sessões/tokens/dispositivos | Hash, expiração, inatividade, revogação por aparelho | Mantido + revogação remota cancela fila (P0-1) |
| MFA | Não existia | **Implementado**: TOTP opt-in (administradores primeiro), segredo cifrado AES-256-GCM, códigos de recuperação de uso único só como hash, anti-replay por passo, desativação com senha+código. Exigência obrigatória é decisão futura configurável — ninguém é trancado |
| Segredos/logs | Hash com segredo, logs redigidos, sem IP/UA na auditoria remota | Mantido; segredo MFA nunca em claro no banco nem em log |
| Recuperação/convites | Uso único, expiração, só hash, resposta genérica | Mantido |
| CSP/headers | Por classe de rota, frame-ancestors fechado | Mantido |

Privacidade/LGPD: exportação, exclusão com graça, retenção e
inventário são **implementação técnica** executável e testada;
**conformidade jurídica** (bases legais, DPO, contratos com
operadores, menores, termos) continua pendente de revisão do
responsável/jurídico — checklist em `docs/PRIVACY.md`. Técnica
pronta não é parecer jurídico.

## Limites conhecidos (declarados)

| Limite | Risco | Fase/decisão |
| --- | --- | --- |
| Nuvem ainda não ligada (Neon/Vercel são passos do David) | Práticas valem para o código; produção real não foi exercitada, migration da Fase 17 não rodou contra PostgreSQL real | Ligar a nuvem + `db:check` |
| `npm audit` retorna 403 neste ambiente | Dependências não auditadas aqui; nenhuma dependência nova entrou na Fase 17 | Rodar `npm audit` fora daqui / CI |
| Sem CI (aguarda permissão de workflows do David) | Regressão pode passar sem rede de segurança automática | Fase 21 (CI antecipado) |
| Sem teste de penetração externo | Auditoria foi de código, não de ataque real | Antes de lançamento comercial |
| Cadastro enumerava e-mail (409) | Descobrir se um e-mail tem conta | **Corrigido no saneamento P1-6**: resposta genérica 202 |
| `script-src 'unsafe-inline'` | XSS, se existisse injeção, executaria inline | Aceito: sem injeção conhecida, sem script de terceiro, nonce quebraria o offline |
| Dados locais sem criptografia | Quem tem o navegador lê a biblioteca local | Aceito no modo local |
| Servidor local do remoto em HTTP na rede da igreja | Quem está na rede pode tentar parear (precisa código + aprovação) | Aceito para rede confiável; nunca expor à internet |
| Comandos remotos/heartbeat com limite por processo | Não vale entre instâncias | Aceito: dispositivo aprovado + papel + expiração; pareamento já é distribuído |
| Aplicativo Windows sem assinatura e sem homologação em Windows real | SmartScreen avisa na instalação; instalador/monitores/WebView2 ainda não exercitados | Assinatura é despesa do David; checklist em `docs/DESKTOP.md` |
| Purga de exclusão e retenção são preguiçosas/oportunistas | Conta vencida só apaga na próxima interação; auditoria de quem nunca volta fica além de 365 dias | Aceito sem processo agendado pago; `db:check` aponta vencidos |
