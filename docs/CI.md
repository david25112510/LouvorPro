# CI e testes reais — LouvorPro

O workflow `.github/workflows/ci.yml` e o `.github/dependabot.yml`
foram publicados na `main` em 30/12/2026. A primeira execução completa
(CI nº 2, commit `63bd4a9`) expôs quatro falhas reais: auditoria transitiva,
exportação estática Windows, fixture da integração e smoke tests das saídas.

## Fluxo de correção e revisão

A `main` só recebe correções via PR revisável com os quatro jobs verdes.
Um instalador gerado pelo CI ainda não equivale à homologação em um Windows
real (ver `docs/DESKTOP.md`). Não desligar auditoria, checagem de segredos,
suítes ou publicação de artefatos para obter um CI verde.

As atualizações do Dependabot são avaliadas isoladamente; não misturar
majors e atualizações não relacionadas à causa das falhas para mascarar
regressões. A proteção da `main` (Settings → Branches) deve exigir PR,
os checks `validar`, `integracao`, `e2e` e `desktop-windows` e a revisão do
David; alterações nas configurações do repositório ficam fora desta correção.

## O que o CI roda

- **validar**: instalação limpa (`npm ci`), validação do schema
  Prisma (`prisma validate`), `db:generate`, lint, typecheck,
  testes unitários, build web, `npm audit --audit-level=high`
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

O estado de cada job e a disponibilidade do instalador devem ser verificados
na aba [Actions](https://github.com/david25112510/LouvorPro/actions).
A falha de um job não deve ser confundida com a conclusão dos outros;
validar os quatro antes do merge. O teste em equipamento real continua
indispensável para homologar monitor secundário, WebView2 e desempenho.
