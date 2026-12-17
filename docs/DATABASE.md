# Banco de dados — LouvorPro

Guia do banco PostgreSQL (Neon) do LouvorPro: como ligar a nuvem,
como as migrations funcionam, como verificar, fazer backup e
restaurar. Escrito na Fase 15 da evolução (decisão D24), que auditou
schema, migrations, consultas e isolamento por conta.

> **Estado atual: nuvem desligada.** Criar o banco no Neon, preencher
> variáveis e rodar as migrations são passos do David (nenhuma conta
> ou despesa foi criada pelo agente). Sem banco, o app roda inteiro
> em modo local — biblioteca, plano, Bíblia, projeção e remoto local
> não dependem da nuvem; só conta/sincronização ficam indisponíveis,
> com mensagem explicada na interface.

## 1. Ligando a nuvem (Neon gratuito + Vercel)

### 1.1 Criar o banco no Neon

1. Crie uma conta em [neon.tech](https://neon.tech) e um projeto novo
   (ex.: `louvorpro`), região mais perto da igreja (ex.: São Paulo,
   `sa-east-1`, quando disponível). O plano gratuito serve para
   começar; acompanhe o uso no painel antes de pensar em plano pago.
2. No projeto, copie as **duas** connection strings do mesmo banco:
   - **Com pooler** (marque _Pooled connection_; o host contém
     `-pooler`) → é a `DATABASE_URL`, usada pelo app;
   - **Direta** (desmarque _Pooled connection_; host sem `-pooler`) →
     é a `DIRECT_URL`, usada só por migrations e backup.
3. Guarde as duas num cofre de senhas. Elas contêm a senha do banco:
   nunca cole em chat, issue, print ou código.

### 1.2 Configurar localmente e criar as tabelas

```bash
cp .env.example .env   # preencha DATABASE_URL, DIRECT_URL, SESSION_SECRET
npm install
npm run db:migrate     # prisma migrate deploy: cria/atualiza as tabelas
npm run db:check       # verificação somente leitura (conexão, contagens, integridade)
npm run dev
```

- `SESSION_SECRET`: gere com `openssl rand -hex 32` (mínimo 32
  caracteres). Trocar depois invalida sessões e pareamentos atuais.
- `npm run db:migrate` aplica as migrations em ordem, da Fase 3 até a
  atual. Num banco vazio, ele sobe do zero; num banco já existente,
  aplica só o que falta. Rodar de novo sem migration nova não faz
  nada.
- `npm run db:check` precisa terminar com "Verificação aprovada".
  Se faltar tabela, ele diz quais — rode `db:migrate` e confira de
  novo. Use `-- --json` para saída em JSON.

### 1.3 Publicar na Vercel

1. Importe o repositório na Vercel (se ainda não estiver).
2. Em **Settings → Environment Variables** (ambiente _Production_),
   cadastre `DATABASE_URL` (pooler), `DIRECT_URL` (direta) e
   `SESSION_SECRET` — os mesmos valores do `.env`, colados direto no
   painel, nunca no código.
3. Faça o deploy. O build já roda `prisma generate && next build`.
4. Confira `https://SEU-DOMINIO/api/health`: precisa responder
   `{"ok":true,"database":"ok",...}`. Se responder `"desligado"`, a
   `DATABASE_URL` não chegou ao deploy; se `"erro"`, o banco não
   respondeu (veja a seção 6).
5. Crie a conta da igreja pelo próprio app e, se houver dados locais
   no computador do operador, aceite a importação oferecida no
   primeiro login.

**Migrations em produção depois disso:** a cada fase que trouxer
migration nova, rode `npm run db:migrate` localmente com o `.env`
apontando para o banco de produção **antes** (ou logo depois) do
deploy daquela versão, e confira com `npm run db:check`. As
migrations do projeto são aditivas (coluna/tabela/índice novo com
padrão seguro), então o app antigo continua funcionando com o banco
novo durante a janela.

### 1.4 Ambientes (produção × teste)

- **Produção:** branch principal do Neon + variáveis _Production_ na
  Vercel.
- **Teste/preview:** crie uma _branch_ do banco no Neon (cópia
  isolada, recurso do próprio Neon) e use as connection strings dela
  nas variáveis _Preview_ da Vercel e no seu `.env` local de teste.
  Nunca teste migration nem seed contra a branch de produção.
- O seed de desenvolvimento (seção 5) só aceita banco local ou
  branch cujo host/banco contenha `dev`, `test` ou `staging`, com
  confirmação explícita — e recusa `NODE_ENV=production` sempre.

## 2. Modelo de dados (resumo)

Fonte da verdade: `prisma/schema.prisma`. Fronteiras de isolamento
(Fase 16): **a conta do usuário** (`churchId` nulo — toda consulta
pessoal carrega o `userId` da sessão e filtra `churchId: null`) e
**a igreja/equipe** (`churchId` preenchido — só membros, com a
permissão do papel conferida no servidor em toda rota). Escrita
por id interno repete o dono/igreja no filtro.

| Tabela | Guarda |
| --- | --- |
| `User`, `Session` | Conta (senha só como bcrypt; confirmação/troca de e-mail, bloqueio progressivo) e sessões por aparelho (token só como SHA-256, rótulo grosseiro sem IP/user-agent) |
| `AccountToken` | Token de uso único com expiração (confirmar e-mail, recuperar senha, trocar e-mail), só como hash |
| `Song`, `Phrase` | Biblioteca e frases; `clientId` é o id do navegador, único por conta/música |
| `Service`, `ServiceItem` | Cultos do plano e itens; item de música referencia o `clientId` (sobrevive no histórico) |
| `Setlist`, `SetlistItem` | Espelho legado do culto ativo (clientes antigos) |
| `UserSettings` | Preferências; blocos evolutivos (saídas, temas, áudio, Bíblia, palco, remoto, transmissão, sync, backup, letra no celular) em colunas JSON saneadas na leitura — cliente antigo não apaga bloco que não conhece |
| `SyncState` | Marca da sincronização: versão monotônica, última operação (idempotência), aparelho |
| `RemotePairingCode`, `RemoteDevice`, `RemoteCommand`, `RemoteRoom` | Controle remoto: código/token só como SHA-256, comando idempotente por dispositivo, auditoria com retenção curta |
| `Church`, `ChurchMember` | **Igreja/equipe ativa (Fase 16), sem cobrança:** vínculo com papel (administrador/operador/editor/leitura) e matriz de permissões no servidor |
| `ChurchInvite` | Convite de equipe de uso único com papel, expiração e e-mail opcional; só o hash do código |
| `AuditLog` | Auditoria de ações na nuvem (conta criada, snapshot sincronizado, música excluída), metadados saneados, sem segredo |
| `RateLimitBucket` | Rate limit distribuído (Fase 17): contagem por janela com chave hasheada — nenhum IP/e-mail em claro |
| `FollowRoom` | Letra no celular (D31): sala pública por conta — token público rotacionável, ligado/código exigido, versão do código, operador principal e o snapshot público atual (lista branca); nenhum dado do público |

`Song.churchId`/`Service.churchId` nulos = conta pessoal;
preenchidos = biblioteca/plano compartilhados da igreja, com o
`clientId` prefixado pela igreja (`igreja:<id>:<clientId>`,
`lib/accounts.ts`) para não colidir com a cópia pessoal de quem
cadastrou. O snapshot/sync pessoal filtra `churchId: null` em
toda leitura/escrita: sincronizar a conta nunca apaga nem vaza o
que é da igreja, e cliente antigo não quebra. Contas anteriores
à Fase 16 nascem com e-mail verificado na migration (ninguém fica
trancado fora; só cadastro novo confirma). Fase 17: `User` ganha
aceite da política de privacidade e exclusão agendada com graça de
30 dias (migration aditiva `20261213130000_fase17_seguranca_privacidade`,
validar com `prisma migrate deploy` + `npm run db:check` ao ligar o
Neon, como as anteriores). Nenhuma tabela guarda dado financeiro.

### Provedor de e-mail (opcional, Fase 16)

Confirmação de e-mail, recuperação de senha e troca de e-mail
usam o provedor que **você** configurar por variáveis de ambiente
(`.env.example`): Resend (`EMAIL_PROVIDER=resend` +
`RESEND_API_KEY` + `EMAIL_FROM`) ou webhook próprio
(`EMAIL_PROVIDER=webhook` + `EMAIL_WEBHOOK_URL`, ponte para um
SMTP/serviço que você já tenha), mais `APP_URL` para os links.
Nenhuma conta em serviço é criada pelo app e nenhuma despesa é
assumida. **Sem provedor**, a conta e o modo local funcionam
normalmente e a tela declara que o link por e-mail está
indisponível; a confirmação só é exigida (criar igreja/convidar)
quando há provedor para enviar o link. Ao configurar o provedor
depois, contas ainda não confirmadas confirmam pelo botão
"Reenviar link" no painel da conta — login e sincronização nunca
são bloqueados por falta de confirmação.

Decisões de modelagem que a auditoria manteve, de propósito:

- **JSON onde o bloco é preferência versionada** (temas, saídas,
  Bíblia pessoal etc.): evolui sem migration a cada campo e cliente
  antigo preserva o que não conhece. O que é consultado/filtrado no
  servidor (música, culto, dispositivo, comando) é relacional.
- **`Service.date`/`time` como texto**: é o formato do cliente
  (data/hora do culto sem fuso); converter agora quebraria clientes
  antigos sem ganho de consulta.
- **Sem `CHECK` no banco**: o Prisma não expressa `CHECK` no schema;
  um `CHECK` só na migration viraria divergência schema × banco a
  cada `migrate dev`. Faixas e formatos são validados na borda
  (zod, `lib/schemas.ts`) e saneados na leitura.
- **E-mail único em minúsculas**: a API normaliza antes de gravar e
  de buscar; o índice único do banco é a última linha de defesa.

## 3. Migrations: disciplina

- Uma pasta por fase em `prisma/migrations/`, nome
  `AAAAMMDDHHMMSS_faseN_assunto`, aplicada em ordem pelo
  `prisma migrate deploy` (`npm run db:migrate`).
- Migration publicada **não se reescreve**: correção entra como
  migration nova. Todas as atuais são aditivas e seguras para conta
  existente (padrão seguro em coluna nova).
- `prisma.config.ts` usa `DIRECT_URL` (sem pooler) para migrations;
  o app usa `DATABASE_URL` (pooler) em runtime, com o adapter
  `@prisma/adapter-pg` (obrigatório no Prisma 7) e pool local
  pequeno com timeouts (`lib/server/db.ts`).
- Antes de publicar fase com migration: `npm test` (inclui a
  conferência schema × migrations), `npm run db:migrate` num banco
  de teste e `npm run db:check`.

> **Limite honesto:** as migrations das Fases 3–16 foram escritas à
> mão com a nuvem desligada e nunca rodaram contra um PostgreSQL
> real neste ambiente (`prisma generate`/`migrate` bloqueados por
> rede aqui; não há PostgreSQL descartável na máquina do agente). A
> primeira execução real é o passo 1.2 acima, seguida do
> `db:check`. A auditoria conferiu consistência estática completa
> (tabela/coluna/índice do schema × SQL) e há teste automatizado
> guardando isso.

## 4. Desempenho e limites

- Sem N+1 nos caminhos críticos: frases/itens gravam com
  `createMany`, exclusões em lote com `deleteMany`, setlist resolve
  todos os ids numa consulta só, e o snapshot lê em paralelo.
- A transação do snapshot tem timeout próprio (30 s): o padrão do
  Prisma (5 s) estouraria sincronizando a biblioteca inteira com a
  latência do Neon.
- Listas que crescem paginam: `GET /api/songs?limit=&offset=`
  (teto 500; sem parâmetros, lista inteira para cliente antigo e
  para o sync). Dispositivos/comandos/auditoria do remoto já têm
  teto próprio.
- Pool: `DATABASE_URL` com pooler do Neon + pool local padrão 5
  (`DATABASE_POOL_MAX`, 1–10), timeout de conexão 5 s e de consulta
  20 s. Banco travado vira erro em linguagem simples na API, sem
  derrubar o modo local/offline.
- Erros de banco nunca vazam detalhe interno: a API traduz para
  pt-BR (`lib/database.ts`); o detalhe fica só no log do servidor.

## 5. Seed de desenvolvimento (nunca produção)

```bash
LOUVORPRO_SEED_DEV=1 SEED_DEV_PASSWORD='senha-so-de-dev' npm run db:seed:dev
```

Cria conta `dev@louvorpro.local`, igreja de exemplo, duas músicas de
teste originais e um culto de teste — idempotente. Travas: recusa
`NODE_ENV=production`, exige `LOUVORPRO_SEED_DEV=1`, banco local (ou
branch `dev`/`test`/`staging` do Neon com
`LOUVORPRO_SEED_ALLOW_REMOTE_DEV=1`) e senha vinda do ambiente.
Nenhum dado fictício entra em produção por aqui.

## 6. Backup e restauração do banco

Três camadas, da mais simples à mais completa (guia do operador,
formato, retenção e recuperação de desastre em `docs/BACKUP.md`,
Fase 19):

1. **Backup JSON do app** (v11, com soma de verificação): exporta
   biblioteca, cultos, temas, preferências e dados da Bíblia pelo
   próprio LouvorPro, com pré-visualização e mesclar/substituir ao
   restaurar. É o backup do operador; guarde uma cópia fora do
   computador da igreja. Pontos de restauração locais protegem
   contra engano neste navegador, não contra perder o disco.
2. **Recuperação do Neon**: o Neon mantém histórico/branches do
   banco (restauração para um ponto no tempo conforme o plano).
   Confira no painel o período de retenção do plano em uso.
3. **Dump PostgreSQL** (cópia sua, fora do provedor):

   ```bash
   # precisa do cliente PostgreSQL instalado (pg_dump/pg_restore)
   DIRECT_URL='postgresql://...' npm run db:dump   # grava backups/louvorpro-AAAAMMDD-HHMMSS.dump
   ```

   O script nunca sobrescreve backup, não imprime a URL e a pasta
   `backups/` está no `.gitignore`. O arquivo contém **todos** os
   dados da nuvem (inclusive hashes de senha/sessão): guarde com
   acesso restrito, fora do repositório.

**Restaurar um dump** (procedimento pronto; faça primeiro numa
branch/banco de teste, nunca direto sobre produção sem conferir):

```bash
# 1) crie um banco/branch vazio de teste no Neon e pegue a DIRECT_URL dele
# 2) restaure o dump nele:
pg_restore --no-owner --no-privileges --dbname='postgresql://...banco-de-teste...' backups/louvorpro-AAAAMMDD-HHMMSS.dump
# 3) confira o banco restaurado:
DATABASE_URL='postgresql://...banco-de-teste...' npm run db:check
# 4) só então, se for o caso, aponte o app para ele (variáveis na Vercel)
```

> **Limite honesto:** neste ambiente não há PostgreSQL nem
> `pg_dump`/`pg_restore`, então a restauração não foi executada aqui
> — o procedimento acima precisa ser testado uma vez, num banco de
> teste, logo depois de ligar a nuvem (backup não testado não é
> backup). A Fase 19 fecha retenção e restauração guiada.

## 7. Problemas comuns

| Sintoma | Causa provável e saída |
| --- | --- |
| `/api/health` responde `"desligado"` | `DATABASE_URL` ausente/inválida no ambiente do deploy. Confira as variáveis na Vercel e faça novo deploy. |
| `/api/health` responde `"erro"` (503) | Banco configurado mas mudo: projeto Neon pausado/excluído, senha trocada ou URL errada. Confira no painel do Neon e atualize as variáveis. |
| Conta responde 503 "ainda não foi configurada" | Mesmo caso do `"desligado"`. O modo local segue funcionando. |
| `db:migrate` falha de conexão | `DIRECT_URL` errada ou usando a URL com pooler. Migration pede a conexão direta. |
| `db:check` lista tabela ausente | Migrations não aplicadas nesse banco: `npm run db:migrate` e confira de novo. |
| Login parou para todo mundo de uma vez | `SESSION_SECRET` foi trocado: sessões antigas invalidadas por desenho. Todo mundo faz login de novo. |
| Sincronização falha no meio com biblioteca grande | Confira latência do Neon e rode `db:check`; a transação já tem timeout de 30 s e nada grava pela metade. |

## 8. Segurança (resumo)

- `.env` nunca vai para o git (`.gitignore`); só `.env.example` com
  valores fictícios. Credencial de banco não aparece em código, log
  de verificação nem mensagem de erro da API.
- Senha de usuário: bcrypt. Token de sessão/dispositivo/código de
  pareamento: só SHA-256 no banco.
- Isolamento por conta em todas as consultas; `db:check` procura
  vazamento entre contas (setlist/remoto) e órfãos.
- Auditoria sem segredo: metadados saneados antes de gravar.
- Seed e dump têm travas próprias (seções 5 e 6). Detalhe geral em
  `SECURITY.md`.
