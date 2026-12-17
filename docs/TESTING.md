# Testes e homologação — LouvorPro

## Como rodar

Pré-requisito: Node.js 20 ou mais novo, dependências instaladas
(`npm install`). Nenhum banco, rede ou navegador é necessário para a
suíte atual.

```bash
npm test                    # node:test via tsx (tests/**/*.test.ts)
npm run lint                # ESLint
npm run typecheck           # tsc --noEmit (TypeScript estrito)
npx next build              # build web de produção
npm run desktop:front       # front estático do aplicativo Windows
```

Os comandos são a verificação obrigatória antes de abrir PR (ver
`CONTRIBUTING.md`). O CI no GitHub Actions
(`.github/workflows/ci.yml`, pronto no repositório) roda
lint/typecheck/test/build em todo PR assim que a permissão de
workflows for concedida — até lá, a verificação é local e declarada
no PR, nunca presumida.

**Estado na Fase 21 (2026-12-14): 453 testes, todos verdes**
(414 acumulados das Fases 1–20 + 39 novos desta fase).

**Estado após saneamento + consolidação (2026-12-14): 495 testes,
todos verdes** (488 do saneamento + 7 guardiões de consolidação em
`tests/consolidacao-estabilizacao.test.ts`: schema × migrations em
nível de coluna/FK, migrations de sync/MFA presentes e aditivas,
`effect` corrigido no lockfile, remoto local opt-in, teto de backup
e jobs obrigatórios do CI quando o workflow estiver publicado).
Integração PostgreSQL (`tests-integration/`) e E2E Playwright
(`e2e/`) rodam no CI após o David publicar o workflow
(`docs/CI.md`) — aqui são implementados, não executados contra
banco/navegador reais.

**Estado após a letra no celular (2026-12-17, D31): 527 testes,
todos verdes** (495 + 32 novos: `tests/qr.test.ts` com decodificação
independente e síndrome Reed–Solomon, `tests/follow-along.test.ts`
com isolamento do estado público, código/desligar/revogação, teto
de leitores e custo por cliente, servidor em memória). Dezenas de
celulares reais seguem sendo o bloco 10 do piloto, não teste.

## Princípio

**Regra de negócio em `lib/` como função pura, com teste.** O que é
decisão (o que o telão mostra, quem pode comandar, o que importa de
um backup antigo) é testado sem navegador. O que é equipamento
(bumbo, projetor, rede da igreja, Windows) **não** é afirmado por
teste: é homologação manual registrada em `docs/PILOT.md`.
Compilar e testar não é homologar.

## Auditoria da suíte (Fase 21)

Cobertura por área crítica, arquivo a arquivo:

| Área | Arquivo(s) | O que está provado |
| --- | --- | --- |
| Projeção/operador | `operator.test.ts`, `outputs.test.ts`, `culto-simulado.test.ts`, `robustez-fase21.test.ts` | Prévia × ao vivo, congelado, emergência/preta/logo, atalhos, histórico, conexão da projeção, papéis/geometria/área segura das saídas, ordenação seq/sessão, estados antigos v1–v10 normalizando |
| Biblioteca | `library.test.ts`, `robustez-fase21.test.ts` | Busca sem acento, filtros/facetas, ordem de execução/arranjo, arquivo/lixeira, duplicação/importação, migração antiga, 2.500 músicas |
| Plano de culto | `service-plan.test.ts`, `culto-simulado.test.ts` | Migração do setlist, modelo/histórico, navegação pulando indisponível, contagem, mídia, exportação, culto completo simulado |
| Bíblia | `bible.test.ts`, `bible-pro.test.ts` | 66 livros, parser de referência (acentos, abreviação, Jó × João), paginação, busca, favoritos/histórico/listas, importação de tradução |
| Temas/áudio | `themes.test.ts`, `beat-detector.test.ts` | Prioridade/contraste/mídia/pacotes; detector com sinais sintéticos, BPM, calibração (áudio real é piloto) |
| Palco/transmissão | `stage-monitor.test.ts`, `stream.test.ts`, `culto-simulado.test.ts` | Cronômetro, expiração, **isolamento da mensagem do palco** e **da live**, cenas, lower-third, áreas seguras |
| Remoto | `remote.test.ts`, `culto-simulado.test.ts` | Pareamento (expiração/uso único), aprovação/papéis/revogação, idempotência/sequência, rate limiting, recorte por papel |
| Offline/sync | `offline.test.ts`, `sync.test.ts`, `culto-simulado.test.ts` | Cache versionado, fila com ordem/idempotência/backoff, conflitos item a item, queda de internet simulada, estado de conexão honesto |
| Contas/permissões | `accounts.test.ts` | Matriz dos 4 papéis, tokens/convites de uso único, senha, bloqueio progressivo, isolamento pessoal × igreja |
| Segurança/LGPD | `security.test.ts`, `privacy.test.ts` | Headers/CSP por rota, rate limit, CSRF, XSS em importações, inventário LGPD, exportação sem segredo, exclusão com graça |
| Banco | `database.test.ts` | Paginação, erro em pt-BR sem vazar detalhe, travas do seed, consistência estática schema × migrations (banco real é piloto) |
| Backup/recuperação | `backup-recovery.test.ts`, `robustez-fase21.test.ts`, `culto-simulado.test.ts` | Soma de verificação, mesclar × substituir, pontos de restauração, sessão interrompida, **backups v1–v10 importando**, restaurar simulado |
| Desktop | `desktop.test.ts` | Configuração Tauri/capabilities/CSP por leitura estática, lógica pura de janelas/monitores (Windows real é piloto) |
| Performance/acessibilidade | `performance-accessibility.test.ts` | Busca em 2.000 músicas com teto generoso, contraste AA calculado, guarda de atalhos, presença de skip link/aria-live por análise estática (leitor de tela real é piloto) |
| Regressões | `regressao-fase1.test.ts`, `lyrics.test.ts` | Correções da auditoria inicial, quebra de letra/seções |

### Lacunas encontradas e preenchidas na Fase 21

A suíte era forte por módulo, mas três lacunas eram reais:

1. **Nenhum cenário atravessava os módulos na ordem do culto.**
   Cada fase testava a sua regra; ninguém provava a sequência
   montar plano → projetar → trocar frase/música → tela preta →
   mensagem de palco isolada → encerrar, nem queda de internet,
   fechar/reabrir, restaurar backup e parear remoto como fluxo.
   Preenchido por `tests/culto-simulado.test.ts` (8 cenários sobre
   a lógica pura/estado).
2. **Compatibilidade antiga era amostrada, não matricial.** Havia
   backup v1, v2, v3, v5, v10 e projeção v3–v10 espalhados pelas
   fases, mas não a matriz completa. Preenchido por
   `tests/robustez-fase21.test.ts`: backup v1–v10 e projeção
   v1–v10, um teste por versão, com as áreas ausentes da época.
3. **Robustez de borda sem cobertura:** biblioteca com 2.500
   músicas, letra de 500 linhas/linha gigante/palavra sem espaços,
   acentos/emoji/símbolos na busca e no backup, virada de
   dia/mês/ano (nome do backup, lixeira, contagem atravessando a
   meia-noite, lembrete, ordenação de cultos), sem microfone, sem
   rede e sem conta. Preenchido no mesmo arquivo (31 testes).

### Testes frágeis/duplicados — achados honestos

- **Nenhum teste vazio ou duplicado pelo nome** foi encontrado; a
  contagem não foi inflada nesta fase (cada teste novo afirma
  comportamento que falharia se a regra quebrasse).
- **46 leituras estáticas de arquivo** (`readFileSync` em 7
  arquivos) travam configuração (CI, Tauri, schema × migrations,
  headers, cache do service worker). São úteis como trava de
  regressão, mas provam o texto do arquivo, não o comportamento em
  execução — por isso cada uma é declarada como análise estática
  nos limites abaixo.
- **Um teste de tempo** (busca em 2.000 músicas) usa teto generoso
  de propósito; ele pega regressão grosseira, não mede o
  computador da igreja.
- Fixtures de estado/backup se repetem entre arquivos (cada fase
  montou a sua). É duplicação de montagem, não de afirmação;
  unificar criaria acoplamento entre suítes sem ganho de cobertura,
  então foi mantida deliberadamente.

### O que continua sem teste automatizado (e por quê)

| Sem automação | Motivo | Onde homologa |
| --- | --- | --- |
| Componentes React e interação no navegador | Exige navegador real (Playwright) — estratégia abaixo | Piloto Blocos 1–2, 6, 9 |
| Rotas da API contra PostgreSQL | Nuvem desligada; migrations nunca rodaram em banco real | Piloto Bloco 8 |
| Áudio real (bumbo/mesa) | Sinal sintético não é bateria | Piloto Bloco 3 |
| Rede da igreja/celular/OBS/vMix | Equipamento e rede reais | Piloto Blocos 4–5 |
| Windows/instalador/WebView2 | Sem Windows/Rust no ambiente | Piloto Bloco 7 |
| Leitor de tela/GPU fraca | Hardware e pessoas reais | Piloto Bloco 9 |
| `npm audit` | 403 neste ambiente | Rodar onde houver acesso ao registry |

## Cenários simulados (Fase 21)

`tests/culto-simulado.test.ts` automatiza, sobre a lógica pura, os
cenários que o ambiente permite:

- culto completo: plano → contagem → frases → troca de música →
  leitura → tela preta (live limpa junto) → encerramento;
- prévia que não vaza, congelado que segura conteúdo e emergência
  que passa por cima;
- mensagem de palco visível só no palco, fora do modelo da
  transmissão, expirando sozinha;
- queda de internet: fila coalesce, tenta com backoff, confirma ao
  voltar, sem perder alteração;
- fechar e reabrir: sessão volta ao item/frase; sessão velha ou
  item apagado abre normal;
- restaurar backup: exportar → perder tudo → substituir; arquivo
  adulterado recusado;
- pareamento remoto: código de uso único, aprovação, comando com
  retry sem duplicar, revogação cortando na hora.

O resto — navegador, projetor, rede, celular, OBS, bumbo, Windows,
banco — está declarado como piloto em `docs/PILOT.md`, com
preparação, passos, critério de sucesso, registro e plano B por
bloco, mais os critérios consolidados de "pronto para a igreja do
David" × "pronto para outras igrejas".

## Estratégia daqui para frente

1. **CI primeiro:** com a permissão de workflows, o
   `.github/workflows/ci.yml` já pronto passa a barrar PR vermelho
   (lint, typecheck, test, build). Nenhuma fase nova sem CI verde
   quando ele estiver ligado.
2. **Regra nova em `lib/` nasce com teste**, no padrão atual. Meta
   não é percentual de cobertura; é regra crítica coberta.
3. **Integração da API** quando a nuvem ligar (Bloco 8 do piloto):
   rotas de auth/dados contra banco de teste descartável,
   isolamento por usuário/igreja, snapshot de ponta a ponta.
4. **E2E com Playwright** quando houver navegador no ambiente de
   CI: cadastrar música colando a letra, montar plano, avançar
   frases conferindo a janela de projeção, versículo, emergência,
   offline → reconectar. São os fluxos que aparecem no telão.
5. **Regressão vira teste antes da correção:** problema achado no
   piloto entra na folha de registro, ganha teste que falha no
   código atual e só então é corrigido.
6. **Homologação manual continua existindo:** equipamento real não
   é substituído por automação (critério geral do roadmap).

## Convenções para escrever teste

- Arquivo `tests/<modulo>.test.ts`, nome do teste em português
  descrevendo o comportamento ("última escrita vence", não
  "resolveSync funciona").
- Teste de lógica pura não toca rede, banco nem `localStorage`; se
  precisa disso, é integração/E2E e vai para a camada certa.
- Dado de teste é texto original — nunca letra de música protegida
  (ver `CONTRIBUTING.md`).
- Tempo e aleatoriedade entram por parâmetro (relógio injetado),
  para o teste não depender da máquina nem do fuso.
