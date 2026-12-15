# CI e testes reais — ação do David

O workflow completo está pronto em `.github/workflows/ci.yml`
(local, no staging) e o Dependabot em `.github/dependabot.yml`, mas
**publicar arquivo de workflow exige a permissão `workflows`**,
que o agente não tem (push recusado com 403). Por isso esses dois
arquivos ficam fora dos manifests dos PRs do saneamento.

## O que o David precisa fazer (uma vez)

1. Subir `.github/workflows/ci.yml` pela interface do GitHub
   (Add file → Create new file → colar o conteúdo) **ou** conceder
   a permissão `workflows` ao app/integração e pedir a publicação.
2. Idem para `.github/dependabot.yml` (atualizações semanais de
   npm e GitHub Actions).
3. Proteger a `main` (Settings → Branches): exigir PR, exigir os
   checks `validar`, `integracao` e `e2e` verdes e revisão
   obrigatória antes do merge.

## O que o CI roda

- **validar**: `npm ci`, `db:generate`, lint, typecheck, testes
  unitários, build, `npm audit --audit-level=high` e verificação de
  segredos óbvios.
- **integracao**: PostgreSQL 16 isolado (serviço do CI, nunca
  produção), migrations do zero, app de teste e
  `npm run test:integration` (contas, sessões, enumeração, sync
  concorrente/409/idempotência/tombstone, isolamento, igreja/
  convite/permissão, remoto com revogação cancelando fila,
  exportação, recuperação genérica).
- **e2e**: mesmo banco isolado + Playwright Chromium
  (`npm run test:e2e`): operador, projeção e saídas, offline,
  privacidade; contas quando o banco de teste está ligado.

Local, sem CI: `docker compose -f docker-compose.test.yml up -d`
sobe o PostgreSQL de teste na porta 5433; aponte `DATABASE_URL`
para ele, rode migrations, suba o app e
`LOUVORPRO_TEST_BASE_URL=http://localhost:3100 npm run test:integration`.
