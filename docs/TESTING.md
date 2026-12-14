# Testes — LouvorPro

## Como rodar hoje

Pré-requisito: Node.js 20 ou mais novo, dependências instaladas
(`npm install`). Nenhum banco ou rede é necessário para os testes atuais.

```bash
npm test           # testes unitários: node:test via tsx (tests/**/*.test.ts)
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit (TypeScript estrito)
npm run build      # build de produção (prisma generate + next build)
```

Os quatro comandos são a verificação obrigatória antes de abrir PR
(ver `CONTRIBUTING.md`).

## O que os testes atuais cobrem

21 testes unitários da lógica pura, todos verdes na auditoria inicial da
Fase 1 (2026-12-12, `npm test`: 21 pass, 0 fail):

| Arquivo | Cobre |
| --- | --- |
| `tests/lyrics.test.ts` (7) | Quebra da letra em frases, marcadores `[Verso]`/`[Refrão]` (com parênteses/dois-pontos), linhas vazias, letra vazia, reconstrução `phrasesToLyrics`, reordenação `moveItem` sem mutar o original |
| `tests/bible.test.ts` (10) | Os 66 livros cadastrados, referência por extenso/com dois-pontos, sem acento, abreviação, capítulo inteiro, intervalo de versículos, Jó × João, livro de um capítulo, erros amigáveis, paginação sem cortar versículo |
| `tests/sync.test.ts` (4) | "Última escrita vence" (`resolveSync`), oferta de importação em conta nova, fila offline guardando só o snapshot mais recente, isolamento por usuário (`onlyOwnedBy`/`isOwnedBy`) |

Desde então a suíte cresceu com cada fase (185 testes na Fase 9):
`tests/regressao-fase1.test.ts` (regressões da auditoria),
`tests/operator.test.ts` (prévia×ao vivo, comandos, atalhos — Fase 4),
`tests/library.test.ts` (busca/filtros, ordem de execução,
arquivo/lixeira, duplicação, importação/exportação, migração de dados
antigos e contagem de uso — Fase 5) e `tests/service-plan.test.ts`
(migração do setlist antigo, schema tolerante, duplicar/modelo/
histórico, reordenação, blocos, duração total, navegação entre itens
pulando indisponível, contagem regressiva pura, validação de mídia,
exportação texto/JSON, backup v2→v3 e projeção v3 — Fase 6) e
`tests/outputs.test.ts` (papéis/rotas, padrão/clamp/migração da
configuração por saída, proporção sem corte, área segura, escala de
fonte, status/recuperação por saída, mensagens de presença com
papel, projeção v4 retrocompatível, geometria lembrada e detecção de
telas saneada — Fase 7), `tests/themes.test.ts` (tema resolvido,
contraste, prioridade, mídia, pacotes, backup/projeção — Fase 8) e
`tests/beat-detector.test.ts` (detector com sinais sintéticos,
limiar adaptativo, BPM/confiança, tap tempo, calibração, reação por
modo/saída, migração de áudio, backup v5 e projeção v6 — Fase 9;
áudio real não é testável aqui e homologa no culto) e
`tests/bible-pro.test.ts` (parser ampliado, busca por palavra-chave,
favoritos/histórico/listas, importação de tradução, migração de
dados bíblicos, backup v6 e projeção v7 — Fase 10; textos de exemplo
são fictícios de teste) e `tests/stage-monitor.test.ts` (cronômetro
do culto/item por timestamp — iniciar/pausar/zerar/trocar item/
estouro —, expiração e saneamento de mensagens, layouts/config
clamp e migração, **isolamento da mensagem do palco** das saídas
telão/transmissão/celular, backup v7 e projeção v8 retrocompatível —
Fase 11) e `tests/remote.test.ts` (código de pareamento —
formato/expiração/uso único —, aprovação/papéis/revogação/expiração
de sessão, permissões por papel, idempotência/sequência de comandos,
expiração de comando na fila, rate limiting, validação por schema,
recorte do estado refletido por papel, operador principal, migração
de `Settings.remote`, backup v8 e projeção v9 retrocompatível —
Fase 12) e `tests/stream.test.ts` (modos e cenas da transmissão —
emergência/tela preta/ocultar limpando a live, versículo sem
versículo caindo para tela cheia —, geometria/fundo do lower-third,
áreas seguras por plataforma e proporções 9:16/1:1/4:5, créditos do
cadastro com interruptores, **isolamento da live** — mensagem do
palco/remoto fora do modelo, emergência limpando até a frase —,
migração/clamp de `Settings.stream`, backup v9 e projeção v10
retrocompatível, alternância imediata em prévia/congelado — Fase 13)
e `tests/offline.test.ts` (cache versionado espelhado no `sw.js` sem
`skipWaiting` forçado, preparo offline com os 66 livros, limpeza só
de caches antigos, decisão de atualização/modo culto, fila com
ordem/idempotência/coalescência/backoff e migração da fila antiga,
histórico, estado de conexão honesto, conflitos item a item —
mesclagem, exclusão × edição, sem base comum —, decisão do servidor
aplicar/duplicada/conflito, plano de migração de armazenamento sem
perda, uso de espaço, `syncAbsent` em schema/snapshot/abas, backup
v10 e persistência de fila/metadados/histórico/modo culto no
repositório com localStorage falso — Fase 14) e
`tests/database.test.ts` (paginação da biblioteca, erro de banco em
pt-BR sem vazar detalhe, leitura segura da DATABASE_URL, travas do
seed de desenvolvimento, auditoria saneada, health check, resumo de
integridade e consistência estática schema × migrations — toda
tabela criada, todo índice/unicidade do schema presente no SQL,
escrita por id interno sempre com o dono — Fase 15) e
`tests/accounts.test.ts` (matriz de permissões dos quatro papéis,
tokens/convites de uso único com expiração, política de senha nova
× login com senha antiga, bloqueio progressivo, configuração do
provedor de e-mail sem vazar chave, isolamento pessoal × igreja e
permissão conferida em toda rota de igreja — Fase 16),
`tests/security.test.ts` (headers/CSP por classe de rota, rate
limit, CSRF, link de e-mail sem Host forjado, log redigido, XSS em
importações/temas/mídia e auditoria estática de autorização e
segredos) e `tests/privacy.test.ts` (inventário LGPD completo,
exportação sem segredo, exclusão com graça, consentimento e
autorização negativa — Fase 17) e
`tests/performance-accessibility.test.ts` (perfil de desempenho
auto/manual, estado v11, busca em 2.000 músicas com teto de tempo
generoso, contraste AA calculado da interface e dos temas, guarda
de atalhos, regra de cache sem token, code splitting e presença de
skip link/aria-live/foco por análise estática — Fase 18; backup v11
com soma, mescla sem duplicação, pontos de restauração e sessão
interrompida — Fase 19; 397 testes
no total. Leitor de tela, teclado de ponta a ponta e hardware fraco
reais homologam no piloto — checklist em `docs/ACCESSIBILITY.md`). Banco real e e-mail real não são testáveis aqui:
migrations validam ao ligar o Neon, com `npm run db:check`
somente leitura — ver `docs/DATABASE.md`.
Sincronização real entre aparelhos, IndexedDB/service worker em
navegador de verdade e culto simulado de 2h offline não são
testáveis aqui e homologam com a nuvem ligada e no piloto; o smoke
HTTP cobre rotas, `/sw.js` e manifest. OBS/vMix reais, chroma sobre
vídeo de verdade e live de teste também homologam no piloto.
Transporte real — nuvem, rede local da
igreja, celular do voluntário, latência no culto simulado de 2h —
não é testável aqui e homologa no piloto; o fluxo HTTP completo de
pareamento no servidor local é verificado por smoke manual das
rotas `/api/remoto/*`).

O padrão é deliberado: **regra de negócio em `lib/` como função pura, com
teste**. Componentes, rotas da API, projeção entre janelas, áudio e PWA ainda
não têm teste automatizado — são verificados manualmente, e isso é um limite
conhecido (ver auditoria), não um descuido esquecido.

## Regressões da Fase 1

Toda correção da Fase 1 que muda comportamento de lógica pura entra com teste
de regressão: o teste falha no código anterior e passa no corrigido. Correções
que só dá para verificar em tela/equipamento (projeção, microfone, segundo
monitor) são registradas como verificação manual no PR e na seção de
resultados de `docs/AUDITORIA-FASE-1.md` — nunca afirmadas como testadas sem
terem sido.

<!-- Preencher conforme as correções da Fase 1 forem verificadas:
| Problema (auditoria) | Teste de regressão | Verificação |
| --- | --- | --- |
-->

## Estratégia futura (Fase 21, com CI antecipado)

Ordem por custo/benefício, alinhada ao `ROADMAP.md`:

1. **CI no GitHub Actions (logo após a Fase 1):** `npm test`, `lint`,
   `typecheck` e `build` em todo PR; PR vermelho não mergeia. É a parte da
   Fase 21 antecipada por dependência — sem ela, cada fase depende de
   verificação manual.
2. **Unitários acompanhando o domínio:** cada regra nova que descer para
   `lib/` (Fase 2 em diante) nasce com teste, no padrão atual. Meta não é
   percentual de cobertura; é regra crítica coberta (avanço de frases,
   emergência, conflito de sync, permissões).
3. **Integração da API:** rotas de auth e dados contra banco de teste
   (PostgreSQL descartável), cobrindo isolamento por usuário, validação zod,
   rate limit e o snapshot de sincronização de ponta a ponta. Depende da
   nuvem ligada (Fase 15) ou de banco local de teste equivalente.
4. **E2E com Playwright:** fluxos críticos do culto no navegador real —
   cadastrar música colando a letra, montar setlist, avançar frases com a
   janela de projeção aberta e conferindo o que ela mostra, projetar
   versículo por referência, emergência, operar offline e sincronizar ao
   reconectar. São os fluxos que, se quebrarem, aparecem no telão no domingo.
5. **Verificação manual declarada:** áudio real (mesa/microfone), segundo
   monitor/projetor, computador modesto e o culto simulado de 2h continuam
   sendo homologação manual registrada — automação não substitui equipamento
   real (critérios gerais do roadmap).

## Convenções para escrever teste

- Arquivo `tests/<modulo>.test.ts`, nome do teste em português descrevendo o
  comportamento ("última escrita vence", não "resolveSync funciona").
- Teste de lógica pura não toca rede, banco nem `localStorage`; se precisa
  disso, é integração/E2E e vai para a camada certa.
- Dado de teste é texto original — nunca letra de música protegida
  (ver `CONTRIBUTING.md`).
