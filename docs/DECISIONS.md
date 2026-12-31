# Decisões — LouvorPro

Registro leve de decisões estruturais (estilo ADR): contexto, decisão e
consequência. Decisão nova entra aqui no mesmo PR que a implementa; decisão
revogada não é apagada — ganha uma nota apontando para a que a substituiu.

## D1 — Web primeiro, Windows depois via Tauri

- **Data:** 2026-12-12 (plano do MVP).
- **Contexto:** a igreja precisa de algo que rode no computador do telão,
  offline e com segundo monitor; construir app desktop de cara custaria o
  tempo de validar a ideia.
- **Decisão:** validar como aplicação web (navegador/PWA) e, depois do
  piloto, empacotar o mesmo código como aplicativo Windows com Tauri
  (Fase 20 do roadmap).
- **Consequência:** o código evita depender de APIs exclusivas de desktop;
  offline, áudio da mesa e segundo monitor são resolvidos primeiro com o que
  o navegador oferece (PWA, Web Audio, janela separada) e ganham controle
  fino no Tauri.

## D2 — Construir do zero, sem fork do FreeShow (GPL)

- **Data:** 2026-12-12.
- **Contexto:** alternativas open source foram estudadas (FreeShow, OpenLP,
  Quelea, Cloud of Worship; Holyrics é gratuito de código fechado). O
  FreeShow é GPL-3.0: um fork obrigaria abrir o código do produto inteiro.
- **Decisão:** construir do zero, com temas e artes 100% originais.
  Funcionalidades podem ser inspiradas nos concorrentes; código, visual e
  textos, nunca copiados.
- **Consequência:** liberdade comercial futura preservada (Fase 22) e
  diferencial próprio; em troca, cada funcionalidade é construída aqui, sem
  atalho de fork. Vale também para Lyric Pro e Holyrics: referência de
  mercado, não fonte de cópia.

## D3 — Bíblia Livre (BLIVRE) pela licença CC BY

- **Data:** 2026-12-12 (Fase 2 do MVP).
- **Contexto:** projetar versículo exige um texto bíblico em português cuja
  licença permita uso no produto, inclusive comercial futuro. Traduções
  modernas (NVI, ARA, ARC, NAA, NTLH, NVT) são protegidas.
- **Decisão:** embutir a Bíblia Livre — atualização em pt-BR da tradução de
  1819 de João Ferreira de Almeida — sob Creative Commons Atribuição 3.0
  Brasil, gerada dos arquivos-fonte oficiais (`scripts/gerar-biblia.mjs`)
  para `public/biblia/<codigo>.json`, com o crédito exibido na tela.
- **Consequência:** Bíblia completa offline, sem API externa no culto e sem
  risco de licença; o crédito na tela é obrigatório e não pode ser removido
  em redesign nenhum.

## D4 — Mesma stack do FinanceOps

- **Data:** 2026-12-12.
- **Contexto:** David já opera o FinanceOps com Next.js + React + TypeScript
  + Tailwind + Prisma + PostgreSQL/Neon + Vercel.
- **Decisão:** reaproveitar a stack inteira no LouvorPro, incluindo padrões
  (bcrypt 12 rounds, sessão httpOnly com token hasheado, branch + PR).
- **Consequência:** conhecimento, infraestrutura e custo inicial ~zero
  reaproveitados; limites da stack (ex.: rate limit em memória em ambiente
  serverless) são conhecidos e têm fase para tratar (17).

## D5 — Operador ↔ projeção no mesmo navegador (BroadcastChannel)

- **Data:** 2026-12-12 (MVP).
- **Contexto:** operador e telão estão no mesmo computador da igreja; um
  servidor de tempo real seria infraestrutura a mais para o MVP.
- **Decisão:** sincronizar as janelas com BroadcastChannel e localStorage
  como reserva (a projeção lê o último estado ao abrir).
- **Consequência:** zero infraestrutura e latência mínima; em troca, não há
  confirmação de entrega nem controle de outro aparelho — heartbeat,
  reconexão e remoto são as Fases 7 e 12, que vão exigir um canal com
  confirmação (e, no remoto, rede).

## D6 — Sincronização "última escrita vence" sobre o estado inteiro

- **Data:** 2026-12-12 (Fase 3 do MVP).
- **Contexto:** uma igreja, um operador por vez; mescla item a item seria
  complexidade sem benefício no MVP, mas perder dado em silêncio é
  inaceitável.
- **Decisão:** cada snapshot (músicas + setlist + preferências) carrega
  `updatedAt`; o mais novo vence inteiro. A fila offline guarda só o
  snapshot mais recente. A regra é declarada na interface e na documentação.
- **Consequência:** comportamento previsível e fácil de explicar; edição
  simultânea em dois computadores pode sobrescrever a outra — aceito no MVP,
  revisto na Fase 14 (offline-first).

## D7 — Modo local sempre disponível; nuvem é sincronização, não requisito

- **Data:** 2026-12-12 (Fase 3 do MVP).
- **Contexto:** internet de igreja é instável e o culto não pode depender de
  login, banco ou rede.
- **Decisão:** sem conta ou sem banco configurado, o app roda inteiro em
  `localStorage`; a conta só adiciona sincronização entre computadores.
- **Consequência:** o produto funciona antes mesmo de a nuvem ser ligada
  (estado atual) e o piloto não espera infraestrutura; em troca, dados
  locais vivem num navegador só até a primeira sincronização — backup é a
  Fase 19.

## D8 — Branch + PR, merge só com aprovação do David

- **Data:** 2026-12-12 (padrão herdado do FinanceOps).
- **Contexto:** David é dono do produto e da igreja piloto; mudança errada
  em produção aparece no telão no domingo.
- **Decisão:** toda mudança em branch separada com pull request revisável;
  merge, deploy em produção e qualquer despesa só com aprovação explícita
  dele para aquela ação.
- **Consequência:** ritmo um pouco mais lento em troca de revisão real;
  PRs precisam declarar o que foi verificado e o que não foi (ver
  `CONTRIBUTING.md`).

## D9 — O produto não distribui letras de músicas

- **Data:** 2026-12-12.
- **Contexto:** letras de louvor são obras protegidas; embutir um acervo
  criaria risco jurídico e custo de licenciamento.
- **Decisão:** cada igreja cadastra as letras que já utiliza; exemplos do
  projeto (código, testes, música de exemplo) são textos originais.
- **Consequência:** cadastro inicial é trabalho da igreja (mitigado por
  colar a letra e, no futuro, importação — Fase 5); o produto fica livre
  desse risco.

## D10 — Evolução em 22 fases com critérios de aceite objetivos

- **Data:** 2026-12-12 (especificação de evolução do David).
- **Contexto:** depois do MVP, o risco é crescer sem ordem — telas novas
  sobre arquitetura frágil, SaaS antes de validar.
- **Decisão:** evoluir nas 22 fases do `ROADMAP.md`, cada uma com critérios
  de aceite verificáveis e os critérios gerais (offline, emergência,
  culto simulado de 2h, homologação em equipamento real). A numeração é
  estável; ajustes de ordem por dependência são justificados no roadmap
  (CI antecipado, 15→16→17, offline antes das saídas novas).
- **Consequência:** qualquer pessoa sabe em que fase o projeto está e o que
  falta para a próxima; fase só fecha com critério verificado, não com
  código escrito.

## D11 — Fronteiras modulares e adaptadores de plataforma

- **Data:** 2026-12-12 (Fase 2 da evolução).
- **Contexto:** `LouvorApp.tsx` concentrava operador, biblioteca, setlist,
  Bíblia, sincronização e atalhos (1720 linhas); `repository.ts` e
  `projection.ts` falavam direto com `localStorage`/`BroadcastChannel`,
  o que travaria a futura versão desktop.
- **Decisão:** apresentação em `components/` por responsabilidade
  (`operator`, `library`, `setlist`, `bible`, `ui`), estado e efeitos em
  `hooks/`, domínio e serviços em `lib/` (puro/testável) e
  `lib/server/`, e APIs do navegador atrás de interfaces em
  `lib/platform/` (`KeyValueStorage`, `MessageChannelPort`). Arquivos
  movidos mantêm reexport de compatibilidade quando o caminho antigo era
  público (`lib/useBeat.ts` → `hooks/useBeat.ts`).
- **Consequência:** cada fase seguinte mexe num módulo só; o desktop
  (Tauri, Fase 20) troca adaptadores, não regras; refatoração sem
  mudança de comportamento, provada pela suíte existente.

## D12 — Identidade nasce do telão; design system em código

- **Data:** 2026-12-12 (Fase 3 da evolução).
- **Contexto:** o telão aprovado já tinha linguagem própria (névoa,
  feixes, halo, partículas, Archivo pesada, palavra atual dourada), mas
  o operador era cinza genérico com estilos ad-hoc repetidos por tela —
  inclusive cópias locais das classes de botão/campo.
- **Decisão:** a identidade oficial deriva dessa linguagem: símbolo
  original de três feixes sob um halo (feixe central dourado), paleta
  dos 5 temas com o dourado como cor de ação, Archivo para títulos e
  interface (uma família, embutida no build, offline). Tokens em
  `lib/design-tokens.ts` espelhados no `@theme` do Tailwind;
  componentes reutilizáveis em `components/ui/`; vitrine viva em
  `/design-system`; guia em `docs/DESIGN-SYSTEM.md`. Nome LouvorPro
  segue provisório. Ícones são SVG (manifest referencia SVG); PNG é
  reforço opcional gerado por script versionado.
- **Consequência:** telas novas (palco, remoto, transmissão) nascem na
  mesma língua sem reinventar botão/campo/cartão; contraste AA e foco
  visível viram propriedade do sistema, não de cada tela. Em troca,
  mudar token exige tocar os dois espelhos (TS + CSS) no mesmo PR.

## D13 — Prévia separada do ao vivo, direto como padrão

- **Data:** 2026-12-12 (Fase 4 da evolução).
- **Contexto:** até aqui selecionar/avançar ia direto ao telão — simples
  para o voluntário, mas o operador experiente não podia preparar a
  próxima música/versículo sem a igreja ver a preparação. Ao mesmo tempo,
  o fluxo do voluntário (espaço avança e vai ao vivo) é o que o piloto
  vai validar e não pode quebrar.
- **Decisão:** dois modos coexistindo e salvos em `Settings.operatorMode`:
  **direto** (padrão, comportamento das Fases 0–3) e **prévia** (seleção
  só muda a pré-visualização; o telão muda no "Enviar ao vivo" explícito,
  botão ou Enter). O telão mostra um snapshot ao vivo separado, resolvido
  pela lógica pura `resolveLiveState` (`lib/operator.ts`). Emergência,
  tela preta, logo, ocultar, congelar e pausar animações são comandos
  imediatos nos dois modos; congelado bloqueia troca de conteúdo até
  descongelar. Modo simplificado do voluntário e projeção nesta tela
  operam sempre em direto. O `ProjectionState` vira versão 2 com campos
  opcionais e padrões seguros na leitura (v1 continua válido), a projeção
  confirma presença com ack/heartbeat para o indicador de conexão, e o
  logo da igreja (até 1,5 MB) fica só no navegador do operador, fora de
  nuvem/backup.
- **Consequência:** preparar sem medo e conduzir sem fricção na mesma
  tela; em troca, o operador precisa saber em que modo está — daí os
  selos Prévia/Ao vivo/Diferente do telão e o guia `docs/USER_GUIDE.md`.
  Atalhos personalizáveis (com validação de conflito e padrões atuais
  preservados) entram junto porque o painel profissional é operado pelo
  teclado.

## D14 — Biblioteca completa no mesmo modelo, migração tolerante

- **Data:** 2026-12-12 (Fase 5 da evolução).
- **Contexto:** a música era título/artista/frases; a igreja precisa de
  cadastro completo (compositores, tom, BPM, etiquetas, CCLI…), ordem de
  execução repetível, busca/filtros, arquivo/lixeira, importação e
  histórico de uso — sem perder dados locais, backup v1 ou nuvem, e sem
  o produto distribuir letras (D9).
- **Decisão:** estender o próprio `Song` (sem entidade paralela) com
  campos de padrão seguro saneados na leitura (`lib/schemas.ts`): dado
  antigo ou com tipo errado migra sem derrubar a música. A lógica da
  biblioteca é pura e testada (`lib/library.ts`: busca sem acento,
  filtros combináveis, visões, arranjo de seções, arquivo/lixeira com
  restauração e prazo de referência de 30 dias, duplicação, histórico
  de alterações com teto de 100, contagem de uso ao entrar no telão);
  importação/exportação em `lib/song-io.ts` (JSON próprio versionado e
  texto legível que importa de volta, sempre com prévia e duplicadas
  sinalizadas — nunca sobrescreve). Backup sobe para v2 lendo v1.
  Arquivada/lixeira sai de busca padrão, setlist e culto (a poda do
  setlist passa a considerar só músicas ativas). Colunas novas no
  PostgreSQL com padrão seguro (migration da Fase 5); sync continua
  "última escrita vence" sobre o snapshot inteiro (D6).
- **Consequência:** um modelo só para local/nuvem/backup/importação, sem
  caminho de migração separado; em troca, o snapshot cresce (histórico
  e metadados viajam juntos) e a contagem de uso gera uma escrita por
  música projetada — aceitável na escala de uma igreja, revisto na
  Fase 14 (offline-first) se o piloto pedir.

## D15 — Culto nomeado é a entidade; setlist vira espelho legado

- **Data:** 2026-12-13 (Fase 6 da evolução).
- **Contexto:** o culto era uma lista simples de ids de música. A
  igreja precisa planejar o culto inteiro (vários cultos datados,
  modelos, histórico, versículo/aviso/contagem/relógio/mídia/preta/
  logo entre as músicas) sem perder o setlist existente, o backup
  antigo, a nuvem antiga nem o fluxo simples do voluntário.
- **Decisão:** `ServicePlan`/`PlanItem` (`lib/types.ts`) viram a
  entidade principal, com lógica pura em `lib/service-plan.ts`
  (migração, duplicar/modelo/histórico, reordenação, blocos, duração
  total, navegação pulando música indisponível, contagem, validação
  de referência de mídia, exportação texto/JSON versionado). O setlist
  antigo migra para um **culto sem data** sem perda e continua gravado
  como **espelho legado** do culto ativo (ids das músicas, sem
  repetir), para backup/sync/cliente antigos seguirem lendo. Backup
  sobe para **v3 lendo v1/v2**; snapshot/local/nuvem ganham
  `services`/`activeServiceId` opcionais com a mesma migração na
  leitura (cliente antigo não apaga cultos). `ProjectionState` vira
  **v3** retrocompatível (`planItemId`/`planItem`; frase/título
  clássicos como reserva para projeção antiga); item tela-preta/logo
  pede `displayMode` no conteúdo e comando imediato do operador manda
  por cima. Mídia nesta fase é **referência** informada pelo usuário
  (URL http(s) carrega; arquivo local guarda a referência e o telão
  mostra “mídia não carregada”) — biblioteca de mídia é fase
  posterior, e nada é baixado de sites. PostgreSQL ganha `Service`/
  `ServiceItem` + culto ativo em `UserSettings` (migration escrita à
  mão; nuvem desligada). Sync continua “última escrita vence” (D6).
- **Consequência:** um modelo só para local/nuvem/backup/exportação e
  execução mista sem trocar de tela; em troca, o snapshot cresce
  (cultos/modelos/histórico viajam juntos) e a contagem começa na
  seleção do item (no modo prévia, reiniciar ao enviar ao vivo se
  precisar) — aceitável nesta escala, revisto nas fases de mídia
  (biblioteca) e offline-first se o piloto pedir.

## D16 — Saídas com papéis sobre o mesmo estado, configuração em Settings

- **Data:** 2026-12-13 (Fase 7 da evolução).
- **Contexto:** a projeção era uma janela só, sem proporção/área segura
  configuráveis, sem lembrar onde a janela estava e com presença
  agregada (o operador sabia que "a projeção" caiu, não qual saída).
  Palco (Fase 11) e transmissão (Fase 13) precisam nascer sobre um
  motor com saídas independentes.
- **Decisão:** quatro papéis — telão (`/projecao`), retorno do palco
  (`/projecao/palco`), transmissão (`/projecao/transmissao`) e celular
  (`/projecao/celular`) — recebendo o **mesmo** `ProjectionState` ao
  vivo, cada um com apresentação própria no `Stage` (telão com o
  visual aprovado e palavra por palavra; palco com próxima frase em
  destaque; transmissão lower-third com fundo transparente/chroma;
  celular enxuto). A configuração por saída (proporção
  automática/16:9/4:3/21:9/personalizada sem corte, área segura,
  escala de fonte, alinhamento, espelho, próxima frase, fundo) mora
  em `Settings.outputs`, saneada campo a campo (`lib/outputs.ts`), e
  viaja no estado (**v4 retrocompatível**, lê v1/v2/v3), no backup e
  na nuvem (coluna JSON `outputs`, migration escrita à mão) — vale na
  hora, mesmo congelado/em prévia, porque é exibição, não conteúdo.
  Posição/tamanho da janela ficam **só neste computador** (layout de
  monitores, como o logo da igreja). Presença passa a ser por saída:
  ack/heartbeat/`bye` carregam papel+instância (mensagem antiga sem
  papel = telão), o operador detecta a saída caída e reabre num
  clique, e o handshake `request-state` restaura o estado ao
  fechar/recarregar sem piscar conteúdo errado — espera/falha mostram
  tela calma com identidade, nunca erro técnico. Detecção de telas
  usa Window Management (`getScreenDetails`) com permissão e fallback
  manual; tela cheia é por clique na janela (gesto exigido pelo
  navegador). Lógica pura em `lib/outputs.ts`, testada.
- **Consequência:** uma saída não derruba a outra e as Fases 11/13
  ganham a base pronta; em troca, as saídas continuam no **mesmo
  navegador/computador** (BroadcastChannel + localStorage) — celular
  em outro aparelho e browser source do OBS em outro processo são
  das Fases 12/13, declarados no guia. APIs de tela/tela cheia variam
  por navegador; homologação em equipamento real segue no piloto.

## D17 — Tema resolvido por prioridade, mídia local fora de backup/nuvem

- **Data:** 2026-12-13 (Fase 8 da evolução).
- **Contexto:** o visual era 5 temas fixos por índice (`themeIndex`),
  sem personalização da igreja, sem tema por música/culto e sem fundo
  de imagem/vídeo; o item do plano já tinha tema próprio por índice
  (Fase 6), mas nada além disso.
- **Decisão:** um **tema resolvido** único (`ResolvedTheme`) descreve
  tudo que o telão desenha — fundo (gradiente 2–3 paradas, cor
  sólida, imagem ou vídeo local/URL, escurecimento manual), cores,
  névoa, feixes, partículas (quantidade/velocidade/brilho com teto),
  halo, grão, vinheta, fonte/peso/escala/espaçamento/sombra/brilho,
  alinhamento/posição, animação palavra por palavra, intensidade do
  pulso e transição — com clamp/validação puros em
  `lib/theme-studio.ts`. Os 5 temas aprovados viram embutidos
  intactos/restauráveis (mesmas camadas e valores) e ganham 5
  variações originais de conferência; personalizar é duplicar para um
  tema da igreja no **estúdio visual** (prévia com o `Stage` de
  verdade, desfazer/restaurar, aviso de contraste WCAG). A seleção é
  por **id** (`defaultThemeId`, `Song.themeId`, `ServicePlan.themeId`,
  `PlanItem.themeId`) com prioridade documentada e testada **item >
  música > culto > padrão global**; nível com tema excluído cai para o
  próximo. O `themeIndex` legado continua como espelho/reserva e
  migra para `themeId` na leitura. O tema resolvido viaja no
  `ProjectionState` **v5 retrocompatível** (lê v1–v4) para as 4
  saídas — aplicar tema não reinicia a projeção; transmissão
  chaveada mantém texto branco e dispensa fundo/efeitos, e
  emergência/preta/logo seguem mandando. **Mídia local** (imagem até
  1,5 MB, vídeo em loop até 6 MB, validados) fica só neste navegador,
  fora de `Settings`, backup (v4, lê v1–v3), nuvem (colunas JSON/id,
  migration escrita à mão) e pacote exportado — o tema guarda o nome
  e o editor/pacote avisam para reenviar; URL só https, esquemas
  perigosos recusados, nada é baixado pelo produto. Pacote de tema é
  JSON versionado com prévia e duplicado sinalizado (importa como
  cópia, nunca sobrescreve). Cliente/aba antigos sincronizando não
  apagam os temas personalizados (ausência do campo preserva).
- **Consequência:** a igreja adapta o visual sem depender de temas
  fixos e cada música/culto/item pode ter o seu; em troca, arquivo de
  fundo local não acompanha backup/nuvem/pacote (limite do
  armazenamento do navegador, declarado no guia) e fontes além da
  Archivo embutida são as do sistema. Desempenho do telão mantido:
  partículas com teto, vídeo mudo que pausa em emergência/pausa/
  `prefers-reduced-motion`, sem vazar rAF/listeners.

## D18 — Detector puro separado da captura; reação por modo e saída

- **Data:** 2026-12-13 (Fase 9 da evolução).
- **Contexto:** o pulso do telão reagindo ao bumbo é a assinatura do
  produto (David é o baterista), mas a detecção era um limiar simples
  dentro do hook, nunca testada em culto real, sem seleção de
  dispositivo, calibração, BPM ao vivo nem controle por saída.
- **Decisão:** separar **decisão** de **captura**. A decisão é lógica
  pura em `lib/beat-detector.ts` — faixas (graves/médios/agudos),
  limiar adaptativo, dominância de graves contra voz, borda de
  subida, tempo mínimo entre batidas, BPM com suavização/confiança,
  tap tempo, calibração, resolução de reação e avanço automático —
  testável com sinais sintéticos sem microfone. A captura
  (`hooks/useBeat.ts`) só entrega espectro e recebe batidas:
  metrônomo demo, microfone ou linha da mesa com seleção de
  dispositivo e fallback, buffer reutilizado, limpeza de tracks e
  queda do microfone sem derrubar a projeção. A **reação** é por modo
  combinável (luz, halo, partículas, feixes, brilho da palavra) =
  tema × operador × pulso do tema × fator da saída, com padrões que
  preservam o visual aprovado e reação plena só no telão (retorno
  discreto com BPM/compasso opcionais; transmissão/celular
  desligados). A configuração mora em `Settings.audio` sem duplicar
  o legado (`pulseMode`/`bpm`/`sensitivity` seguem autoritativos;
  linha da mesa é um `inputKind`), com migração/clamp, backup v5,
  sync/nuvem tolerantes, coluna JSON e `ProjectionState` v6
  retrocompatível. BPM/compasso da música são referência musical; o
  avanço automático nasce **desligado**, anda só dentro da música no
  modo direto e qualquer ação manual cancela — o operador manda
  sempre, e emergência nunca pulsa.
- **Consequência:** a detecção evolui e é testada sem hardware, e o
  operador calibra para a sala em segundos; em troca, a qualidade
  real continua dependendo de microfone/posicionamento/mesa — a
  homologação no culto (piloto) é quem valida, e os padrões
  conservadores (dominância de graves, saídas discretas, automático
  desligado) protegem o culto até lá.

## D19 — Bíblia: só tradução livre embutida; dados pessoais em Settings.bible

- **Contexto:** a Fase 10 pede Bíblia profissional (busca por
  palavra-chave, favoritos/histórico/listas, comparação de traduções,
  leitura responsiva, versículo do dia) sem violar direitos autorais:
  traduções modernas em pt-BR são protegidas e não podem ser
  embutidas nem baixadas (D3 já tinha escolhido a BLIVRE, CC BY 3.0
  BR). Também não há, neste ambiente, uma segunda tradução livre em
  pt-BR com fonte acessível e licença verificável, nem fonte livre
  estruturada de referências cruzadas.
- **Decisão:** embutida continua só a Bíblia Livre, com crédito sempre
  visível onde o texto aparece (prévia, capítulo, telão, retorno,
  versículo do dia). A arquitetura é multi-tradução: seleção,
  comparação lado a lado só na prévia (telão mostra a escolhida) e
  **importação pelo usuário** em formato documentado
  (`louvorpro-biblia`), com aviso de direitos e crédito/licença
  informados exibidos junto ao texto. O texto importado fica só no
  navegador do operador (como a mídia local de tema, D17); o cadastro
  viaja em `Settings.bible`. Referências cruzadas ficam declaradas
  como pendência até existir fonte livre estruturada — nada é
  inventado. Os dados pessoais (favoritos, histórico
  projetadas/lidas, marcadores, anotações, listas/planos, versículo
  do dia, seleção) moram em `Settings.bible` com saneamento/migração
  tolerantes (histórico antigo de rótulos migra sem perda;
  cliente/aba/backup antigos preservam os dados atuais), backup v6
  (lê v1–v5), coluna JSON `bible` no PostgreSQL e `ProjectionState`
  v7 retrocompatível (responsiva, atual/próximo no retorno,
  versículo do dia no logo). A busca por palavra-chave é progressiva
  por livro (progresso/cancelamento) sobre os JSONs sob demanda —
  primeira busca completa baixa os livros, depois offline pelo cache
  do PWA.
- **Consequência:** o pregador pede qualquer texto e projeta em
  segundos, offline, sem risco de licença; em troca, uma segunda
  tradução depende de o usuário importar um arquivo que ele tem
  direito de usar (e reimportar em outro computador), e referências
  cruzadas esperam fonte livre. Se uma tradução livre verificável
  aparecer, ela entra como embutida sem mudar a arquitetura.

## D20 — Retorno do palco: mensagem isolada por papel e tempo por timestamp

- **Contexto:** a Fase 11 pede um monitor de retorno profissional
  para a banda ler de longe no escuro: frase atual/próxima, seção,
  próximo item, tom/BPM, referências, relógio, cronômetro do
  culto/item com estimativas, contagem e avisos do operador que
  **nunca** podem vazar para telão/transmissão/celular. As saídas da
  Fase 7 já compartilham o mesmo estado ao vivo, então o aviso viaja
  no estado — o risco é uma apresentação futura renderizá-lo na tela
  errada. E relógio/cronômetro/contagem precisam ser iguais em todas
  as janelas, inclusive uma que abra ou recarregue no meio do culto.
- **Decisão:** a mensagem do palco mora em `ProjectionState.stage`
  (v8, retrocompatível lendo v1–v7) com expiração em timestamp
  absoluto e teto de 5 minutos no saneamento; a apresentação só pode
  lê-la pela porta única `stageMessageForRole(state, role, now)`, que
  devolve `null` para qualquer papel que não seja palco — o
  isolamento é regra de lógica pura com teste, não convenção de tela.
  Layout/mensagem/cronômetro são imediatos na resolução ao vivo
  (valem em modo prévia e congelado, como saídas/áudio); o contexto
  do plano segue o conteúdo ao vivo. Todo tempo é derivado de
  timestamp (cronômetro = acumulado + trecho atual; contagem =
  instante final), nunca de mensagens por segundo — reconectar pelo
  handshake da Fase 7 restaura frase, aviso vigente e tempos exatos.
  A configuração (layout salvo da saída palco, mensagens prontas
  editáveis, duração do aviso, o que mostrar) mora em
  `Settings.stageMonitor` com clamp/migração tolerantes e preservação
  via sinal `stageAbsent` (aba/cliente/backup antigos não apagam),
  backup v7 (lê v1–v6) e coluna JSON `stageMonitor` no PostgreSQL
  (migration à mão, nuvem desligada). Mensagem ao vivo e cronômetro
  são do momento: não entram em backup nem sobem para a nuvem. O
  retorno tem apresentação própria de alto contraste (sem o tema do
  telão): tela preta/logo/ocultar não o apagam, e emergência vira
  instrução calma para a banda, nunca erro técnico.
- **Consequência:** o operador conduz a banda sem a congregação ver
  nada, e o retorno se recupera sozinho; em troca, o aviso existe no
  estado compartilhado (protegido pela porta de leitura e pelo teste
  de isolamento — quem criar uma saída nova deve passar por ela) e a
  legibilidade real de longe continua dependendo de monitor/
  posicionamento da igreja, a homologar no piloto.

## D21 — Controle remoto: polling no servidor do app, pareamento com aprovação e operador principal

- **Data:** 2026-12-13 (Fase 12 da evolução).
- **Contexto:** o celular do voluntário/ministro precisa controlar a
  projeção com segurança de primeira ordem: sem autenticação forte o
  remoto é inaceitável, não pode custar serviço pago, precisa
  funcionar na nuvem (Vercel/Neon, ainda desligada) e em servidor
  local na rede da igreja sem internet, e o estado ao vivo mora no
  navegador do operador (o servidor não conhece a frase atual). SSE/
  WebSocket pediriam conexão longa que a hospedagem serverless não
  sustenta bem; expor a projeção a um serviço de terceiros violaria
  custo e LGPD.
- **Decisão:** canal remoto nas **rotas do próprio app**
  (`/api/remoto/*`) com **polling curto** (operador ~0,8s, celular
  ~1,2s, reconexão automática com espera em erro). O celular
  enfileira comandos; só o **operador principal** (uma aba; outra
  acompanha e pode assumir explicitamente, principal sumido é
  substituível) busca, aplica pelos mesmos caminhos do teclado —
  prévia × ao vivo, congelado e emergência locais nunca são
  contornados, e o operador local sempre manda mais — e publica o
  **estado refletido** recortado pelo papel. Pareamento em três
  trancas: **código temporário** de 8 caracteres sem ambíguos
  (≈40 bits, 5 min, uso único, um ativo por vez, rate limit por IP),
  **aprovação explícita** do operador com **papel** (completo, só
  avançar/voltar, só mensagens do palco, somente leitura; padrão de
  menor privilégio) e **sessão com expiração** (1–12h) e **revogação
  imediata** (individual, todas, ou desligando o remoto, que nasce
  desligado/opt-in). Token e código só como SHA-256 com segredo;
  cookie httpOnly `sameSite=lax` e `secure` sob HTTPS (no servidor
  local HTTP da rede da igreja o cookie não pode ser `secure`, senão
  o navegador descarta — rede local confiável é o pressuposto
  declarado, nunca expor o servidor local na internet). Comando tem
  **chave de idempotência + sequência** do dispositivo (retry não
  avança duas vezes, atrasado é recusado), **expira em 20s** na fila
  (nada dispara atrasado quando o operador reabre), é validado por
  schema zod e conferido contra sessão/papel a cada envio; a
  confirmação aplicada/expirada volta no estado refletido. Auditoria
  é a própria tabela de comandos (quem/quando/o quê, retenção de 7
  dias, sem IP/user-agent — LGPD mínima). Dois armazenamentos da
  mesma interface: PostgreSQL/Prisma na nuvem (isolado por conta,
  login obrigatório) e **memória do processo** no servidor local sem
  banco (posse do operador por cookie reivindicada ao ligar;
  reiniciar revoga tudo). Preferência em `Settings.remote` com
  migração tolerante (`remoteAbsent`), backup v8 (dispositivos/
  tokens nunca entram), tabelas `Remote*` + migration à mão (nuvem
  desligada) e `ProjectionState` v9 retrocompatível (resumo de
  dispositivos/último comando, nunca no telão). Sem servidor
  acessível, a interface declara o limite em vez de fingir.
- **Consequência:** o ministro avança do palco com latência de
  polling (~1s até refletir) sem custo nem terceiro, e controle não
  autorizado exige código vigente + aprovação + sessão válida;
  em troca, o remoto depende do servidor ligado e da aba do operador
  aberta/visível (timer de aba oculta é estrangulado pelo navegador),
  o rate limiting é por processo (como o do login, distribuído é da
  Fase 17) e a homologação em rede/celular reais e o culto simulado
  de 2h seguem para o piloto.

## D22 — Transmissão: modos próprios sobre o mesmo estado, captura de janela e isolamento por construção

- **Data:** 2026-12-13 (Fase 13 da evolução).
- **Contexto:** a live precisa de letra legível sem poluir o telão:
  faixa sobre a câmera, tela cheia sem câmera, versículo, aviso e
  espera — alternáveis pelo operador sem afetar congregação nem
  banda, capturáveis no OBS/vMix que a igreja já usa, sem custo, sem
  plugin proprietário e sem guardar chave de transmissão. A mensagem
  do palco (D20) e o histórico jamais podem vazar para a live, e
  fundo transparente "de verdade" depende do método de captura —
  prometer alfa onde a captura entrega preto quebraria a live.
- **Decisão:** a saída `stream` ganha **modos próprios**
  (lower-third configurável; letra + fundo do tema; versículo em
  destaque com queda para letra em tela cheia; aviso/contagem;
  espera com logo/relógio/contagem) sobre o **mesmo estado ao vivo**,
  com núcleo puro em `lib/stream.ts` e apresentação leve separada
  (`StreamStage`, sem pulso/partículas por padrão). Modo,
  configuração e contagem são **comando imediato** do operador
  (valem em modo prévia/congelado, como mensagem do palco); créditos
  da música seguem o conteúdo ao vivo e vêm só do cadastro
  (compositores/artista/CCLI/direitos — nada inventado); referência
  bíblica tem interruptor e o **crédito da licença vai sempre**.
  Emergência/tela preta/ocultar **limpam a live** em qualquer modo.
  O isolamento é **por construção**: `streamViewModel` extrai só o
  que a live pode ver — não há campo para mensagem do palco,
  histórico, remoto ou erro técnico. Áreas seguras por plataforma
  (YouTube/Shorts/Instagram/TikTok) e fundo de vídeo de exemplo
  existem **só na prévia do operador**, com aviso quando a faixa
  invade a zona coberta pela interface da plataforma; proporções
  9:16/1:1/4:5 e chroma azul entram no motor de saídas. Integração
  é **captura de janela/navegador** no OBS/vMix (guia passo a passo
  no USER_GUIDE, resolução recomendada, sem cursor/moldura, segunda
  tela ou mesma máquina), declarando que transparência real depende
  do método — o caminho estável recomendado é fundo sólido da faixa
  + página chroma. Configuração em `Settings.stream` com migração
  tolerante (`streamAbsent`), backup v9 (contagem ao vivo fora),
  coluna JSON + migration à mão (nuvem desligada) e
  `ProjectionState` v10 retrocompatível.
- **Consequência:** a igreja transmite com apresentação profissional
  sem pagar nada nem instalar plugin, e o operador alterna a live
  sem tocar telão/retorno; em troca, a qualidade do recorte depende
  da captura (chroma bem ajustado ou faixa sólida), a janela da
  transmissão precisa existir na máquina do OBS/vMix e a homologação
  com OBS/vMix reais e live de teste segue para o piloto.


## D23 — Offline-first: fila idempotente, mesclagem item a item e modo culto

- **Data:** 2026-12-13 (Fase 14 da evolução).
- **Contexto:** o Wi-Fi da igreja cai no meio do culto e nada pode
  parar nem se perder. Até aqui, a fila offline guardava só o
  snapshot mais recente, o conflito era "última escrita vence" sobre
  o estado inteiro (D6 — edição simultânea em dois aparelhos perdia
  um lado em silêncio), o service worker assumia a versão nova na
  hora (`skipWaiting` na instalação, com reload potencial em uso ao
  vivo), os dados grandes viviam só no localStorage (~5 MB) e
  "offline", "servidor fora" e "nuvem desligada" apareciam como a
  mesma coisa. A nuvem continua desligada (Neon/Vercel são passos do
  David), então a sincronização real precisa nascer pronta e
  testável sem servidor.
- **Decisão:** núcleo puro em `lib/offline.ts`. **Fila de operações
  persistida** (mesma chave de antes, formato antigo migra sem
  perda): ordem, id único por operação (o servidor guarda a última
  aplicada por conta em `SyncState.lastOperationId` + versão
  monotônica — reenvio confirma sem duplicar), retry com backoff
  exponencial com teto de 5 min, coalescência só de operação nunca
  tentada (tentada congela pelo id) e indicador de pendências
  (quantas, desde quando). Sync automática ao reconectar (preferência
  `Settings.sync`, desligável) + manual sob demanda. **Conflitos:**
  metadados versionados (`SyncMeta`: aparelho, base comum e
  impressões digitais de conteúdo por item) permitem mesclagem item
  a item contra a base — músicas diferentes mesclam sozinhas; mesmo
  item dos dois lados (ou exclusão × edição) vira conflito para o
  operador escolher em pt-BR (manter minha / usar a outra / mesclar
  = edição mais recente do item), nunca sobrescrita silenciosa;
  servidor responde 409 com o snapshot atual quando a base está
  desatualizada por outro aparelho; entre abas, a mesma detecção
  contra o último estado compartilhado. Cliente antigo sem
  metadados segue no comportamento anterior, com `syncAbsent`
  preservando a configuração local (backup v10 lê v1–v9; fila,
  histórico, metadados e modo culto são do aparelho e nunca sobem).
  **Armazenamento:** dados grandes (biblioteca, cultos, preferências,
  mídia de temas/logo, traduções importadas, fila) ganham espelho
  durável no IndexedDB (`lib/platform/idb.ts`) com migração planejada
  sem perda (só local copia, só espelho restaura, divergência vence o
  mais recente conhecido e sem marca o local vence), escrita
  coalescida, restauração na abertura sem atropelar edição ao vivo e
  fallback gracioso sem IndexedDB; a leitura do culto continua
  síncrona no localStorage. Uso de espaço visível
  (`navigator.storage` quando disponível) e limpeza só de caches
  antigos do próprio app. **PWA:** cache versionado `louvorpro-v6`
  com shell completo (operador, 4 saídas, remoto, plano), "Preparar
  para offline" baixando shell + 66 livros, e atualização segura —
  versão nova instala e espera; banner discreto fora do culto,
  aplicar só com confirmação, nunca reload forçado. **Estado de
  conexão honesto** (online × offline × servidor inacessível × nuvem
  desligada × sem conta), última sincronização, histórico de
  sincronizações/erros em linguagem simples e **modo culto** local:
  trava atualização e avisos intrusivos durante o uso ao vivo
  (conflito espera sair dele), com indicador discreto; erro de
  armazenamento e projeção caída continuam visíveis. Coluna JSON
  `sync` + metadados em `SyncState` no PostgreSQL (migration à mão,
  nuvem desligada). `ProjectionState` segue v10: saída nenhuma mostra
  estado de sync, então não há campo novo para versionar.
- **Consequência:** o culto inteiro roda offline depois do preparo e
  nenhuma alteração se perde ao fechar o navegador ou cair a rede;
  em troca, a mesclagem de preferências é do bloco inteiro (não campo
  a campo), "mesclar" num item conflitante fica com a edição mais
  recente daquele item (escolha explícita, declarada na interface),
  o espelho IndexedDB é cópia de segurança e não a leitura primária
  (promover a leitura assíncrona é evolução futura, sem risco para o
  culto), e a sincronização real entre aparelhos, o culto simulado
  de 2h offline e a homologação em aparelhos reais seguem para
  quando a nuvem for ligada e para o piloto; CI aguarda permissão de
  workflows e `npm audit` segue 403 neste ambiente.

## D24 — Banco profissional: adapter do Prisma 7, isolamento auditado e multi-igreja preparado sem cobrança

- **Data:** 2026-12-13 (Fase 15 da evolução).
- **Contexto:** doze migrations escritas à mão (Fases 3–14) nunca
  validadas contra banco real, nuvem desligada e o risco de ligar o
  Neon e descobrir o problema no culto. A auditoria comparou schema
  × migrations × consultas reais (`lib/server/*`, `app/api/*`) e
  achou: (1) o Prisma 7 exige driver adapter — `new PrismaClient()`
  sem `@prisma/adapter-pg` quebraria em runtime na primeira
  consulta; (2) frases/itens gravavam um a um e o setlist fazia uma
  consulta por música, dentro de transação com timeout padrão de
  5 s — sincronizar a biblioteca inteira no Neon estouraria no
  meio; (3) faltava unicidade de `clientId` dentro do pai e índices
  de limpeza/retenção; (4) erro de banco vazava como 500 cru, sem
  linguagem simples; (5) não havia health check, verificação de
  integridade, seed seguro nem procedimento de backup do banco.
  O histórico de migrations, em si, estava consistente: banco vazio
  sobe do zero em ordem, sem divergência de tabela/coluna.
- **Decisão:** núcleo puro em `lib/database.ts` (paginação, tradução
  de erro para pt-BR sem vazar host/SQL, leitura segura da
  DATABASE_URL, guarda do seed, auditoria saneada, health check,
  resumo de integridade). Runtime com adapter `pg`, pool pequeno
  com timeouts e pacotes externos ao bundle; escritas em lote
  (`createMany`/`deleteMany`), transação do snapshot com 30 s,
  paginação opt-in na biblioteca e erro amigável em todas as rotas
  da API. Isolamento reforçado: escrita por id interno repete o
  `userId` no filtro (defesa em profundidade), e a limpeza global
  de retenção do remoto é declarada no código. Modelagem final:
  `Church`/`ChurchMember` + `churchId` anulável em música/culto
  como **preparação** multi-igreja — nenhuma consulta usa ainda,
  isolamento continua por conta, sync/snapshot e clientes antigos
  intactos, nenhuma cobrança (papéis são a Fase 16, planos a 22) — e
  `AuditLog` de melhor esforço (nunca derruba a ação principal).
  JSON continua onde o bloco é preferência versionada; sem `CHECK`
  no banco (Prisma não expressa no schema; validação é na borda).
  Operação: `GET /api/health`, `db:check` somente leitura
  (contagens, órfãos, vazamento entre contas), seed só de
  desenvolvimento com travas (recusa produção sempre), dump
  PostgreSQL com procedimento de restauração, e guia completo de
  ativação Neon/Vercel em `docs/DATABASE.md`. Migration nova
  aditiva, sem reescrever histórico publicado nem apagar dado.
- **Consequência:** ligar a nuvem vira seguir o guia e conferir com
  health check + `db:check`, em vez de estrear código não auditado;
  em troca, a validação contra PostgreSQL real continua pendente
  (rede bloqueia `prisma generate`/`migrate` neste ambiente e não
  há PostgreSQL descartável aqui) — primeira execução das
  migrations e teste de restauração de dump acontecem ao ligar o
  Neon, em banco de teste, declarados no guia. Retenção de backup
  e restauração guiada fecham na Fase 19; CI aguarda permissão de
  workflows e `npm audit` segue 403 neste ambiente.

## D25 — Conta completa e igreja/equipe com permissões no servidor, sem provedor contratado e sem quebrar o sync pessoal

- **Data:** 2026-12-13 (Fase 16 da evolução).
- **Contexto:** a conta era só e-mail/senha com sessão de 30 dias —
  sem confirmação, sem recuperação, sem revogar aparelho — e a
  preparação multi-igreja da Fase 15 (`Church`/`ChurchMember`,
  `churchId` anulável) não tinha uso. O sync/snapshot é por conta e
  substitui o estado inteiro: dado compartilhado gravado como se
  fosse pessoal seria apagado na próxima sincronização de quem
  cadastrou. Segurança/LGPD são prioridade do David; nenhuma
  despesa nem conta em serviço pode ser criada pelo agente.
- **Decisão:** núcleo puro em `lib/accounts.ts` (papéis
  administrador/operador/editor de biblioteca/somente leitura,
  matriz de permissões, política de senha nova, tokens/convites de
  uso único com expiração, bloqueio progressivo, leitura da
  configuração do provedor, slug, rótulo grosseiro de aparelho).
  Conta completa: confirmação (48h), recuperação (1h, resposta
  genérica, encerra todas as sessões), troca de senha (encerra os
  outros aparelhos) e de e-mail com reverificação no endereço
  novo; sessões listáveis/revogáveis por aparelho e "sair de
  todos". **Contas existentes nascem verificadas na migration** e
  o login aceita a senha antiga (política nova só para senha
  nova) — ninguém fica trancado fora. **E-mail só pelo provedor
  que o David configurar por variáveis de ambiente** (Resend via
  API HTTP ou webhook próprio/ponte SMTP, `lib/server/email.ts`);
  sem provedor, o app declara o limite, conta e modo local seguem
  completos e a confirmação não é exigida; com provedor, é exigida
  só para criar igreja/convidar. Igreja/equipe: criar, convidar
  por código/link de uso único com papel/expiração/e-mail
  opcional, aceitar/recusar, mudar papel, remover/sair e
  transferir administração em transação, com a última
  administração protegida. **Permissão é conferida no servidor em
  toda rota de igreja** (`requireChurchPermission`): sem vínculo
  404 (não vaza existência), sem permissão 403; somente leitura
  não altera biblioteca nem plano. Dados compartilhados vivem nas
  mesmas tabelas com `churchId` e `clientId` prefixado pela
  igreja; o escopo pessoal filtra `churchId: null` em toda
  leitura/escrita, então o snapshot pessoal nunca apaga/vaza o
  compartilhado e clientes antigos/modo local não mudam.
  Auditoria de conta/equipe no `AuditLog` existente. Migration
  aditiva (`AccountToken`, `ChurchInvite`, colunas em
  `User`/`Session`), cache do PWA `louvorpro-v7`.
- **Consequência:** a igreja ganha equipe de verdade com papéis
  seguros e a conta fica completa sem contratar nada; em troca, o
  compartilhado é acessado pelas rotas/painel da equipe e **a
  mesclagem automática da biblioteca da igreja no snapshot do
  operador fica como evolução futura declarada** (sync
  compartilhado é mudança grande e arriscada para fazer junto);
  e-mail real depende do provedor que o David configurar e a
  nuvem continua desligada (Neon/Vercel são passos dele), sem
  teste contra banco real neste ambiente; rate limit segue por
  processo (distribuído é a Fase 17, junto de headers/CSP e
  direitos LGPD de exportação/exclusão); CI aguarda permissão de
  workflows e `npm audit` segue 403 neste ambiente.

## D26 — Segurança por padrão e LGPD executável sem serviço pago nem quebrar o culto

- **Data:** 2026-12-13 (Fase 17 da evolução).
- **Contexto:** segurança e LGPD são preocupação de primeira ordem
  do David. A base das Fases 1–16 já era forte (bcrypt, tokens só
  como hash, matriz de permissões no servidor, isolamento
  `churchId: null`, zod em toda rota, headers da Fase 1), mas o
  rate limit era só em memória do processo e não cobria escrita,
  o link de e-mail confiava na origem da requisição, a CSP
  bloqueava a mídia externa que o produto aceita, o service worker
  cacheava URL com token e não existiam direitos LGPD executáveis
  (exportação, exclusão, página de privacidade, retenção).
- **Decisão:** auditoria completa registrada em `SECURITY.md`
  (nenhum achado crítico/alto; médios e baixos corrigidos com teste
  de regressão). Núcleos puros `lib/security.ts` e
  `lib/privacy.ts`. Headers por classe de rota — administrativo
  não emoldurável, projeção incorporável só pela própria origem
  (captura OBS/vMix é navegação de topo e não muda), API sem cache
  e CSP fechada; mídia externa https/http declarada, sem
  `upgrade-insecure-requests` para não quebrar o servidor local.
  Proxy CSRF/tipo/teto nas mutações da API. Rate limit distribuído
  no PostgreSQL (`RateLimitBucket`, incremento atômico, chave
  hasheada sem IP/e-mail em claro) com reserva em memória sem
  banco, cobrindo autenticação, pareamento, convites, escrita,
  exportação e exclusão. Link de e-mail só sobre `APP_URL` segura
  ou rede local — produção sem `APP_URL` não envia e declara.
  LGPD: página `/privacidade`, inventário único em
  `lib/privacy.ts`, exportação JSON completa sem segredo, exclusão
  com confirmação forte e 30 dias de graça cancelável (purga
  preguiçosa preserva a equipe), retenção definida com limpeza
  oportunista, aceite versionado e encarregado por ambiente.
  Migration aditiva (`RateLimitBucket`, colunas em `User`), cache
  do PWA `louvorpro-v8`, nenhuma dependência nova.
- **Consequência:** o produto fica seguro por padrão e com
  direitos do titular funcionando sem intermediário, sem custo e
  sem tocar no fluxo do culto (escrita generosa, modo local
  intacto, cliente antigo compatível). Em troca, ficam declarados:
  nuvem desligada e migration sem teste contra PostgreSQL real,
  `npm audit` 403 neste ambiente, sem pentest externo, CI
  aguardando permissão de workflows, purga/retenção preguiçosas
  sem processo agendado e o checklist jurídico pré-lançamento
  (controlador, DPO, bases legais do dado sensível, operadores e
  transferência internacional, menores, termos) como decisão do
  David em `docs/PRIVACY.md`.

## D27 — Desempenho é do aparelho, acessibilidade é do produto

- **Data:** 2026-12-13 (Fase 18 da evolução).
- **Contexto:** o LouvorPro roda em computador de igreja (hardware
  fraco, Wi-Fi instável) com telão animado e operador voluntário.
  Medido antes: chunk do operador com 255.506 B (tudo junto —
  Bíblia, temas, transmissão, equipe), busca em biblioteca de
  2.000 músicas a ~110 ms por tecla, efeitos caros sempre ligados
  (blur grande, grão com mix-blend, filter no fundo a cada frame
  do pulso) e atalhos que roubavam tecla das abas/botões focados.
- **Decisão:** medir antes de otimizar e registrar os números
  (`docs/PERFORMANCE.md`). Painéis fora do caminho crítico viram
  chunks sob demanda com erro claro offline; o preparo offline
  pré-carrega todos e o service worker guarda os estáticos do
  shell (cache `louvorpro-v9`, regra de token da Fase 17 intacta).
  Modo de desempenho (auto/completo/equilibrado/leve) guardado só
  neste computador — não sincroniza nem entra no backup, porque
  hardware não é dado da igreja — com o nível resolvido no estado
  da projeção v11 como comando imediato; completo reproduz o
  visual aprovado e `prefers-reduced-motion` manda por cima.
  Busca com índice memoizado e listas incrementais. Acessibilidade
  WCAG 2.2 AA como alvo com contraste calculado/testado, guarda de
  atalhos pura, skip link, aria-live da troca do telão e alvos de
  44px (`docs/ACCESSIBILITY.md`).
- **Consequência:** operador abre ~60% mais leve e busca fica
  instantânea mesmo com biblioteca grande, sem mudar o visual de
  quem tem computador bom e sem quebrar o offline. Em troca: o
  total de JS sobe ~10% (duplicação entre chunks sob demanda,
  declarado), o automático depende de sinais aproximados do
  navegador (a escolha manual sempre vence) e fluidez/leitor de
  tela reais só homologam no piloto — checklist manual registrado,
  sem afirmar o que não foi testado.

## D28 — Backup é do operador, ponto local é rede contra engano, nada sai sem ação dele

- **Data:** 2026-12-14 (Fase 19 da evolução).
- **Contexto:** o backup JSON manual e a lixeira já existiam, mas
  importar substituía tudo com um `confirm` genérico, sem
  pré-visualização, sem soma de verificação (arquivo truncado no
  pendrive só era descoberto na restauração), sem mesclagem, sem
  lembrete e sem rede de segurança antes de operação destrutiva.
  Fechar o navegador no meio do culto perdia item/frase. A Fase 15
  documentou o dump do banco e a Fase 17 a exportação LGPD — três
  camadas que não podiam virar três caminhos duplicados.
- **Decisão:** backup completo **v11** em JSON aberto com `kind`,
  versão, data, origem e soma FNV-1a 64 sobre JSON canônico
  (integridade contra corrupção/adulteração acidental — declarada
  como não-assinatura e não-criptografia); v1–v10 importam com
  aviso e migração tolerante (`backupAbsent`, mesmo padrão das
  Fases 10–14, coluna JSON `backup` com migration aditiva).
  Importar/restaurar tem **pré-visualização** e escolha
  **mesclar sem duplicar** (versão mais nova vence, duplicada por
  título+intérprete não repete, remapeamento de itens, Bíblia une
  por id, preferência local continua) ou **substituir**. Antes de
  importar/restaurar, esvaziar lixeira, excluir culto e atualizar
  o app, nasce um **ponto de restauração local** (backup completo
  serializado, retenção por quantidade configurável + teto de
  tamanho, sem duplicar estado igual, espelho IndexedDB).
  **Lembrete configurável** fora do modo culto, com adiamento;
  último export, pontos e **sessão do operador interrompida**
  (culto/item/música/frase, validade 12h) são só deste navegador e
  nunca entram em backup/nuvem — restaurar não finge backup feito
  aqui nem traz ponto de outro computador. Parciais (biblioteca,
  culto, tema) ganham soma e entra o pacote **só temas**, sempre
  mesclando sem sobrescrever. Guia único em `docs/BACKUP.md`
  alinhando backup do operador × exportação LGPD do titular × dump
  do mantenedor, sem duplicar caminho. Nenhuma dependência nova,
  nenhum serviço pago, nenhum dado enviado sem ação do usuário.
- **Consequência:** o operador exporta num clique com lembrete,
  confere o arquivo antes de trocar qualquer coisa, mescla sem
  duplicar, volta atrás de engano pelo ponto local e retoma o
  culto interrompido onde parou. Em troca, ficam declarados: sem
  backup automático para nuvem externa (depende de serviço que o
  David escolher/configurar), soma não prova autoria nem esconde o
  conteúdo (arquivo legível pede lugar seguro), ponto local morre
  com os dados do site/disco, nuvem desligada e migration sem teste
  contra PostgreSQL real, CI aguardando permissão de workflows e
  `npm audit` 403 neste ambiente.

## D29 — Desktop é o mesmo front em casca Tauri, modo local completo, nuvem declarada

- **Data:** 2026-12-14 (Fase 20 da evolução).
- **Contexto:** a D1 prometeu Windows via Tauri depois da validação
  web; as Fases 1–19 entregaram operador, saídas, Bíblia, temas,
  offline e backup sobre adaptadores de plataforma (D11). Faltava o
  programa instalável para o computador da igreja — offline de
  verdade, segundo monitor sob controle e sem depender de navegador
  aberto — sem reconstruir o produto nem regredir a web.
- **Decisão:** Tauri v2 como casca do **mesmo front-end**:
  exportação estática do Next só no build desktop
  (`LOUVORPRO_DESKTOP=1` no `next.config.ts`; web idêntica, headers
  só na web), montada por `scripts/desktop-front.mjs` a partir de
  cópia temporária **sem `app/api/**` e sem `proxy.ts`** (não há
  servidor local; nada é apagado no repositório). Desktop é **modo
  local completo offline**; conta/sync/equipe/remoto dependem da
  nuvem quando ela existir, pela base configurável
  `NEXT_PUBLIC_LOUVORPRO_API_BASE` (sem segredo) com degradação
  declarada na interface — e o limite do cookie de sessão
  cross-origin documentado em vez de improvisado. Adaptador em
  `lib/platform/desktop.ts` (lógica pura em `lib/desktop.ts`):
  janelas nativas por saída (`projecao-*`), monitores/tela cheia,
  diálogo nativo de arquivo no caminho de backup, atalhos globais
  opt-in desligados por padrão; na web tudo degrada para o
  comportamento atual. Canal entre janelas ganha transporte por
  eventos do Tauri além de BroadcastChannel/reserva (deduplicado por
  seq/sessão). Casca Rust mínima sem comando customizado, instância
  única, identifier estável `app.louvorpro.desktop` (trocar orfana
  dados), CSP restritiva com `connect-src` só `'self'`+`ipc:` e
  capabilities mínimas por janela (projeção só canal de eventos).
  Instalador NSIS por usuário em pt-BR + MSI, WebView2 via
  `downloadBootstrapper` com trade-off declarado. **Sem updater
  publicado, sem endpoint inventado, sem certificado pago e sem
  loja** — assinatura/atualização são despesa e decisão do David.
  Guia completo e checklist de homologação em `docs/DESKTOP.md`.
- **Consequência:** a igreja ganha programa instalável offline com
  projeção em janela nativa no monitor certo, e a web segue
  intocada. Em troca, ficam declarados: sem Windows/Rust no
  ambiente de implementação, instalador/WebView2/monitores/
  desempenho/assinatura **não homologados** (Rust escrito pela API
  do Tauri v2, sem compilar; checklist em `docs/DESKTOP.md` é o
  critério de aceite), conta no desktop esperando a nuvem e o
  desenho de sessão cross-origin, diálogo nativo só no backup por
  enquanto, SmartScreen sem assinatura, CI Windows aguardando
  permissão de workflows e `npm audit` 403 neste ambiente.

## D30 — Homologação é roteiro executado e registrado, não teste verde

- **Data:** 2026-12-14 (Fase 21 da evolução).
- **Contexto:** 414 testes provavam as regras sobre a lógica pura,
  mas nenhum equipamento real tinha sido tocado: bumbo, projetor,
  retorno de palco, celular na rede da igreja, OBS/vMix, Windows,
  Neon real, leitor de tela e computador fraco continuavam sem
  homologação. Sem critério escrito, "pronto" viraria opinião e a
  Fase 22 (SaaS) poderia começar sobre uma base não provada.
- **Decisão:** separar formalmente três estados — **provado** por
  teste automatizado, **depende do piloto** e **depende de decisão
  do David** — e transformar o piloto em roteiro executável
  (`docs/PILOT.md`): 9 blocos em ordem prática, cada um com
  preparação, passos, critério de sucesso (duas aprovações),
  registro de problema e plano B durante o culto. Recurso sem
  bloco aprovado fica desligado no culto real; o uso básico na
  igreja do David exige projetor, palco e offline de 2h aprovados,
  restauração testada em instalação limpa e um culto real sem
  incidente visível; outras igrejas exigem ainda nuvem homologada,
  CI verde, instalador e e-mail reais e uma igreja externa usando.
  A suíte ganha os cenários que o ambiente permite simular (culto
  completo, queda de internet, fechar/reabrir, restaurar, parear)
  e a matriz de compatibilidade antiga (backup/projeção v1–v10),
  sem inflar número com teste vazio. Problema achado no piloto vira
  teste de regressão antes da correção.
- **Consequência:** ninguém — nem o agente, nem o David — precisa
  adivinhar o que falta provar: está tabelado. Em troca, fica
  declarado que nenhum bloco foi executado ainda, o CI aguarda
  permissão de workflows, integração da API/E2E dependem de nuvem
  e navegador no CI, e `npm audit` segue 403 neste ambiente.


## D31 — Letra no celular: página pública somente leitura, snapshot único e QR local

- **Data:** 2026-12-17 (pedido do David; exceção autorizada à regra de
  estabilização, sem retomar a Fase 22).
- **Contexto:** a congregação quer acompanhar no próprio celular a
  letra que está no telão, na mesma rede Wi-Fi da igreja, sem instalar
  nada e sem conta. Isso abre uma superfície pública nova num sistema
  que até aqui só tinha operador, palco, transmissão e remoto
  pareado — dezenas de leitores simultâneos, celular fraco, Wi-Fi
  instável e o risco óbvio de vazar o que não é público (mensagem do
  palco, plano, biblioteca, dados da equipe).
- **Decisão:**
  - **Página pública `/acompanhar`**, somente leitura, sem conta e
    sem instalação: frase atual destacada, próxima visível, anterior
    esmaecida, rolagem automática suave, fonte ajustável, tema
    escuro, `aria-live` educado, alvos de toque de 44px e
    reduced-motion respeitado. Wi-Fi instável tem estado honesto:
    reconectando esmaece com aviso; sem conexão esconde a letra —
    nunca letra velha como se fosse a atual. Operador fora do ar
    vira "aguardando", emergência vira mensagem neutra, tela preta
    vira estado neutro.
  - **Estado público em lista branca** (`lib/follow-along.ts`):
    derivado do estado ao vivo (nunca da prévia) por uma função que
    só copia campos públicos — letra, Bíblia com crédito, aviso,
    contagem, espera — e revalidado por schema no servidor, que
    descarta qualquer campo fora da lista. Isolamento provado por
    teste no mesmo padrão da transmissão: mensagem do palco, plano,
    remoto e biblioteca não entram no JSON público. Mídia do plano
    nunca envia arquivo nem referência.
  - **Transporte leve coerente com a arquitetura:** polling curto
    (1,5s) com versão/ETag e resposta 304 — sem SSE/WebSocket, que
    não combinam com a hospedagem serverless da nuvem. Um snapshot
    por sala, muitos leitores: o corpo é serializado uma vez por
    versão e servido igual para todos; payload típico de frase fica
    abaixo de 600 bytes (medido em teste). Teto de 300 leitores
    simultâneos por sala com degradação graciosa (quem já lê
    continua; novo leitor acima do teto recebe aviso), rate limit
    por leitor e contagem efêmera em memória — na nuvem com várias
    instâncias, o teto vale por instância.
  - **Dois modos, como o remoto:** local (servidor na rede da
    igreja, sala única em memória, endereço `/acompanhar`, só com
    opt-in explícito `LOUVORPRO_ACOMPANHAR_LOCAL=1` ou o opt-in do
    remoto já ligado — nunca exposição pública acidental) e nuvem
    (operador logado, sala por conta em PostgreSQL, endereço
    `/acompanhar?sala=<token>` com token público rotacionável que
    não expõe o usuário). Query em vez de rota dinâmica para não
    quebrar a exportação estática do desktop; no desktop sem API a
    página declara indisponível. `APP_URL` configurada vence;
    senão vale a origem do operador, com aviso quando ela é
    `localhost` (o QR apontaria para o próprio celular).
  - **Código curto opcional** de 6 dígitos, derivado no servidor
    (HMAC de segredo + sala + versão do código, nunca guardado em
    claro), com sessão pública em cookie httpOnly revogável:
    desligar, girar código, girar endereço ou alternar a exigência
    revoga as sessões anteriores e corta a leitura na hora. Entrada
    com código tem rate limit por IP e por sala e resposta genérica
    que não revela se a sala existe. Nenhum dado pessoal do público
    é coletado: leitor é um id efêmero de aba, sem analytics.
  - **QR code gerado localmente** (`lib/qr.ts`), sem dependência
    nova e sem API externa: codificador próprio (byte/UTF-8,
    correção M, versões 1–10, até 213 bytes). Conferido na
    implementação contra biblioteca de referência (matriz idêntica
    na versão 10) e decodificado por leitor real (OpenCV) fora da
    suíte; dentro da suíte, prova estrutural + decodificação
    independente com síndrome Reed–Solomon zerada. Endereço longo
    demais mostra link copiável em vez de QR quebrado.
  - **QR no telão opcional e desligado por padrão:** só no telão
    principal, só entre músicas (logo/ocultar), nunca sobre letra,
    emergência ou tela preta, nunca em palco/transmissão/celular.
    O resumo viaja no estado de projeção v12 (campo opcional,
    retrocompatível) e a preferência segue o padrão `followAbsent`
    de backup/sync/aba antiga.
  - **Migration aditiva** (`20261217010000_letra_no_celular`):
    tabela `FollowRoom` e coluna JSON `followAlong` em
    `UserSettings`, com o guardião schema × migrations verde. O
    estado público da nuvem vive nessa tabela (um snapshot por
    conta); no local, só em memória.
- **Consequência:** a congregação acompanha sem custo de serviço e
  sem pesar no computador da mesa, com a superfície pública isolada
  por construção e desligável na hora. Limites declarados: sem
  teste com dezenas de celulares reais na rede da igreja (bloco 10
  do piloto, ainda não executado); nuvem desligada — endereço
  público depende dela ou do servidor local na rede; CI aguardando
  o David publicar o workflow; `npm audit` segue 403 neste
  ambiente.

## D32 — Busca de música online: LRCLIB direto do navegador, importar é revisar

- **Data:** 2026-12-17 (pedido do David).
- **Contexto:** cadastrar louvor colando a letra funciona, mas é o
  passo mais lento para música nova. A alternativa de baixar letra de
  site qualquer é scraping — frágil e sem permissão. A LRCLIB
  (lrclib.net, documentação conferida em 2026-12-17) é um banco
  aberto e gratuito de letras com API pública: sem chave, sem conta,
  sem custo, CORS aberto, `GET /api/search` com `q` ou
  `track_name`/`artist_name`, máximo de 20 resultados, campos
  título/artista/álbum/duração/letra (pura ou sincronizada)/
  instrumental, identificação do cliente pedida (`User-Agent`, ou
  `X-User-Agent` no navegador) e rate limit por IP com `429` +
  `Retry-After`. Isso muda a regra antiga "o produto não busca letra
  fora" (D9/D14) para uma exceção nomeada e pontual.
- **Decisão:**
  - **Chamada direta do navegador do operador, sem proxy do
    servidor.** Proxy centralizaria todas as igrejas num IP só
    (rate limit estourado para todo mundo junto), exigiria rota
    autenticada nova e não funcionaria no desktop (exportação
    estática, sem API própria) nem faria sentido no servidor local.
    Direto funciona nos três modos — local, nuvem e desktop — e o
    limite por IP fica por igreja. O preço é um único host nomeado
    no `connect-src` da classe administrativa e do desktop
    (`https://lrclib.net`); projeção e API seguem fechadas, nenhum
    outro host externo entra. Identificação pelo `X-User-Agent`
    documentado (`LouvorPro v0.1.0 (...)`), já que o navegador não
    deixa editar `User-Agent`. Registro de app na LRCLIB (limite
    maior) é opcional e fica para depois — sem conta/chave agora.
  - **Importar é revisar, nunca salvar direto.** O resultado vira
    rascunho (título, artista, álbum, duração e letra dividida em
    frases/seções pelas regras do cadastro manual) e abre no editor
    existente; só entra na biblioteca quando o operador salva.
    Prévia da letra antes, duplicada avisada com escolha (abrir
    existente ou importar mesmo assim), instrumental/sem letra não
    importa. Seção só quando o texto traz cabeçalho explícito
    (`[Verso]`, `Chorus:`); bloco repetido sem cabeçalho não ganha
    rótulo inventado.
  - **Origem registrada sem modelo novo:** `lyricsSource` ganha
    "LRCLIB (lrclib.net) — importada em <data>", visível na lista da
    biblioteca, no editor e na exportação em texto, e o histórico da
    música registra a importação. Campo já existia em
    local/backup/sync/nuvem — nenhuma migration, retrocompatível com
    aba antiga. É importação pontual de uma música por vez pelo
    operador; o app não redistribui acervo nem grava letra de
    terceiros no repositório (testes usam textos fictícios).
  - **Robustez e honestidade de estado:** timeout de 12s,
    cancelamento, debounce na digitação, cache curto em memória
    (5 min), intervalo mínimo entre buscas reais, pausa honrando
    `Retry-After` em 429/503 com contagem na tela, sanitização total
    (HTML/script da fonte vira texto puro), tetos de tamanho
    (consulta, 20 resultados, letra, corpo da resposta) e estados
    nomeados: buscando, sem resultado, sem internet, fonte fora do
    ar, limite com espera. Sem internet a busca avisa e o cadastro
    manual segue intacto; música importada funciona offline; a
    busca nunca bloqueia o culto.
  - **Privacidade declarada:** o termo digitado (nome/artista) e o IP
    da máquina do operador vão para a LRCLIB quando ele busca —
    inventário em `lib/privacy.ts`, página `/privacidade` (versão
    2026-12-17), `docs/PRIVACY.md` e `SECURITY.md`. Nada passa pelo
    servidor do LouvorPro e nenhuma busca acontece sem o operador
    digitar.
- **Consequência:** música nova entra em minutos com revisão humana
  obrigatória, sem custo, conta ou chave. Limites declarados: nem
  toda música está na LRCLIB e a letra pode vir errada ou de outra
  versão (a revisão é do operador, inclusive direitos autorais/CCLI,
  que a fonte não informa); idioma nasce pt-BR e pode precisar de
  ajuste; sem homologação com a fonte real na rede da igreja (bloco
  11 de `docs/PILOT.md`); a suíte testa com fonte simulada, sem rede.
  Verificação manual fora da suíte em 2026-12-17: a consulta de
  exemplo da documentação respondeu o array com os campos
  documentados (duração pode vir decimal; o cliente arredonda) —
  nenhuma letra de terceiros foi gravada no repositório.

### Adendo à D32 (2026-12-17) — Vagalume como fonte padrão, LRCLIB como alternativa

- **Contexto:** pedido do David no mesmo dia: Vagalume em destaque
  (acervo brasileiro), LRCLIB continua. Documentação oficial do
  Vagalume conferida em 2026-12-17
  (https://api.vagalume.com.br/docs/letras/ e índice
  https://api.vagalume.com.br/docs/): exige chave de API própria e
  gratuita (auth.vagalume.com.br/settings/api/), CORS permitido no
  navegador, `GET /search.php?art=&mus=&extra=alb&apikey=` com
  `type` exact/aprox/song_notfound/notfound, `art{name,url}`,
  `mus[]{id,name,lang,url,text,translate[],alb{name,year}}`, códigos
  de idioma 1–9/999999, captcha de rate limit
  `{captcha:true, serial, captcha_img}` com continuação via
  `serial`+`udig`, e termos: uso acompanhando o link para o conteúdo
  no Vagalume, sem transferir direitos de exibição. **Divergência
  registrada:** a página "Buscas em geral" (busca por termo/trecho)
  consta do índice, mas não pôde ser lida na documentação acessível
  nesta data (sem link extraível, não indexada) — nenhum endpoint de
  termo é usado sem confirmação documental. Consequência: no
  Vagalume a busca é artista + música (o `search.php` documentado,
  `mus` opcional na doc mas sem ele não há candidato); termo solto
  continua na LRCLIB, e a tela diz isso. Sem scraping.
- **Decisão:**
  - **Seletor de fonte, Vagalume padrão/destaque**, mesmo fluxo da
    D32: resultados, prévia, importar vira rascunho no editor,
    duplicada avisa, origem registrada —
    `lyricsSource` = "Vagalume (vagalume.com.br) — importada em
    <data> — <link da música>" (tradução importada declara
    "tradução (<idioma>)" e usa o link dela). O link também aparece
    no resultado e na prévia ("Ver no Vagalume"), cumprindo o termo
    do link. Exact/aprox tratados (aprox marcado "confira");
    tradução é opção separada com prévia/importação próprias, nunca
    misturada ao original; álbum/ano via `extra=alb`; idioma mapeado
    dos códigos da API para o campo `language` da música.
  - **Chave só no aparelho:** campo de configuração no painel com
    link e passo a passo para criar a chave gratuita e botão
    remover. Guardada em chave de armazenamento própria do aparelho
    (`louvorpro.vagalume-api-key.v1`, DEVICE_STORAGE_KEYS, sem
    namespace de conta), fora de Settings, backup exportado, fila/
    snapshot de sync, nuvem, exportação e espelho IndexedDB —
    provado por teste com chave fictícia. Nunca no código-fonte,
    nunca em log, nunca exibida de volta, nunca ecoada em mensagem
    de erro e nunca como chave do cache em memória. Limite honesto:
    quem acessa o navegador do aparelho pode lê-la; é chave pessoal,
    gratuita e revogável no Vagalume. Sem chave: estado honesto
    orientando criar, LRCLIB segue funcionando. Chave
    malformada/recusada (401/403 ou erro declarado): mensagem clara
    sem expor a chave.
  - **Captcha resolvido na tela:** imagem (URL só aceita de
    `www.vagalume.com.br`, como a doc manda usar a URL informada) +
    campo dos números; continuar repete a mesma busca com
    `serial`+`udig`. Captcha sem imagem/serial utilizável vira pausa
    honesta com orientação (aguardar ou usar a LRCLIB), sem inventar
    requisição.
  - **Robustez igual à LRCLIB, estado separado por fonte:** timeout
    de 12s, cancelamento, debounce, cache curto de 5 min, intervalo
    mínimo, pausa por `Retry-After`, sanitização total, link só do
    domínio da fonte, tetos de tamanho. CSP ganha
    `https://api.vagalume.com.br` só no `connect-src`
    administrativo/desktop (imagem do captcha já cabe no
    `img-src https:`); projeção e API seguem fechadas. Privacidade:
    termo, IP e chave vão ao Vagalume quando essa fonte é usada —
    inventário atualizado.
- **Consequência:** o louvor brasileiro acha mais fácil, sem custo
  para o produto e sem a chave sair do aparelho. Limites declarados:
  sem busca por termo/trecho no Vagalume (endpoint não confirmado na
  doc acessível); nem toda música está lá e a letra pode vir errada
  ou de outra versão — revisão obrigatória, direitos/CCLI da igreja;
  sem homologação com a fonte real e chave real na rede da igreja
  (bloco 11 de `docs/PILOT.md` atualizado); a suíte testa com fonte
  simulada, textos e chave fictícios, sem rede.

## D33 — Biblioteca de mídia local: imagem do computador no telão, arquivo só neste aparelho

- **Data/contexto:** 2026-12-17, pedido do David: colocar imagem do
  computador e deixá-la congelada no telão. Antes, item de imagem do
  plano só aceitava URL http(s); referência local mostrava "mídia não
  carregada". Exceção nomeada ao congelamento de funcionalidades,
  como D31/D32; Fase 22 segue interrompida.
- **Decisão:**
  - **Biblioteca na aba Mídia** (operador): enviar PNG/JPG/WebP do
    computador (botão ou arrastar-e-soltar, várias de uma vez),
    miniatura, nome, tamanho/dimensões, busca, renomear, excluir com
    aviso de uso no plano, medidor de uso. Tetos: 10 MB por imagem,
    60 MB e 200 imagens por biblioteca, 12000 px por lado / 60 MP
    (anti bomba de descompressão). **SVG recusado** com mensagem
    clara (pode carregar script/referência externa; sem sanitizador
    sem dependência nova — exportar PNG). **Vídeo/áudio locais fora
    desta etapa** (próximo passo declarado): seguem por URL http(s).
  - **Armazenamento local isolado:** documento da biblioteca no
    IndexedDB sob a chave física do namespace ativo (conta/igreja,
    saneamento P0-2; modo local nas chaves legadas), com reserva em
    localStorage sem IndexedDB e erro honesto quando o navegador
    nega espaço (cota) — nunca perda silenciosa. Funciona offline e
    sobrevive a fechar/reabrir o navegador.
  - **Referência no plano sem migration:** o item guarda em
    `mediaRef` a referência codificada
    `louvorpro-media:<id>?fit=cover|contain|fill&bg=#rrggbb&name=…`.
    Ela sincroniza e entra no backup/exportação como texto (coluna
    existente); **o arquivo nunca sincroniza, nunca entra no backup
    e nunca vai para público/remoto**. Em outro aparelho ou após
    excluir, o item mostra "imagem não está neste computador" com o
    nome guardado, sem quebrar o culto nem o sync.
  - **Backup fora, com aviso:** incluir arquivos de até 60 MB no
    backup/pontos de restauração estouraria o formato atual; a
    decisão é ficar fora **declarando** — aviso na exportação
    (completa e de culto), na pré-visualização da importação e no
    guia. Restaurar neste computador mantém a biblioteca intacta.
  - **Projeção v13:** o operador resolve o arquivo neste computador e
    injeta o data URL só no estado prévia/ao vivo
    (`planItem.mediaDataUrl`/`mediaFit`/`mediaBackground`/
    `mediaMissing`), como logo/mídia de tema. Imagem em tela cheia
    nas saídas (telão/celular/transmissão; retorno do palco segue
    textual), fixa até avançar, Congelar (F) trava, prévia do
    operador idêntica, saída reaberta pede o estado e volta à mesma
    imagem. Enquadramento preencher/caber/esticar + cor de fundo
    quando sobra borda; legenda opcional sobre a imagem. URL http(s)
    continua funcionando (tela cheia, cabendo inteira).
  - **Segurança:** tipo real por magic bytes (extensão/MIME declarado
    não mandam), SVG/HTML disfarçado recusados, tetos anti-DoS,
    estado saneado na leitura (data URL só png/jpeg/webp dentro do
    teto; esquema perigoso cai), CSP `img-src data:/blob:` já
    existente e agora justificada também para esta imagem validada —
    nenhuma abertura nova. `/acompanhar` e remoto nunca recebem
    arquivo/referência (lista branca; provado por teste).
- **Consequência:** o David projeta a arte do culto do próprio
    computador e congela no telão, offline, sem conta nova nem
    despesa. Limites declarados: arquivo é deste computador/conta
    (trocar de aparelho = enviar de novo), fora do backup com aviso,
    vídeo/áudio locais são próximo passo, e homologação no
    equipamento real é o bloco 12 de `docs/PILOT.md`, não executado.
- **Adendo (2026-12-17, pedido do David: "também tem que ter opção
  de colocar imagens em movimento em loop"):** a biblioteca passa a
  aceitar **imagem em movimento** (GIF/WebP animado, detectado pelo
  conteúdo — quadros do GIF, pedaços ANIM/ANMF do WebP) e **vídeo
  local MP4/WebM** (container conferido: caixa `ftyp` com marca
  reproduzível / EBML com DocType `webm`; MOV/MKV/AVI/FLV recusados
  com orientação de converter para MP4 H.264 ou WebM). Tetos
  próprios: 15 MB por animação, 30 MB e 10 min por vídeo (até
  3840×2160), biblioteca inteira 200 MB/200 itens com medidor e erro
  de cota honesto. Poster/quadro parado capturado no envio (sem
  travar a interface; falha vira mídia sem poster) para miniatura,
  pausa e congelamento. Item do plano ganha **Repetir em loop**
  (ligado por padrão em movimento; desligado, vídeo fica no último
  quadro e animação volta ao poster — nunca troca de tela sozinha) e
  **Som do vídeo** (mudo por padrão; som bloqueado pelo navegador
  toca mudo), gravados na mesma referência `mediaRef`
  (`loop`/`sound`/`kind`, sem migration; referência antiga lê loop
  ligado/mudo). Projeção **v14**: selecionar projeta e o loop roda
  sozinho, sem controles no telão; **Congelar (F)** trava a troca
  como sempre **e** pausa a mídia (vídeo no quadro atual, animação
  no poster; descongelar retoma); **Pausar animações (A)** e
  `prefers-reduced-motion` mostram o quadro parado; desempenho
  **leve** pausa mídia pesada (vídeo >720p/10 MB) no poster;
  emergência/preta/logo por cima; saída reaberta volta à mídia;
  transmissão como a mídia atual (loop, sem controles), palco
  textual, `/acompanhar` e remoto nunca recebem arquivo. Única
  abertura nova de CSP: `media-src data:` para o vídeo local já
  validado por magic bytes e saneado por tipo/teto na leitura do
  estado. Áudio local segue fora (URL). Limites: vídeo grande pesa
  no computador da mesa e no espaço do navegador; formatos fora de
  MP4/WebM/GIF/WebP precisam converter; GIF/WebP animado por URL
  repete como o arquivo manda (sem poster); homologação do loop no
  projetor real e desempenho é o bloco 12 de `docs/PILOT.md`, não
  executado.

## D34 — CI: atualizar dependências vulneráveis sem upgrade major especulativo

- **Data:** 2026-12-30.
- **Contexto:** o CI nº 2, commit `63bd4a9`, apontou `mysql2` 3.24.4
  (GHSA-f763-mv98-7rv9, alta), trazido por `prisma` 7.10.1, e
  `minimatch` 11.0.13 (GHSA-p9q2-3w37-w9wr, moderada), transitivo do
  TypeScript ESLint. O produto usa PostgreSQL, não MySQL; ainda assim
  a dependência da CLI precisa ser corrigida. O upgrade major sugerido
  automaticamente pelo npm alteraria a família do Prisma.
- **Decisão:** manter Prisma 7 e aplicar override exclusivamente a
  `prisma` → `mysql2` 3.25.0 (versão corrigida), atualizar o `minimatch`
  no intervalo compatível do pacote pai, e versionar o lockfile gerado
  pelo npm. Manter `npm audit --audit-level=high` sem exceções.
  Remover o override quando uma versão compatível do Prisma incorporar
  a dependência corrigida; reavaliar em cada atualização pertinente.
- **Consequência:** a auditoria pode ser limpa sem migrar schema/cliente
  ou desabilitar verificações. Os PRs do Dependabot que não resolvem a
  causa ou não passam o próprio CI continuam isolados para revisão.

## D35 — CI: fixture realista e asserções sobre saídas de projeção

- **Data:** 2026-12-30.
- **Contexto:** a primeira integração real recebeu HTTP 400 antes da
  sincronização, porque o snapshot de teste enviava `settings: {}`;
  no navegador o `body` sem caixa de layout não ficava visível apesar
  da saída de projeção fixa na viewport.
- **Decisão:** usar as preferências padrão do domínio no caso válido e
  conservar uma verificação explícita de rejeição do snapshot inválido;
  testar concorrência, deduplicação e remoção no banco isolado. No E2E,
  verificar elementos reais da saída e o comportamento do operador,
  em vez de usar a caixa do `body` como indicador de carregamento.
- **Consequência:** os testes exercitam os contratos de produção e não
  flexibilizam a validação de entrada, segurança ou fluxos de projeção.

## D36 — Exportação desktop independente da terminação de linha

- **Data:** 2026-12-30.
- **Contexto:** o checkout Windows usa CRLF; a transformação da rota
  `/privacidade` na cópia temporária só reconhecia LF e a proteção contra
  `force-dynamic` interrompia o empacotamento.
- **Decisão:** reconhecer ambas as terminações e preservar o texto e a
  terminação da página original na transformação da cópia; testar LF e
  CRLF sem alterar a rota web nem a proteção de outras rotas dinâmicas.
- **Consequência:** a exportação estática pode ser executada em Linux e
  Windows pelo mesmo script; a compilação e a homologação com WebView2 e
  segundo monitor seguem requisitos separados.

## D37 — Cifras para músicos: ChordPro na frase, só palco/celular, transposição de exibição

- **Data:** 2026-12-30 (pedido do David, cinco funcionalidades novas
  inspiradas em pesquisa de projetos abertos; nenhuma linha copiada
  de projeto GPL/AGPL — ideias reimplementadas do zero).
- **Decisão:**
  - **Cifra mora na frase** (`Phrase.chords`, linha ChordPro simples
    `[G]palavra`), editável no editor da música e importável de
    arquivo/texto ChordPro (`.cho`/`.chordpro`/`.txt` com diretivas
    `{title:}`, `{artist:}`, `{key:}`, `{start_of_chorus}`…) com a
    mesma prévia/duplicadas da importação existente
    (`lib/chords.ts`). Exportação ChordPro da música preserva cifra.
  - **Isolamento como a mensagem de palco (D20):** a cifra viaja no
    bloco `stage` do estado (v15) e só a saída palco renderiza
    (porta única `chordLineForRole`); telão e transmissão nunca a
    recebem. No celular, só entra no estado público quando o
    operador liga "Mostrar cifra no celular (músico)"
    (`followAlong.showChords`, desligado por padrão) — congregação
    vê só a letra.
  - **Transposição é exibição:** botões −/+ meio tom no painel do
    retorno (`stageMonitor.chordTranspose`, −11–11) transpõem cifra
    atual/próxima e o tom exibido sem alterar a música salva.
  - **Persistência:** coluna aditiva `Phrase.chords` (migration
    `20261230010000_cifras_oferta_evento`); música antiga migra sem
    cifra, backup antigo idem.
- **Limites:** cifra é por frase (uma linha); não há diagrama de
  acorde, tablatura nem transposição automática por tom alvo;
  homologação com a banda no retorno real é piloto, não executado.

## D38 — Colar letra vira slides: detecção de seções e quebra configurável

- **Data:** 2026-12-30 (mesmo pedido).
- **Decisão:** `lib/lyrics-slides.ts` transforma texto colado em
  slides (frases) detectando marcadores (`[Refrão]`, `Refrão:`,
  `Verso 1 -`…), blocos por linha em branco, refrão repetido sem
  marcador e quebra por limite de linhas/caracteres (padrão 2
  linhas/slide). No editor, "Gerar slides automáticos" substitui as
  frases do rascunho — a prévia editável é a própria lista de frases
  antes de salvar; nada entra na biblioteca sem o "Salvar".
- **Limites:** detecção é heurística (repetição exata após
  normalização); letra com formatação exótica pede ajuste manual,
  como sempre foi.

## D39 — QR do Pix e de evento no telão: payload local, sem serviço externo

- **Data:** 2026-12-30 (mesmo pedido).
- **Decisão:**
  - Novos itens do plano `offering` (oferta/campanha) e `event`
    (evento), com campos próprios saneados na leitura e colunas
    aditivas em `ServiceItem`. A chave Pix da igreja mora nas
    preferências (`Settings.church`, coluna JSON aditiva; backup
    antigo sem o campo preserva a chave atual) e pode ser
    sobrescrita por item.
  - **Payload 100% local** (`lib/pix-event.ts`): BR Code/EMV
    estático com CRC16 montado neste computador e desenhado pelo QR
    local existente (D31); nenhum dado sai do aparelho — quem paga
    é o banco de quem escaneia. Valor sugerido, meta e arrecadado
    (informados pelo operador) viram termômetro no telão. Evento
    gera iCalendar (UTC, escapado, linhas dobradas) para a agenda
    do celular.
  - Sem chave/data, o telão mostra estado digno orientando o
    cadastro — nunca QR quebrado nem erro técnico para a
    congregação. Validação de chave (formato/DV) avisa no editor,
    sem bloquear o culto.
- **Limites:** Pix estático (sem cobrança dinâmica/URL de PSP, sem
  confirmação automática de pagamento — arrecadado é manual); ICS
  sem recorrência/alarme; conferir a chave com a tesouraria e
  testar o QR com o banco antes do culto é parte do piloto.

## D40 — Checagem de prontidão pré-culto: relatório para voluntário, sem bloquear

- **Data:** 2026-12-30 (mesmo pedido).
- **Decisão:** botão "Verificar culto" no editor do plano roda
  `lib/readiness.ts` (puro) sobre o culto selecionado: plano vazio,
  música ausente/arquivada/excluída/sem letra, frase vazia, seção
  da ordem de execução inexistente, frase longa demais, referência
  bíblica ausente/não reconhecida (parser real), mídia sem
  referência ou local faltando neste computador, contagem sem
  duração, item sem duração estimada e contraste do tema padrão
  abaixo do WCAG. Resultado ordenado por severidade
  (Resolver/Confira/Obs.) com o que fazer, em linguagem de
  voluntário. **Não bloqueia** iniciar o culto.
- **Limites:** mídia por URL não é baixada para conferir; contraste
  é o do tema padrão (tema por item/música não é varrido um a um);
  é conferência de dados, não substitui passar o culto no
  equipamento real (piloto).

## D41 — Importadores externos: OpenLyrics, PowerPoint e PDF com prévia

- **Data:** 2026-12-30 (mesmo pedido).
- **Decisão:** `lib/importers.ts` lê arquivo do próprio usuário —
  OpenLyrics (`.xml`, versos `v/c/b/p` viram seções), PowerPoint
  (`.pptx`, ZIP+XML lidos sem dependência nova; um slide = uma
  frase) e PDF (extração de texto dos operadores Tj/TJ, com
  FlateDecode) — sempre caindo na mesma prévia com duplicadas
  sinalizadas da importação existente; nada é sobrescrito. Limites
  de tamanho/quantidade e erro claro em pt-BR quando o arquivo não
  é do formato ou não tem texto extraível. ChordPro é o D37.
- **Limites honestos:** PDF escaneado (imagem), fontes com
  codificação própria/CMap complexo e PPTX com texto só em imagem
  não extraem — a mensagem diz isso e sugere colar a letra. Sem
  dependência pesada nova: o extrator é mínimo de propósito.


## D42 — Mesa compacta com operação ao vivo fixa

- **Data:** 2026-12-30 (feedback do David após instalar).
- **Contexto:** a página longa dificultava operar em 1366×768. A
  referência de ergonomia é Holyrics (organização e agilidade, não
  cópia de marca, layout ou código).
- **Decisão:** repertório/plano, lista de conteúdo e prévia/ao vivo
  em três áreas, com pesquisa, filtros e rolagem interna. Barra de
  comandos sempre acessível; ferramentas de Bíblia, retorno, remoto,
  leitura pelo celular, transmissão, saídas, ajustes e histórico
  ficam em abas. Conta/sincronização/backup têm área própria com
  indicação de pendências; os avisos críticos continuam visíveis.
- **Consequência:** operar não exige rolar a página inteira; demais
  fluxos e modos continuam disponíveis. Testes de viewport e de
  navegação exercitam 1280×720, 1366×768 e 1920×1080.

## D43 — Temas editáveis sem avanço indesejado

- **Data:** 2026-12-30.
- **Decisão:** permitir editar e restaurar temas de fábrica com
  override identificado pelo mesmo ID, preservando os vínculos com
  músicas/cultos. Ajustes de composição e aparência, prévia isolada
  e entrada opcional do slide completo com duração configurável.
  Texto aparece inteiro; nenhuma animação palavra a palavra. O
  avanço por compasso existente continua opcional na sessão, iniciado
  explicitamente pelo operador e desarmado por comando manual.
- **Compatibilidade:** campos de animação por palavra antigos permanecem
  nos dados/backup, mas não dirigem a apresentação nova. A migração
  ajusta só o padrão de novos registros, sem UPDATE dos dados existentes.
  Atualize junto os aparelhos que compartilham temas via sincronização,
  pois uma versão anterior não conhece o override de fábrica.

## D44 — Bíblia: versões locais e navegação independente do telão

- **Data:** 2026-12-30.
- **Decisão:** manter a Bíblia Livre offline de D3. Importar arquivos
  próprios/licenciados com metadados e crédito; armazenar texto local
  em IndexedDB, com migração verificada do armazenamento anterior.
  Seletor de versão, livro, capítulo e versículo; leitura em páginas
  limitadas não modifica o conteúdo ao vivo. Projetar é comando explícito.
  Respostas atrasadas de outra versão ou conta são descartadas.
- **Consequência:** biblioteca de traduções não é distribuída nem
  sincronizada sem autorização; ausência de texto não troca a versão
  silenciosamente. Não há download de traduções protegidas.

## D45 — Rede privada integrada no desktop, nuvem separada

- **Data:** 2026-12-30.
- **Decisão:** servidor HTTP LAN embutido em Rust, ativado pelas
  ferramentas de controle remoto e leitura no celular (sem servidor
  externo ou conta). IP privado/subrede, validação de Host/Origin,
  rotas móveis e recursos em lista branca, limites de corpo,
  concorrência, timeout e expiração do listener. Administrar só
  pela main via IPC; pareamento efêmero, aprovação e papéis continuam
  governados pelas regras existentes. Desativar/reiniciar revoga sessões.
  Leitura segue a lista branca de estado público, não dá controle.
- **Limites:** mesma rede privada confiável, HTTP sem TLS; não abre
  firewall automaticamente nem publica na internet. Veja
  [LAN.md](LAN.md) para uso, problemas de rede e homologação física.
  Conta e sincronização entre computadores ainda dependem de nuvem
  configurada; o app informa armazenamento local, sem simular sync.
  Nada exige internet para operar o telão. A identidade Tauri
  permanece, para manter dados das instalações existentes.

## D46 — Interface clara de operação, independente do telão

- **Data:** 2026-12-30. David preferiu uma aparência mais clean, tecnológica e minimalista.
- **Decisão:** a mesa e as telas de edição do LouvorApp usam superfícies brancas, fundo cinza-azulado, ações azuis, texto escuro e sinalização semântica.
  A seleção de conteúdo tem realce suave; os comandos continuam fixos e a emergência é sempre identificável.
  O logo mantém seu símbolo original. A paleta do telão e as rotas de projeção/retorno/controle remoto independentes não são alteradas.
- **Prévia:** os monitores compactos renderizam uma cena 640×360 escalada para a caixa disponível; indicadores do operador ficam fora da imagem, evitando cortar/encobrir letras em telas pequenas.
- **Consequência:** melhoria visual sem alteração do modelo de dados, dos temas de projeção ou do fluxo operacional. Novo cache aguarda confirmação de atualização, preservando bibliotecas e backups.

## D47 — Transições e provas de MFA atômicas

- **Data:** 2026-12-30 (saneamento de segurança, Onda 1).
- **Contexto:** a preparação de MFA podia sobrescrever um segundo fator ativo
  com apenas a senha; verificações concorrentes podiam reutilizar o mesmo
  TOTP/código de recuperação ou perder incrementos do bloqueio por conta.
- **Decisão:** preparação e confirmação só alteram a configuração ainda
  desativada, condicionadas ao estado atual da senha e do MFA. Para trocar
  um MFA ativo, desative com senha e TOTP novo ou recuperação válida e
  depois configure novamente; não se reemitem códigos sem essa etapa.
  O login condiciona a escrita ao estado vigente da conta e do bloqueio:
  a atualização usa passo TOTP estritamente crescente ou a lista de hashes
  de recuperação ainda não consumida. Consumo, reinício do contador de
  tentativas e criação da sessão fazem parte da mesma transação; a prova
  rejeitada não gera sessão. A desativação consome a prova na mesma escrita
  que remove o MFA. MFA marcado ativo sem segredo legível não dispensa o
  segundo fator: recuperação válida continua possível.
- **Bloqueio:** cada falha incrementa o contador real atomicamente; na mesma
  transação, sob lock da linha, calcula-se o prazo progressivo sem encurtar
  bloqueio vigente. Não há mudança de política, schema, dados existentes ou
  fluxo normal de preparação/ativação. Uma disputa de estado é recusada e
  pode exigir repetir a tentativa com um código ainda válido.
- **Verificação:** regressões de API com PostgreSQL 16 cobrem reinício e
  reativação, consumo concorrente de TOTP/recuperação, desativação após
  consumo e concorrente, oito falhas partindo da mesma leitura e MFA ativo
  sem segredo. Testes unitários verificam a fronteira comum de validação.

## D48 — Capacidade dos QR Codes locais para Pix e agenda

- **Data:** 2026-12-30.
- **Contexto:** o limite anterior de 213 bytes (versão 10, modo byte
  e nível M) impedia representar alguns QR de Pix e eventos iCalendar,
  inclusive eventos com pouco texto, apesar de os payloads serem válidos.
- **Decisão:** estender o codificador existente até a versão 20
  (666 bytes UTF-8, nível M), preservando a menor versão suficiente,
  máscara, correção Reed–Solomon e geração 100% local, sem dependência
  nova. Validar a quantidade de módulos e testar cada limite de versão,
  decodificação independente, síndrome e renderização SVG do QR real.
- **Limites:** sem ECI nem versões superiores a 20; texto vazio ou
  acima de 666 bytes não gera QR truncado. A interface explica a falta
  de conteúdo ou pede reduzi-lo/usá-lo em texto, sem prometer link
  copiável inexistente. Homologação com câmera de celular e banco da
  igreja permanece necessária.

## D49 — Prontidão de ofertas/eventos e confirmação da chave Pix

- **Data:** 2026-12-30.
- **Decisão:** "Verificar culto" avisa sobre chave Pix ausente ou
  inválida (chave do item prevalece, depois a da igreja), meta
  indicada sem alvo positivo e evento sem data/hora completa ou
  inválida. A meta é opcional e Pix de valor aberto continua válido;
  a checagem orienta o operador, não bloqueia o culto.
- **Confirmação:** ajustes da igreja guardam a chave digitada em
  rascunho local até confirmar explicitamente a transição de chave
  anterior para nova, inclusive remoção. Chave nova inválida não é
  salva. No backup, a prévia usa o resultado efetivo de mesclar ou
  substituir e sinaliza a troca; confirmação acontece antes de criar
  ponto de restauração e aplicar o backup, tanto de arquivo quanto
  de ponto local. Chaves iguais não produzem aviso extra; mesclagem e
  backup antigo sem campo da igreja continuam preservando a chave.
- **Limites:** não há registro da chave em logs/históricos de mudança;
  a mensagem com os valores é apresentada localmente ao operador.
  Não se valida titularidade bancária automaticamente, nem se
  alteram dados/esquema do banco. Tesouraria confere o recebedor e
  QR no banco antes do culto.

## D50 — Dependências Rust reproduzíveis e auditadas no CI

- **Data:** 2026-12-30 (Onda 1, item 8).
- **Decisão:** versionar `src-tauri/Cargo.lock`, produzido pelo Cargo,
  para fixar versões e checksums das dependências diretas e transitivas.
  O job `desktop-windows` instala o binário oficial RustSec cargo-audit
  0.23.0, com SHA-256 do arquivo Windows verificado antes de extrair:
  `aafeb61206730029601a72e669a12231f8674427e6248d02f6cb382cb36d56b4`.
  Executa `cargo audit --file src-tauri/Cargo.lock` sem ignorar
  advisories nem filtrar plataformas. Confere o lockfile com
  `--locked` nos metadados e testes nativos e exige que o build
  não altere o lockfile antes de publicar os instaladores.
- **Dependabot:** atualizações Cargo semanais em `/src-tauri`;
  grupos de versões minor/patch e atualizações de segurança para
  Cargo e npm. React, React DOM e seus tipos ficam agrupados para
  evitar atualizações incompatíveis; as majors restantes têm PR
  próprio. A configuração de GitHub Actions permanece inalterada.
- **Verificação:** Cargo 1.101.0 gerou 438 entradas, incluindo o
  projeto. A auditoria local de 30/12/2026 não encontrou
  vulnerabilidades e apresentou três avisos de dependências sem
  manutenção, via `zbus`/plugin de instância única no Linux:
  RUSTSEC-2026-0370 (`zvariant`), 0371 (`zbus_names`) e 0372
  (`zvariant_derive`). Não há atualização corretiva disponível
  informada pelo RustSec. Os avisos permanecem visíveis, conforme
  o comportamento padrão da ferramenta, sem supressão.
- **Limites:** esta auditoria é de dependências; a compilação e os
  testes Windows continuam obrigatórios. Não altera dados, versão
  do produto, assinatura digital ou identidade do aplicativo.

## D51 — Importações limitadas, reautenticação e respostas genéricas

- **Data:** 2026-12-30 (Onda 1, item 9).
- **Decisão:** impedir leituras de arquivos acima do limite antes de
  carregar seu conteúdo (inclusive diálogo nativo, com permissão
  de `stat` limitada aos arquivos autorizados pelo diálogo). PDF e
  PPTX têm orçamento agregado de 32 MiB de conteúdo expandido
  por importação, além do limite individual: tamanhos declarados
  são pré-validados e a saída efetiva da descompressão é contabilizada.
  O excesso aborta a importação sem aplicar conteúdo parcial.
- **Privacidade:** exportação de dados pessoais exige POST, sessão
  vigente e confirmação da senha; MFA e regras existentes de sessão
  permanecem intactos. Não se guarda a senha na interface.
- **Cadastro:** resposta 202 idêntica para cadastro válido de endereço
  novo ou já utilizado, sem sessão automática; o operador entra
  pela tela de login ou recupera a senha. Hash de senha precede
  inserção atômica sem duplicatas; apenas a conta recém-criada recebe
  auditoria e e-mail, enviados após a resposta. Confirmação pode
  ser reenviada após login. Login bloqueado retorna o mesmo 401
  de credencial incorreta, mantendo rate limit, registro de auditoria
  e bloqueio atômico de D47.
- **Versão:** 0.2.2 em npm e Tauri/Cargo, cache offline v14
  e identificação do agente de busca; identificador do instalador
  e assinatura digital permanecem inalterados. Links de release
  existente continuam válidos até publicação da nova release.
- **Testes:** limites de ZIP/PDF, tamanho antes da leitura, duplicata
  de cadastro, login bloqueado e exportação com e sem reautenticação;
  os testes concorrentes de MFA continuam exercitando o PostgreSQL.
