# Arquitetura — LouvorPro

Como o sistema é **hoje** (MVP Fases 0–3 + redesign do telão + Fases 1–21
da evolução mergeadas; nuvem ainda desligada e piloto real não
executado). Se este documento
divergir do código, o código vence — e o documento deve ser corrigido no
mesmo PR.

## Visão geral

Aplicação web única (Next.js App Router) que roda em duas janelas do mesmo
navegador/computador da igreja: a tela do **operador** e a janela de
**projeção** do telão. O navegador é a fonte imediata dos dados (o culto não
depende de internet); logado, um snapshot sincroniza com PostgreSQL na nuvem.
Sem conta ou sem banco configurado, tudo funciona em modo local.

```mermaid
flowchart LR
    subgraph Navegador["Navegador da igreja (mesmo computador)"]
        OP["Operador<br/>app/page.tsx → LouvorApp"]
        PJ["Saídas /projecao[/palco|/transmissao|/celular]<br/>Stage por papel"]
        LS[("localStorage<br/>músicas, cultos,<br/>preferências, fila")]
        SW["Service worker<br/>PWA offline"]
        MIC["Microfone / mesa<br/>Web Audio API"]
        OP -- "BroadcastChannel<br/>+ localStorage (reserva)" --> PJ
        OP <--> LS
        MIC --> OP
        SW -. "cache do app e<br/>livros da Bíblia" .-> OP
        SW -.-> PJ
    end
    subgraph Servidor["Next.js (Vercel)"]
        API["Rotas /api/*<br/>auth, state, songs,<br/>setlist, settings"]
        DB[("PostgreSQL / Neon<br/>via Prisma")]
        API --> DB
    end
    OP -- "snapshot (última escrita vence)<br/>só logado e online" --> API
```

## Stack

| Camada | Escolha | Observação |
| --- | --- | --- |
| Front + API | Next.js 16.5 (App Router) + React 19 + TypeScript estrito | Uma aplicação só; rotas de API em `app/api/` |
| Estilo | Tailwind CSS 4 | Fonte Archivo embutida no build via `next/font` (sem CDN no culto) |
| Banco | PostgreSQL (Neon) + Prisma 7.10 + adapter `@prisma/adapter-pg` | Nuvem ainda não ligada; modo local é o padrão atual; guia em `docs/DATABASE.md` |
| Autenticação | Própria: bcryptjs (12 rounds) + sessão httpOnly | Token no banco só como SHA-256; ver `SECURITY.md` |
| Validação | zod nas rotas da API | Schemas em `lib/server/validation.ts` |
| Tempo real local | BroadcastChannel + localStorage | Operador e projeção no mesmo navegador; zero infraestrutura |
| Controle remoto | Rotas `/api/remoto` + polling curto | Sem serviço pago; nuvem ou servidor local na rede da igreja (D21) |
| Áudio | Web Audio API (AnalyserNode, FFT) | Energia grave 40–150 Hz = bumbo |
| Offline | PWA: `public/sw.js` + manifest | `/api/*` nunca é cacheado |
| Bíblia | Bíblia Livre (BLIVRE, CC BY 3.0 BR) em JSON por livro | `public/biblia/*.json`, 66 arquivos, carregados sob demanda |
| Testes | `node:test` via `tsx` | Lógica pura; ver `docs/TESTING.md` |

## Estrutura de pastas (após a Fase 2 da evolução)

Fronteiras: **apresentação** em `components/`, **estado/efeitos** em
`hooks/`, **domínio e serviços** em `lib/`, **adaptadores do navegador**
em `lib/platform/` e **servidor** em `lib/server/`. Componente não fala
com `localStorage`/`BroadcastChannel` direto; hook não renderiza; domínio
não conhece React.

```
app/
  layout.tsx            Layout raiz, fonte Archivo, registro do PWA
  page.tsx              Tela principal → LouvorApp
  projecao/page.tsx     Janela do telão principal
  projecao/[saida]/     Retorno do palco, transmissão, celular (Fase 7)
  projecao/error.tsx    Tela calma de identidade em falha da saída
  plano/imprimir/       Plano do culto imprimível (lê o navegador)
  globals.css           Estilos globais e animações
  api/                  auth, state, songs, setlist, settings (rotas finas)
components/
  LouvorApp.tsx         Raiz de composição: orquestra hooks, abas e prévia×ao vivo
  operator/OperatorPanel.tsx  Quatro áreas: biblioteca, plano, prévia, ao vivo
  operator/OperatorSettings.tsx  Tema/ritmo, pulso+nível, logo da igreja, atalhos
  operator/ShortcutEditor.tsx    Atalhos personalizáveis com validação
  operator/SimpleMode.tsx        Modo simplificado do voluntário
  operator/OutputsPanel.tsx      Saídas: status, abrir/reabrir, configuração, telas
  projection/OutputWindow.tsx    Janela de uma saída (handshake, presença, geometria)
  library/Library.tsx   Biblioteca: busca/filtros/visões, ações, exportação
  library/SongEditor.tsx      Editor completo (cadastro, frases, arranjo, histórico)
  library/ImportPanel.tsx     Importar texto/.txt/.json com prévia e duplicadas
  library/BackupPanel.tsx     Backup completo/parcial, prévia, mesclar×substituir, pontos locais (Fase 19)
  setlist/ServicePlanEditor.tsx  Cultos/modelos/histórico e itens do plano
  setlist/PrintablePlan.tsx      Plano imprimível
  setlist/SetlistEditor.tsx      Compatibilidade (reexporta o editor do plano)
  bible/BiblePanel.tsx  Busca por referência e prévia do versículo
  ui/styles.ts          Classes compartilhadas (botões, inputs)
  AccountPanel.tsx      Conta e estado de conexão honesto
  SyncPanel.tsx         Offline/sync: fila, conflitos, modo culto, histórico (Fase 14)
  Stage.tsx             A tela que a igreja vê (letra animada + fundo pulsante)
  ServiceWorker.tsx     Registro do service worker
hooks/
  useAppState.ts        Músicas/cultos/preferências: local, abas, nuvem, fila
  useBible.ts           Trecho, página, projeção e histórico da Bíblia
  useProjectionPublisher.ts   Estado seq/sessão, reconexão, pulsos, conexão ack/heartbeat
  useLiveProjection.ts        Snapshot ao vivo, comandos, histórico (Fase 4)
  useKeyboardShortcuts.ts     Atalhos com proteções anti-avanço involuntário
  useAutoHideControls.ts      Controles da projeção que esmaecem
  useBeat.ts            Batida demo e detecção do bumbo pelo microfone
lib/
  types.ts              Tipos do domínio (Song, Phrase, Settings, ProjectionState…)
  operator.ts           Prévia×ao vivo, comandos, histórico, atalhos, logo (puro, testado)
  library.ts            Biblioteca: busca/filtros, arranjo, arquivo/lixeira, uso (puro, testado)
  song-io.ts            Importar/exportar música/biblioteca JSON+texto (puro, testado)
  lyrics.ts             Quebra da letra em frases/seções normalizadas (puro, testado)
  bible.ts              Livros, parser de referência, paginação (puro, testado)
  sync.ts               Snapshot/isolamento e reserva "última escrita vence" (puro, testado)
  offline.ts            Fila idempotente/backoff, conflitos item a item, conexão, modo culto, migração (puro, testado — Fase 14)
  setlist.ts            Podar/reordenar setlist legado (puro, testado)
  service-plan.ts       Plano do culto: migração, itens, duração, exportação (puro, testado)
  outputs.ts            Saídas: papéis, configuração/clamp, proporção/área segura/escala, presença, geometria/telas (puro, testado)
  backup.ts             Backup completo v11: soma, prévia, substituir×mesclar (puro, testado — Fase 19)
  recovery.ts           Lembrete, retenção de pontos, sessão interrompida, soma canônica (puro, testado — Fase 19)
  schemas.ts            Validação zod de tudo que vem de fora
  themes.ts             Os 5 temas originais
  repository.ts         Persistência local + espelho IndexedDB + fila/metadados/histórico
  projection.ts         Publicação/assinatura operador → projeção
  platform/
    storage.ts          KeyValueStorage (web: localStorage; desktop: trocar aqui)
    channel.ts          MessageChannelPort (web: BroadcastChannel)
    idb.ts              Espelho durável IndexedDB dos dados grandes (Fase 14)
    sw-update.ts        Atualização segura do PWA, preparo offline, limpeza de caches (Fase 14)
  server/
    auth.ts             Senha, sessão, rate limit
    data.ts             Leitura/escrita isoladas por usuário (Prisma)
    db.ts               Cliente Prisma / banco configurado?
    http.ts             Erros JSON, "banco indisponível"
    validation.ts       Schemas zod das rotas
prisma/                 Schema e migrations (PostgreSQL)
public/
  biblia/               Texto da Bíblia Livre, um JSON por livro
  sw.js                 Service worker
  manifest.webmanifest  Manifest do PWA
scripts/gerar-biblia.mjs  Gera public/biblia/ dos fontes oficiais da BLIVRE
tests/                  lógica pura por fase (291 testes na Fase 14)
docs/                   Plano do MVP e documentação da evolução
```

## Fluxos principais

### Operador → projeção

O operador monta a **prévia** (seleção atual) e o telão mostra um
**snapshot ao vivo** separado; `resolveLiveState` (`lib/operator.ts`)
decide a resolução: modo direto (padrão) copia a prévia na hora, modo
prévia só copia no "Enviar ao vivo", congelado bloqueia conteúdo nos dois
e emergência/preta/logo/ocultar/pausar são comandos imediatos. O snapshot
é um `ProjectionState` **versão 4** (frase, próxima frase, título, seção,
tema, velocidade, emergência, `phraseKey`, bloco `bible` opcional, os
campos da Fase 4 — `displayMode`, `frozen`, `animationsPaused`,
`transition`, `churchLogoDataUrl` só no modo logo —, o item do plano da
Fase 6 e a configuração das saídas da Fase 7), validado por schema
com padrões seguros — estados v1/v2/v3 antigos continuam aceitos. A publicação é
`publishProjection` (`lib/projection.ts`):

1. Grava o estado em `localStorage` (`louvorpro.projection-state.v1`) — a
   janela de projeção lê o último estado ao abrir, mesmo abrindo depois.
2. Envia pelo `BroadcastChannel` (`louvorpro-projecao`) para entrega em tempo
   real; pulsos de batida vão como mensagem separada (`type: "pulse"`).
3. A projeção assina o canal e também o evento `storage` (reserva para
   navegador sem BroadcastChannel) e renderiza o `Stage`.

Fase 4: a projeção confirma cada estado aplicado (`ack`) e avisa que está
viva a cada 2 s (`heartbeat`, só pelo canal, sem gravar); o operador deriva
o indicador conectada/aguardando/reconectando da idade do último aviso
(`projectionConnectionStatus`, limiar de 6 s) e só aceita avisos da própria
sessão. Fase 7: a presença é **por saída** — ack/heartbeat/`bye` carregam
papel+instância (mensagem antiga sem papel = telão) e cada janela
(telão/palco/transmissão/celular) é acompanhada, detectada caída e reaberta
independentemente (`lib/outputs.ts`, decisão D16). Limite conhecido: cada
publicação ainda cria e fecha um canal novo, e as saídas vivem no mesmo
navegador (outro aparelho é das Fases 12/13).

### Persistência local e sincronização com a nuvem

- **Local (sempre):** `lib/repository.ts` guarda músicas, setlist,
  preferências (incl. configuração das saídas) e histórico da Bíblia em
  `localStorage` (chaves `louvorpro.*.v1`), mais a marca `updatedAt` do
  snapshot, a fila offline, o logo da igreja e a posição/tamanho das
  janelas de saída (estes dois só neste computador, fora de nuvem/backup).
  Falha de escrita (armazenamento cheio/indisponível) é engolida para o culto
  não travar — o dado vive em memória na sessão.
- **Nuvem (logado e online):** fila persistida de operações com
  idempotência/backoff e mesclagem item a item contra a base comum
  (Fase 14, `lib/offline.ts`); "última escrita vence" (`lib/sync.ts`)
  é só a reserva para cliente antigo sem metadados. Conta nova com
  dados locais oferece importação. Detalhes na seção da Fase 14.
- **Servidor:** `lib/server/data.ts` lê/escreve sempre filtrando pelo
  `userId` da sessão (escrita por id interno repete o dono). Modelo
  Prisma completo e guia de operação em `docs/DATABASE.md`. Ids gerados
  no navegador (`clientId`) são preservados no banco para o setlist e a
  sincronização continuarem apontando para a mesma música.
- **Sem banco configurado:** as rotas de conta respondem 503 explicado e o
  app segue em modo local. É o estado atual de produção.

### PWA / offline

`public/sw.js` (cache versionado, hoje `louvorpro-v7` — Fase 16):
shell completo em cache na instalação, estáticos/Bíblia/ícones
cache-first, navegação rede-primeiro com reserva da própria rota e
`/api/*` nunca cacheado. Versão nova espera confirmação do operador
(sem reload forçado no culto). Detalhes na seção da Fase 14 abaixo.

### Bíblia

`lib/bible.ts` conhece os 66 livros (nome, abreviações, nº de capítulos),
interpreta a referência como a pessoa fala (com/sem acento, `joao 3 16`,
`sl 23`, `1co 13 4-7`, livro de um capítulo, intervalos de capítulos,
trechos entre capítulos e listas) e pagina trechos em telas sem cortar
versículo (blocos, versículo a versículo, leitura responsiva). O texto
vem de `public/biblia/<codigo>.json` sob demanda. Crédito da licença
(CC BY 3.0 BR) é exibido onde o texto aparece. Ver a Fase 10 abaixo.

### Áudio reativo

Ver "Áudio reativo e sincronização musical (Fase 9)" abaixo.

## Aplicativo Windows com Tauri (Fase 20, mergeada no PR #24)

O mesmo front-end como programa instalável offline (decisão D29;
arquitetura, instalação, build, segurança e checklist de
homologação em `docs/DESKTOP.md`):

- **Exportação estática só no desktop**: `LOUVORPRO_DESKTOP=1` no
  `next.config.ts` liga `output: "export"`; sem a variável o build
  web é idêntico (servidor, headers, `/api/*`). O script
  `scripts/desktop-front.mjs` monta cópia temporária sem
  `app/api/**`/`proxy.ts`, reaproveita `node_modules` e entrega
  `out/` para o Tauri — nada é apagado no repositório.
- **Adaptador de plataforma** (`lib/platform/desktop.ts` + lógica
  pura em `lib/desktop.ts`, import dinâmico): janelas nativas das
  saídas (`projecao-*`), monitores/tela cheia, diálogo nativo no
  backup, atalhos globais opt-in. Na web, degrada para
  `window.open`/download/input atuais sem mudar comportamento. O
  canal entre janelas (`lib/platform/channel.ts`) ganha transporte
  por eventos do Tauri além de BroadcastChannel + reserva por
  armazenamento, deduplicado por seq/sessão.
- **Modo local completo e declarado**: conta/sync/equipe/remoto
  dependem da nuvem futura via `NEXT_PUBLIC_LOUVORPRO_API_BASE`
  (`lib/platform/api.ts`); sem base, os painéis declaram o modo
  local e nenhuma chamada é tentada. O cookie de sessão da web não
  atravessa cross-origin sem desenho próprio (documentado).
- **Casca mínima** (`src-tauri/`): Rust só com plugins oficiais
  (instância única, dialog, fs, global-shortcut), nenhum comando
  customizado, identifier estável `app.louvorpro.desktop`, CSP
  restritiva e capabilities mínimas por janela (projeção só canal
  de eventos). NSIS por usuário pt-BR + MSI; sem updater/assinatura
  (despesa do David). Sem Windows/Rust aqui: instalador e
  homologação real pendentes, declarados.

## Backup, exportação e recuperação (Fase 19, mergeada no PR #23)

Nenhum culto perdido por disco, conta ou atualização — e nenhuma
restauração sem volta (decisão D28; formato, procedimentos e
recuperação de desastre em `docs/BACKUP.md`):

- **Backup completo v11** (`lib/backup.ts`): biblioteca, cultos,
  temas, preferências e dados da Bíblia num JSON aberto com
  `kind`, versão, data, origem e **soma de verificação** FNV-1a 64
  sobre JSON canônico (`lib/recovery.ts`). Soma errada/ausente na
  v11 = arquivo recusado sem tocar nos dados; v1–v10 importam com
  aviso e migração tolerante (`backupAbsent` preserva a preferência
  local, como as áreas das Fases 10–14). Senha/token/dispositivo,
  fila de sync, pontos locais e sessão nunca entram no arquivo.
- **Pré-visualização + substituir × mesclar**: importar mostra
  conteúdo/data/versão/soma e avisos antes de qualquer troca;
  mesclar é união sem duplicar (id igual fica com a versão mais
  nova, duplicada por título+intérprete não repete e itens são
  remapeados, Bíblia une por id, preferência local continua).
  Núcleo puro `applyBackup` — a tela simula a mesclagem para
  mostrar os números e só aplica após confirmação.
- **Pontos de restauração locais** (`lib/repository.ts`,
  `louvorpro.restore-points.v1` + espelho IndexedDB): backup
  completo serializado criado antes de importar/restaurar, esvaziar
  lixeira, excluir culto e atualizar o app, além do manual.
  Retenção por quantidade configurável (padrão 5) e teto de
  tamanho (~3 MB), sem duplicar estado igual; restaurar passa pela
  mesma validação/prévia do arquivo.
- **Lembrete configurável** (`Settings.backup`, coluna JSON
  `backup` + migration aditiva; cliente antigo preserva): intervalo
  7–90 dias, banner fora do modo culto, adiamento de 3 dias. Último
  export/adiamento são metadados locais
  (`louvorpro.backup-meta.v1`) — nunca viajam. Sem serviço pago e
  sem enviar dado a lugar nenhum: exportar é ação do usuário.
- **Sessão interrompida** (`louvorpro.operator-session.v1`, só
  local): culto/item/música/frase regravados a cada mudança;
  reabrir em até 12h volta ao mesmo lugar com aviso e saída;
  sessão velha/órfã é ignorada.
- **Portabilidade**: parciais existentes (biblioteca, culto, tema)
  ganham soma de verificação e o pacote **só temas**
  (`kind: "temas"`) entra no painel, mesclando sem sobrescrever.
  Alinhado sem duplicar caminho: exportação LGPD (Fase 17) é do
  titular, dump do banco (Fase 15, `docs/DATABASE.md`) é do
  mantenedor, backup do app é do operador.
- **Testes:** `tests/backup-recovery.test.ts` (ida e volta idêntica,
  adulterado recusado, mescla sem duplicação, versão antiga, ponto
  antes do destrutivo/retenção, sessão interrompida, parciais) —
  397 testes no total. Limites declarados: sem backup automático
  para nuvem externa (depende de serviço que o David escolher),
  soma não é assinatura/criptografia, ponto local não sobrevive a
  limpar dados do site, nuvem desligada/migration sem PostgreSQL
  real, CI aguardando workflows, `npm audit` 403 aqui.

## Performance e acessibilidade (Fase 18, mergeada no PR #22)

Rápido no computador da igreja e usável por todo mundo (decisão D27;
números antes/depois em `docs/PERFORMANCE.md`, alvo WCAG 2.2 AA e
checklist manual em `docs/ACCESSIBILITY.md`):

- **Núcleos puros** `lib/performance.ts` (modo auto/manual, nível
  resolvido por sinais do aparelho, perfil de efeitos do telão,
  orçamento de partículas, lista incremental) e
  `lib/accessibility.ts` (contraste calculado dos tokens, guarda
  de atalhos, anúncio ao leitor de tela) — testados em
  `tests/performance-accessibility.test.ts` (375 testes no total).
- **Code splitting:** Bíblia, biblioteca, plano, estúdio de temas,
  transmissão, palco, remoto, saídas, ajustes e equipe são chunks
  sob demanda (`components/LazyPanel.tsx`, com erro claro offline
  e botão de tentar de novo); painéis abaixo da dobra só montam
  ao rolar perto ou pelo botão "Abrir painel" (pareamento pendente
  força a montagem). Chunk do operador: 255.506 → 102.360 B
  (−60% bruto, −55% gzip); total de JS sobe ~10% por duplicação
  entre chunks — declarado em `docs/PERFORMANCE.md`.
- **Offline sem quebrar:** "Preparar para offline" pré-carrega
  todos os painéis sob demanda e o service worker guarda os
  estáticos referenciados pelo HTML do shell; cache
  `louvorpro-v9`; regra da Fase 17 intacta (`?token=`/`?codigo=`
  e `/api/*` nunca cacheiam; núcleo `shouldCacheUrl`).
- **Desempenho do telão:** escolha só neste computador
  (`louvorpro.performance-mode.v1`), nível resolvido no estado da
  projeção **v11** como comando imediato; completo = visual
  aprovado, equilibrado/leve cortam blur/grão/partículas/filter
  reativo/vídeo de fundo. Prévia compacta no máximo equilibrado;
  aba oculta pausa animação/vídeo/pulso;
  `prefers-reduced-motion` manda por cima de tudo.
- **Busca/listas:** índice de busca memoizado por música
  (WeakMap) com pré-aquecimento em tempo ocioso — 2.000 músicas:
  ~110 ms → ~1 ms por busca quente; versículos dobrados por livro
  na busca bíblica; listas em lotes de 60 com "Mostrar mais".
- **Acessibilidade:** skip link, foco visível, abas
  tablist/tab/tabpanel, atalhos sem roubar tecla de campo/
  controle/abas, `aria-live` da troca do telão (nunca palavra por
  palavra), contraste AA calculado e testado (interface e temas),
  alvos ≥44px, zoom 200% sem rolagem horizontal (prévia primeiro
  em tela estreita), cores forçadas respeitadas.
- **Limites declarados:** sem hardware real de igreja, leitor de
  tela real nem Lighthouse neste ambiente — homologação manual no
  checklist de `docs/ACCESSIBILITY.md`; nuvem desligada; CI
  aguardando permissão de workflows; `npm audit` 403 aqui.

## Segurança e privacidade (Fase 17, mergeada no PR #21)

Auditoria OWASP/LGPD completa sem achado crítico/alto (tabela de
achados em `SECURITY.md`; decisão D26; privacidade em
`docs/PRIVACY.md` e na página `/privacidade`):

- **Núcleos puros** `lib/security.ts` (headers/CSP por classe de
  rota, políticas de rate limit, guarda CSRF/teto de corpo, IP
  validado, base segura de link de e-mail, redação de log,
  inatividade de sessão) e `lib/privacy.ts` (inventário de dados,
  retenção, consentimento versionado, exportação sem segredo,
  exclusão com graça) — testados em `tests/security.test.ts` e
  `tests/privacy.test.ts`, incluindo auditoria estática de
  autorização rota a rota e XSS em importações.
- **Headers por rota** (`next.config.ts`): administrativo não
  emoldurável; projeção incorporável só pela própria origem
  (captura OBS/vMix é navegação de topo); API sem cache e CSP
  fechada. CSP aceita mídia externa https/http informada pelo
  operador, nenhum script de terceiro e, só no administrativo,
  `https://api.vagalume.com.br` e `https://lrclib.net` no
  `connect-src` (busca de música online, D32, direto do navegador
  do operador, sem proxy; chave do Vagalume só no aparelho).
- **Proxy** (`proxy.ts`) nas mutações `/api/*`: Origin de outro
  host, corpo não-JSON e corpo gigante são recusados antes da rota.
- **Rate limit distribuído** (`lib/server/rate-limit.ts`): tabela
  `RateLimitBucket` no PostgreSQL com incremento atômico e chave
  hasheada (sem IP/e-mail em claro), reserva em memória sem banco;
  cobre autenticação, pareamento, convites, escrita, exportação e
  exclusão. Migration aditiva; guardião schema × migrations verde.
- **Direitos LGPD** (`lib/server/privacy.ts`, `app/api/conta/*`):
  exportação JSON completa, exclusão com senha + confirmação
  digitada e 30 dias de graça cancelável (purga preguiçosa
  preserva a equipe: compartilhado passa para a administração),
  aceite da política registrado, encarregado por ambiente
  (`PRIVACY_DPO_EMAIL`/`PRIVACY_CONTROLLER_NAME`), retenção com
  limpeza oportunista. Cache do PWA `louvorpro-v8` (link com token
  nunca entra no cache).
- **Limites declarados:** nuvem desligada (migration não rodou
  contra PostgreSQL real), `npm audit` 403 neste ambiente, sem
  pentest externo, CI aguardando permissão de workflows; checklist
  jurídico pré-lançamento em `docs/PRIVACY.md`.

## Autenticação, contas e permissões (Fase 16, mergeada no PR #20)

Conta completa e igreja/equipe com papéis, sem ligar a nuvem nem
contratar serviço (decisão D25; guia em `docs/USER_GUIDE.md`,
"Conta e equipe"; matriz em `SECURITY.md`):

- **Núcleo puro** `lib/accounts.ts` (testado): papéis
  (administrador/operador/editor de biblioteca/somente leitura) e
  matriz de permissões, política de senha nova, tokens/convites
  (uso único/expiração/revogação), bloqueio progressivo de login,
  leitura da configuração do provedor de e-mail, slug, rótulo
  grosseiro do aparelho e prefixo de id compartilhado.
- **Conta:** confirmação de e-mail (48h), recuperação de senha
  (1h, encerra todas as sessões), troca de senha (encerra os
  outros aparelhos) e de e-mail com reverificação no endereço
  novo; sessões listáveis/revogáveis por aparelho e "sair de
  todos". Token/código/sessão só como SHA-256 com segredo;
  cookie httpOnly/`sameSite=lax`/`secure` em produção. Contas
  anteriores à fase nascem verificadas na migration; login aceita
  a senha antiga (política nova só para senha nova). Rate limit
  por IP+e-mail (processo, limite declarado) + bloqueio
  progressivo por conta no banco (vale entre instâncias).
- **E-mail só por provedor configurado** (`lib/server/email.ts`:
  Resend via API HTTP ou webhook próprio, por variáveis de
  ambiente — nenhuma conta criada, nenhuma despesa). Sem
  provedor, o app declara o limite, a conta/modo local seguem
  completos e a confirmação não é exigida; com provedor, ela é
  exigida só para criar igreja/convidar.
- **Igreja/equipe:** criar igreja (criador = administrador),
  convite por código/link de uso único com papel, expiração e
  e-mail opcional, aceitar/recusar, mudar papel, remover/sair,
  transferir administração (transação; a última administração
  nunca é removida/rebaixada). Toda rota de igreja confere
  vínculo + permissão no servidor (`lib/server/churches.ts`):
  sem vínculo é 404 (não vaza existência), sem permissão é 403.
- **Dados compartilhados sem quebrar o sync:** biblioteca/plano
  da igreja nas mesmas tabelas com `churchId` e `clientId`
  prefixado; o escopo pessoal filtra `churchId: null` em toda
  leitura/escrita do snapshot, então sincronizar a conta nunca
  apaga/vaza o compartilhado e cliente antigo/modo local não
  mudam. Limite declarado: o compartilhado é acessado pelas
  rotas/painel da equipe; mesclar a biblioteca da igreja no
  snapshot do operador (sync compartilhado automático) é
  evolução futura, sem fingir que já existe.
- **Auditoria** de eventos de conta e equipe no `AuditLog`
  existente (melhor esforço, metadados saneados). Cache do PWA
  `louvorpro-v7`. Migration aditiva nova (`AccountToken`,
  `ChurchInvite`, colunas em `User`/`Session`).
- **Limites declarados:** e-mail real e nuvem dependem da
  configuração do David (provedor + Neon/Vercel); sem teste
  contra banco real neste ambiente; rate limit distribuído,
  headers/CSP e exportação/exclusão LGPD são a Fase 17; CI
  aguarda permissão de workflows; `npm audit` 403 aqui.

## Banco de dados profissional (Fase 15, mergeada no PR #19)

Auditoria completa de schema, migrations, consultas e isolamento, sem
ligar a nuvem (Neon/Vercel continuam passos do David; decisão D24,
guia em `docs/DATABASE.md`):

- **Runtime corrigido:** Prisma 7 exige driver adapter —
  `@prisma/adapter-pg` + `pg` entram como dependências, cliente
  cacheado no processo, pool pequeno com timeouts de conexão/consulta
  e pacotes do banco externos ao bundle
  (`serverExternalPackages`). Sem isso, ligar a nuvem quebraria na
  primeira consulta.
- **Modelagem:** preparação multi-igreja sem cobrança (`Church`,
  `ChurchMember`, `churchId` anulável em música/culto — isolamento
  continua por conta, sync/snapshot inalterados) e `AuditLog`
  (conta criada, snapshot sincronizado, música excluída; metadados
  saneados, melhor esforço). Unicidade de `clientId` dentro do pai
  (frase/culto) e índices das consultas reais (listagem ordenada,
  limpeza de expirados, retenção do remoto).
- **Consultas:** sem N+1 nos caminhos críticos (`createMany`/
  `deleteMany` em lote, setlist numa consulta só), transação do
  snapshot com timeout de 30 s (o padrão de 5 s estouraria no Neon),
  paginação opt-in em `GET /api/songs` e erro de banco traduzido
  para pt-BR em todas as rotas da API, sem vazar detalhe interno e
  sem derrubar o modo local.
- **Operação:** `GET /api/health` (desligado/ok/erro, sem dado),
  `npm run db:check` (somente leitura: conexão, contagens,
  integridade e vazamento entre contas), seed somente de
  desenvolvimento com travas (`npm run db:seed:dev`), dump
  PostgreSQL (`npm run db:dump`) e procedimento de restauração
  documentado. Núcleo puro em `lib/database.ts`, testado.
- **Limites declarados:** migrations escritas à mão nunca rodaram
  contra PostgreSQL real neste ambiente (rede bloqueia
  `prisma generate`/`migrate`; sem PostgreSQL descartável aqui) —
  primeira execução real é o passo a passo do `docs/DATABASE.md`
  seguida do `db:check`; restauração de dump idem, a testar em
  banco de teste ao ligar a nuvem (retenção/guiada é a Fase 19).

## Offline-first e sincronização (Fase 14, mergeada no PR #18)

O culto nunca depende da internet; a nuvem é sincronização, não
requisito (decisão D23). Núcleo puro em `lib/offline.ts`, painel em
`components/SyncPanel.tsx`, orquestração em `hooks/useAppState.ts`.

- **Funcionamento offline completo:** biblioteca, plano, Bíblia,
  temas, projeção nas 4 saídas, retorno, transmissão local e controle
  na mesma máquina sem nenhuma rede. PWA instalável (manifest com
  id/atalho) e service worker com cache versionado `louvorpro-v7`
  (shell completo incl. `/remoto` e `/plano/imprimir`; `/_next/static`,
  `/biblia/*.json`, ícones cache-first; `/api/*` nunca cacheado;
  navegação rede-primeiro com reserva da própria rota). "Preparar
  para offline" baixa shell + 66 livros antes do culto.
- **Atualização segura:** versão nova instala e espera (sem
  `skipWaiting` na instalação); `lib/platform/sw-update.ts` avisa a
  interface, banner discreto fora do culto, aplicar só com
  confirmação do operador (`SKIP_WAITING` + reload único), nunca
  reload forçado. Ativar limpa só caches antigos do LouvorPro.
- **Armazenamento local robusto:** leitura síncrona imediata no
  localStorage (o culto não espera promessa) + espelho durável dos
  dados grandes no IndexedDB (`lib/platform/idb.ts`: biblioteca,
  cultos, preferências, mídia de temas/logo, traduções importadas,
  fila, metadados, histórico), escrita coalescida, migração sem
  perda planejada em `planStorageMigration` e executada na abertura
  (restauração não atropela edição ao vivo), fallback gracioso sem
  IndexedDB. Uso de espaço visível (`navigator.storage` + tamanho
  local calculado) e limpeza segura de caches antigos.
- **Fila confiável:** operações persistidas com ordem, id único
  (idempotência no servidor: `SyncState.lastOperationId` + versão
  monotônica), retry com backoff exponencial com teto, coalescência
  só de operação nunca tentada, indicador de pendências (quantas,
  desde quando), sync automática ao reconectar (preferência
  `Settings.sync`) + manual. Fila antiga (só snapshot, mesma chave)
  migra sem perda; fila de outra conta é descartada ao trocar de
  login (dados locais continuam).
- **Conflitos:** `SyncMeta` versionado (aparelho, base comum,
  impressões digitais por item) + mesclagem item a item
  (`mergeSnapshots`): itens diferentes mesclam sozinhos; mesmo item
  dos dois lados vira conflito com escolha em pt-BR (manter minha /
  usar a outra / mesclar), nunca sobrescrita silenciosa. Servidor
  responde 409 com o snapshot atual se a base desatualizou por outro
  aparelho (`decideServerSync` puro); entre abas, a mesma detecção
  contra o último estado compartilhado. Histórico de
  sincronizações/erros em linguagem simples no painel.
- **Conexão honesta e modo culto:** online × offline × servidor
  inacessível × nuvem desligada × sem conta distinguidos, última
  sincronização e pendências visíveis. Modo culto (local, persiste)
  trava atualização do app e avisos intrusivos durante o uso ao vivo
  com indicador discreto; conflito espera sair dele.
- **Modelo evolutivo:** `Settings.sync` com schema/clamp/migração
  tolerante (`syncAbsent` em snapshot/backup/abas), backup v10 (lê
  v1–v9; fila/histórico/metadados/modo culto fora), coluna JSON
  `sync` + metadados em `SyncState` (migration à mão, nuvem
  desligada) e `ProjectionState` v10 inalterado (nenhuma saída mostra
  estado de sync). Limites: sync real exige a nuvem ligada; sem
  teste em aparelhos reais nem culto simulado de 2h offline (piloto);
  CI aguarda permissão de workflows; `npm audit` 403 neste ambiente.

## Transmissão e streaming (Fase 13, mergeada no PR #17)

A saída `/projecao/transmissao` vira live profissional sobre o mesmo
estado ao vivo, com apresentação própria e leve. Núcleo puro em
`lib/stream.ts`: modos (lower-third, letra + fundo do tema em tela
cheia, versículo em destaque, aviso/contagem, tela de espera com
logo/relógio/contagem), resolução de cena a partir dos comandos de
segurança (emergência/tela preta/ocultar limpam a live em qualquer
modo; tela preta chaveada é "nada", em tema é preto real; versículo
sem versículo ao vivo cai para letra em tela cheia), geometria da
faixa do lower-third (âncora/largura/altura/margens sempre dentro da
caixa), fundo da faixa (sólido com opacidade/transparente/chroma
verde/magenta/azul), créditos a partir do cadastro da música (só o
informado; referência bíblica com interruptor, crédito da licença
sempre), áreas seguras por plataforma (YouTube/Shorts/Instagram/
TikTok — recuos onde a interface cobre o vídeo, combinados com a
área segura da saída e detecção de invasão da faixa) e o **modelo de
visualização isolado** (`streamViewModel`): a transmissão recebe
somente o que a live pode ver — mensagem do palco, histórico, resumo
do remoto, erro técnico e controles não têm campo para vazar
(travado por teste). Apresentação em
`components/projection/StreamStage.tsx` (o `Stage` desvia o papel
`stream`; sem pulso/partículas/decoração pesada, relógio/contagem
por timestamp na própria janela, item do plano sem controles nem
texto técnico) e `components/operator/StreamPanel.tsx` (modos de um
toque, prévia simulando a live com fundo de exemplo gerado por CSS e
guias de área segura só na prévia, contagem, configuração completa).
Proporções 9:16/1:1/4:5 e chroma azul entraram no motor de saídas
(`lib/outputs.ts`). Integração OBS/vMix é por **captura de janela/
navegador** (guia no USER_GUIDE) — sem plugin proprietário, sem
serviço pago e sem chave de transmissão guardada; fundo transparente
real depende do método de captura (declarado). Configuração em
`Settings.stream` com migração tolerante (aba/cliente/backup antigos
preservam via sinal `streamAbsent`), backup v9 (lê v1–v8; a contagem
ao vivo não entra), coluna JSON `stream` no PostgreSQL (migration
`20261213090000_fase13_transmissao` escrita à mão — nuvem desligada)
e `ProjectionState` v10 retrocompatível (lê v1–v9): modo/
configuração/contagem são imediatos na resolução ao vivo (alternar a
live vale em modo prévia/congelado, sem afetar telão/retorno; o logo
da igreja viaja também para a tela de espera), os créditos seguem o
conteúdo ao vivo. Decisão D22.

## Letra no celular (D31, 2026-12-17)

Página pública somente leitura em `/acompanhar` (sem conta, sem
instalação) sobre o **servidor do próprio app**, no mesmo desenho de
transporte do controle remoto: polling curto (celular a cada 1,5s,
operador publica ao mudar e confirma presença a cada 5s) com
versão/ETag e resposta 304 — SSE/WebSocket exigiriam conexão longa
que a hospedagem serverless não sustenta. Um snapshot público por
sala, muitos leitores: o corpo é serializado uma vez por versão
(cache em memória por ETag) e o payload típico de frase fica abaixo
de 600 bytes (medido em teste; com ETag, a maioria das leituras é
304 sem corpo). Teto de 300 leitores simultâneos por sala com
degradação graciosa, rate limit por leitor na leitura e por IP/sala
na entrada com código; contagem de leitores é efêmera em memória
(na nuvem com várias instâncias, o teto vale por instância).

O núcleo puro é `lib/follow-along.ts`: configuração
(`Settings.followAlong`, nasce desligada, padrão `followAbsent` em
backup/sync/aba antiga), derivação do **estado público em lista
branca** a partir do estado ao vivo — letra, Bíblia com crédito,
aviso, contagem e espera; mensagem do palco, plano, remoto,
biblioteca e dados da equipe não têm campo para entrar, e o schema
zod do servidor descarta qualquer campo fora da lista (isolamento
provado por teste, padrão da transmissão) —, decisão de leitura
(ok/desligado/código/aguardando), sincronia honesta do cliente
(sincronizado/reconectando/sem-conexão), registro de leitores com
teto e expiração, endereço por modo e regra do QR no telão (só
telão principal, só logo/ocultar, nunca sobre letra/emergência/
preta). Emergência vira mensagem neutra, tela preta estado neutro,
operador fora do ar vira "aguardando" — nunca letra velha como
atual. Servidor em `lib/server/follow-along.ts` com dois
armazenamentos da mesma interface: PostgreSQL/Prisma na nuvem
(tabela `FollowRoom`, sala por conta, token público rotacionável de
16 caracteres, endereço `/acompanhar?sala=<token>` — query para não
quebrar a exportação estática do desktop) e memória do processo no
servidor local sem banco (sala única, endereço `/acompanhar`, posse
do operador por cookie httpOnly, só com opt-in explícito
`LOUVORPRO_ACOMPANHAR_LOCAL=1` ou o do remoto). Só o operador
principal publica (mesma regra do remoto); desligar limpa o estado,
gira código/versão e corta a leitura na hora. Código curto opcional
de 6 dígitos derivado por HMAC (segredo + sala + versão do código,
nunca em claro) com sessão pública em cookie httpOnly revogável ao
desligar/girar/alternar a exigência; nenhum dado pessoal do público
é coletado (id efêmero de aba, sem analytics). Rotas em
`app/api/acompanhar/` (operador, estado somente leitura com
ETag/304, entrar com código), headers administrativos com CSP
fechada e `X-Robots-Tag: noindex, nofollow`, fora do cache do
service worker (não guarda token nem letra velha). QR code próprio
em `lib/qr.ts` (byte/UTF-8, correção M, versões 1–10), sem
dependência nova e sem API externa, renderizado como SVG local no
painel (`components/operator/FollowPanel.tsx`), no telão entre
músicas (opcional, desligado por padrão) e com link copiável como
reserva. Página em `components/follow/FollowAlong.tsx` (leve,
fonte ajustável salva no aparelho, rolagem automática que respeita
o dedo e reduced-motion, `aria-live`, wake lock quando o navegador
permite). Preferência viaja na nuvem pela coluna JSON `followAlong`
de `UserSettings`; migration aditiva
`20261217010000_letra_no_celular` escrita à mão (nuvem desligada) e
`ProjectionState` v12 retrocompatível (resumo do QR opcional,
imediato). Sem servidor acessível não há acompanhamento — a
interface declara o limite. Decisão D31; homologação com celulares
reais é o bloco 10 do piloto.

## Controle remoto (Fase 12, mergeada no PR #16)

Canal remoto sobre o **servidor do próprio app** (rotas
`/api/remoto/*` com polling curto — operador ~0,8s, celular ~1,2s):
SSE/WebSocket exigiriam conexão longa que a hospedagem serverless
não sustenta, e polling funciona igual na Vercel e em servidor local
na rede da igreja, sem serviço pago. O estado ao vivo continua no
navegador do **operador principal** (única aba que aplica comandos —
outra aba da mesma conta acompanha e pode assumir): o celular
enfileira o comando no servidor, o principal busca no heartbeat,
aplica pelos mesmos caminhos do teclado (prévia × ao vivo, congelado
e emergência locais nunca são contornados) e publica o **estado
refletido** (frase atual/próxima, plano, exibição) recortado pelo
papel. Núcleo puro em `lib/remote.ts` (código de pareamento de uso
único com expiração, transições de dispositivo, matriz de permissões
por papel completo/avançar/mensagens/leitura, idempotência por chave
+ sequência anti-atraso, expiração curta de comando na fila, rate
limiting, schemas zod, recorte do estado por papel, principal
substituível quando some); servidor em `lib/server/remote.ts` com
dois armazenamentos da mesma interface — PostgreSQL/Prisma na nuvem
(isolado por conta, login obrigatório) e memória do processo no
servidor local sem banco (posse do operador por cookie httpOnly,
reiniciar revoga tudo). Token do dispositivo e código só como
SHA-256; auditoria é a tabela de comandos (quem/quando/o quê,
retenção de 7 dias, limpeza oportunista; sem IP/user-agent).
Apresentação em `components/operator/RemotePanel.tsx` (ligar/desligar,
código, aprovação com papel, revogação, auditoria),
`hooks/useRemoteOperator.ts` (heartbeat, aplicação, reconexão) e
`components/remote/RemoteControl.tsx` em `/remoto` (mobile-first,
confirmação aplicada/expirada, retry idempotente, wake lock).
Preferência em `Settings.remote` (nasce desligada; migração tolerante
via sinal `remoteAbsent`), backup v8 (lê v1–v7; dispositivos/tokens
nunca entram), tabelas `RemotePairingCode`/`RemoteDevice`/
`RemoteCommand`/`RemoteRoom` + coluna JSON `remote` (migration
`20261213080000_fase12_controle_remoto` escrita à mão — nuvem
desligada) e `ProjectionState` v9 retrocompatível (lê v1–v8; resumo
de dispositivos/último comando, imediato, nunca renderizado no
telão). Sem servidor acessível não há remoto — a interface declara o
limite. Decisão D21.

## Monitor de retorno do palco (Fase 11, mergeada no PR #15)

Núcleo puro em `lib/stage-monitor.ts`: layouts do retorno
(letra/letra+relógio/relógio/grade), configuração e mensagens prontas
com clamp/migração, mensagem exclusiva do palco com expiração por
timestamp e **isolamento por papel** (`stageMessageForRole` — a única
porta de leitura da apresentação; telão/transmissão/celular recebem
sempre `null`, travado por teste), cronômetro do culto/item por
timestamp (acumulado + trecho atual, item zera ao trocar o item ao
vivo, estouro só com estimativa do plano) e saneamento do bloco
`stage` do estado. Apresentação em
`components/projection/StageMonitor.tsx` (alto contraste, fonte pela
caixa da saída — proporção/área segura/espelhamento da Fase 7 valem;
emergência vira instrução calma; tela preta/logo/ocultar do telão não
apagam o retorno) e `components/operator/StageMonitorPanel.tsx`
(avisos prontos/livres, layout salvo, edição das mensagens,
cronômetro, prévia compacta da saída palco). O `Stage` desvia a saída
palco para o monitor; as demais saídas seguem no tema do telão.
Configuração em `Settings.stageMonitor` com migração tolerante (aba/
cliente/backup antigos preservam via sinal `stageAbsent`), backup v7
(lê v1–v6), coluna JSON `stageMonitor` no PostgreSQL (migration
`20261213070000_fase11_retorno_palco` escrita à mão — nuvem desligada)
e `ProjectionState` v8 retrocompatível (lê v1–v7): layout/mensagem/
cronômetro são imediatos na resolução ao vivo (valem em modo prévia e
congelado, como saídas/áudio), o contexto do plano (próxima seção,
próximo item, tom/BPM, referências, estimativas, contagem) segue o
conteúdo ao vivo. Mensagem e cronômetro são do momento: nunca sobem
para backup/nuvem. Decisão D20.

## Bíblia profissional (Fase 10, mergeada no PR #14)

Núcleo puro em `lib/bible.ts` (parser ampliado: capítulos inteiros e
intervalos, trecho entre capítulos, listas com `;`/vírgula; busca por
palavra-chave tolerante a acentos com frase entre aspas, contexto e
destaque; paginação blocos/versículo/responsiva; fonte adaptativa por
tamanho do texto; validação do formato de tradução importada
`louvorpro-biblia`) e `lib/bible-library.ts` (favoritos, histórico
projetadas/lidas, marcadores, anotações, listas/planos de leitura,
versículo do dia, saneamento/migração). O texto é servido por um
`BookProvider`: embutido busca `/biblia/<codigo>.json` sob demanda
(cache PWA depois da primeira abertura); importado lê do
armazenamento local do operador. A busca por palavra-chave percorre
os livros um a um cedendo o controle (progresso/cancelamento, limite
de resultados) — sem índice pesado nem travar o operador; a primeira
busca completa baixa os livros restantes e depois funciona offline.
Estado em `hooks/useBible.ts`; apresentação em
`components/bible/BiblePanel.tsx` + `BibleLibrary.tsx` (teclado nos
resultados, capítulo navegável, comparação lado a lado só na prévia).
Dados pessoais em `Settings.bible` com migração tolerante (histórico
antigo de rótulos migra; aba/cliente/backup antigos preservam via
sinal `bibleAbsent`), backup v6 (lê v1–v5), coluna JSON `bible` no
PostgreSQL (migration `20261213060000_fase10_biblia` escrita à mão —
nuvem desligada) e `ProjectionState` v7 retrocompatível (lê v1–v6):
tradução projetada, papel responsivo por versículo, atual/próximo
(`bible.nextText`, só retorno/celular) e versículo do dia na tela de
logo. Só a Bíblia Livre (CC BY 3.0 BR) é embutida, com crédito sempre
visível; outra tradução só por importação do usuário com aviso de
direitos (texto local, cadastro sincroniza). Referências cruzadas
aguardam fonte livre estruturada (pendência declarada, D19).

## Áudio reativo e sincronização musical (Fase 9, mergeada no PR #13)

Detector puro em `lib/beat-detector.ts`, separado da Web Audio API:
energia por faixas (graves 40–150 Hz do bumbo, médios, agudos),
limiar adaptativo ao ambiente (linha de base que desce rápido e sobe
devagar), dominância de graves contra voz/ruído, borda de subida
(grave sustentado não redispara), tempo mínimo entre batidas,
sensibilidade/ganho ajustáveis e BPM ao vivo (mediana dos intervalos,
suavizado, com confiança por regularidade). Tap tempo, calibração
assistida (picos × ruído → sensibilidade/ganho), resolução de reação
e decisão do avanço automático também são puros e testados com sinais
sintéticos (`tests/beat-detector.test.ts`). Captura em
`hooks/useBeat.ts`: metrônomo demo agendado sem deriva, microfone ou
linha da mesa com seleção de dispositivo (`enumerateDevices` com
fallback para a entrada padrão), AnalyserNode com buffer reutilizado,
limpeza de tracks ao desligar/trocar, queda do microfone voltando a
estado calmo com aviso no operador e erros de permissão em pt-BR.
Reação por modo (luz, halo, partículas, feixes, brilho da palavra) =
tema (`ResolvedTheme.reaction`, padrão 1) × operador × intensidade do
pulso do tema × fator da saída — plena só no telão, retorno discreto
(com BPM/compasso opcionais), transmissão/celular desligados por
padrão; emergência/pausa/congelar/`prefers-reduced-motion` calam.
Configuração em `Settings.audio` com clamp/migração (o legado
`pulseMode`/`bpm`/`sensitivity` continua sendo a fonte da fonte/BPM/
sensibilidade; linha da mesa é `pulseMode: "mic"` +
`audio.inputKind: "line"`), backup v5 (lê v1–v4), sync/nuvem
tolerantes (cliente/aba antigos não apagam), coluna JSON `audio` no
PostgreSQL (migration `20261213050000_fase9_audio_reativo` escrita à
mão — nuvem desligada) e `ProjectionState` v6 retrocompatível (lê
v1–v5; tempo/BPM viaja junto de cada mensagem de pulso). BPM e
compasso cadastrados da música são a referência do metrônomo/demo;
avanço automático de frases por compassos é opção desligada por
padrão, só dentro da música e no modo direto, cancelado por qualquer
ação manual. Decisão D18; guia em `docs/USER_GUIDE.md`. Limite:
detecção real depende de microfone/ambiente — só a homologação no
culto valida; sem teste de áudio real nesta fase.

## Estúdio de temas e fundos (Fase 8, mergeada no PR #12)

Tema resolvido único (`ResolvedTheme` em `lib/types.ts`) descreve o
telão inteiro: fundo (gradiente/cor sólida/imagem/vídeo local ou URL
https, escurecimento), cores, névoa/feixes/halo/chão, partículas com
teto, grão, vinheta, tipografia, animação palavra por palavra, pulso
e transição. Embutidos em `lib/themes.ts` (5 originais aprovados
intactos nos índices legados 0–4 + 5 variações de conferência, mesmo
padrão); lógica pura em `lib/theme-studio.ts` (clamp/validação,
contraste WCAG, prioridade **item > música > culto > padrão**,
validação de mídia, pacotes exportar/importar sem sobrescrever);
editor em `components/themes/ThemeStudio.tsx` (prévia com o `Stage`
real, desfazer/restaurar, aviso de contraste) acessível do operador e
da biblioteca, seletor compartilhado em
`components/themes/ThemePicker.tsx` (padrão global, música, culto,
item). Seleção por id (`Settings.defaultThemeId`/`customThemes`,
`Song.themeId`, `ServicePlan.themeId`, `PlanItem.themeId`) com
`themeIndex` legado como espelho/reserva e migração na leitura;
tema resolvido viaja no `ProjectionState` v5 retrocompatível (lê
v1–v4) para as 4 saídas, mídia local injetada só no estado ao vivo.
Arquivo de fundo local (imagem ≤1,5 MB, vídeo ≤6 MB) mora só neste
navegador (`lib/repository.ts`), fora de Settings/backup v4 (lê
v1–v3)/nuvem/pacote; PostgreSQL ganha `defaultThemeId`/`customThemes`
(JSON) e `themeId` em música/culto/item (migration
`20261213040000_fase8_estudio_temas` escrita à mão — nuvem
desligada). Cliente/aba antigos sem os campos de tema não apagam os
personalizados ao sincronizar. Stage renderiza o tema resolvido
mantendo o visual aprovado dos embutidos; transmissão chaveada
mantém texto branco sem fundo/efeitos; emergência/preta/logo
inalterados. Decisão D17; guia em `docs/USER_GUIDE.md`. Limites:
mídia local limitada pelo armazenamento do navegador e fora de
backup/nuvem/pacote; fontes além da Archivo são do sistema.

## Motor de projeção profissional (Fase 7, mergeada no PR #11)

Quatro saídas com papéis em janelas/rotas próprias recebendo o mesmo
estado ao vivo: telão (`/projecao`, visual aprovado, palavra por
palavra e pulso), retorno do palco (`/projecao/palco`, próxima frase
em destaque — base da Fase 11), transmissão (`/projecao/transmissao`,
lower-third com fundo transparente/chroma — base da Fase 13) e
celular (`/projecao/celular`, enxuto). Lógica pura em
`lib/outputs.ts` (papéis/rotas, padrão/clamp/migração da
configuração, proporção sem corte, área segura, escala de fonte com
teto pela altura, status de conexão por saída, geometria lembrada,
saneamento da detecção de telas); janela em
`components/projection/OutputWindow.tsx` (tela calma de identidade
em espera, handshake `request-state`, ack/heartbeat/`bye` com
papel+instância, geometria lembrada, tela cheia por clique, fundo
transparente/chroma na página); painel em
`components/operator/OutputsPanel.tsx` (status por saída,
abrir/focar/reabrir, configuração salva, detectar telas via Window
Management com fallback manual). `Settings.outputs` viaja em
backup/nuvem (coluna JSON `outputs`, migration
`20261213030000_fase7_motor_projecao` escrita à mão — nuvem
desligada) e no `ProjectionState` v4 retrocompatível; vale na hora
mesmo congelado/em prévia. Desempenho: pulso e palavra por palavra só
no telão, rAF só durante o decaimento, `prefers-reduced-motion`/
pausa respeitados, listeners/timers limpos. Decisão D16; guia em
`docs/USER_GUIDE.md`. Limites: mesmo navegador/computador (outro
aparelho é Fases 12/13); APIs de tela/tela cheia variam e exigem
gesto; homologação real pendente do piloto.

## Plano do culto profissional (Fase 6, mergeada no PR #10)

`ServicePlan`/`PlanItem` (`lib/types.ts`) são a entidade principal:
cultos nomeados/datados, modelos, histórico de realizados e itens
(música repetível, versículo, aviso, mídia por referência, contagem,
relógio, tela preta, logotipo, personalizado) com bloco, responsável,
duração estimada e tema/transição próprios. Lógica pura em
`lib/service-plan.ts`; editor em
`components/setlist/ServicePlanEditor.tsx` (arrastar-e-soltar +
botões, exportação texto/JSON, impressão em `/plano/imprimir`). O
setlist antigo migra para culto sem data e segue como espelho legado
do culto ativo; backup v3 lê v1/v2; snapshot local/nuvem carrega
`services`/`activeServiceId` com migração na leitura.
`ProjectionState` v3 retrocompatível carrega `planItemId`/`planItem`
(contagem pelo instante final — a projeção conta sozinha; mídia só
por referência validada, “não carregada” gracioso). A navegação do
operador atravessa frases/telas/itens respeitando prévia × ao vivo;
música arquivada fica no plano, indisponível e pulada. PostgreSQL:
`Service`/`ServiceItem` + culto ativo em `UserSettings` (migration
`20261213020000_fase6_plano_culto`, escrita à mão — nuvem desligada,
validação do Prisma pendente neste ambiente). Decisão D15; guia em
`docs/USER_GUIDE.md`.

## Biblioteca profissional de louvores (Fase 5, mergeada no PR #9)

Cadastro completo no próprio `Song` (título alternativo, compositores,
intérprete/ministério, álbum, ano, idioma, tom, BPM, compasso, duração,
etiquetas, categorias, observações, CCLI/código interno, direitos e
fonte quando informados, favorito, arquivada, lixeira com restauração,
última utilização e contagem de uso, ordem de execução de seções
repetível, histórico de alterações com teto de 100; frase ganha slide
personalizado). Migração tolerante no schema zod: local, backup v1 e
nuvem antiga ganham padrões seguros sem perda; backup da época era v2 (hoje v3, Fase 6).
Lógica pura em `lib/library.ts` (busca sem acento em título/trecho/
autor/etiqueta, filtros combináveis, visões todas/favoritas/recentes/
mais utilizadas/arquivadas/lixeira, ordenação, duplicação) e
`lib/song-io.ts` (JSON próprio versionado + texto legível com ida e
volta, prévia com duplicadas sinalizadas, nunca sobrescreve). A
projeção e o painel navegam pelas frases da ordem de execução
(`executionPhrases`); arquivada/lixeira sai de busca padrão, setlist
(poda só com ativas) e culto. Uso registra quando a música entra no
telão (`ProjectionState.songId`, opcional e retrocompatível).
PostgreSQL ganha as colunas com padrão seguro (migration
`20261213010000_fase5_biblioteca`, escrita à mão — nuvem desligada,
validação do Prisma pendente neste ambiente). Decisão D14; guia em
`docs/USER_GUIDE.md`.

## Painel profissional do operador (Fase 4, mergeada no PR #8)

Quatro áreas no operador (biblioteca de conteúdos com Bíblia, plano do
culto, pré-visualização, projeção ao vivo) + barra de indicadores
(conexão da projeção via ack/heartbeat, áudio com nível throttled do
`useBeat`, online/offline e sync existentes). Preferências novas em
`Settings` (`operatorMode`, `simpleMode`, `transitionType/Ms`,
`shortcuts`) com clamp/schema retrocompatível e colunas próprias no
PostgreSQL (migration `20261213000000_fase4_painel_operador`); o logo da
igreja (png/jpeg/webp/svg até 1,5 MB, data URL) fica só no navegador do
operador (`louvorpro.church-logo.v1`), fora de nuvem e backup. Modo
simplificado e projeção nesta tela operam sempre em direto. Guia de uso
em `docs/USER_GUIDE.md`; decisão registrada em `docs/DECISIONS.md` (D13).

## Refatoração da Fase 2 (mergeada no PR #6)

Entregue sem mudança de comportamento (42 testes, lint, typecheck e build
verdes): `LouvorApp.tsx` saiu de 1720 para ~410 linhas como raiz de
composição; operador/biblioteca/setlist/Bíblia viraram componentes
próprios; estado do culto, Bíblia, publicação da projeção, atalhos e
controles que esmaecem viraram hooks; armazenamento e canal entre janelas
ficaram atrás de adaptadores em `lib/platform/`, que é a costura para o
desktop (Tauri, Fase 20) trocar a implementação sem tocar em domínio nem
telas. Decisão registrada em `docs/DECISIONS.md` (D11).

Próximas fronteiras naturais, nas fases próprias: estúdio de temas
(Fase 8), persistência estruturada offline (Fase 14) e servidor em
camadas com permissões (Fases 15–17).
