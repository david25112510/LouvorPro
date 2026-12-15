# Auditoria de estabilização — Operação Saneamento

Documento vivo da operação ordenada pelo David em 2026-12-14: nenhuma
funcionalidade nova até estabilizar (exceção expressa: MFA de
administradores, P1 de segurança). Cada item registra problema, causa,
solução, testes e status. Este arquivo entra em todos os manifests de
checkpoint (PRs empilhados, publicados/mergeados em ordem; merge é
decisão do David).

## Ponto de partida

- `main` em `225ab790c13a19850b507f9bde7e7ae6cae542e4` (Fases 1–21
  mergeadas, 453 testes verdes).
- A Fase 22 (SaaS) foi interrompida: os 23 arquivos do resíduo foram
  copiados para `fase22-interrompida/` (fora do repositório, trabalho
  preservado), os novos foram apagados do staging e os alterados
  tiveram os trechos da Fase 22 revertidos manualmente (a leitura
  remota de conferência foi marcada como conteúdo não confiável neste
  ambiente e não foi gravada; a reversão foi feita sobre os arquivos
  locais preservados). `npm test` voltou a **453/453 verdes** antes de
  qualquer correção. Saneamento parte da main, sem SaaS.
- Limites do ambiente (declarados, não fingidos): `npm audit` retorna
  403 aqui; push de `.github/workflows` é recusado (403, permissão do
  David); sem PostgreSQL/Windows/navegador real — integração/E2E são
  implementados como suíte + ambiente isolado para CI/máquina do
  David, executando aqui o que é executável; `prisma generate` pode
  depender de rede.
- Nuvem desligada. Nenhuma despesa/conta/contrato. Nenhum dado de
  usuário excluído. Identidade visual e funcionalidades preservadas.

## Backlog

### P0-1 — Controle remoto: comando pendente de dispositivo revogado

- **Problema (confirmado no código):** revogar/recusar dispositivo,
  revogar todos e desligar o remoto não cancelavam comandos `queued`;
  `pendingCommands` entregava a fila sem revalidar status/papel/
  expiração do dispositivo; o enqueue usava o registro lido antes
  (corrida revogação × comando); implantação pública sem banco ligava
  o modo local sem autenticação (primeiro a reivindicar virava
  operador).
- **Causa:** a fila era tratada como confiável depois do enqueue; a
  revogação só mudava o status do dispositivo.
- **Solução:** status `cancelled` auditável; cancelar fila ao
  revogar/recusar/revogar-todos/desligar e comandos sem permissão ao
  trocar papel; revalidar dispositivo (status, expiração, papel) no
  despacho (`pendingCommands`) e na execução (operador confere a
  lista de dispositivos da mesma resposta + trava local de revogados
  nesta sessão); enqueue relê o dispositivo dentro da transação
  (PostgreSQL) / seção síncrona (memória); modo local sem banco só
  com opt-in explícito do servidor (`LOUVORPRO_REMOTE_LOCAL=1`),
  senão o remoto responde indisponível.
- **Testes:** `tests/saneamento-remoto.test.ts` (lógica pura de
  despacho + store em memória via lógica extraída testável).
- **Status:** corrigido e provado no checkpoint `fix/saneamento-remoto` (461 testes; 8 regressões novas). Limite honesto: comando já despachado e em trânsito físico pode ser aplicado antes de a revogação chegar ao operador — mitigado por trava local imediata do operador que revoga, revalidação com a lista de dispositivos da mesma resposta e TTL de 20s; a fila pendente (não despachada) nunca é entregue após revogação confirmada. PostgreSQL: transação implementada, prova com banco real fica para a integração (P1-8).

### P0-2 — Isolamento de contas/igrejas no mesmo navegador

- **Problema (confirmado):** todas as chaves locais eram globais
  (`louvorpro.songs.v1` etc.); só a fila tinha "dono" (por e-mail).
  Trocar de conta mesclava biblioteca/planos/configurações da conta
  anterior com a nova.
- **Causa:** armazenamento sem namespace por identidade.
- **Solução:** namespace por contexto imutável (usuário id, igreja id
  quando aplicável, modo local sem auth, chaves de aparelho separadas);
  troca de conta suspende sync, cancela requisições em voo (geração de
  sessão), preserva dados da anterior isolados e carrega só a nova;
  dados legados sem dono ficam em área de migração com importação
  explícita, sem exclusão.
- **Testes:** `tests/saneamento-isolamento.test.ts`.
- **Status:** corrigido e provado no checkpoint `fix/saneamento-isolamento` (467 testes; 6 regressões novas com duas contas + duas igrejas + local alternando). Decisão registrada: modo local mantém as chaves legadas (dados sem dono) e conta/igreja ganham namespace por id imutável; legado só entra em conta por importação explícita; exemplo não nasce em namespace de conta. Igreja no operador ainda não é contexto ativo de UI (biblioteca da igreja vive no painel/rotas) — o namespace conta+igreja existe e é testado para quando for. Prova em navegador real fica para E2E (P1-9).

### P0-3 — Concorrência de sincronização

- **Problema (confirmado):** `decideServerSync` rodava fora da
  transação (corrida entre verificar e gravar); base era timestamp,
  não versão; cliente antigo sem base sobrescrevia (última escrita
  vence); idempotência só lembrava a última operação; exclusão era
  hard-delete sem tombstone (cliente velho ressuscitava item).
- **Causa:** controle otimista incompleto da Fase 14.
- **Solução:** versão monotônica validada e incrementada
  atomicamente dentro da transação (update condicional por versão);
  base desatualizada → HTTP 409; cliente sem base/versão também
  recebe 409 quando já existe estado (sem contorno); idempotência
  persistente por operação (tabela de operações aplicadas);
  tombstones de exclusão com retenção; resposta atrasada de sessão
  anterior descartada no cliente (geração de sessão do P0-2).
- **Testes:** `tests/saneamento-sync.test.ts` + integração (P1-8).
- **Status:** corrigido e provado no checkpoint `fix/saneamento-sync` (476 testes; 9 regressões novas). Migration aditiva `20261215010000_saneamento_sync` (SyncOperation + SyncTombstone) — rodar antes do deploy desta versão quando a nuvem ligar. Prova com PostgreSQL real (corrida entre transações) fica para a integração P1-8; aqui a decisão é pura/testada e a transação tem trava estática.

### P0-4 — Dependências (GHSA-7589-6fvf-x4pw)

- **Problema (confirmado):** `effect@3.20.0` transitivo via
  `@prisma/config@7.10.1` (prisma/@prisma/client/@prisma/adapter-pg
  7.10.1). Advisory: ReDoS em `Schema.TemplateLiteral` (CVSS 8.7),
  corrigido em `effect@3.22.1`. `npm audit` aqui: 403 (declarado).
- **Exposição real:** `effect` só entra pela cadeia do Prisma CLI
  (`@prisma/config` carrega `prisma.config.ts` do próprio projeto);
  não há decode de entrada não confiável com TemplateLiteral no app.
  Risco prático baixo, alerta alto — corrigir mesmo assim.
- **Solução:** override escopado de `effect` para versão corrigida
  compatível, lockfile atualizado, cliente Prisma regenerado se a
  rede permitir, testes verdes. Sem `audit fix --force`, sem
  downgrade.
- **Status:** corrigido no checkpoint `fix/saneamento-dependencias`: override escopado `@prisma/config → effect@3.22.5` (corrigido ≥3.22.1), lockfile atualizado, `npm ls effect` mostra a cadeia overridden, 476 testes + lint + typecheck + build verdes, `prisma.config.ts` carrega com o override. Resíduo declarado: `npm audit` continua 403 neste ambiente (confirmar no CI/fora daqui que os 3 alertas somem) e `prisma generate` abortou por rede (download de engine, ECONNRESET) — regenerar no CI/máquina do David; remover o override quando o Prisma atualizar o pin. Exposição real era baixa (só CLI carregando a config do próprio projeto), mas o alerta alto sai da árvore.

### P1-5 — Offline confiável

- **Problema (confirmado):** `precacheForOffline` retornava `true`
  logo após o `postMessage` ao SW, sem aguardar `PRECACHE_DONE`;
  falhas individuais eram engolidas por `allSettled`. "Preparo
  feito" podia ser mentira.
- **Solução:** aguardar confirmação real do SW com relatório por URL
  (ok/falha), validar cache individualmente, progresso, retries,
  integridade, espaço disponível; "Pronto para uso offline" só com
  todos os obrigatórios confirmados; sem atualização automática
  durante culto (já era regra, mantida e testada).
- **Status:** corrigido e provado no checkpoint `fix/saneamento-offline` (479 testes): SW baixa com retry (3×), confere presença no cache item a item, reporta progresso e resultado final; cliente aguarda a confirmação (timeout vira incompleto, nunca pronto); conteúdo externo identificado e fora da conta; cache v10; atualização segue esperando confirmação fora do culto. Mídia do culto local já mora no armazenamento do aparelho (namespace P0-2); mídia externa por URL continua dependente de rede e é identificada como tal. Prova em navegador real: E2E P1-9.

### P1-6 — Segurança OWASP + MFA

- Auditar/corrigir: controle de acesso, isolamento multi-igreja,
  IDOR, XSS, CSRF, SQLi, vazamento, enumeração, rate limit, upload,
  sessões, expiração/revogação, permissões no servidor, segredos,
  logs, links de recuperação, convites, CSP, URLs externas de mídia.
- MFA TOTP opt-in (administradores primeiro), recuperação segura,
  sem trancar ninguém; exigência configurável depois.
- Privacidade/exportação/exclusão/retenção: distinguir implementação
  técnica de conformidade jurídica.
- **Status:** corrigido e provado no checkpoint `fix/saneamento-seguranca` (484 testes): tabela OWASP completa no SECURITY.md; enumeração do cadastro fechada (202 genérico); MFA TOTP opt-in com segredo cifrado, recuperação de uso único e anti-replay (migration aditiva `20261215020000_saneamento_mfa`). Sem pentest externo (declarado); conformidade jurídica ≠ implementação técnica (checklist em docs/PRIVACY.md).

### P1-7 — CI

- Workflow completo local em `.github/workflows/ci.yml` (push recusado
  403 — não publicar esse arquivo; ação exata do David documentada:
  subir pela interface ou conceder permissão `workflows`; idem
  proteção da main/revisão obrigatória/Dependabot).
- **Status:** workflow completo pronto LOCALMENTE (`.github/workflows/ci.yml` + `.github/dependabot.yml`, fora dos manifests); checkpoint `fix/saneamento-ci` leva só a documentação (`docs/CI.md`) com a ação exata do David (subir pela interface ou conceder permissão `workflows`; proteger a main com checks+revisão).

### P1-8/P1-9 — Integração PostgreSQL + E2E Playwright

- Ambiente isolado (docker-compose/serviço no CI, nunca produção),
  suítes cobrindo migrations, contas, sessões, igrejas, convites,
  permissões, isolamento, sync concorrente, remoto/revogação,
  auditoria, backup/recuperação, falha/recuperação; E2E dos fluxos
  completos. Executar aqui o executável; declarar o resto.
- **Status:** suítes implementadas no checkpoint `fix/saneamento-testes-reais`: integração API+PostgreSQL isolado (5 cenários; aqui pulados declaradamente sem banco — sem Docker/PostgreSQL neste ambiente), E2E Playwright (operador/projeção/saídas/offline/privacidade + contas no CI), `docker-compose.test.yml`. Executado aqui: servidor real local provou o fluxo remoto HTTP completo (parear→aprovar→comando→revogar→heartbeat sem despacho, auditoria `cancelled`). Navegador real e PostgreSQL real rodam no CI após a ação do David (P1-7).

### P2-10 — Refatoração de componentes grandes

- `LouvorApp.tsx`, `Stage.tsx`, `useAppState.ts`: separar
  responsabilidades sem mudar visual/fluxo, testes verdes a cada
  passo. Só o que couber com segurança; declarar o restante.
- **Status:** parcial declarado no checkpoint `refactor/saneamento-componentes`: extraído `hooks/useOfflinePreparation.ts` do `useAppState` (1.368→1.333 linhas) sem mudar comportamento; `LouvorApp.tsx` (~2.059) e `Stage.tsx` (~1.453) seguem grandes — separação maior exige homologação visual no piloto e fica para o próximo ciclo, sem pressa que quebre o telão.

### P2-11 — Backup (auditoria da Fase 19)

- Integridade, compatibilidade, isolamento por conta/igreja (cruza
  P0-2), recuperação, importação maliciosa, validação
  pré-restauração, rollback — com testes de restauração executados.
- **Status:** auditado e reforçado no checkpoint `fix/saneamento-backup` (488 testes): checksum/adulteração, versões antigas, pré-visualização, substituir/mesclar e rollback por ponto já existiam e foram provados; correção nova = teto de tamanho do arquivo importado (~25 MB) antes do parse, com testes de importação maliciosa (gigante, `__proto__`, tipos errados). Isolamento por conta/igreja vem do namespace P0-2 (pontos de restauração moram no namespace ativo). Mídia local de tema/logo não viaja no backup (declarado na pré-visualização).

### P2-12 — Performance/homologação

- Culto simulado de 2h é homologação real (piloto do David,
  `docs/PILOT.md`). Aqui: medir o mensurável (bundle, busca,
  renderização lógica), registrar equipamento/limitações, nunca
  simular aprovação física.
- **Status:** medido e registrado em `docs/PERFORMANCE.md` (busca ~1,26 ms em 2.500 músicas; estáticos 1,8 MB; Bíblia 4,0 MB sob demanda). Homologação física segue no piloto.

## Checkpoints

| # | Branch | Base | Testes | Status |
|---|--------|------|--------|--------|
| 1 | `fix/saneamento-remoto` | `main` | 461 | pronto para publicar |
| 2 | `fix/saneamento-isolamento` | `fix/saneamento-remoto` | 467 | pronto para publicar |
| 3 | `fix/saneamento-sync` | `fix/saneamento-isolamento` | 476 | pronto para publicar |
| 4 | `fix/saneamento-dependencias` | `fix/saneamento-sync` | 476 | pronto para publicar |
| 5 | `fix/saneamento-offline` | `fix/saneamento-dependencias` | 479 | pronto para publicar |
| 6 | `fix/saneamento-seguranca` | `fix/saneamento-offline` | 484 | pronto para publicar |
| 7 | `fix/saneamento-ci` | `fix/saneamento-seguranca` | 484 | pronto (docs; workflow local aguardando David) |
| 8 | `fix/saneamento-testes-reais` | `fix/saneamento-ci` | 484 + integração/E2E p/ CI | pronto para publicar |
| 9 | `fix/saneamento-backup` | `fix/saneamento-testes-reais` | 488 | pronto para publicar |
| 10 | `refactor/saneamento-componentes` | `fix/saneamento-backup` | 488 | pronto para publicar |

## Correção de estado (consolidação, 2026-12-14)

Verificação no GitHub (leitura): os PRs #26–#35 constam mergeados,
mas as bases eram as branches da pilha — só o #26 entrou na `main`
(`417e61fd24f7`); os checkpoints 2–10 e as migrations de sync/MFA
**não estavam na `main`**. O staging local sempre conteve os 10
checkpoints cumulativos (488 testes). A consolidação
(`fix/estabilizacao-completa`, PR único contra a `main`) leva os
checkpoints 2–10 + guardiões novos (495 testes). Relatório final:
`docs/AUDITORIA-FINAL-LOUVORPRO.md`.

## Riscos residuais e checklist de liberação para produção

### Riscos residuais (declarados)
- Comando remoto já despachado e em trânsito físico pode aplicar
  antes de a revogação chegar ao operador (mitigado; fila pendente
  nunca despacha após revogação confirmada).
- PostgreSQL real, navegador real, Windows, projetor, bumbo, palco
  e OBS sem prova neste ambiente — integração/E2E prontos para o
  CI; homologação física é o piloto (`docs/PILOT.md`).
- `npm audit` 403 aqui: confirmar no CI que os alertas do effect
  somem; remover o override quando o Prisma atualizar o pin.
- `prisma generate` abortou por rede aqui: regenerar no CI.
- Migrations novas (sync P0-3, MFA P1-6) precisam rodar antes do
  deploy quando a nuvem ligar; nuvem continua desligada.
- Componentes grandes (`LouvorApp`, `Stage`) só parcialmente
  refatorados; separação maior pede homologação visual.
- Conformidade jurídica LGPD pendente de revisão (técnica pronta
  ≠ parecer jurídico); sem pentest externo.
- Modo local sem banco exige opt-in explícito do servidor da
  igreja (`LOUVORPRO_REMOTE_LOCAL=1`) — documentar para quem opera.

### Checklist de liberação (ordem)
1. Mergear o PR consolidado `fix/estabilizacao-completa` (decisão
   do David), com CI verde após ele subir o workflow (docs/CI.md).
2. Rodar migrations em banco de teste, depois `db:check`.
3. Executar integração + E2E no CI; corrigir o que aparecer com
   teste de regressão antes da correção.
4. Piloto real na igreja (9 blocos) antes de qualquer uso
   comercial ou Fase 22.
5. Só então decidir: nuvem ligada, instalador assinado, provedor
   de e-mail, MFA obrigatório para administradores, SaaS.
