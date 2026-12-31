# Changelog — LouvorPro

Todas as mudanças relevantes do projeto são registradas aqui.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e
o versionamento segue [SemVer](https://semver.org/lang/pt-BR/) a partir da
primeira versão pública; o MVP foi entregue sem numeração de release.

## [Não publicado]

## [0.2.2] — 2026-12-30

### Segurança — MFA e bloqueio concorrente (D47)

- MFA ativo não pode ser reiniciado apenas com senha. Desativação exige senha e código novo ou recuperação válida; TOTP e recuperação são consumidos atomicamente com a sessão de login, sem reutilização concorrente.
- Incrementos de falhas e bloqueio progressivo são atômicos, e MFA ativo sem segredo legível não libera login por senha. Regressões de API com PostgreSQL real exercitam os fluxos legítimos e as corridas.

### Corrigido (QR, prontidão e segurança operacional do Pix — D48–D49)

- QR local até 666 bytes (versões 1–20, byte/M): Pix e agenda iCalendar
  longos preservados integralmente; aviso honesto acima do limite.
- "Verificar culto" avisa sobre oferta sem chave Pix, chave inválida,
  meta sem alvo positivo e evento sem data/hora completa ou inválida;
  Pix de valor aberto permanece válido.
- Alterar/remover a chave Pix nos ajustes ou em restauração de backup
  exige confirmação explícita com valor anterior/novo. A prévia
  considera o modo de restauração; mesclagem, backup antigo e chave
  igual não geram confirmação desnecessária.

### Segurança — cadeia de suprimentos Rust e Dependabot (D50)

- `Cargo.lock` versionado, auditoria RustSec no CI Windows sem
  supressões, testes nativos com lockfile fixado e verificação de
  que o build não modifica as dependências auditadas.
- Dependabot semanal para Cargo e agrupamento de atualizações
  compatíveis; React/React DOM e tipos evoluem juntos. Majors
  restantes mantêm PR próprio.

### Segurança — higiene de importação e contas (D51)

- Orçamento agregado de descompressão para PPTX/PDF e limites de
  tamanho antes de leitura no navegador e no desktop.
- Exportação de dados pessoais requer confirmação da senha na
  sessão autenticada; cadastro e login bloqueado não enumeram contas.
- Versões npm/Tauri sincronizadas em 0.2.2, cache offline v14;
  identidade e dados locais preservados.

## [0.2.1] — 2026-12-30

### Alterado — Interface clara (D46)

- Mesa e editores com visual claro e tecnológico, ações azuis, seleção suave, navegação enxuta e emergência em destaque.
- Prévia e saída ao vivo têm miniaturas proporcionais, sem sobrepor os indicadores de operação à letra. Telão, temas, retorno e dados permanecem independentes.

## [0.2.0] — 2026-12-30

### Alterado — Mesa de operação e rede local (D42–D45)

- Interface compacta inspirada na ergonomia de aplicativos de
  projeção para igrejas: repertório, conteúdo e prévia/ao vivo,
  comandos fixos, ferramentas em abas.
- Temas de fábrica editáveis/restauráveis; transição opcional
  do slide inteiro e avanço manual por padrão. Campos legados
  preservados no backup. Retorno de palco mantido.
- Bíblia com versões próprias/licenciadas, armazenamento local
  durável, navegação por livro/capítulo/versículo e leitura sem
  alterar a projeção até comando explícito.
- Controle e acompanhamento de letras pela rede local privada
  do Windows, com QR, pareamento, permissões e revogação.
  Nuvem/sincronização separadas do uso local; não há hospedagem
  de nuvem automaticamente configurada.
- Versão do instalador sincronizada em 0.2.0; o identificador
  do app e os dados locais são preservados. Janela inicial
  maximizada e cache web atualizado de forma segura.


## Entregas anteriores à versão 0.2.0

### Corrigido (CI e empacotamento Windows, 2026-12-30)

- Atualização das dependências transitivas vulneráveis sem reduzir o nível
  da auditoria; correção da exportação estática desktop em checkouts CRLF.
- Testes de integração com snapshot válido e cobertura explícita da
  rejeição de entrada inválida, concorrência e deduplicação; E2E das
  saídas de projeção verifica o conteúdo real em vez do `body`.
- O instalador Windows permanece sem assinatura de código; o resultado
  do build deve ser confirmado nos artefatos do GitHub Actions, e a
  homologação em equipamento real continua necessária.

### Adicionado (Cifras, slides automáticos, Pix/evento, prontidão e importadores, 2026-12-30 — decisões D37–D41)

- **Cifras para músicos (D37):** cifra ChordPro por frase
  (`[G]palavra`), editável na música e importável de
  `.cho`/`.chordpro`; aparece **só no retorno de palco** e, se o
  operador ligar, no celular do músico — nunca no telão nem na
  transmissão. Transposição −/+ meio tom só de exibição.
- **Colar letra → slides (D38):** no editor, gerar slides
  automáticos detectando verso/refrão/ponte e refrão repetido,
  com prévia editável antes de salvar.
- **Oferta Pix e evento no telão (D39):** itens novos do plano com
  QR gerado 100% localmente (BR Code estático, valor sugerido,
  meta com termômetro; evento vira QR de agenda iCalendar). Chave
  da igreja em Configurações › Igreja / Pix.
- **Verificar culto (D40):** checagem pré-culto no plano (música,
  letra, mídia faltando, referência, frase longa, contraste,
  durações) com relatório para voluntário, sem bloquear.
- **Importadores (D41):** OpenLyrics (.xml), PowerPoint (.pptx) e
  PDF entram pela mesma prévia com duplicadas sinalizadas.
- Estado da projeção v15; migration aditiva
  `20261230010000_cifras_oferta_evento` (cifra, campos de
  oferta/evento e dados da igreja).

### Adicionado (Biblioteca de mídia local, 2026-12-17 — decisão D33)

- **Aba Mídia:** enviar mídia do computador (botão ou
  arrastar-e-soltar, várias de uma vez) para projetar em tela cheia
  no item de imagem/vídeo do plano: **imagem fixa** PNG/JPG/WebP
  (até 10 MB), **imagem em movimento** GIF/WebP animado (até 15 MB)
  e **vídeo local** MP4/WebM (até 30 MB/10 min) **repetindo em loop
  e mudo por padrão** — loop desligável (vídeo fica no último
  quadro, animação volta ao quadro parado) e som do vídeo opcional
  no item; controles nunca aparecem no telão. Imagem fixa fica até
  avançar; **Congelar (F)** trava a troca e pausa a mídia no
  quadro/poster, **Pausar animações (A)**/movimento reduzido
  mostram o quadro parado e o desempenho leve pausa vídeo pesado;
  prévia do operador idêntica, saída reaberta volta à mesma mídia.
  Miniatura/poster, nome, tamanho/dimensões/duração, busca,
  renomear, excluir com aviso de uso (item vira “mídia não está
  neste computador” sem quebrar o culto) e medidor de uso
  (biblioteca até 200 MB/200 itens). Tipo real conferido por magic
  bytes/container; SVG recusado (exportar PNG) e MOV/MKV/AVI
  recusados com orientação de converter para MP4 (H.264)/WebM;
  áudio local segue por URL.
- **Só neste computador/conta:** biblioteca no IndexedDB isolada por
  namespace (conta/igreja), offline, sobrevive a fechar o navegador,
  erro honesto se o navegador negar espaço. O plano guarda só a
  referência codificada em `mediaRef` (enquadramento/fundo/loop/
  som/tipo/nome; sincroniza como texto, sem migration); o arquivo
  nunca sincroniza, não entra no backup (exportação e
  pré-visualização avisam) e nunca vai para `/acompanhar`/remoto.
  Enquadramento preencher/caber/esticar + cor de fundo quando sobra
  borda + legenda opcional; URL http(s) continua funcionando.
  Estado de projeção v14 (única abertura nova de CSP: `media-src
  data:` para o vídeo local validado); 21 testes novos da biblioteca
  (total 587); homologação do loop no equipamento real é o bloco 12
  de `docs/PILOT.md`.

### Adicionado (Busca de música online, 2026-12-17 — decisão D32)

- **Buscar música online** na aba Músicas, com seletor de fonte:
  **Vagalume** (vagalume.com.br, padrão/destaque — artista + música
  via `search.php` documentado com `extra=alb`, exact/aprox,
  tradução como opção separada, link da música acompanhando
  resultado e origem registrada, captcha de rate limit resolvido na
  tela com imagem + números) ou **LRCLIB** (lrclib.net, API gratuita
  sem chave/conta, aceita termo solto). Consulta direta do navegador
  do operador, com resultados (título/artista/álbum/ano/idioma/
  duração), prévia da letra e estados honestos (buscando, sem
  resultado, sem internet, sem chave, chave recusada, fonte fora do
  ar, pausa de rate limit com contagem). Funciona no servidor local,
  na nuvem e no desktop; dois hosts nomeados no `connect-src`
  administrativo/desktop (`api.vagalume.com.br`, `lrclib.net`).
- **Chave do Vagalume só no aparelho:** campo de configuração com
  passo a passo para criar a chave gratuita
  (auth.vagalume.com.br/settings/api) e botão remover; guardada em
  chave de armazenamento própria, fora de Settings/backup/sync/
  nuvem/exportação, nunca exibida de volta, nunca em log nem em
  mensagem de erro. Sem chave, o painel orienta e a LRCLIB segue
  funcionando.
- **Importar é revisar:** o resultado vira rascunho preenchido
  (título/artista/álbum/duração/letra em frases e seções) e abre no
  editor existente — só entra na biblioteca quando o operador salva.
  Duplicada é avisada com escolha (abrir existente ou importar mesmo
  assim); instrumental/sem letra não importa. Origem registrada em
  `lyricsSource` com a data ("Vagalume (vagalume.com.br) — importada
  em … — <link da música>" ou "LRCLIB (lrclib.net) — importada em
  …"), sem campo novo nem migration — backup/sync/aba antiga
  intactos.
- **Robustez:** timeout, cancelamento, debounce, cache curto,
  intervalo mínimo entre buscas, `Retry-After` honrado, sanitização
  total do texto da fonte e tetos de tamanho. Sem internet a busca
  avisa e o cadastro manual segue; importada funciona offline.
  Privacidade declarada: o termo buscado (e, no Vagalume, a chave do
  aparelho) vai para a fonte escolhida (inventário e página
  `/privacidade` atualizados). 39 testes da busca com fonte simulada
  e textos fictícios (21 LRCLIB + 18 Vagalume; total 566);
  homologação com as fontes reais é o bloco 11 de `docs/PILOT.md`,
  ainda não executado.

### Adicionado (Letra no celular, 2026-12-17 — decisão D31)

- **Acompanhamento pelo celular:** página pública `/acompanhar`
  somente leitura, sem conta e sem instalação — a congregação
  acompanha no próprio celular, no Wi-Fi da igreja, a letra que está
  no telão (frase atual destacada, próxima visível, rolagem
  automática suave, fonte ajustável, tema escuro). Leitura bíblica,
  aviso e contagem do plano acompanham; emergência vira mensagem
  neutra e tela preta estado neutro, nunca letra velha. Wi-Fi
  instável reconecta sozinho com estado honesto (reconectando
  esmaece, sem conexão esconde a letra).
- **Painel “Letra no celular”** no operador: ligar/desligar (nasce
  desligado; desligar corta a leitura na hora), QR code gerado
  localmente sem serviço externo, link copiável, contagem de
  celulares, código curto de acesso opcional (6 dígitos, girável,
  revoga sessões) e QR no telão entre músicas opcional e desligado
  por padrão (só logo/ocultar, nunca sobre a letra).
- **Escala e isolamento:** polling com versão/ETag (304), um
  snapshot público por sala serializado uma vez por versão, teto de
  300 leitores simultâneos com degradação graciosa e rate limiting;
  estado público em lista branca revalidado no servidor — mensagem
  do palco, plano, biblioteca e dados da equipe nunca entram
  (provado por teste). Modo local só com opt-in explícito do
  servidor; modo nuvem com sala por conta e endereço rotacionável.
  Nenhum dado pessoal do público é coletado.
- **Base:** QR próprio em `lib/qr.ts` (sem dependência nova),
  núcleo puro `lib/follow-along.ts`, servidor
  `lib/server/follow-along.ts`, rotas `app/api/acompanhar/*`,
  migration aditiva `20261217010000_letra_no_celular` (tabela
  `FollowRoom` + coluna JSON `followAlong`), `ProjectionState` v12
  retrocompatível e 32 testes novos (total 527). Homologação com
  celulares reais é o bloco 10 de `docs/PILOT.md`, ainda não
  executado; nuvem segue desligada.

### Corrigido (Consolidação da estabilização, 2026-12-14)

- **Merges empilhados não chegaram à `main`:** os PRs #27–#35 foram
  mergeados nas branches-base da pilha; só o #26 (remoto) entrou na
  `main` (`417e61fd`). A branch `fix/estabilizacao-completa` consolida
  os checkpoints 2–10 num PR único contra a `main`, incluindo as
  migrations `20261215010000_saneamento_sync` e
  `20261215020000_saneamento_mfa`, que faltavam na `main`.
- **Guardiões novos** (`tests/consolidacao-estabilizacao.test.ts`, 7
  testes; total 495): schema × migrations por coluna/FK, migrations
  do saneamento aditivas, `effect` corrigido no lockfile, remoto
  local opt-in, teto de backup e jobs obrigatórios do CI.
- **CI preparado** ganha o job `desktop-windows` (runner Windows,
  instaladores NSIS/MSI como artefatos) e validação do schema
  Prisma — publicação do workflow continua aguardando o David
  (push recusado 403; `docs/CI.md`).
- Relatório final: `docs/AUDITORIA-FINAL-LOUVORPRO.md`.

### Corrigido (Operação Saneamento — estabilização, 2026-12-14)

- **P0-1 Remoto:** revogar/recusar/desligar cancela comandos
  pendentes (auditoria `cancelled`), despacho e execução revalidam
  o dispositivo, modo local sem banco só com opt-in explícito.
- **P0-2 Isolamento:** armazenamento local por namespace de
  conta/igreja; troca de conta sem vazamento nem mesclagem; legado
  só por importação explícita.
- **P0-3 Sync:** versão otimista atômica na transação, idempotência
  persistente, tombstones contra ressurreição, cliente antigo sem
  contorno (409).
- **P0-4 Dependências:** `effect` corrigido (GHSA-7589-6fvf-x4pw)
  via override escopado.
- **P1-5 Offline:** "pronto" só com todos os arquivos confirmados
  no cache, com relatório de falhas.
- **P1-6 Segurança:** cadastro sem enumeração de e-mail; MFA TOTP
  opt-in com recuperação de uso único.
- **P1-7/8/9:** CI completo pronto local (publicação aguarda
  permissão do David), integração PostgreSQL e E2E Playwright.
- **P2:** backup com teto anti-abuso, performance medida,
  refatoração parcial declarada. Relatório completo em
  `docs/AUDITORIA-ESTABILIZACAO.md` (488 testes).


### Adicionado (Fase 21 da evolução — testes e homologação)

- **Auditoria da suíte por área crítica** em `docs/TESTING.md`
  (projeção, biblioteca, plano, Bíblia, remoto, offline/sync,
  contas/permissões, segurança/LGPD, backup/recuperação, desktop,
  performance/acessibilidade): nenhum teste vazio ou duplicado;
  leituras estáticas de arquivo e o teste de tempo declarados como
  trava de regressão, não como prova de comportamento.
- **39 testes novos (453 no total):** culto completo simulado sobre
  a lógica pura — montar plano, projetar frase a frase, trocar de
  música, tela preta limpando a transmissão, mensagem de palco
  isolada, queda de internet com fila/backoff, fechar e reabrir
  recuperando a sessão, restaurar backup, pareamento remoto com
  revogação — e robustez: backups v1–v10 e estados de projeção
  v1–v10 em matriz, biblioteca com 2.500 músicas, letras muito
  longas, acentos/emoji/símbolos, virada de dia/mês/ano e
  comportamento sem microfone, sem rede e sem conta.
- **Roteiro de piloto real em `docs/PILOT.md`:** 9 blocos em ordem
  prática (projetor, retorno de palco, bumbo de verdade, celular
  remoto na rede da igreja, OBS/vMix, culto simulado offline de
  2h, instalador Windows, nuvem em banco de teste,
  acessibilidade/computador fraco), cada um com preparação,
  passos, o que observar, critério de sucesso, o que anotar se
  falhar e plano B durante o culto; checklist marcável, folha de
  registro de problemas e critérios de aceite consolidados
  separando provado, depende do piloto e depende de decisões do
  David. Decisão D30.
- Limites declarados: nenhum bloco do piloto foi executado ainda —
  teste verde não é homologação; CI aguardando permissão de
  workflows; integração da API e E2E Playwright dependem de nuvem
  ligada/navegador no CI; `npm audit` 403 neste ambiente.

### Adicionado (Fase 20 da evolução — aplicativo Windows com Tauri)

- **Programa instalável offline:** o mesmo front-end da web numa
  casca Tauri v2/WebView2 (exportação estática só no build desktop,
  sem rotas de servidor e sem regredir a web) — biblioteca, culto,
  Bíblia, temas, saídas e backup completos sem internet. Decisão
  D29, guia completo em `docs/DESKTOP.md`.
- **Janelas nativas das saídas** com detecção de monitores e tela
  cheia no projetor/TV, fechar projeção sem derrubar o operador,
  instância única e atalhos globais opcionais desligados por
  padrão (Ctrl+Alt+setas/P/E).
- **Diálogo nativo do Windows** para exportar/importar backup, com
  acesso só ao arquivo escolhido; permissões mínimas por janela
  (a projeção só conversa pelo canal de eventos) e CSP restritiva.
- **Modo local declarado:** conta/sincronização/equipe/remoto
  dependem da nuvem futura (base de API configurável na
  compilação); sem ela, os painéis avisam e nada é fingido.
- Instalador NSIS por usuário em pt-BR + MSI. Sem updater
  publicado, sem assinatura e sem loja (despesa/decisão do David);
  homologação em Windows real pendente e declarada, com checklist
  em `docs/DESKTOP.md`.

### Adicionado (Fase 19 da evolução — backup, exportação e recuperação)

- **Backup completo v11 com soma de verificação:** biblioteca,
  cultos, temas, preferências e dados da Bíblia (favoritos, notas,
  listas/planos de leitura) num JSON aberto com versão, data, origem
  e soma FNV-1a 64 — arquivo corrompido/adulterado é **recusado sem
  tocar nos dados**; backups v1–v10 continuam importáveis com aviso.
  Exportar é um clique e nada é enviado a serviço nenhum.
- **Pré-visualização e mesclar × substituir:** importar mostra o
  conteúdo (quantidades, data, versão, soma, avisos) antes de mudar
  qualquer coisa; mesclar une sem duplicar (versão mais nova vence,
  duplicada não repete, Bíblia une por id) com os números exatos na
  prévia, substituir troca tudo preservando área ausente de backup
  antigo.
- **Pontos de restauração locais automáticos** antes de
  importar/restaurar, esvaziar a lixeira, excluir culto e atualizar
  o app (e manuais), com retenção configurável e teto de tamanho —
  restaurar passa pela mesma pré-visualização. **Lembrete de backup
  configurável** fora do modo culto, com adiamento.
- **Recuperação de culto interrompido:** fechar o navegador no meio
  e reabrir em até 12h volta ao culto/item/frase onde parou, com
  aviso e saída para o início.
- **Portabilidade:** exportações parciais (só biblioteca, só um
  culto, só os temas — novo pacote) com soma de verificação,
  voltando pela importação da própria área sem sobrescrever.
  Guia completo de formato/procedimentos/desastre em
  `docs/BACKUP.md`, alinhado ao dump do banco (Fase 15) e à
  exportação LGPD (Fase 17) sem duplicar caminho. Decisão D28,
  migration aditiva, 397 testes.
- Limites declarados: sem backup automático para nuvem externa
  (depende de serviço que o David escolher/configurar), soma não é
  assinatura/criptografia, ponto local não sobrevive a limpar os
  dados do site, nuvem desligada (migration sem PostgreSQL real),
  CI aguardando permissão de workflows, `npm audit` 403 aqui.

### Adicionado (Fase 18 da evolução — performance e acessibilidade, mergeada no PR #22)

- **Operador abre leve:** Bíblia, biblioteca, plano, estúdio de
  temas, transmissão, palco, remoto, saídas, ajustes e equipe
  carregam sob demanda (chunk do operador −60% bruto/−55% gzip,
  números em `docs/PERFORMANCE.md`); painéis abaixo da dobra só
  montam ao rolar perto ou pelo botão "Abrir painel" — pedido de
  pareamento do remoto abre sozinho. **"Preparar para offline"
  pré-carrega tudo** (cache `louvorpro-v9`); painel nunca baixado
  aberto offline mostra mensagem clara sem derrubar o culto.
- **Modo de desempenho neste computador** (automático/completo/
  equilibrado/leve) na barra do operador: completo é o visual
  aprovado; os outros cortam partículas, blur, grão, fundo
  reativo pesado e vídeo de fundo para hardware fraco. Vale na
  hora no telão (estado v11), fica só neste aparelho e
  `prefers-reduced-motion` continua mandando por cima.
- **Busca instantânea com biblioteca grande:** índice memoizado
  com pré-aquecimento em tempo ocioso (2.000 músicas: ~110 ms →
  ~1 ms por busca) e listas em lotes de 60 com "Mostrar mais".
- **Acessibilidade WCAG 2.2 AA como alvo** (`docs/ACCESSIBILITY.md`):
  skip link, foco visível, abas completas por teclado, atalhos que
  não roubam tecla de campo/botão/abas, anúncio ao leitor de tela
  a cada troca do telão (nunca palavra por palavra), contraste
  calculado e testado da interface e dos temas, alvos de toque de
  44px, zoom 200% sem rolagem horizontal e cores forçadas.
  Decisão D27, 375 testes.
- Limites declarados: sem hardware real de igreja, leitor de tela
  real nem Lighthouse neste ambiente (checklist manual no piloto);
  total de JS sobe ~10% por duplicação entre chunks sob demanda.

### Adicionado (Fase 17 da evolução — segurança e privacidade, mergeada no PR #21)

- **Auditoria OWASP/LGPD completa** sem achado crítico/alto
  (achados médios/baixos e correções em `SECURITY.md`): headers e
  CSP por classe de rota — telas administrativas não emolduráveis,
  projeção incorporável só pela própria origem (captura OBS/vMix
  intacta), API sem cache —, HSTS e Permissions-Policy completa.
- **CSRF e abuso:** proxy nas mutações da API (origem, tipo JSON,
  teto de 10 MB) e **rate limit distribuído no PostgreSQL**
  (chave hasheada, sem IP/e-mail em claro) com reserva em memória
  sem banco, cobrindo login, cadastro, recuperação, confirmação,
  pareamento, convites, escrita, exportação e exclusão.
- **Links de e-mail seguros:** só sobre `APP_URL` configurada ou
  rede local — Host forjado não vira link com token; webhook de
  e-mail só https. Logs redigidos, sessão morre por inatividade
  longa e link com token nunca entra no cache do PWA
  (`louvorpro-v8`).
- **LGPD de verdade:** página `/privacidade` em pt-BR claro com
  inventário de dados e finalidade, **exportação completa** da
  conta em JSON, **exclusão com confirmação forte e 30 dias de
  graça cancelável** (conteúdo da equipe é preservado), retenção
  definida para auditoria/sessões/dispositivos, aceite versionado
  da política e canal do encarregado configurável por ambiente.
  Checklist jurídico pré-lançamento em `docs/PRIVACY.md`.
  Decisão D26, migration aditiva, nenhuma dependência nova.
- Limites declarados: nuvem desligada (migration sem teste contra
  PostgreSQL real), `npm audit` 403 neste ambiente, sem teste de
  penetração externo, CI aguardando permissão de workflows.

### Adicionado (Fase 16 da evolução — autenticação, contas e permissões, mergeada no PR #20)

- **Conta completa:** confirmação de e-mail por link de uso único
  (48h), recuperação de senha (1h, resposta que não enumera
  e-mails, encerra todas as sessões), troca de senha (encerra os
  outros aparelhos) e troca de e-mail com reverificação no
  endereço novo. Sessões **listáveis e revogáveis por aparelho**,
  com "sair de todos os outros aparelhos". Política de senha nova
  (10+ caracteres com letras e números); **contas existentes
  nascem verificadas e a senha antiga continua entrando** —
  ninguém fica trancado fora.
- **E-mail só pelo provedor que o mantenedor configurar** por
  variáveis de ambiente (Resend ou webhook próprio; nenhuma conta
  criada, nenhuma despesa). Sem provedor, a tela declara o limite
  e conta/modo local funcionam normalmente; a confirmação só é
  exigida para criar igreja/convidar quando há provedor.
- **Igreja e equipe com papéis:** criar igreja, convidar por
  código/link de uso único com papel (administrador, operador,
  editor de biblioteca, músico/somente leitura), expiração e
  e-mail opcional, aceitar/recusar, mudar papel, remover/sair e
  transferir administração (a última administração é protegida).
  **Permissões conferidas no servidor em toda rota** — somente
  leitura não altera biblioteca nem plano, operador não altera
  biblioteca, editor não altera plano; sem vínculo, a igreja nem
  aparece (404). Biblioteca/plano compartilhados isolados entre
  igrejas e da conta pessoal: o snapshot pessoal nunca apaga nem
  vaza o que é da igreja, e cliente antigo/modo local não mudam.
- **Proteção de conta:** rate limit por IP+e-mail em
  login/cadastro/recuperação, bloqueio progressivo por conta no
  banco, tokens/códigos/sessões só como hash, cookie httpOnly com
  `sameSite=lax` e `secure` sob HTTPS, auditoria de eventos de
  conta/equipe. Migration aditiva (`AccountToken`,
  `ChurchInvite`), cache do PWA `louvorpro-v7`. Decisão D25.
- Limites declarados: e-mail real e nuvem dependem da
  configuração do David (provedor + Neon/Vercel); a biblioteca da
  igreja ainda não se mescla automaticamente no snapshot do
  operador (evolução futura declarada); sem teste contra banco
  real neste ambiente; rate limit distribuído/headers/LGPD são a
  Fase 17.

### Adicionado (Fase 15 da evolução — banco de dados profissional, mergeada no PR #19)

- **Auditoria completa do banco** (schema, migrations, consultas e
  isolamento por conta) sem ligar a nuvem: o histórico de migrations
  estava consistente (banco vazio sobe do zero), mas o runtime
  quebraria ao ligar o Neon — o **Prisma 7 exige driver adapter** e
  ele não estava instalado. Entram `@prisma/adapter-pg` + `pg`, pool
  pequeno com timeouts e cliente reaproveitado entre invocações.
- **Sincronização sem estourar no meio:** frases/itens e exclusões em
  lote, setlist resolvido numa consulta só e transação do snapshot
  com timeout de 30 s (o padrão de 5 s não aguentaria a biblioteca
  inteira com a latência do Neon). Biblioteca pagina sob demanda
  (`GET /api/songs?limit=&offset=`); cliente antigo segue recebendo
  tudo.
- **Isolamento reforçado e erro em linguagem simples:** escrita por
  id interno repete o dono no filtro; erro de banco em qualquer rota
  da API vira mensagem em pt-BR sem vazar host/SQL, e o modo
  local/offline nunca cai por causa da nuvem.
- **Preparação multi-igreja sem cobrança:** tabelas de igreja/equipe
  e vínculo com papel, `churchId` anulável em música/culto (isolamento
  continua por conta; sync inalterado) e **auditoria** de ações na
  nuvem (conta criada, sincronização, exclusão) com metadados
  saneados. Unicidade de frase/item dentro do pai e índices de
  listagem, limpeza de expirados e retenção do remoto.
- **Operação pronta para ligar a nuvem:** guia passo a passo em
  `docs/DATABASE.md` (Neon gratuito, variáveis na Vercel, migrations,
  conferência, backup/restauração), `GET /api/health`,
  `npm run db:check` somente leitura (contagens, integridade,
  vazamento entre contas), seed somente de desenvolvimento com
  travas que recusam produção, `npm run db:dump` e `.env.example`
  completo e comentado. Decisão D24.
- Limites declarados: migrations escritas à mão ainda não rodaram
  contra PostgreSQL real neste ambiente (rede bloqueia o Prisma e
  não há banco descartável aqui); primeira execução e teste de
  restauração acontecem ao ligar o Neon, em banco de teste.

### Adicionado (Fase 14 da evolução — offline-first e sincronização, mergeada no PR #18)

- **Culto inteiro sem internet** depois do preparo: biblioteca, plano,
  Bíblia, temas, projeção nas quatro saídas, retorno, transmissão
  local e controle na mesma máquina. PWA instalável com cache
  versionado e botão **Preparar para offline** (app + 66 livros da
  Bíblia guardados no aparelho antes do culto).
- **Atualização segura do app:** versão nova baixa em segundo plano e
  espera — banner discreto "nova versão disponível — atualizar quando
  puder", aplicar só com confirmação do operador, nunca reload
  forçado no meio do culto. Limpeza de caches antigos sem apagar
  dados do usuário.
- **Armazenamento local robusto:** dados grandes (biblioteca, mídia de
  temas/logo, traduções bíblicas importadas, fila) com cópia durável
  no IndexedDB, migração automática do armazenamento atual sem perda,
  restauração se o armazenamento comum sumir/encher e fallback
  gracioso onde não há IndexedDB. Uso de espaço e limites visíveis
  no painel.
- **Fila de sincronização confiável:** alterações offline enfileiradas
  com ordem, id único por operação (reenvio não duplica), retry com
  espera crescente com teto, indicador de pendências (quantas, desde
  quando), sincronização automática ao reconectar (desligável) +
  manual, e fila persistida — nada se perde ao fechar o navegador.
- **Conflitos sem sobrescrita silenciosa:** edição simultânea em dois
  aparelhos/abas mescla item a item (músicas diferentes mesclam
  sozinhas); mesmo item dos dois lados pede escolha em pt-BR (manter
  minha versão / usar a outra / mesclar). Histórico de sincronizações
  e erros em linguagem simples no painel.
- **Estado de conexão honesto e modo culto:** online, offline,
  servidor inacessível e nuvem desligada distinguidos (nuvem
  desligada não é culpa da internet da igreja), última sincronização
  e pendências visíveis. **Modo culto** trava atualização do app e
  avisos intrusivos durante o uso ao vivo, com indicador discreto.
- Modelo evolutivo: `Settings.sync` com migração tolerante
  (`syncAbsent`), metadados de sync versionados, backup v10 (lê
  v1–v9; fila/histórico/modo culto são do aparelho e não entram),
  coluna JSON `sync` + idempotência/versão em `SyncState` no
  PostgreSQL (migration à mão, nuvem desligada) e `ProjectionState`
  v10 inalterado. Decisão D23, guia em `docs/USER_GUIDE.md`
  ("Offline e sincronização", com o preparo antes do culto).

### Adicionado (Fase 13 da evolução — transmissão e streaming)

- Saída de transmissão profissional em `/projecao/transmissao`, com
  modos alternáveis pelo operador num toque, sem afetar telão nem
  retorno do palco: **só letra (lower-third)** sobre o vídeo,
  **letra + fundo do tema em tela cheia**, **versículo em destaque**,
  **aviso/contagem da live** e **tela de espera** com logo da igreja,
  relógio e contagem para o início.
- Lower-third configurável: posição (base/topo × esquerda/centro/
  direita), largura, altura mínima, margens, fundo sólido com cor e
  opacidade, transparente ou chroma verde/magenta/azul, borda e
  sombra para legibilidade sobre vídeo, cantos, fonte e tamanho
  próprios, peso, caixa alta, alinhamento e animação de entrada
  suave (fade/subindo/descendo). Créditos da música (nome,
  compositores/artista/CCLI/direitos do cadastro) e referência
  bíblica com interruptores; o crédito da licença da Bíblia aparece
  sempre junto ao versículo.
- Áreas seguras de transmissão: guias de margem para YouTube,
  YouTube Shorts, Instagram e TikTok (horizontal 16:9 e vertical
  9:16; proporções 9:16/1:1/4:5 novas no motor de saídas), com
  aviso quando a faixa invade a zona coberta pela interface da
  plataforma e prévia no operador simulando a live com fundo de
  vídeo de exemplo gerado pelo app (sem mídia externa). Guias e fundo
  de exemplo existem só na prévia.
- Guia de captura passo a passo no `docs/USER_GUIDE.md` para OBS
  Studio e vMix (captura de janela/navegador, chroma key, fundo
  transparente quando aplicável, resolução recomendada, sem cursor/
  moldura, segunda tela ou mesma máquina). Sem plugin proprietário,
  sem serviço pago e sem chave de transmissão guardada no LouvorPro.
- Robustez/isolamento: a transmissão nunca mostra mensagem do
  palco, histórico, erro técnico nem controles (modelo isolado
  testado); emergência/tela preta/ocultar limpam a live em qualquer
  modo; reconexão restaura modo/frase/contagem por timestamp;
  desempenho leve por padrão (sem pulso/partículas).
- Modelo evolutivo: `Settings.stream` com schema/clamp/migração
  tolerante, backup v9 (lê v1–v8; contagem ao vivo fora),
  sync/nuvem/abas tolerantes, coluna JSON `stream` no PostgreSQL
  (migration à mão, nuvem desligada) e `ProjectionState` v10
  retrocompatível (lê v1–v9). Decisão D22.

### Adicionado (Fase 12 da evolução — controle remoto)

- Celular do voluntário/ministro controla a projeção em `/remoto`
  (mobile-first: frase atual/próxima grandes, avançar/voltar
  enormes, itens do plano, emergência, tela preta/logo/ocultar,
  enviar ao vivo e mensagem do palco — conforme o papel) pelo
  servidor do próprio app, com polling curto e sem serviço pago:
  funciona na nuvem (login na conta da igreja) e em servidor local
  na rede da igreja sem internet (memória do processo, sem conta).
  Sem servidor acessível, o painel declara o limite e o controle
  segue na mesma máquina.
- Pareamento seguro em três trancas: código temporário de uso único
  gerado pelo operador (expira em 5 minutos, um ativo por vez, rate
  limiting nas tentativas), aprovação explícita com papel
  (operador completo, só avançar/voltar, só mensagens do palco,
  somente leitura — padrão de menor privilégio) e sessão remota com
  expiração (1–12h) e revogação imediata (individual, todas ou
  desligando o remoto, que nasce desligado). Sem código e sem
  aprovação, nenhum comando é aceito nem a frase é vista.
- Confiabilidade: só o operador principal aplica comandos (outra aba
  acompanha e pode assumir), pelos mesmos caminhos do teclado
  (prévia × ao vivo, congelado e emergência locais mandam);
  idempotência + sequência (retry não avança duas vezes, comando
  atrasado é recusado), comando expira em 20s na fila sem disparar
  depois, confirmação aplicada/expirada no celular, reconexão
  automática e indicador de conexão nos dois lados.
- Segurança/LGPD: token do dispositivo e código só como hash no
  servidor, cookie httpOnly, validação de todo comando por schema,
  estado refletido recortado pelo papel, auditoria básica de
  comandos (quem/quando/o quê) visível ao operador com retenção
  curta e sem IP/user-agent.
- Modelo evolutivo: `Settings.remote` com schema/clamp/migração
  tolerante, backup v8 (lê v1–v7; dispositivos/tokens nunca
  entram), sync/nuvem/abas tolerantes, tabelas de dispositivos/
  sessões/comandos/sala no PostgreSQL (migration à mão, nuvem
  desligada) e `ProjectionState` v9 retrocompatível. Decisão D21,
  guia em `docs/USER_GUIDE.md` (seção “Controle remoto”, incluindo
  como rodar o servidor local).

### Adicionado (Fase 11 da evolução — monitor de retorno do palco)

- Retorno profissional em `/projecao/palco` para a banda ler de
  longe no escuro: frase atual grande, próxima frase em destaque,
  seção atual/próxima, próximo item/música do plano, tom e BPM,
  referência bíblica atual/próxima, relógio, cronômetro do culto e
  do item com estimativas do plano, contagem regressiva e tempo
  musical ao vivo — alto contraste, fonte enorme, sem o tema do
  telão; proporção/área segura/espelhamento da saída continuam
  valendo.
- Mensagens do operador exclusivas do palco: texto livre e mensagens
  prontas editáveis de um toque (“repete o refrão”, “última vez”,
  “prepara a ceia”, “sobe o tom”, “encerra suave”…), destaque
  temporário com expiração configurável (5–300s) e botão de limpar.
  Isolamento garantido por lógica pura testada: telão, transmissão e
  celular nunca renderizam o aviso.
- Quatro layouts salvos da saída palco (letra grande; letra +
  relógio; só relógio/cronômetro; grade de informações) com toggles
  de relógio/cronômetro/próximo item/tom-BPM/seção/alerta.
- Cronômetro do culto iniciar/pausar/zerar pelo operador, tempo do
  item recomeçando ao trocar o item ao vivo, decorrido × estimado e
  alerta discreto de estouro só no retorno e no operador.
- Robustez: reconexão pelo handshake restaura frase, aviso vigente e
  tempos (tudo por timestamp); emergência mostra instrução calma no
  retorno; tela preta/logo/ocultar do telão não apagam o retorno.
- Modelo evolutivo: `Settings.stageMonitor` com schema/clamp/
  migração tolerante, backup v7 lendo v1–v6, sync/nuvem/abas
  tolerantes, coluna JSON `stageMonitor` (migration à mão, nuvem
  desligada) e `ProjectionState` v8 retrocompatível. Decisão D20,
  guia em `docs/USER_GUIDE.md`.

### Adicionado (Fase 10 da evolução — Bíblia profissional)

- Busca ampliada: referência com intervalos, capítulos inteiros e em
  intervalo (`sl 23-24`), trecho atravessando capítulos
  (`gn 1:31-2:3`) e listas (`Jo 3:16,18-20; Rm 8:28`); busca por
  palavra-chave tolerante a acentos (frase entre aspas, destaque,
  contexto opcional, progresso/cancelamento, navegação por teclado
  nos resultados) e atalho B/Ctrl+K como busca rápida.
- Leitura/projeção: capítulo navegável no operador, projetar em
  blocos, versículo a versículo ou leitura responsiva
  dirigente/congregação, atual/próximo no retorno do palco/celular,
  referência sempre no telão e fonte adaptativa para textos longos.
- Organização pessoal: favoritos, histórico de projetadas/lidas,
  marcadores, anotações por passagem, listas e planos de leitura com
  progresso — em `Settings.bible` (backup v6 lendo v1–v5, nuvem e
  abas tolerantes, migração do histórico antigo sem perda).
- Integração: adicionar passagem ao plano do culto direto da busca/
  favoritos/listas; versículo do dia configurável (fixo ou giro por
  lista) na tela de espera/logo. Referências cruzadas aguardam fonte
  livre estruturada (pendência declarada, sem dado inventado).
- Traduções: arquitetura multi-tradução com seleção e comparação lado
  a lado na prévia (telão mostra a escolhida, com crédito). Embutida
  só a Bíblia Livre (CC BY 3.0 BR, crédito sempre visível); outra
  tradução só por importação do usuário em formato documentado, com
  aviso de direitos — o texto importado fica neste navegador.
- Offline/desempenho: livros sob demanda + cache PWA (primeira busca
  completa baixa os livros; depois offline), busca progressiva sem
  travar. `ProjectionState` v7 retrocompatível; coluna JSON `bible`
  no PostgreSQL (migration à mão, nuvem desligada). Decisão D19,
  guia em `docs/USER_GUIDE.md`.

### Adicionado (Fase 9 da evolução — áudio reativo e sincronização musical)

- Detector de bumbo refinado em lógica pura (`lib/beat-detector.ts`),
  separada da Web Audio API: análise por faixas (graves 40–150 Hz,
  médios, agudos), limiar adaptativo ao ambiente, sensibilidade e
  ganho ajustáveis, tempo mínimo entre batidas, borda de subida
  (grave sustentado não redispara), dominância de graves rejeitando
  voz/ruído e BPM ao vivo com suavização e confiança.
- Fontes de áudio: microfone com seleção de dispositivo
  (`enumerateDevices` com fallback para a entrada padrão), entrada de
  linha/mesa via interface de áudio, metrônomo/demo interno com BPM
  configurável e tap tempo manual. Permissão negada/ausente e queda
  do microfone viram aviso claro em pt-BR no operador, com a projeção
  seguindo calmamente; sem microfone, tudo continua funcionando.
- Modos de reação combináveis com intensidade por modo — pulso de
  luz, expansão do halo, partículas, feixes e brilho da palavra —
  no painel de áudio e por tema no estúdio (tema × operador, padrões
  que preservam o visual aprovado). Reação plena só no telão; retorno
  do palco discreto (com BPM e compasso opcionais); transmissão e
  celular desligados por padrão. Emergência nunca pulsa; pausa,
  congelar e `prefers-reduced-motion` são respeitados.
- Calibração assistida no operador ("toque o bumbo algumas vezes")
  ajustando sensibilidade/ganho, medidor por faixas, contador de
  batidas, BPM estimado, confiança, dominância e limiar ao vivo.
- Sincronização musical: BPM e compasso cadastrados da música atual
  como referência do metrônomo/demo; avanço automático de frases por
  compassos como opção desligada por padrão, só dentro da música e
  no modo direto, cancelado por qualquer ação manual.
- Desempenho/robustez: AnalyserNode com buffer reutilizado (sem
  alocação por frame), limpeza de streams/tracks ao desligar/trocar
  de dispositivo e troca de dispositivo sem travar.
- Modelo evolutivo: `Settings.audio` com schema/clamp/migração
  (legado `pulseMode`/`bpm`/`sensitivity` preservado), backup v5
  (lê v1–v4), sync/nuvem tolerantes (cliente antigo não apaga),
  coluna JSON `audio` no PostgreSQL com migration escrita à mão
  (nuvem desligada) e `ProjectionState` v6 retrocompatível (lê
  v1–v5; tempo viaja com cada pulso). Decisão D18, guia com dicas de
  posicionamento do microfone e linha da mesa. Suíte de 185 testes
  (29 novos de áudio).

### Adicionado (Fase 8 da evolução — estúdio de temas e fundos)

- Estúdio visual de temas (operador e aba Músicas) com prévia ao vivo
  de verdade (mesmo renderizador do telão, frase de exemplo, repetir
  animação, pausar prévia, pulso demo), desfazer/restaurar tema salvo
  e aviso de contraste texto/fundo insuficiente. Editar não mexe no
  telão até salvar/aplicar; aplicar tema não reinicia a projeção.
- Modelo de tema resolvido completo: fundo gradiente (2–3 paradas e
  ângulo), cor sólida, imagem ou vídeo; escurecimento manual para
  legibilidade; cores de texto/destaque; névoa, feixes, halo, brilho
  no chão, partículas (quantidade com teto, velocidade, brilho),
  grão e vinheta; fonte (Archivo embutida ou fontes do sistema),
  peso, escala, espaçamento, altura de linha, sombra e brilho do
  texto, maiúsculas, alinhamento e posição vertical; animação palavra
  por palavra (estilo e velocidade), intensidade do pulso e transição
  do tema — tudo com clamp/validação e rótulos em pt-BR.
- Biblioteca de embutidos: os 5 temas originais aprovados intactos e
  restauráveis (não editáveis/excluíveis) + 5 variações originais de
  conferência no mesmo padrão (dourado clássico, azul profundo, vinho
  conferência, verde esmeralda, monocromático).
- Temas personalizados da igreja: criar a partir de qualquer tema,
  duplicar, renomear, excluir com confirmação e aplicar como padrão
  global. Tema por música (editor da biblioteca), por culto e por
  item do plano, com prioridade documentada e testada: item >
  música > culto > padrão global (tema excluído cai para o próximo
  nível). Atalho de trocar tema gira por embutidos e personalizados.
- Fundos de mídia: imagem local validada (PNG/JPG/WebP/GIF até
  1,5 MB) e vídeo local em loop (MP4/WebM até 6 MB, mudo,
  playsInline, pausa em emergência/pausa/menos movimento) guardados
  só neste navegador, ou URL https; esquemas perigosos recusados,
  nada é baixado pelo produto e mídia que não carrega cai para a cor
  de reserva sem quebrar o culto. Mídia local fora de backup, nuvem
  e pacote exportado (declarado no editor e no guia).
- Pacotes de tema em JSON versionado: exportar/importar com
  validação, prévia e duplicado sinalizado — importar cria cópia
  nova, nunca sobrescreve em silêncio.
- Modelo evolutivo: `themeIndex` legado migra para `themeId` e segue
  como espelho/reserva; backup v4 (lê v1–v3) com temas e seleções;
  sync/nuvem tolerantes (cliente/aba antigos não apagam temas);
  colunas de tema no PostgreSQL com migration escrita à mão (nuvem
  desligada); `ProjectionState` v5 retrocompatível (lê v1–v4)
  transportando o tema resolvido para as 4 saídas, com transmissão
  chaveada e emergência corretas. Decisão D17, guia em
  `docs/USER_GUIDE.md`. Suíte de 156 testes (27 novos de temas).

### Adicionado (Fase 7 da evolução — motor de projeção profissional)

- Quatro saídas com papéis, cada uma em janela/rota própria recebendo
  o mesmo estado ao vivo: telão principal (`/projecao`, visual
  aprovado intacto), retorno do palco (`/projecao/palco`, frase atual
  e próxima em destaque — base da Fase 11), transmissão
  (`/projecao/transmissao`, lower-third com fundo transparente ou
  chroma verde/magenta quando configurado — base da Fase 13) e
  celular (`/projecao/celular`, enxuto e legível). Emergência limpa a
  transmissão; tela preta na transmissão com fundo transparente/chroma
  é “nada” na live; rota de saída desconhecida e falha na janela
  mostram tela calma com identidade, nunca erro técnico.
- Segunda tela: abrir/focar/reabrir cada saída do painel, posição e
  tamanho da janela lembrados neste computador (fora de nuvem/backup),
  detecção de telas (Window Management API) com permissão e fallback
  manual de arrastar, abertura direta na tela detectada e tela cheia
  por clique na janela (Fullscreen API com fallback gracioso).
- Configuração por saída salva como preferência (`Settings.outputs`):
  proporção alvo automática/16:9/4:3/21:9/personalizada sem corte
  (letterbox centrado), área segura horizontal/vertical, escala de
  fonte, alinhamento, posição vertical, espelhamento e mostrar ou não
  a próxima frase — com schema/clamp e migração de preferências,
  backup e nuvem antigos sem perda.
- Robustez ao vivo: presença por saída (ack/heartbeat/`bye` com
  papel+instância), operador detecta saída fechada/reconectando,
  alerta e reabre com um clique sem derrubar as outras; reconexão por
  handshake (`request-state`) restaura o estado ao fechar/recarregar
  sem piscar conteúdo errado; projeção nesta tela como fallback;
  fluxo simples do voluntário intacto.
- Desempenho: pulso só no telão e `requestAnimationFrame` apenas
  enquanto há decaimento, palavra por palavra só no telão,
  `prefers-reduced-motion` e pausa respeitados em todas as saídas,
  listeners/timers limpos ao trocar/fechar saída, transições
  preservadas (transmissão usa fade).
- Modelo evolutivo: `ProjectionState` v4 retrocompatível (lê
  v1/v2/v3), mensagens de presença com papel retrocompatíveis, coluna
  `outputs` (JSON) em `UserSettings` com migration escrita à mão
  (nuvem desligada). Decisão D16, guia em `docs/USER_GUIDE.md`.
  Suíte de 129 testes (17 novos do motor de projeção).

### Adicionado (Fase 6 da evolução — plano do culto profissional)

- Cultos nomeados e datados (nome, data, horário, tipo, responsável,
  observações), vários salvos, duplicar culto, modelos reutilizáveis
  (salvar como modelo / criar culto do modelo) e histórico de
  realizados. O setlist antigo migra sem perda para um culto sem data
  e segue como espelho legado do culto ativo.
- Itens além de música: versículo (Bíblia embutida ou texto
  informado), texto/aviso, imagem/vídeo/áudio por referência
  validada (URL http(s) carrega; arquivo local mostra “mídia não
  carregada” — biblioteca de mídia é fase posterior), contagem
  regressiva, relógio, tela preta, logotipo e item personalizado —
  cada um com título, bloco, responsável, duração estimada,
  tema/transição próprios e observações.
- Organização com arrastar-e-soltar (botões ↑/↓ como alternativa),
  duplicar/remover item, blocos do culto, duração total estimada,
  exportação em texto legível e JSON versionado (importável),
  copiar texto e página imprimível do plano (`/plano/imprimir`).
- Execução no painel do operador respeitando prévia × ao vivo: item
  atual/próximo destacados, espaço atravessa frases, telas do
  versículo e itens; contagem/relógio/aviso/versículo projetáveis com
  o visual do telão; modo simplificado do voluntário intacto.
- Modelo evolutivo: schema zod tolerante, backup v3 lendo v1/v2,
  `ProjectionState` v3 retrocompatível, tabelas `Service`/
  `ServiceItem` no PostgreSQL (migration escrita à mão; nuvem
  desligada) e sync preservando os cultos. Decisão D15, guia em
  `docs/USER_GUIDE.md`. Suíte de 112 testes (22 novos do plano).

### Adicionado (Fase 5 da evolução — biblioteca profissional de louvores)

- Cadastro completo da música: título alternativo, compositores,
  intérprete/ministério, álbum, ano, idioma, tom, BPM, compasso,
  duração, etiquetas, categorias, observações, CCLI/código interno,
  direitos autorais e fonte da letra (quando informados), favorito,
  última utilização e quantidade de utilizações (registra ao entrar no
  telão). Editor em rascunho com histórico de alterações por música.
- Estrutura da letra: seções nomeadas normalizadas (introdução, verso,
  pré-refrão, refrão, ponte, coro final, instrumental, espontâneo —
  inglês/abreviações entendidos), frases/slides, slides personalizados
  (aviso/leitura) e ordem de execução configurável e repetível
  (V1 R V2 R Ponte R) respeitada pela projeção e pelo painel. Colar a
  letra e detectar seções continua sendo o fluxo simples.
- Biblioteca: busca instantânea tolerante a acentos (título, trecho,
  autor, etiqueta), filtros combináveis (categoria, etiqueta, tom,
  idioma), visões (todas, favoritas, recentes, mais utilizadas,
  arquivadas, lixeira), ordenação, duplicação, arquivamento e lixeira
  com restauração, prazo de referência de 30 dias e esvaziar confirmado.
  Arquivada/lixeira some das buscas padrão, do setlist e do culto.
- Importação de texto colado e arquivos .txt/.json (formato próprio
  versionado) com validação, prévia e duplicadas sinalizadas — nunca
  sobrescreve em silêncio; exportação de música e biblioteca em JSON
  versionado e texto legível (que importa de volta). Só conteúdo
  fornecido pelo usuário; nada é baixado de sites.
- Modelo evolutivo: schema zod com defaults/migração tolerante (local,
  backup v1 e nuvem antiga sem perda), backup v2 lendo v1, colunas
  novas no PostgreSQL (migration escrita à mão; nuvem desligada) e
  sync preservando os campos novos. Decisão D14, guia da biblioteca em
  `docs/USER_GUIDE.md`. Suíte de 90 testes (23 novos da biblioteca).

### Adicionado (Fase 4 da evolução — painel profissional do operador)

- Painel em quatro áreas claras (biblioteca de conteúdos com Bíblia,
  plano do culto, pré-visualização e projeção ao vivo) com barra de
  indicadores: conexão da projeção (conectada/aguardando/reconectando via
  ack/heartbeat), áudio com nível, online/offline e sync.
- Prévia separada do ao vivo: modo prévia só muda o telão no "Enviar ao
  vivo" (botão/Enter), com selo "Diferente do telão"; modo direto segue
  sendo o padrão e preserva o fluxo do voluntário (espaço avança e vai
  ao vivo). Alternância salva nas preferências.
- Controles ao vivo imediatos nos dois modos: emergência, tela preta,
  logo da igreja (upload local png/jpeg/webp/svg até 1,5 MB, guardado só
  neste navegador; sem logo, identidade LouvorPro), ocultar letras,
  congelar projeção (bloqueia conteúdo até descongelar), pausar
  animações, transições (nenhuma/fade/subir/zoom + duração), seleção
  direta de versos/refrões/seções e histórico do que foi exibido.
- Atalhos personalizáveis salvos, com os padrões atuais preservados
  (espaço/→, ←, T, E, B/Ctrl+K), validação de conflitos, restaurar
  padrões e as proteções anti-avanço involuntário da Fase 1.
- Modo simplificado do voluntário (frase atual/próxima, avançar/voltar,
  emergência, sair), alternável e salvo; opera sempre em direto.
- `ProjectionState` versão 2 validado por schema e retrocompatível com
  estados antigos; preferências novas com clamp e colunas no PostgreSQL
  (migration da Fase 4). Guia do operador em `docs/USER_GUIDE.md` e
  decisão D13 em `docs/DECISIONS.md`. Suíte de 67 testes (25 novos da
  lógica do operador).

### Adicionado/Alterado (Fase 3 da evolução — identidade visual e design system)

- Identidade original derivada do telão: símbolo de três feixes sob um
  halo (feixe central dourado), logo clara/escura/mono e símbolo em
  `public/brand/`, favicon `app/icon.svg`, ícones PWA em SVG
  (`any` + `maskable`) e script versionado para gerar PNG opcional.
  Nome LouvorPro provisório, sem renomear.
- Design system em código: tokens (cores dos temas + dourado,
  espaçamento, raios, sombras, tipografia Archivo, movimento) em
  `lib/design-tokens.ts` e `app/globals.css`; componentes reutilizáveis
  em `components/ui/` (Button, Input, Textarea, Select, Card, Modal,
  Tabs, Alert/Toast, Tooltip, Badge/StatusBadge, EmptyState,
  LoadingState, ErrorState). Telas do operador, biblioteca, setlist,
  Bíblia e conta migradas dos estilos ad-hoc para os componentes, sem
  mudar comportamento; o telão não foi tocado.
- UX de operação audiovisual: header com logo, abas acessíveis por
  teclado, prévia rotulada, indicadores ao vivo, contraste AA nas áreas
  administrativas, foco visível dourado, labels em todos os campos.
- Vitrine `/design-system` (catálogo de identidade/tokens/componentes)
  e guia `docs/DESIGN-SYSTEM.md` (decisão D12).

### Alterado (Fase 2 da evolução — refatoração da arquitetura)

- `LouvorApp.tsx` (1720 linhas) dividido em raiz de composição (~410),
  componentes por responsabilidade (`components/operator`, `library`,
  `setlist`, `bible`, `ui`) e hooks (`useAppState`, `useBible`,
  `useProjectionPublisher`, `useKeyboardShortcuts`,
  `useAutoHideControls`, `useBeat`).
- Armazenamento e canal entre janelas atrás de adaptadores
  (`lib/platform/storage.ts`, `lib/platform/channel.ts`), preparando o
  futuro app desktop sem reescrever domínio nem telas.
- Sem mudança de comportamento: os 42 testes (incl. as 21 regressões da
  Fase 1), lint, typecheck e build seguem verdes.

### Adicionado

- Documentação inicial da evolução (Fase 1): `ROADMAP.md` com as 22 fases,
  este changelog, `SECURITY.md`, `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`,
  `docs/DECISIONS.md`, `docs/TESTING.md` e `docs/AUDITORIA-FASE-1.md`.
- Auditoria inicial do MVP registrada em `docs/AUDITORIA-FASE-1.md`, com os
  problemas classificados por severidade e status de verificação.

### Corrigido (Fase 1 da evolução — auditoria e correção)

- Os 15 problemas da especificação, verificados item a item em
  `docs/AUDITORIA-FASE-1.md`: música de exemplo não reaparece após exclusão;
  setlist sem referências órfãs e reordenação consistente; validação com
  schemas zod de tudo que vem do armazenamento/mensagens; falha ao salvar
  localmente avisa o operador; backup/restauração em JSON com validação;
  abas do operador sincronizadas sem conflito; emergência sem pulsação;
  projeção sem inconsistência de hidratação, com handshake de reconexão e
  tratamento de pop-up bloqueado; error boundary e avisos compreensíveis;
  atalhos sem avanço involuntário; letras extensas quebradas e com fonte
  ajustável; animação consistente ao editar a frase projetada.
- Headers de segurança (CSP e companhia). CI no GitHub Actions
  preparado, aguardando permissão de workflows para subir o arquivo.
- Suíte de testes: 42 testes (21 novos de regressão da Fase 1).

## MVP — 2026-12-12

Base entregue e mergeada na `main` via PRs #1–#4. A nuvem ainda não está
ligada (falta o banco Neon e as variáveis de ambiente; ver README).

### Adicionado

- **Núcleo do culto (PR #1, Fase 1 do MVP):** biblioteca de músicas colando a
  letra (quebra em frases, marcadores `[Verso]`/`[Refrão]`), edição,
  reordenação e busca; setlist do culto; tela do operador com prévia, frase
  atual/próxima e atalhos (espaço, setas, **T** tema, **E** emergência);
  janela de projeção `/projecao` sincronizada via BroadcastChannel +
  localStorage; letra animada palavra por palavra com velocidade ajustável;
  5 temas originais; fundo pulsando com batida demo (BPM) ou microfone/mesa
  (detecção do grave do bumbo, 40–150 Hz, Web Audio API).
- **Bíblia na tela (PR #2, Fase 2 do MVP):** projeção de versículo por
  referência digitada como a pessoa fala (`joao 3 16`, `sl 23`,
  `1co 13 4-7`), prévia, navegação entre versículos/telas, histórico recente
  e retorno ao louvor. Texto da Bíblia Livre (BLIVRE, CC BY 3.0 BR) embutido
  em `public/biblia/` (66 livros), com crédito na tela.
- **Conta, nuvem e offline (PR #3, Fase 3 do MVP):** cadastro/login por
  e-mail e senha (bcrypt, sessão httpOnly de 30 dias com token hasheado em
  SHA-256 no banco), sincronização de músicas/setlist/preferências com
  PostgreSQL/Neon via Prisma ("última escrita vence"), isolamento por
  usuário, importação dos dados locais no primeiro login, modo local sem
  conta e PWA offline com fila de alterações.
- **Redesign do telão (PR #4):** profundidade visual nos 5 temas (névoa
  luminosa, feixes de luz, halo, partículas douradas, grão cinematográfico,
  vinheta), tipografia Archivo pesada embutida no build, palavra atual em
  dourado luminoso, pulso musical com acento no tempo 1 e controles que
  esmaecem sozinhos na projeção. Vale para projeção, prévia do operador e
  tela de versículo, respeitando `prefers-reduced-motion`.
- Testes unitários da lógica pura (letras, referência bíblica, sincronização)
  com `node:test` via `tsx` — 21 testes.

### Conhecido / pendente nesta base

- Nuvem não ligada: sem `DATABASE_URL`/`DIRECT_URL`/`SESSION_SECRET`, o app
  roda em modo local e a conta fica indisponível (resposta 503 explicada).
- Sem confirmação de e-mail nem recuperação de senha.
- Piloto num culto real ainda não realizado; detecção de bumbo por microfone
  e projeção em segundo monitor aguardam homologação em equipamento real.
