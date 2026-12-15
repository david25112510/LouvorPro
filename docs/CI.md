# CI e testes reais — ação do David

O workflow completo está pronto em `.github/workflows/ci.yml`
(local, no staging) e o Dependabot em `.github/dependabot.yml`, mas
**publicar arquivo de workflow exige a permissão `workflows`**,
que o agente não tem (push recusado com 403 — inclusive após o
David relatar ter concedido a permissão; a recusa persistiu).
Por isso esses dois arquivos ficam fora dos manifests dos PRs.
**O CI não está configurado: está BLOQUEADO aguardando o David
publicar o workflow.** Cópias prontas para colar ficam entregues
ao David fora do repositório (`louvorpro-ci/ci.yml` e
`dependabot.yml`, com LEIA-ME).

## O que o David precisa fazer (uma vez)

1. Subir `.github/workflows/ci.yml` pela interface do GitHub
   (Add file → Create new file → colar o conteúdo) **ou** conceder
   a permissão `workflows` ao app/integração e pedir a publicação.
2. Idem para `.github/dependabot.yml` (atualizações semanais de
   npm e GitHub Actions).
3. Aguardar a **primeira execução** do CI terminar (push na `main`
   ou PR aberto dispara). Só então proteger a `main`
   (Settings → Branches): exigir PR, exigir os checks `validar`,
   `integracao`, `e2e` e `desktop-windows` verdes e revisão
   obrigatória antes do merge. Proteger antes da primeira execução
   trava a seleção dos checks (eles ainda não existem para o
   GitHub) — por isso a proteção vem depois, nunca antes.

## O que o CI roda

- **validar**: instalação limpa (`npm ci`), validação do schema
  Prisma (`prisma validate`), `db:generate`, lint, typecheck,
  testes unitários (495), build web, `npm audit --audit-level=high`
  e verificação de segredos óbvios.
- **integracao**: PostgreSQL 16 isolado (serviço do CI, nunca
  produção), migrations do zero (`db:migrate` em banco vazio —
  valida a cadeia completa de migrations, incluindo sync/MFA do
  saneamento), app de teste e `npm run test:integration` (contas,
  sessões, enumeração, sync concorrente/409/idempotência/tombstone,
  isolamento, igreja/convite/permissão, remoto com revogação
  cancelando fila, exportação, recuperação genérica).
- **e2e**: mesmo banco isolado + Playwright Chromium
  (`npm run test:e2e`): operador, projeção e saídas, offline,
  privacidade; contas quando o banco de teste está ligado.
  Relatório do Playwright publicado como artefato em falha.
- **desktop-windows**: runner `windows-latest` com toolchain Rust;
  `desktop:front` (exportação estática) + `desktop:build` (Tauri),
  publicando os instaladores NSIS (`.exe`) e MSI como artefatos
  (`louvorpro-windows-instaladores`, retenção de 30 dias). Sem
  assinatura de código por enquanto (custo/decisão do David;
  SmartScreen avisa na instalação — `docs/DESKTOP.md`).

Local, sem CI: `docker compose -f docker-compose.test.yml up -d`
sobe o PostgreSQL de teste na porta 5433; aponte `DATABASE_URL`
para ele, rode migrations, suba o app e
`LOUVORPRO_TEST_BASE_URL=http://localhost:3100 npm run test:integration`.

## Limites declarados

Nada disso foi executado no GitHub ainda: integração com
PostgreSQL real, E2E em navegador real, `npm audit` (403 no
ambiente do agente) e compilação/instaladores Windows só se provam
na primeira execução do CI. Até lá, o estado é **implementado,
aguardando validação** — não "CI verde".
