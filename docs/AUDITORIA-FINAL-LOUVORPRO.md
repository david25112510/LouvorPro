# Auditoria final — estabilização completa do LouvorPro

Missão ordenada pelo David em 2026-12-14: provar ou refutar que a
`main` contém as 10 correções do saneamento, auditar por área,
corrigir o que faltar com teste de regressão, preparar CI/desktop/
homologação/documentação e classificar cada item. Nenhuma
funcionalidade nova; Fase 22 (SaaS) interrompida e preservada fora
do repositório; nuvem desligada; nenhuma despesa/conta/contrato;
merge é decisão do David.

Classificações: **CORRIGIDO E VALIDADO** · **IMPLEMENTADO,
AGUARDANDO VALIDAÇÃO** · **PENDENTE** · **BLOQUEADO**.

## Diagnóstico (provado, com evidência)

- **Commit inicial real da `main`: `417e61fd24f7`** (merge do PR
  #26). O commit `8eff9fd` citado como "merge final" **não é a
  ponta da `main`** — leitura do GitHub (`list_commits` na `main`)
  mostra o topo em `417e61fd`, sobre `225ab790` (Fase 21).
- **A desconfiança da missão estava certa.** Os PRs #27–#35 constam
  mergeados, mas as bases eram as branches da pilha
  (`fix/saneamento-isolamento → fix/saneamento-remoto`, etc.):
  cada merge caiu na branch-base, não na `main`. Só o checkpoint 1
  (remoto, PR #26) chegou à `main`. Evidências lidas no GitHub:
  `prisma/migrations` na `main` termina em
  `20261214060000_fase19_backup_recuperacao` (sem
  `20261215010000_saneamento_sync` e sem
  `20261215020000_saneamento_mfa`); `package.json` na `main` não
  tem override de `effect` nem `@playwright/test`.
- **O staging local sempre conteve os 10 checkpoints cumulativos**
  (488/488 testes antes desta missão). A consolidação leva os
  checkpoints 2–10 à `main` num PR único:
  branch `fix/estabilizacao-completa`, base `main` (`417e61fd`).
  Branch de segurança de referência: criar a partir de `417e61fd`
  antes do merge (comando exato no corpo do PR / `_publicacao`).
- **Schema × migrations (staging consolidado): consistente.**
  Guardião existente (`tests/database.test.ts`: tabelas, índices,
  unicidades) + auditoria manual e guardião novo em nível de
  coluna/FK (`tests/consolidacao-estabilizacao.test.ts`): 22
  modelos = 22 tabelas criadas, toda coluna escalar do schema
  existe nas 18 migrations, nenhuma coluna extra, toda relação tem
  FK, incluindo `SyncOperation`/`SyncTombstone` (unicidades
  `SyncOperation_userId_operationId_key` e
  `SyncTombstone_userId_entityType_clientId_key`, FKs com cascade)
  e MFA (`mfaSecretEnc`, `mfaEnabledAt`, `mfaRecoveryHashes`,
  `mfaLastUsedStep`). Migrations do saneamento são aditivas (sem
  DROP/TRUNCATE) — provado por teste.
- **`effect` corrigido:** override escopado
  `@prisma/config → effect@3.22.5` no `package.json`; lockfile
  resolve `effect@3.22.5` (GHSA-7589-6fvf-x4pw corrigido em
  ≥3.22.1); `npm ls effect` mostra a cadeia overridden. Na `main`
  atual o override **não existe** — entra com este PR.

## Auditoria por área

| Área | Estado | Evidência / limite |
| --- | --- | --- |
| Isolamento contas/igrejas (localStorage/IndexedDB/cache/filas/backup/troca de conta) | CORRIGIDO E VALIDADO (lógica) | `lib/namespace.ts`, `tests/saneamento-isolamento.test.ts` (6); navegador real = E2E no CI |
| Sync/concorrência (versão atômica, idempotência, tombstones, 409, cliente antigo) | CORRIGIDO E VALIDADO (lógica) / IMPLEMENTADO, AGUARDANDO VALIDAÇÃO (PostgreSQL real) | `tests/saneamento-sync.test.ts` (9); corrida entre transações reais só no CI |
| Remoto (revogação cancela fila, replay, expiração, auditoria, local sem auth desligado por padrão) | CORRIGIDO E VALIDADO | `tests/saneamento-remoto.test.ts` (8) + guardião opt-in; já estava na `main` (PR #26) |
| Dependências (effect/@prisma/config/prisma, GHSA-7589-6fvf-x4pw) | CORRIGIDO E VALIDADO (árvore) / BLOQUEADO (`npm audit` 403 aqui) | override + lockfile + guardião; confirmar alertas no CI |
| OWASP (acesso, IDOR, XSS, CSRF, SSRF, enumeração, upload, sessões, CSP, MFA) | CORRIGIDO E VALIDADO (lógica/auditoria estática) | tabela em `SECURITY.md`; sem `dangerouslySetInnerHTML`; fetch de servidor só para Resend/webhook configurado; MFA TOTP opt-in; sem pentest externo |
| Offline (precache só confirma com tudo confirmado, progresso, retry, mídia externa, sem update durante culto) | CORRIGIDO E VALIDADO (lógica) | `tests/saneamento-offline.test.ts` (3); SW real = E2E/piloto |
| Backup (checksum, teto ~25 MB, prévia, rollback, isolamento, restauração provada) | CORRIGIDO E VALIDADO | `tests/saneamento-backup.test.ts` (4) + `backup-recovery.test.ts`; mídia local não viaja no backup (declarado) |
| Qualidade (LouvorApp ~2.059 linhas / Stage ~1.453 / useAppState 1.333) | PENDENTE (parcial declarado) | `useOfflinePreparation` extraído; separação maior exige homologação visual no piloto — sem cosmética arriscada |
| Performance | CORRIGIDO E VALIDADO (medido) | `docs/PERFORMANCE.md`: busca ~1,26 ms/2.500 músicas; `.next/static` 1,8 MB; Bíblia 4,0 MB sob demanda; `out/` desktop 6,3 MB (5,8 MB reportados pelo script) |
| CI (instalação limpa, lint, typecheck, prisma generate/validate, migrations, unitários, PostgreSQL+integração, E2E, audit, build web, build Windows c/ artefatos) | BLOQUEADO | workflow completo pronto local (`.github/workflows/ci.yml` + `dependabot.yml`, fora do manifest: push 403); ação exata do David em `docs/CI.md`; proteger `main` só após primeira execução |
| Desktop Windows (Tauri, instaladores, múltiplos monitores) | IMPLEMENTADO, AGUARDANDO VALIDAÇÃO | `desktop:front` verde aqui; compilação NSIS/MSI = job `desktop-windows` no CI; monitores reais = piloto; sem assinatura (SmartScreen) |
| Homologação (culto simulado lógico × navegador real × físico) | IMPLEMENTADO, AGUARDANDO VALIDAÇÃO / PENDENTE (físico) | `tests/culto-simulado.test.ts` (8) prova a lógica; roteiro de 2h conferido em `docs/PILOT.md` (Bloco 6); nenhum bloco físico executado |
| Documentação (README, CHANGELOG, SECURITY, ROADMAP, arquitetura, manual, instalação, backup, recuperação, offline, CI/CD, homologação) | CORRIGIDO E VALIDADO | contagens atualizadas (495), estado real dos merges registrado, sem promessa do que não existe |

## Correções feitas nesta missão

1. Diagnóstico provado (acima) e consolidação dos checkpoints 2–10
   num PR único contra a `main` real — sem reconstruir nada: o
   conteúdo é o staging cumulativo já testado.
2. Guardiões novos: `tests/consolidacao-estabilizacao.test.ts`
   (7 testes) — schema × migrations por coluna/FK, migrations do
   saneamento presentes/aditivas, `effect` corrigido, remoto local
   opt-in, teto de backup antes do parse, jobs obrigatórios do CI.
3. CI preparado completado: job `desktop-windows` (runner Windows,
   Rust, `desktop:front` + `desktop:build`, instaladores NSIS/MSI
   como artefatos) e `prisma validate` no job `validar`; cópias
   entregues ao David atualizadas; `docs/CI.md` com ação exata e
   proteção da `main` só após a primeira execução.
4. Documentação corrigida para o estado real (README, CHANGELOG,
   `docs/TESTING.md`, `docs/PILOT.md`,
   `docs/AUDITORIA-ESTABILIZACAO.md`, este relatório).

Nenhuma funcionalidade removida; visual/fluxos preservados; nenhum
dado apagado; nenhum teste enfraquecido; segurança não desabilitada.

## Validação executada (staging, 2026-12-14)

| Verificação | Resultado |
| --- | --- |
| `npm test` | **495/495 aprovados, 0 reprovados** (488 + 7 novos) |
| `npm run lint` | verde |
| `npm run typecheck` | verde |
| `npx next build` (build web) | verde |
| `npm run desktop:front` | verde (`out/` com operador/projeção/saídas, 66 livros) |
| `npm run build` (`prisma generate && next build`) | BLOQUEADO aqui: `prisma generate` falha por rede (download de engine em binaries.prisma.sh, socket hang up) — roda no CI |
| `npm audit --audit-level=high` | BLOQUEADO aqui: 403 `policy_denied` no endpoint de auditoria — roda no CI |
| Integração PostgreSQL / E2E Playwright | IMPLEMENTADO, AGUARDANDO VALIDAÇÃO no CI (sem PostgreSQL/navegador neste ambiente) |
| Compilação Tauri/instaladores Windows | AGUARDANDO CI Windows/piloto |

## Migrations

Entram na `main` com este PR (já existiam no staging):
`20261215010000_saneamento_sync` (SyncOperation + SyncTombstone) e
`20261215020000_saneamento_mfa` (colunas MFA em `User`). Aditivas;
rodar `db:migrate` antes de ligar a nuvem (que segue desligada).
Validação de migrations do zero = job `integracao` do CI.

## Vulnerabilidades antes × depois

- Antes (main atual): `effect@3.20.0` transitivo via
  `@prisma/config` (GHSA-7589-6fvf-x4pw, ReDoS, CVSS 8.7; exposição
  prática baixa — só CLI carregando a config do próprio projeto),
  enumeração de e-mail no cadastro, fila remota de revogado
  entregável (este já corrigido na main pelo PR #26), isolamento
  local ausente, sync sem idempotência persistente/tombstone,
  offline confirmando sem prova, backup sem teto.
- Depois (este PR): `effect@3.22.5` via override; cadastro 202
  genérico; MFA TOTP opt-in; namespace por conta/igreja; sync
  atômico com 409/idempotência/tombstones; offline confirmado
  arquivo a arquivo; teto de backup. `npm audit` de confirmação:
  BLOQUEADO aqui (403), obrigatório na primeira execução do CI.
  Remover o override quando o Prisma atualizar o pin.

## Riscos residuais

- Comando remoto já despachado e em trânsito pode aplicar antes de
  a revogação chegar ao operador (mitigado; fila pendente nunca
  despacha após revogação confirmada).
- PostgreSQL/navegador/Windows/projetor/bumbo/OBS reais sem prova
  neste ambiente — CI + piloto (`docs/PILOT.md`, 9 blocos, culto
  offline de 2h no Bloco 6).
- Componentes grandes parcialmente refatorados; separação maior
  pede homologação visual.
- LGPD: implementação técnica pronta ≠ parecer jurídico; sem
  pentest externo.
- Instalador Windows sem assinatura (SmartScreen) até decisão/
  custo do David.
- Modo local sem banco exige `LOUVORPRO_REMOTE_LOCAL=1` explícito
  no servidor da igreja.

## Pendências humanas (David)

1. Publicar `.github/workflows/ci.yml` e `.github/dependabot.yml`
   (interface do GitHub ou permissão `workflows`) — BLOQUEADO sem
   isso; cópias prontas entregues fora do repo.
2. Revisar e mergear o PR consolidado (merge é decisão dele);
   criar a branch de segurança a partir de `417e61fd` antes.
3. Após a primeira execução verde do CI: proteger a `main`
   (PR + checks + revisão).
4. Executar o piloto real (`docs/PILOT.md`) antes de uso comercial
   ou Fase 22.
5. Decidir, depois: nuvem ligada (Neon/Vercel + migrations +
   provedor de e-mail), assinatura do instalador, MFA obrigatório
   para administradores, SaaS.

## Plano de rollback

- Antes do merge: nada a desfazer (branch isolada; `main` intacta
  em `417e61fd`).
- Depois do merge, se algo falhar: reverter o merge commit do PR
  consolidado (ou restaurar a branch de segurança criada de
  `417e61fd`) — sem force push. Migrations são aditivas: tabelas/
  colunas novas podem ficar sem uso sem quebrar a versão anterior;
  nenhum dado é apagado pelo rollback. Nuvem desligada = nenhum
  banco de produção afetado.
- Backup do usuário: ponto de restauração automático antes de
  operação destrutiva + exportação manual (Fase 19/P2-11).

## Checklist de liberação

- [ ] Branch de segurança criada a partir de `417e61fd`
- [ ] PR `fix/estabilizacao-completa` revisado e mergeado (David)
- [ ] Workflow + Dependabot publicados pelo David; CI verde
      (validar/integracao/e2e/desktop-windows, incl. `npm audit`
      e migrations do zero)
- [ ] `main` protegida após a primeira execução verde
- [ ] Piloto real executado e registrado (9 blocos)
- [ ] Só então: nuvem, instalador assinado, e-mail, MFA
      obrigatório, Fase 22 — cada um com autorização expressa

## Parecer de prontidão

**Pronto para publicar o PR consolidado** (495/495 testes, lint,
typecheck, build web e `desktop:front` verdes no staging).
**Não pronto para produção comercial**: CI ainda bloqueado na
publicação do workflow, integração/E2E/Windows aguardando a
primeira execução, homologação física (piloto) pendente e nuvem
desligada. Para uso local/offline na igreja com plano B, o sistema
está estabilizado no nível provado por teste; o culto real de 2h
continua sendo a prova que falta — e ela é do piloto, não da
suíte.
