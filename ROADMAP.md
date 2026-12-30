# Roadmap de evolução — LouvorPro

Projeção de letras de louvor para igrejas brasileiras: frases completas,
temas originais/editáveis, fundo que pulsa com a banda, Bíblia na tela e
operação simples para voluntários, inclusive offline e em computador modesto.

Este documento registra a evolução do produto em 22 fases, a partir do MVP já
entregue. Cada fase tem objetivo, escopo resumido, critérios de aceite
objetivos e estado. Uma fase só é considerada concluída quando os critérios de
aceite dela — e os critérios gerais abaixo — são verificados, não apenas
quando o código é escrito.

**Estado em 2026-12-30: as Fases 1–21 estão mergeadas na `main` e
o CI está ativo.** A Fase 22 continua interrompida (saneamento antes de
SaaS; ver `docs/AUDITORIA-ESTABILIZACAO.md`).

- [PR #48](https://github.com/david25112510/LouvorPro/pull/48): CI
  corrigido sem reduzir segurança/testes; os quatro jobs verdes e
  compilação Windows NSIS/MSI. Auditoria high preservada (D34–D36).
- [PR #49](https://github.com/david25112510/LouvorPro/pull/49): cifras,
  geração de slides, QR Pix/eventos, prontidão e importadores (D37–D41).
- [PR #50](https://github.com/david25112510/LouvorPro/pull/50): versão
  0.2.0, mesa compacta, temas com frases completas, Bíblia local e LAN
  embutida (D42–D45).
- [PR #51](https://github.com/david25112510/LouvorPro/pull/51): versão
  vigente 0.2.1, mesa clara e prévias proporcionais (D46); identidade
  do instalador preservada. Consulte a [release oficial](https://github.com/david25112510/LouvorPro/releases/tag/v0.2.1).

CI ativo e instalador compilável **não** significam piloto aprovado.
Persistem a homologação física de Windows/projetor/palco/áudio,
celulares e cifras, o QR Pix, nuvem/e-mail configurados e decisão sobre
assinatura/updater. As descrições históricas das fases abaixo preservam
o que era conhecido no momento de cada entrega.

## Base: MVP entregue (Fases 0–3 + redesign do telão)

Mergeado na `main` via PRs #1–#4 em 2026-12-12. É a base sobre a qual a
evolução constrói; não é refeito pelas fases abaixo.

- **Fase 0 do MVP — Protótipo visual:** letra animada palavra por palavra,
  5 temas, fundo pulsando (batida demo/microfone), tela de emergência.
- **Fase 1 do MVP — Núcleo do culto:** biblioteca de músicas (colar a letra,
  quebra em frases/seções), setlist, tela do operador e janela de projeção
  sincronizada (BroadcastChannel + localStorage).
- **Fase 2 do MVP — Bíblia na tela:** busca por referência digitada, Bíblia
  Livre (BLIVRE, CC BY 3.0 BR) embutida por livro, navegação e histórico.
- **Fase 3 do MVP — Conta, nuvem e offline:** e-mail/senha (bcrypt, sessão
  httpOnly), sync com PostgreSQL/Neon via Prisma ("última escrita vence"),
  modo local, PWA offline com fila de alterações. **A nuvem ainda não está
  ligada** — falta criar o banco Neon e configurar as variáveis (passo a
  passo no README).
- **Redesign do telão:** profundidade (névoa luminosa, feixes, halo,
  partículas, grão), tipografia Archivo embutida, palavra atual em dourado,
  pulso musical com acento no tempo 1.

Pendente da base, fora das 22 fases: o **piloto num culto real** (voluntário
operando, David na bateria) e ligar a nuvem. O piloto deve acontecer o quanto
antes — feedback de uso real vale mais que qualquer fase nova — e pode correr
em paralelo com as Fases 1–3 da evolução.

## Critérios de aceite gerais (valem para toda fase)

- Build sem erros (`npm run build`), lint, typecheck e testes verdes.
- Salvar e recuperar dados sem perda, inclusive entre atualizações do app.
- Operar offline durante o culto; ao reconectar, sincronizar sem perder
  alterações.
- Recuperar a conexão operador ↔ projeção sem reiniciar o culto (fechar e
  reabrir a janela de projeção volta ao estado atual).
- Impedir controle não autorizado (conta, permissões e controle remoto).
- Projetar sem cortes em qualquer proporção de tela comum (4:3, 16:9, TV,
  projetor).
- Saídas independentes quando existirem: congregação, palco e transmissão
  não derrubam uma à outra.
- Emergência imediata: uma tecla limpa o telão na hora, em qualquer estado.
- Restaurar um backup validado (restauração testada, não só o arquivo gerado).
- Rodar em computador modesto, sem travar a animação da letra.
- Operação intuitiva por voluntários sem treinamento prévio.
- Teste simulado de culto de 2 horas sem falha antes de considerar uma fase
  de operação (4, 7, 11, 12, 14, 20) pronta.
- Homologação de áudio e monitores em equipamento real (mesa, microfone,
  segundo monitor) nas fases que tocam nisso (9, 11, 13, 20).

## Ordem de execução e dependências

A numeração abaixo é a da especificação de evolução e é mantida como
referência estável (issues, PRs e changelog citam "Fase N" por ela). A ordem
de execução recomendada ajusta três pontos por dependência, sem renumerar:

1. **Parte da Fase 21 (CI no GitHub Actions) sobe para logo após a Fase 1.**
   Na época dependia de permissão; CI completo está ativo desde 30/12/2026,
   com Playwright/E2E e integração PostgreSQL (PR #48).
2. **Fases 15 → 16 → 17 nesta ordem, sem paralelizar.** Banco/infraestrutura
   define onde os dados vivem; autenticação/permissões define quem acessa;
   segurança/LGPD audita o resultado. Inverter gera retrabalho.
3. **Fase 14 (offline-first) antes das Fases 11–13 (palco, remoto,
   transmissão).** As saídas novas precisam nascer sobre a estratégia offline
   definitiva, não sobre a fila atual do MVP.

Fora isso, a ordem numérica já respeita as dependências: arquitetura (2) e
design system (3) antes das telas novas (4–8); motor de projeção (7) antes de
palco/transmissão (11, 13); tudo antes do empacotamento Windows (20) e do
SaaS (22).

## As 22 fases

### Fase 1 — Auditoria e correção · **concluída (mergeada)**

- **Objetivo:** conhecer o estado real do MVP e corrigir os problemas
  conhecidos antes de construir em cima dele.
- **Escopo:** auditoria de arquitetura, código, dependências, segurança,
  componentes, estados, persistência, comunicação entre janelas, performance,
  responsividade, acessibilidade, testes, documentação e produção; correção
  dos 15 problemas da especificação; documentação inicial da evolução
  (este roadmap, changelog, segurança, contribuição, arquitetura, decisões,
  testes e o relatório de auditoria).
- **Critérios de aceite:** relatório em `docs/AUDITORIA-FASE-1.md` com cada
  problema classificado por severidade e status verificado; correções com
  testes de regressão quando aplicável; build/lint/typecheck/testes verdes;
  nenhum problema de severidade alta aberto sem justificativa registrada.
- **Estado:** concluída e mergeada na `main` (PR #5, merge `3f06dc8`):
  auditoria, correção dos 15 problemas e documentação inicial entregues e
  verificadas item a item em `docs/AUDITORIA-FASE-1.md`.

### Fase 2 — Refatoração da arquitetura · **concluída (mergeada)**

- **Objetivo:** sair do componente monolítico atual (`LouvorApp.tsx`, 1308
  linhas) para módulos com fronteiras claras, sem mudar comportamento.
- **Escopo:** separar operador, biblioteca, setlist e Bíblia em componentes e
  hooks próprios; camada de domínio pura testável; estado da projeção como
  contrato tipado e versionado; direção detalhada em `docs/ARCHITECTURE.md`.
- **Critérios de aceite:** nenhum arquivo de componente acima de ~400 linhas
  sem justificativa; comportamento idêntico verificado pelos testes existentes
  mais testes novos da lógica extraída; build/testes verdes.
- **Estado:** concluída e mergeada na `main` (PR #6, merge `80c55f1`).
  `LouvorApp.tsx` virou raiz de composição (~410 linhas); operador,
  biblioteca, setlist e Bíblia viraram componentes próprios; estado do
  culto, Bíblia, publicação da projeção, atalhos e controles que esmaecem
  viraram hooks; armazenamento/canal entre janelas atrás de adaptadores em
  `lib/platform/` (preparação para o desktop/Tauri). Suíte de 42 testes,
  lint, typecheck e build verdes, sem mudança de comportamento.

### Fase 3 — Identidade visual e design system · mergeada (PR #7)

- **Objetivo:** uma linguagem visual única para operador, telão, palco e
  remoto, com componentes reutilizáveis.
- **Escopo:** tokens (cor, tipografia, espaçamento), componentes base
  (botões, campos, painéis, listas), estados de foco visíveis, tema claro/
  escuro do operador se fizer sentido, guia de uso curto.
- **Critérios de aceite:** telas existentes migradas para os componentes do
  sistema sem regressão visual no telão; contraste mínimo WCAG AA nos textos
  do operador; foco de teclado visível em todos os controles.
- **Estado:** implementada em 2026-12-12 (branch
  `feature/evolucao-fase-3-identidade`, mergeada no PR #7).
  Identidade original derivada do telão (símbolo de feixes sob o halo,
  logo clara/escura/mono, favicon e ícones PWA em SVG), tokens em
  `lib/design-tokens.ts` + `app/globals.css`, componentes em
  `components/ui/`, telas do operador/biblioteca/setlist/Bíblia/conta
  migradas sem mudar comportamento e sem tocar o telão, vitrine
  `/design-system` e guia `docs/DESIGN-SYSTEM.md` (decisão D12). Tema
  escuro profissional é o padrão de operação; tema claro do operador não
  fez sentido (cabine escura) — a versão clara da marca é para
  documentos. Contraste AA medido nas duplas texto/fundo (mínimo
  5,87:1), foco visível global, 42 testes/lint/typecheck/build verdes.
  Homologação visual em equipamento real segue pendente do piloto.

### Fase 4 — Painel profissional do operador · mergeada (PR #8)

- **Objetivo:** o operador conduz o culto inteiro sem sair da tela principal
  e sem medo de errar.
- **Escopo:** prévia das saídas, frase atual/próxima em destaque, atalhos
  completos e descobríveis, correção rápida de frase, relógio/cronômetro do
  culto, avisos de estado (projeção conectada, offline, sync), modo ensaio.
- **Critérios de aceite:** voluntário sem treinamento opera um culto simulado
  de 2h só com os atalhos indicados na tela; emergência em uma tecla a partir
  de qualquer estado; indicador confiável de projeção conectada/desconectada.
- **Estado:** implementada em 2026-12-12 e mergeada no PR #8. Quatro áreas
  (biblioteca de conteúdos, plano do culto, pré-visualização, projeção ao
  vivo), prévia separada com "Enviar ao vivo" e modo direto como padrão
  (fluxo do voluntário preservado), comandos imediatos (emergência, tela
  preta, logo da igreja local até 1,5 MB, ocultar, congelar, pausar
  animações, transições), seleção direta de seções, histórico exibido,
  indicadores de conexão (ack/heartbeat)/áudio com nível/online/sync,
  atalhos personalizáveis com validação de conflito e modo simplificado
  do voluntário. `ProjectionState` v2 retrocompatível; guia em
  `docs/USER_GUIDE.md`, decisão D13. 67 testes/lint/typecheck/build
  verdes. Fora desta entrega, declarados: relógio/cronômetro, correção
  rápida de frase e modo ensaio do escopo original ficam para fase
  própria se o piloto pedir; culto simulado de 2h e homologação em
  equipamento real seguem pendentes do piloto.

### Fase 5 — Biblioteca de louvores · mergeada (PR #9)

- **Objetivo:** acervo da igreja organizado e rápido de manter.
- **Escopo:** busca por título/artista/trecho, tags/categorias, tom e
  andamento, duplicar/arquivar, importação/exportação (arquivo próprio e,
  se viável, formatos de outros programas), detecção de duplicadas, histórico
  de uso (última vez cantada).
- **Critérios de aceite:** biblioteca com centenas de músicas busca e abre
  sem travar em computador modesto; importar e exportar sem perda (ida e
  volta conferidas); nenhuma letra protegida distribuída pelo produto.
- **Estado:** implementada em 2026-12-12 e mergeada (PR #9). Cadastro
  completo (compositores, álbum, ano, idioma, tom, BPM, compasso,
  duração, etiquetas, categorias, observações, CCLI/direitos/fonte
  quando informados), seções nomeadas normalizadas, slides
  personalizados e ordem de execução repetível respeitada pela
  projeção/painel; busca instantânea sem acento, filtros combináveis,
  visões (favoritas/recentes/mais utilizadas/arquivadas/lixeira),
  ordenação, duplicação, arquivamento, lixeira com restauração e
  histórico de alterações; importação de texto/.txt/.json com prévia e
  duplicadas sinalizadas, exportação JSON versionado e texto legível
  com ida e volta testadas; migração tolerante de local/backup v1/
  nuvem antiga, backup v2, colunas PostgreSQL com padrão seguro
  (migration escrita à mão, nuvem desligada). Decisão D14, guia em
  `docs/USER_GUIDE.md`. 90 testes/lint/typecheck/build verdes. Fora
  desta entrega, declarado: formatos de outros programas não foram
  importados (só formato próprio e texto do usuário); desempenho com
  centenas de músicas e homologação visual seguem para o piloto.

### Fase 6 — Cultos e setlists · mergeada (PR #10)

- **Objetivo:** planejar cultos completos, não só a lista de músicas.
- **Escopo:** múltiplos cultos/setlists nomeados e datados, itens além de
  música (versículo, aviso, contagem regressiva, imagem/vídeo local),
  duplicar culto anterior, ordem de culto imprimível/compartilhável.
- **Critérios de aceite:** montar o culto da semana a partir do anterior em
  poucos minutos; executar itens mistos em sequência sem trocar de tela;
  dados preservados entre atualizações.
- **Estado:** implementada em 2026-12-13 e mergeada na `main`
  (PR #10, merge `50b63dc`). Cultos
  nomeados/datados com tipo/responsável/observações, duplicar, modelos
  reutilizáveis e histórico de realizados; itens de música (repetível),
  versículo (Bíblia embutida ou texto informado), aviso, imagem/vídeo/
  áudio por referência validada, contagem, relógio, tela preta, logotipo
  e personalizado, com blocos, responsável, duração estimada e
  tema/transição próprios; arrastar-e-soltar com alternativa por
  botões, duração total, exportação texto/JSON importável e página
  imprimível; execução no operador respeitando prévia × ao vivo, item
  atual/próximo destacados e modo simplificado intacto. Setlist antigo
  migra para culto sem data sem perda (espelho legado preservado),
  backup v3 lê v1/v2, `ProjectionState` v3 retrocompatível, tabelas
  `Service`/`ServiceItem` (migration escrita à mão, nuvem desligada).
  Decisão D15, guia em `docs/USER_GUIDE.md`. 112 testes/lint/typecheck/
  build verdes. Fora desta entrega, declarado: biblioteca de mídia
  completa (arquivo local é só referência, com “mídia não carregada”
  gracioso) fica para fase posterior; homologação visual/equipamento
  real segue para o piloto.

### Fase 7 — Motor avançado de projeção · mergeada (PR #11)

- **Objetivo:** projeção robusta e previsível em qualquer tela e situação.
- **Escopo:** contrato operador→projeção com confirmação/heartbeat e
  reconexão automática, múltiplas janelas de projeção, ajuste de margens/
  área segura, escala de fonte adaptativa sem cortes, transições, congelar/
  blackout, recuperação após fechar/reabrir a janela.
- **Critérios de aceite:** fechar e reabrir a projeção no meio do culto
  simulado volta à frase atual sozinha; sem cortes em 4:3 e 16:9; emergência
  e blackout imediatos; operador sabe se a projeção está viva.
- **Estado:** mergeada no PR #11. Quatro
  saídas com papéis em janelas/rotas próprias recebendo o mesmo estado
  ao vivo — telão principal (`/projecao`, visual aprovado), retorno do
  palco (`/projecao/palco`, próxima frase em destaque; base da Fase
  11), transmissão (`/projecao/transmissao`, lower-third com fundo
  transparente/chroma configurável; base da Fase 13) e celular
  (`/projecao/celular`, enxuto e legível). Configuração por saída
  salva em `Settings.outputs` (proporção 16:9/4:3/21:9/personalizada/
  automática sem corte, área segura, escala de fonte, alinhamento,
  espelho, próxima frase) com clamp/migração; posição/tamanho da
  janela lembrados só neste computador; detecção de telas (Window
  Management) com permissão e fallback manual; tela cheia por clique
  na janela. Presença por saída (ack/heartbeat/`bye` com papel) —
  saída caída é detectada, alertada e reaberta num clique, sem
  derrubar as outras; reconexão por handshake restaura o estado sem
  piscar conteúdo errado, com tela calma de identidade em espera/
  falha e projeção nesta tela como fallback. `ProjectionState` v4
  retrocompatível, backup/nuvem tolerantes, coluna `outputs` no
  PostgreSQL (migration escrita à mão, nuvem desligada). Decisão
  D16, guia em `docs/USER_GUIDE.md`. 129 testes/lint/typecheck/build
  verdes. Limites declarados: saídas vivem no mesmo navegador (outro
  aparelho é Fases 12/13); APIs de tela/tela cheia variam por
  navegador e exigem gesto; homologação em equipamento real e culto
  simulado de 2h seguem para o piloto.

### Fase 8 — Estúdio de temas · mergeada (PR #12)

- **Objetivo:** a igreja adapta o visual sem depender de temas fixos.
- **Escopo:** editor de tema (cores, fonte, fundo imagem/vídeo local,
  intensidade do pulso), temas por música/culto, importar/exportar tema,
  prévia ao vivo; temas continuam originais ou da própria igreja.
- **Critérios de aceite:** criar e aplicar um tema próprio sem reiniciar a
  projeção; tema exportado importa igual em outro computador; desempenho do
  telão mantido em computador modesto.
- **Estado:** mergeada (PR #12). Tema
  resolvido completo (fundo gradiente/cor/imagem/vídeo local ou URL,
  escurecimento, cores, névoa/feixes/halo/chão, partículas com teto,
  grão, vinheta, tipografia, animação palavra por palavra, pulso,
  transição) com clamp/validação e contraste WCAG; 5 temas originais
  aprovados intactos/restauráveis + 5 variações originais de
  conferência (dourado clássico, azul profundo, vinho, verde
  esmeralda, monocromático). Estúdio visual no operador e na
  biblioteca com prévia do telão de verdade, desfazer/restaurar e
  aviso de contraste; temas personalizados (criar de qualquer tema,
  duplicar, renomear, excluir com confirmação, aplicar como padrão),
  tema por música/culto/item com prioridade item > música > culto >
  padrão global testada, aplicar sem reiniciar a projeção. Mídia
  local validada com limites declarados (imagem 1,5 MB, vídeo em loop
  6 MB) só neste navegador — fora de backup/nuvem/pacote — ou URL
  https, com reserva graciosa; pacotes JSON versionados com prévia e
  duplicado sinalizado. `themeIndex` migra para `themeId`, backup v4
  lê v1–v3, sync/nuvem tolerantes (cliente antigo não apaga temas),
  colunas de tema no PostgreSQL (migration escrita à mão, nuvem
  desligada), `ProjectionState` v5 retrocompatível para as 4 saídas.
  Decisão D17, guia em `docs/USER_GUIDE.md`. 156 testes/lint/
  typecheck/build verdes. Limites declarados: mídia local limitada
  pelo armazenamento do navegador e não acompanha backup/nuvem/
  pacote; fontes além da Archivo são do sistema; homologação visual
  em equipamento real segue para o piloto.

### Fase 9 — Áudio reativo · mergeada (PR #13)

- **Objetivo:** fundo que responde à banda de verdade, com controle fino.
- **Escopo:** seleção de dispositivo de entrada, calibração de sensibilidade
  e ruído de fundo, detecção de bumbo refinada (hoje FFT 40–150 Hz),
  medidor de nível, modos de reação por tema, reserva automática sem áudio.
- **Critérios de aceite:** homologação em equipamento real (mesa/microfone da
  igreja) com pulso no tempo e sem falsos disparos entre músicas; sem áudio,
  o tema anima sozinho e nada trava.
- **Estado:** implementada em 2026-12-13, aguardando merge. Detector
  puro (`lib/beat-detector.ts`) com faixas, limiar adaptativo,
  dominância de graves contra voz, tempo mínimo entre batidas,
  sensibilidade/ganho e BPM ao vivo com confiança; fontes microfone
  (seleção de dispositivo com fallback), linha da mesa, metrônomo/
  demo e tap tempo, com erros de permissão/queda em pt-BR sem
  derrubar a projeção. Reação combinável por modo (luz, halo,
  partículas, feixes, brilho da palavra) no operador e por tema,
  plena só no telão (retorno discreto com BPM/compasso opcionais,
  transmissão/celular desligados por padrão); calibração assistida,
  medidor por faixas e contador de batidas no painel. BPM/compasso
  da música como referência; avanço automático por compassos
  desligado por padrão e cancelado por qualquer ação manual.
  `Settings.audio` com migração/clamp, backup v5 (lê v1–v4),
  sync/nuvem tolerantes, coluna JSON no PostgreSQL (migration
  escrita à mão, nuvem desligada), `ProjectionState` v6
  retrocompatível. Decisão D18, guia em `docs/USER_GUIDE.md`. 185
  testes/lint/typecheck/build verdes. Limites declarados: detecção
  real depende de microfone/ambiente e só a homologação no culto
  valida (sem teste de áudio real nesta fase); CI segue aguardando
  permissão de workflows.

### Fase 10 — Módulo Bíblia · mergeada (PR #14)

- **Objetivo:** Bíblia completa e rápida para o pregador pedir qualquer texto.
- **Escopo:** navegação por livro/capítulo além da referência digitada,
  busca por palavra-chave, favoritos/histórico ampliado, comparação de
  trechos, somente traduções com licença compatível e crédito exibido.
- **Critérios de aceite:** qualquer referência dos 66 livros projeta em
  segundos, offline; crédito da licença sempre visível; nenhuma tradução
  protegida embutida ou baixada.
- **Estado:** implementada em 2026-12-13 e mergeada na `main`
  (PR #14). Parser
  ampliado (intervalos, capítulos inteiros/em intervalo, trecho entre
  capítulos, listas), busca por palavra-chave tolerante a acentos com
  destaque/contexto/progresso/cancelamento e teclado nos resultados,
  capítulo navegável, projeção em blocos/versículo a versículo/leitura
  responsiva, atual/próximo no retorno do palco, fonte adaptativa,
  favoritos/histórico projetadas-lidas/marcadores/anotações/listas e
  planos de leitura, passagem direto para o plano do culto, versículo
  do dia na tela de logo e arquitetura multi-tradução (seleção,
  comparação na prévia, importação pelo usuário com aviso de direitos;
  embutida só a Bíblia Livre CC BY 3.0 BR com crédito sempre visível).
  `Settings.bible` com migração/clamp, backup v6 (lê v1–v5),
  sync/nuvem tolerantes, coluna JSON no PostgreSQL (migration escrita
  à mão, nuvem desligada), `ProjectionState` v7 retrocompatível.
  Decisão D19, guia em `docs/USER_GUIDE.md`. 202 testes/lint/
  typecheck/build verdes. Limites declarados: nenhuma segunda tradução
  livre verificável embutida (importação cobre o uso legítimo);
  referências cruzadas aguardam fonte livre estruturada; texto
  importado fica no computador do operador; homologação visual no
  culto segue para o piloto; CI aguarda permissão de workflows.

### Fase 11 — Monitor de retorno (palco) · mergeada (PR #15)

- **Objetivo:** a banda vê frase atual, próxima e informações do culto.
- **Escopo:** saída de palco independente (janela/tela própria), relógio,
  contagem, mensagens ao palco, layout pensado para leitura à distância.
- **Critérios de aceite:** palco e congregação independentes (fechar um não
  afeta o outro); homologação com monitor real; culto simulado de 2h com as
  duas saídas ativas.
- **Estado:** implementada em 2026-12-13 e mergeada na `main`
  (PR #15). Retorno profissional em `/projecao/palco` (frase
  atual/próxima, seção atual/próxima, próximo item, tom/BPM,
  referência bíblica atual/próxima, relógio, cronômetro do culto/item
  com estimativas, contagem, tempo musical), mensagens do operador
  exclusivas do palco (texto livre + prontas editáveis, expiração
  configurável, limpar; isolamento testado contra
  telão/transmissão/celular), quatro layouts salvos da saída palco,
  cronômetro iniciar/pausar/zerar com alerta de estouro só no
  retorno/operador, emergência calma e reconexão por handshake com
  tempos por timestamp. `Settings.stageMonitor` com migração/clamp,
  backup v7 (lê v1–v6), sync/nuvem/abas tolerantes, coluna JSON no
  PostgreSQL (migration escrita à mão, nuvem desligada),
  `ProjectionState` v8 retrocompatível. Decisão D20, guia em
  `docs/USER_GUIDE.md`. 217 testes/lint/typecheck/build verdes.
  Limites declarados: homologação com monitor real e culto simulado
  de 2h seguem para o piloto; CI aguarda permissão de workflows;
  nuvem desligada.

### Fase 12 — Controle remoto · mergeada (PR #16)

- **Objetivo:** controlar a projeção pelo celular, com segurança.
- **Escopo:** pareamento por código/QR, permissões por papel (avançar, Bíblia,
  emergência), sessão com expiração e revogação, funcionamento na rede local
  sem internet quando possível.
- **Critérios de aceite:** controle não autorizado é impossível (sem
  pareamento, nada responde); revogar corta o acesso na hora; latência de
  avanço imperceptível no culto simulado.
- **Estado:** mergeada em 2026-12-13 (PR #16, merge `05c205c`).
  Canal remoto nas rotas do próprio app
  (`/api/remoto`) com polling curto — sem serviço pago, na nuvem
  (login na conta) e em servidor local na rede da igreja sem
  internet (memória do processo); sem servidor, o limite é
  declarado na interface. Pareamento por código temporário de uso
  único (expira, rate limiting) + aprovação do operador com papel
  (completo, só avançar/voltar, só mensagens do palco, somente
  leitura) + sessão com expiração e revogação imediata; token/código
  só como hash, comandos validados por schema com idempotência/
  sequência e expiração na fila, confirmação no celular, reconexão
  automática, indicadores nos dois lados, auditoria quem/quando/o
  quê e operador principal único que sempre manda mais. Interface
  mobile-first em `/remoto`. `Settings.remote` com migração/clamp
  (nasce desligado), backup v8 (lê v1–v7), sync/nuvem/abas
  tolerantes, tabelas `Remote*` no PostgreSQL (migration à mão,
  nuvem desligada), `ProjectionState` v9 retrocompatível. Decisão
  D21, guia em `docs/USER_GUIDE.md`. 238 testes/lint/typecheck/build
  verdes e smoke HTTP do fluxo completo de pareamento no servidor
  local. Limites declarados: latência de polling (~1s até refletir),
  aba do operador precisa ficar aberta/visível, homologação em
  rede/celular reais e culto simulado de 2h seguem para o piloto;
  QR do código e Bíblia pelo remoto ficam para evolução futura;
  CI aguarda permissão de workflows; nuvem desligada.

### Fase 13 — Transmissão e streaming · mergeada (PR #17)

- **Objetivo:** letra legível na live sem poluir o telão da igreja.
- **Escopo:** saída lower-third transparente para OBS (browser source),
  layout próprio para transmissão, sincronização com a frase atual,
  independência das outras saídas.
- **Critérios de aceite:** OBS captura a saída e a letra acompanha o operador;
  congregação/palco/transmissão independentes; homologação em transmissão de
  teste real.
- **Estado:** implementada em 2026-12-13 e mergeada na `main`
  (PR #17, merge `74e54b9`). Modos próprios da live alternáveis pelo operador
  sem afetar telão/retorno (lower-third configurável — posição,
  largura/altura, fundo sólido/transparente/chroma verde/magenta/
  azul, opacidade, borda/sombra, fonte própria, créditos da música
  e referência bíblica, animação suave —; letra + fundo do tema em
  tela cheia; versículo em destaque; aviso/contagem; tela de espera
  com logo/relógio/contagem), áreas seguras YouTube/Shorts/
  Instagram/TikTok (16:9 e 9:16, proporções 9:16/1:1/4:5 no motor
  de saídas) com guias e prévia simulando a live só no operador,
  guia de captura OBS/vMix no `docs/USER_GUIDE.md` (captura de
  janela/navegador, chroma, transparente quando aplicável, resolução
  recomendada, sem cursor/moldura, segunda tela ou mesma máquina) e
  isolamento por construção (mensagem do palco/histórico/erro/
  controles fora da live; emergência/tela preta limpam; reconexão
  restaura por timestamp; leve sem pulso/partículas).
  `Settings.stream` com migração/clamp, backup v9 (lê v1–v8),
  sync/nuvem/abas tolerantes, coluna JSON `stream` (migration à mão,
  nuvem desligada) e `ProjectionState` v10 retrocompatível. Decisão
  D22. 262 testes/lint/typecheck/build verdes e smoke HTTP das rotas
  e saídas. Limites declarados: sem teste com OBS/vMix reais nem live
  de teste (piloto); fundo transparente real depende do método de
  captura; CI aguarda permissão de workflows; `npm audit` 403 neste
  ambiente; nuvem desligada.

### Fase 14 — Offline-first · mergeada (PR #18)

- **Objetivo:** o culto nunca depende da internet; a nuvem é sincronização,
  não requisito.
- **Escopo:** estratégia offline definitiva (armazenamento local estruturado,
  fila de alterações, resolução de conflito além do "última escrita vence"
  atual), indicador claro de estado, atualização do app sem perder dados.
- **Critérios de aceite:** culto simulado de 2h inteiro offline, com edição
  de músicas no meio; ao reconectar, tudo sincroniza sem perda nem duplicação;
  atualizar o app preserva os dados locais.
- **Estado:** implementada em 2026-12-13 e mergeada na `main`
  (PR #18, merge `83a982f`). Funcionamento completo offline (biblioteca,
  plano, Bíblia, temas, 4 saídas, retorno, transmissão local e
  controle na mesma máquina) com PWA instalável, cache versionado,
  "Preparar para offline" (shell + 66 livros) e atualização segura
  (versão nova espera confirmação; nunca reload forçado; modo culto
  trava atualização e avisos intrusivos com indicador discreto).
  Armazenamento robusto: espelho durável dos dados grandes no
  IndexedDB com migração sem perda do localStorage, restauração e
  fallback gracioso, uso de espaço visível e limpeza só de caches
  antigos. Fila de sincronização persistida com ordem, idempotência
  por operação, retry com backoff com teto, pendências visíveis
  (quantas, desde quando), sync automática ao reconectar +
  manual. Conflitos por metadados versionados e impressões digitais:
  mesclagem item a item, mesmo item dos dois lados pede escolha em
  pt-BR (manter minha/usar a outra/mesclar), servidor 409 sem
  sobrescrever, histórico em linguagem simples. Conexão honesta
  (online/offline/servidor inacessível/nuvem desligada/sem conta).
  `Settings.sync` com migração tolerante (`syncAbsent`), backup v10
  (lê v1–v9), coluna JSON `sync` + idempotência/versão em
  `SyncState` (migration à mão, nuvem desligada), `ProjectionState`
  v10 inalterado. Decisão D23, guia em `docs/USER_GUIDE.md`. 291
  testes/lint/typecheck/build verdes e smoke HTTP das rotas, do
  `/sw.js` e do manifest. Limites declarados: sincronização real
  exige a nuvem ligada (Neon/Vercel, passos do David); sem teste em
  aparelhos reais nem culto simulado de 2h offline (piloto); CI
  aguarda permissão de workflows; `npm audit` 403 neste ambiente.

### Fase 15 — Banco de dados e infraestrutura · mergeada no PR #19

- **Objetivo:** base de dados e hospedagem prontas para crescer sem susto.
- **Escopo:** ligar a nuvem (Neon + Vercel), migrations disciplinadas,
  ambientes (produção/preview), limites e custos monitorados, índices e
  consultas revisados, estratégia de backup do banco (detalhe na Fase 19).
- **Critérios de aceite:** nuvem ligada e verificada em produção; migration
  aplicada sem derrubar o app; custo mensal conhecido e dentro do plano.
- **Estado:** implementada em 2026-12-13 no staging local, aguardando
  publicação/merge — a nuvem em si continua desligada (criar Neon,
  variáveis na Vercel e rodar migrations são passos do David, com
  guia completo em `docs/DATABASE.md`; nenhum serviço foi contratado).
  Auditoria completa schema × migrations × consultas × isolamento:
  histórico consistente (banco vazio sobe do zero em ordem), mas o
  runtime quebraria ao ligar — Prisma 7 exige driver adapter
  (`@prisma/adapter-pg` + `pg` instalados, pool com timeouts).
  Consultas sem N+1 nos caminhos críticos, transação do snapshot com
  timeout de 30 s, paginação opt-in da biblioteca, erro de banco em
  pt-BR em todas as rotas sem derrubar o modo local, isolamento
  reforçado nas escritas. Modelagem final com preparação
  multi-igreja sem cobrança (`Church`/`ChurchMember`, `churchId`
  anulável; isolamento continua por conta, sync inalterado) e
  `AuditLog`; unicidade de `clientId` dentro do pai e índices das
  consultas reais, tudo em migration aditiva nova. Operação:
  `/api/health`, `db:check` somente leitura (contagens, integridade,
  vazamento entre contas), seed somente de desenvolvimento com
  travas, dump PostgreSQL + restauração documentada, `.env.example`
  completo. Decisão D24. 308 testes/lint/typecheck/build verdes e
  smoke HTTP das rotas. Limites declarados: migrations escritas à
  mão nunca rodaram contra PostgreSQL real neste ambiente (rede
  bloqueia `prisma generate`/`migrate`; sem banco descartável aqui)
  — primeira execução e teste de restauração ao ligar o Neon, em
  banco de teste; custo mensal só existe depois de ligar (plano
  gratuito do Neon para começar, monitorar no painel); CI aguarda
  permissão de workflows; `npm audit` 403 neste ambiente.

### Fase 16 — Autenticação e permissões · mergeada no PR #20

- **Objetivo:** contas de igreja com papéis, não só um usuário solto.
- **Escopo:** confirmação de e-mail, recuperação de senha, igreja/equipe com
  papéis (administrador, operador, somente leitura), convites, sessões
  revogáveis, registro de quem fez o quê.
- **Critérios de aceite:** recuperar senha e confirmar e-mail de ponta a
  ponta; papel sem permissão não altera dados nem controla projeção; revogar
  sessão corta o acesso.
- **Estado:** mergeada no PR #20 (merge `0e6994dc`). Nuvem e provedor
  de e-mail continuam desligados
  (configurar Neon/Vercel e o provedor por variáveis de ambiente são
  passos do David; nenhum serviço foi contratado). Conta completa:
  confirmação (48h), recuperação (1h, encerra todas as sessões),
  troca de senha/e-mail com reverificação, sessões por aparelho
  listáveis/revogáveis e "sair de todos"; contas existentes nascem
  verificadas e a senha antiga continua entrando. Igreja/equipe com
  quatro papéis (administrador/operador/editor de biblioteca/somente
  leitura), convites de uso único com expiração, transferência de
  administração protegida e **matriz de permissões conferida no
  servidor em toda rota** (sem vínculo 404, sem permissão 403;
  somente leitura não altera biblioteca nem plano). Biblioteca/plano
  compartilhados com `churchId` + id prefixado, isolados do snapshot
  pessoal (`churchId: null` no escopo pessoal) — cliente antigo e
  modo local intactos. Rate limit por IP+e-mail + bloqueio
  progressivo no banco, tokens só como hash, auditoria de
  conta/equipe. Decisão D25, cache do PWA `louvorpro-v7`. Limites
  declarados: e-mail real depende do provedor configurado; a
  mesclagem automática da biblioteca da igreja no snapshot do
  operador é evolução futura; sem teste contra banco real neste
  ambiente; CI aguarda permissão de workflows; `npm audit` 403 aqui.

### Fase 17 — Segurança e privacidade (OWASP/LGPD) · mergeada no PR #21

- **Objetivo:** produto seguro por padrão e em conformidade com a LGPD.
- **Escopo:** revisão OWASP (headers, CSP, CSRF, rate limit distribuído,
  validação), política de privacidade e termos, minimização de dados,
  exportação/exclusão de dados do usuário, dependências auditadas.
- **Critérios de aceite:** checklist OWASP aplicável revisado e registrado em
  `SECURITY.md`; direitos LGPD atendidos (acesso, exportação, exclusão);
  `npm audit` sem vulnerabilidade alta conhecida sem mitigação registrada.
- **Estado:** mergeada no PR #21. Auditoria completa sem achado crítico/alto
  (tabela em `SECURITY.md`): headers/CSP por classe de rota
  (projeção incorporável só pela própria origem, captura OBS/vMix
  intacta), proxy CSRF/tipo/teto nas mutações da API, rate limit
  distribuído no PostgreSQL com reserva em memória (autenticação,
  pareamento, convites, escrita, exportação, exclusão), link de
  e-mail sem confiar em Host forjado, logs redigidos, sessão com
  inatividade máxima, service worker sem cachear link com token.
  LGPD executável: página `/privacidade`, inventário de dados,
  exportação JSON completa, exclusão com confirmação forte e 30
  dias de graça cancelável, retenção definida, aceite versionado e
  encarregado por ambiente (`docs/PRIVACY.md`). Decisão D26, cache
  do PWA `louvorpro-v8`, migration aditiva. Limites declarados:
  nuvem desligada (migration sem teste contra PostgreSQL real),
  `npm audit` 403 neste ambiente (dependências não auditadas aqui,
  nenhuma nova), sem pentest externo, CI aguardando permissão de
  workflows e checklist jurídico pré-lançamento como decisão do
  David.

### Fase 18 — Performance e acessibilidade · mergeada no PR #22

- **Objetivo:** rápido no computador da igreja e usável por todo mundo.
- **Escopo:** orçamento de performance (carregamento, animação), redução de
  bundle, acessibilidade do operador (teclado, leitor de tela, contraste,
  `prefers-reduced-motion`), testes em hardware modesto.
- **Critérios de aceite:** métricas registradas antes/depois; operação
  completa só por teclado; animação fluida no computador modesto de teste.
- **Estado:** mergeada no PR #22 (merge `20d15898`). Medido
  antes/depois (`docs/PERFORMANCE.md`):
  chunk do operador 255.506 → 102.360 B (−60%), busca em 2.000
  músicas ~110 ms → ~1 ms quente; painéis pesados sob demanda com
  preparo offline pré-carregando tudo (cache `louvorpro-v9`, regra
  de token da Fase 17 intacta), modo de desempenho
  auto/completo/equilibrado/leve só neste computador (estado v11),
  listas incrementais. Acessibilidade WCAG 2.2 AA como alvo
  (`docs/ACCESSIBILITY.md`): skip link, foco visível, abas
  completas, atalhos sem conflito com campo/controle/abas,
  aria-live da troca do telão, contraste calculado e testado,
  alvos de 44px, zoom 200%, reduced-motion. Decisão D27, 375
  testes. Limites declarados: sem hardware real de igreja, leitor
  de tela real nem Lighthouse neste ambiente — checklist de
  homologação manual em `docs/ACCESSIBILITY.md` para o piloto;
  total de JS sobe ~10% por duplicação entre chunks (declarado);
  nuvem desligada, CI aguardando permissão de workflows,
  `npm audit` 403 aqui.

### Fase 19 — Backup e recuperação · mergeada (PR #23)

- **Objetivo:** nenhum culto perdido por falha de disco, conta ou atualização.
- **Escopo:** backup local exportável (biblioteca, cultos, temas,
  preferências), backup da nuvem, restauração guiada com validação,
  retenção definida.
- **Critérios de aceite:** restaurar um backup real em instalação limpa e
  conferir os dados; backup corrompido é detectado e recusado sem apagar o
  estado atual.
- **Estado:** implementada em 2026-12-14 e mergeada no PR #23.
  Backup completo v11 com origem e soma de
  verificação (v1–v10 importáveis com aviso), pré-visualização com
  mesclar sem duplicar × substituir, pontos de restauração locais
  automáticos antes de importar/restaurar/excluir/atualizar com
  retenção configurável e teto de tamanho, lembrete de backup fora
  do modo culto, recuperação de sessão interrompida (culto/item/
  frase, 12h), exportações parciais com soma (biblioteca/culto/
  temas) e guia de desastre em `docs/BACKUP.md` alinhado ao dump
  (Fase 15) e à exportação LGPD (Fase 17). Decisão D28, migration
  aditiva, 397 testes. Limites declarados: sem backup automático
  para nuvem externa (depende de serviço que o David escolher),
  soma não é assinatura, ponto local não sobrevive a limpar dados
  do site, nuvem desligada/migration sem PostgreSQL real, CI
  aguardando permissão de workflows, `npm audit` 403 aqui;
  restauração em instalação limpa real fica para o piloto.

### Fase 20 — Aplicativo Windows (Tauri) · mergeada (PR #24)

- **Objetivo:** entregar na igreja como programa instalável, offline de
  verdade.
- **Escopo:** empacotar o mesmo código com Tauri, controle do segundo
  monitor, áudio da mesa, atualização automática segura, instalador assinado
  se viável.
- **Critérios de aceite:** instalar e operar um culto simulado de 2h sem
  internet num Windows comum; atualizar preserva dados; homologação com
  projetor/monitor e áudio reais.
- **Estado:** implementada em 2026-12-14 e mergeada no PR #24. Tauri v2 como casca do mesmo front (exportação
  estática só no build desktop, cópia temporária sem `app/api/**`/
  `proxy.ts`, web sem regressão), modo local completo offline,
  janelas nativas das saídas com monitor/tela cheia, diálogo nativo
  no backup, atalhos globais opt-in, instância única, CSP e
  capabilities mínimas por janela, NSIS por usuário pt-BR + MSI,
  conta/sync/remoto declarados como dependentes da nuvem futura
  (base de API configurável, limite do cookie cross-origin
  documentado). Decisão D29, guia e checklist em `docs/DESKTOP.md`,
  414 testes. Limites declarados: sem Windows/Rust no ambiente de
  implementação — instalador, WebView2, monitores, desempenho e
  assinatura não homologados (checklist em `docs/DESKTOP.md` é o
  critério de aceite); sem updater/assinatura/loja (despesa e
  decisão do David); CI Windows aguardando permissão de workflows;
  `npm audit` 403 aqui.

### Fase 21 — Testes e homologação · mergeada (PR #25)

- **Objetivo:** cada mudança verificada automaticamente antes do merge e
  homologação real com roteiro executável, sem confundir teste com piloto.
- **Escopo:** GitHub Actions (test, lint, typecheck, build), testes de
  integração da API, E2E com Playwright dos fluxos críticos (operar culto,
  projetar Bíblia, offline, emergência), cobertura das regras de domínio.
- **Critérios de aceite:** PR sem CI verde não mergeia; E2E cobre os fluxos
  críticos e roda em tempo aceitável; regressões viram teste antes da
  correção. Estratégia em `docs/TESTING.md`.
- **Estado:** implementada em 2026-12-14 e mergeada na `main` (PR #25).
  Auditoria da suíte por área crítica (nenhum teste
  vazio/duplicado; 46 leituras estáticas e 1 teste de tempo declarados
  como trava, não como comportamento), 39 testes novos — culto completo
  simulado sobre a lógica pura (plano, frases, tela preta, palco
  isolado, queda de internet, fechar/reabrir, restaurar backup,
  pareamento remoto) e robustez (backup v1–v10 e projeção v1–v10 em
  matriz, 2.500 músicas, letras longas, acentos/emoji, virada de
  dia/mês/ano, sem microfone/rede/conta) — total 453 testes. Roteiro
  de piloto real em `docs/PILOT.md` (9 blocos com preparação, passos,
  critério de sucesso, registro e plano B; critérios consolidados
  "igreja do David" × "outras igrejas"; provado × depende do piloto ×
  depende do David). Decisão D30. Limites declarados: homologação real
  é o piloto (nenhum bloco executado ainda), CI aguardando permissão de
  workflows (arquivo pronto), integração da API e E2E Playwright
  dependem de nuvem ligada/navegador no CI, `npm audit` 403 aqui.

### Fase 22 — Preparação comercial SaaS · interrompida pelo saneamento

- **Objetivo:** transformar o produto validado em serviço vendável para
  igrejas.
- **Escopo:** multi-igreja, planos e limites, cobrança (Pix/cartão), página
  comercial, suporte, métricas de uso com privacidade, termos comerciais.
  Só depois do piloto e de demanda validada fora da igreja do David.
- **Critérios de aceite:** uma igreja externa usa pagando, com dados isolados
  das demais; cobrança e cancelamento funcionam; custo por igreja conhecido.
- **Estado:** interrompida pela ordem de saneamento do David em
  2026-12-14, antes de publicação. O resíduo implementado foi
  preservado fora do repositório e removido do staging; nenhuma
  cobrança, plano ou página comercial entra sem nova decisão dele,
  depois do saneamento e do piloto.

### Fora das fases — Letra no celular · implementada, aguardando piloto

- **Origem:** pedido do David em 2026-12-17, exceção autorizada à
  regra de estabilização (a Fase 22 continua interrompida).
- **Entrega:** página pública `/acompanhar` somente leitura para a
  congregação acompanhar a letra no celular pelo Wi-Fi da igreja,
  painel do operador com QR local, código de acesso opcional e QR
  no telão entre músicas opcional e desligado por padrão; polling
  com ETag, um snapshot por sala, teto de 300 leitores, isolamento
  do estado público provado por teste. Decisão D31, guia em
  `docs/USER_GUIDE.md`, 527 testes.
- **Estado:** implementada e verificada por suíte/build/smoke local;
  **não homologada** — dezenas de celulares reais na rede da igreja
  são o bloco 10 de `docs/PILOT.md`, ainda não executado. Nuvem
  desligada: endereço público depende dela ou do servidor local.
  Recurso sem bloco aprovado fica desligado no culto real (D30).

### Fora das fases — Busca de música online · implementada, aguardando piloto

- **Origem:** pedido do David em 2026-12-17.
- **Entrega:** painel "Buscar música online" na biblioteca com
  seletor de fonte — **Vagalume** (padrão; chave gratuita pessoal do
  operador, só no aparelho, artista + música, tradução como opção,
  link registrado, captcha na tela) ou **LRCLIB** (sem chave, termo
  solto) — direto do navegador do operador, local, nuvem e desktop,
  com prévia, duplicada avisada e importação como rascunho para
  revisão no editor (nunca salva direto). Origem registrada em
  `lyricsSource` com data (e link, no Vagalume), sem migration.
  Decisão D32 + adendo, guia em `docs/USER_GUIDE.md`, 566 testes.
- **Estado:** implementada e verificada por suíte com fonte simulada,
  lint, typecheck e builds; **não homologada** com as fontes reais
  na rede da igreja (bloco 11 de `docs/PILOT.md`). Nem toda música
  está nas fontes e a letra pode vir errada — a revisão é do
  operador.

### Fora das fases — Biblioteca de mídia local · implementada, aguardando piloto

- **Origem:** pedido do David em 2026-12-17 (imagem do computador
  congelada no telão; no mesmo dia, imagens em movimento em loop).
- **Entrega:** aba Mídia com envio de imagem fixa PNG/JPG/WebP,
  imagem em movimento GIF/WebP animado e vídeo local MP4/WebM em
  loop (arrastar-e-soltar, busca, renomear, excluir com aviso,
  medidor, tetos por tipo e magic bytes/container; SVG e
  MOV/MKV/AVI recusados com orientação), biblioteca no IndexedDB
  isolada por conta/igreja, item de imagem/vídeo do plano
  escolhendo da biblioteca ou URL, enquadramento
  preencher/caber/esticar + fundo + legenda, repetir em loop
  (ligado por padrão) e som do vídeo (mudo por padrão), Congelar
  (F) pausando no quadro/poster e Pausar (A)/leve mostrando o
  quadro parado. Referência codificada em `mediaRef` sincroniza
  como texto sem migration; arquivo nunca sincroniza, fora do
  backup com aviso, nunca no público/remoto. Decisão D33 + adendo,
  guia em `docs/USER_GUIDE.md`, 587 testes.
- **Estado:** implementada e verificada por suíte/lint/typecheck/
  builds; **não homologada** no equipamento real (bloco 12 de
  `docs/PILOT.md`, incluindo loop de verdade no projetor e
  desempenho). Áudio local segue por URL.

## Próximo ciclo — depende de decisão do David

Nada abaixo está autorizado nem agendado; cada item é decisão do
David, na ordem que ele escolher:

1. **Piloto real** (`docs/PILOT.md`): os 15 blocos no equipamento e na rede
   da igreja, depois um culto real — é o que separa "pronto para a igreja
   do David" de "pronto para outras igrejas" (D30).
2. **Nuvem ligada**: criar o Neon, preencher variáveis no Vercel, rodar
   migrations contra PostgreSQL real, `db:check`, backup/restauração
   testados (`docs/DATABASE.md`).
3. **CI no GitHub Actions (ativo)**: manter os quatro jobs obrigatórios
   verdes antes de cada merge, incluindo integração, E2E e artefatos Windows.
4. **Instalador Windows (compilação ativa)**: validar em Windows real
   (checklist em `docs/DESKTOP.md`); assinatura e updater são despesa e
   decisão do David.
5. **Provedor de e-mail**: configurar e testar confirmação/recuperação
   (`docs/DATABASE.md`); sem ele, os limites seguem declarados.
6. **Fase 22 (SaaS), se um dia**: só depois do saneamento, do piloto e
   de demanda validada fora da igreja do David, com nova decisão dele.
   O modo local continua gratuito e completo em qualquer cenário.

## Como este roadmap muda

Mudanças de escopo ou ordem são registradas aqui com a justificativa, e o
`CHANGELOG.md` registra o que foi entregue. Decisões estruturais vão para
`docs/DECISIONS.md`. Nada aqui autoriza despesa, produção ou merge sem
aprovação do David — o fluxo é branch + PR, merge só com o ok dele.
