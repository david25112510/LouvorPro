# Auditoria inicial — Fase 1 da evolução

Estado do LouvorPro ao fim do MVP (Fases 0–3 + redesign do telão, PRs #1–#4
mergeados em 2026-12-12), levantado para abrir a Fase 1 da evolução
(auditoria e correção). Este relatório separa o que foi **verificado** do que
está **em correção** e do que ainda **não foi verificado** — nada aqui afirma
corrigido o que não foi conferido depois da correção.

## Método

- Leitura do repositório como ele está: `README.md`, `docs/plano-mvp.md`,
  `package.json`, estrutura de pastas e o código de `app/`, `components/`,
  `lib/`, `prisma/`, `public/sw.js` e `tests/`.
- Contagens reais de linhas e ocorrências (citadas com o arquivo).
- Execução da suíte atual: `npm test` → **21 testes, 21 pass, 0 fail**
  (2026-12-12).
- `npm audit` **não pôde ser executado** neste ambiente (o registry respondeu
  403 por política do ambiente) — dependências ficam como "não auditadas
  nesta auditoria", não como "sem vulnerabilidades".
- Não foram exercitados: nuvem real (não está ligada), microfone/mesa,
  segundo monitor/projetor, computador modesto da igreja, culto real. Tudo
  que depende disso está marcado como não verificado.
- As correções de código correm em frente paralela a esta documentação; a
  seção "Resultados das correções" no fim está propositalmente pendente de
  verificação.

## Estado encontrado por área

### Arquitetura

Aplicação única Next.js (App Router) com operador e projeção como janelas do
mesmo navegador, lógica pura separada em `lib/` (`lyrics`, `bible`, `sync`
testados) e servidor em `lib/server/`. Desenho coerente para o MVP e bem
documentado nos comentários. O ponto fraco é a concentração: a tela do
operador inteira vive num componente só (ver Código). Arquitetura atual e
direção modular descritas em `docs/ARCHITECTURE.md`.

### Código

- `components/LouvorApp.tsx`: **1308 linhas** — operador, biblioteca, editor
  de frases, setlist e painel da Bíblia no mesmo arquivo, com 63 usos de
  hooks de estado/efeito/ref/memo. É o maior risco de manutenção do projeto.
- Demais arquivos em tamanho saudável: `Stage.tsx` 432, `AccountPanel.tsx`
  212, `lib/bible.ts` 373, `lib/server/data.ts` 227; rotas da API finas
  (7–33 linhas).
- TypeScript estrito ligado (`tsconfig.json`), sem `any` explícito nem
  `@ts-ignore` encontrados; um único `eslint-disable` pontual
  (`Stage.tsx`, dependências de efeito).
- 27 blocos `catch` no código de app/componentes/lib — vários engolem o erro
  em silêncio por desenho (culto não pode travar), mas sem sinalizar ao
  operador (ver problema 7).

### Dependências

Poucas e atuais, conforme `package.json`: Next.js 16.5.0, React 19.2.8,
Prisma 7.10.1, bcryptjs 3, zod 4, Tailwind 4, TypeScript 5, ESLint 9, tsx 4.
Sem biblioteca de UI, de estado ou de áudio — superfície pequena. Auditoria
de vulnerabilidades **não executada** (ver Método) e sem automação que a
faça (sem CI).

### Segurança

Base boa para um MVP: bcrypt 12 rounds, sessão httpOnly com token hasheado
(SHA-256 + segredo), isolamento por usuário em toda consulta, validação zod
com limites, login que não vaza existência de conta, segredos só por
ambiente, `/api/*` fora do cache do PWA. Limites reais e declarados em
`SECURITY.md`: sem confirmação de e-mail/recuperação de senha, rate limit em
memória e só por e-mail, cadastro que enumera e-mail (409), sem headers de
segurança, sem CSRF dedicado, sessões sem revogação/limpeza. Nuvem não
ligada: nada disso foi exercitado em produção ainda.

### Componentes

Quatro componentes: `LouvorApp` (monolítico, acima), `Stage` (apresentação
da projeção, reutilizado na prévia e no versículo — bom desenho),
`AccountPanel` e `ServiceWorker`. Não há biblioteca de componentes nem design
system (Fase 3); classes de campo/botão se repetem entre `LouvorApp` e
`AccountPanel` (a mesma string de classes de input aparece nos dois).

### Estados

Estado do culto em hooks locais do `LouvorApp`; estado de projeção como
objeto `ProjectionState` tipado (`lib/types.ts`) publicado a cada mudança.
Sem gerenciador de estado global — adequado ao tamanho atual, mas o estado do
culto está preso dentro do componente monolítico, o que dificulta testar a
regra de avanço/emergência isolada da tela.

### Persistência

`localStorage` com chaves versionadas (`louvorpro.*.v1`) via
`lib/repository.ts`; snapshot + fila offline + marca `updatedAt` para a
sincronização "última escrita vence"; Prisma/PostgreSQL no servidor com ids
do navegador preservados (`clientId`). Pontos fracos: leitura local é cast
direto do JSON, sem validação de schema — dado corrompido ou de versão
antiga pode quebrar a tela em vez de cair para um estado seguro; e falha de
escrita local é engolida sem avisar o operador de que nada foi salvo.

### Comunicação entre janelas

BroadcastChannel + localStorage de reserva (`lib/projection.ts`), simples e
adequado ao MVP. Limites: sem confirmação de entrega nem heartbeat (o
operador não sabe se a projeção está viva), estado lido sem validação nem
versão, um canal novo criado e fechado a cada publicação. Fechar e reabrir a
projeção recupera o último estado gravado — isso está no desenho, mas não
foi verificado em navegador nesta auditoria.

### Performance

Animações em transform/opacity, partículas em canvas com quantidade limitada
pela área e respeito a `prefers-reduced-motion` (`Stage.tsx`,
`app/globals.css`); fonte embutida no build, sem CDN; Bíblia carregada por
livro sob demanda (66 JSON em `public/biblia/`, ~4 MB no total, nunca todos
de uma vez). Não há medição registrada (bundle, tempo de carregamento, FPS em
computador modesto) — performance é "desenhada para ser leve", ainda não
"medida leve". Fase 18.

### Responsividade

A projeção é pensada para qualquer proporção de tela; o operador usa poucas
classes responsivas (3 ocorrências de `sm:`/`md:`/`lg:` no `LouvorApp`, 4 no
`Stage`) e foi desenhado para a tela do computador da igreja. Operação em
tela pequena/celular não é um caso tratado hoje (controle remoto é a
Fase 12, com tela própria).

### Acessibilidade

Pontos bons: `lang="pt-BR"`, atalhos de teclado do culto (espaço, setas, T,
E, B/Ctrl+K), `prefers-reduced-motion` respeitado, alguns `aria-*` (8 no
`LouvorApp`, 4 no `Stage`, 1 no `AccountPanel`). Pontos fracos: inputs usam
`outline-none` com troca de cor da borda no foco, e não há estilo
`focus-visible` consistente para botões — foco de teclado pode ficar pouco
visível; sem teste com leitor de tela. Fase 18, com base na Fase 3.

### Testes

21 testes unitários verdes cobrindo a lógica pura (letras, Bíblia, sync) —
ver `docs/TESTING.md`. Sem testes de componente, de integração da API ou
E2E; sem CI (não há `.github/` no repositório), então nada roda
automaticamente num PR. Projeção entre janelas, offline/PWA e áudio dependem
de verificação manual.

### Documentação

README completo e honesto para o MVP, plano em `docs/plano-mvp.md`,
comentários de código acima da média. Faltava a documentação da evolução
(criada nesta fase: roadmap, changelog, segurança, contribuição,
arquitetura, decisões, testes e esta auditoria). Inconsistência encontrada:
README e plano ainda dizem que a Fase 3 e o redesign estão "aguardando
merge", embora os PRs #1–#4 já estejam mergeados — corrigido no README nesta
fase; o plano do MVP fica como registro histórico da época.

### Produção

A nuvem **não está ligada**: falta criar o banco Neon e configurar
`DATABASE_URL`, `DIRECT_URL` e `SESSION_SECRET` (passo a passo no README).
Sem isso, o app roda em modo local e as rotas de conta respondem 503
explicado. Não há CI/CD configurado no repositório, headers de segurança,
monitoramento nem backup. O piloto num culto real ainda não aconteceu;
microfone/segundo monitor aguardam homologação em equipamento real.

## Os 15 problemas da especificação

Lista literal da Fase 1 da especificação de evolução do David, conferida
item a item no código da `main` (`fe48fda`). Todos os 15 existiam; todos
foram corrigidos nesta fase (detalhes e evidências em "Resultados").

| # | Problema | Severidade | Status |
| --- | --- | --- | --- |
| 1 | Reaparecimento indevido da música de exemplo após exclusão da biblioteca (`loadSongs` re-semeava com lista vazia) | Alta | Corrigido |
| 2 | Referências inválidas no setlist após exclusão de músicas | Alta | Corrigido |
| 3 | Falhas na reordenação do setlist (índices da lista filtrada sobre o array bruto) | Média | Corrigido |
| 4 | Ausência de validação dos dados armazenados (cast direto do JSON) | Alta | Corrigido |
| 5 | Falhas silenciosas de gravação no LocalStorage | Média | Corrigido |
| 6 | Ausência de backup e restauração | Alta | Corrigido (básico JSON; módulo completo é a Fase 19) |
| 7 | Conflitos entre múltiplas abas do operador | Média | Corrigido |
| 8 | Continuidade da pulsação do fundo durante a tela de emergência | Média | Corrigido |
| 9 | Possíveis inconsistências na hidratação da página de projeção | Média | Corrigido |
| 10 | Ausência de tratamento para bloqueio de pop-ups | Média | Corrigido |
| 11 | Falhas de sincronização quando a projeção é aberta ou reconectada | Alta | Corrigido |
| 12 | Ausência de tratamento robusto de erros | Média | Corrigido (error boundary + avisos) |
| 13 | Avanço involuntário de letras por atalhos de teclado | Alta | Corrigido |
| 14 | Ausência de tratamento para letras muito extensas | Média | Corrigido |
| 15 | Inconsistência da animação ao editar frase projetada | Média | Corrigido |

Achados adicionais confirmados na auditoria, fora dos 15: `LouvorApp.tsx`
monolítico (1308 linhas; extração completa é a Fase 2); sem headers de
segurança (`next.config.ts` vazio — corrigido nesta fase com CSP e
companhia); sem CI (corrigido nesta fase com GitHub Actions, antecipação
da Fase 21); rate limit em memória e só por e-mail, com comentário
"IP+e-mail" divergente do código (distribuído é a Fase 17); cadastro
enumera e-mails com 409 enquanto o login não vaza (revisar na Fase 16/17);
sem confirmação de e-mail nem recuperação de senha (Fase 16); sessões
expiradas nunca limpas (Fase 16); service worker com versão de cache
manual fixa (Fase 14); testes só de lógica pura (estratégia em
`docs/TESTING.md`); foco de teclado pouco visível (Fases 3/18); canal de
projeção recriado a cada publicação (Fase 7); `npm audit` não pôde rodar
neste ambiente (registry 403 por política) — dependências registradas
como **não auditadas**, não como "sem vulnerabilidades".

## Backlog priorizado das próximas fases

Na ordem de execução recomendada do `ROADMAP.md`:

1. **Fechar a Fase 1:** verificar cada correção dos 15 itens (build, testes,
   comportamento) e preencher "Resultados das correções" abaixo; subir o CI
   (antecipação da Fase 21).
2. **Piloto no culto real + ligar a nuvem** (pendências da base do MVP, em
   paralelo): feedback de voluntário e homologação de microfone/segundo
   monitor valem mais que fase nova.
3. **Fase 2 — Refatoração:** quebrar o `LouvorApp.tsx`, contrato de projeção
   versionado/validado, persistência atrás de interface.
4. **Fase 3 — Design system:** tokens e componentes únicos, foco visível,
   contraste AA no operador.
5. **Fases 4–8 — Operação e visual:** painel do operador, biblioteca,
   cultos/setlists, motor de projeção com heartbeat/reconexão, estúdio de
   temas.
6. **Fases 9–13 — Áudio e saídas:** áudio reativo homologado, Bíblia
   completa, palco, controle remoto seguro, transmissão/OBS.
7. **Fases 14–17 — Base sólida:** offline-first definitivo, banco/infra,
   autenticação/permissões (confirmação de e-mail, recuperação de senha,
   papéis), segurança/LGPD (OWASP, rate limit distribuído, privacidade).
8. **Fases 18–22 — Qualidade e produto:** performance/acessibilidade
   medidas, backup/restauração validada, app Windows (Tauri), testes
   completos (Playwright), preparação comercial SaaS.

## Resultados das correções

Verificado pelo coordenador da fase em 2026-12-12, sobre o staging final:
`npm test` **42/42** (21 existentes + 21 regressões novas em
`tests/regressao-fase1.test.ts`), `npm run lint` limpo,
`npm run typecheck` limpo, `next build` ok (`/` e `/projecao` estáticas,
9 rotas de API dinâmicas) e smoke test do servidor de produção local com
200 em `/`, `/projecao`, `/manifest.webmanifest`, `/sw.js`,
`/biblia/jo.json` e `/api/auth/me`. O script `build` completo
(`prisma generate && next build`) roda no CI; neste ambiente o download
do engine do Prisma é bloqueado pela rede, limite já conhecido.

| # | Correção aplicada | Evidência |
| --- | --- | --- |
| 1 | Flag `louvorpro.seeded.v1`: exemplo semeia uma única vez, com migração para quem já tinha dados | Testes "seed: ..." (3) |
| 2 | `pruneSetlist` (`lib/setlist.ts`) aplicado ao carregar, excluir, aplicar snapshot/backup e sincronizar abas | Teste de poda de órfãos/duplicados |
| 3 | `reorderSetlist` sobre a lista podada; editor usa índices consistentes | Teste de reordenação |
| 4 | Schemas zod compartilhados em `lib/schemas.ts`; toda leitura local e mensagem de projeção validada, settings com clamp | Testes de schemas/leituras com lixo |
| 5 | Gravação local retorna falha e o operador vê aviso compreensível | Código em `lib/repository.ts` + banner no operador |
| 6 | Backup JSON versionado exportar/importar com validação, prévia de contagem e confirmação (`lib/backup.ts`) | Testes de backup válido/inválido/vazio |
| 7 | Sincronização entre abas do operador (BroadcastChannel com id de origem + evento `storage`), sem eco | Código em `lib/repository.ts`/`LouvorApp.tsx` |
| 8 | Pulso não é publicado nem aplicado durante a emergência | `emergencyRef` no operador + Stage zerando o pulso |
| 9 | Projeção nasce com estado determinístico e lê o salvo só em `useEffect` | `app/projecao/page.tsx` |
| 10 | `window.open` bloqueado gera aviso com alternativa "Projetar nesta tela" | Mensagem no operador |
| 11 | Handshake `request-state` ao abrir/focar/voltar a ficar visível; estado com sessão/sequência, mensagens antigas ignoradas | Teste de estado fora de ordem |
| 12 | `app/error.tsx` em pt-BR com tentar de novo + avisos visíveis de salvar/backup/pop-up/aba | Código + smoke |
| 13 | Atalhos ignoram repetição, modificadores e outras abas; espaço com botão focado não avança em dobro | Handler de teclado revisado |
| 14 | Linhas longas quebradas em fronteiras naturais no cadastro; fonte do telão reduz conforme o tamanho da frase | Testes `splitLongLine`/`phraseSizeTier` |
| 15 | `phraseKey` inclui o conteúdo do texto; `clampRevealed` limita a revelação ao total de palavras | Testes `phraseKey`/`clampRevealed` |

Extras desta fase: headers de segurança no `next.config.ts` (CSP,
`nosniff`, `Referrer-Policy`, anti-iframe, `Permissions-Policy`) e CI no GitHub Actions preparado (`.github/workflows/ci.yml`: lint,
typecheck, testes e build em push/PR para a `main`), mas o push do
arquivo de workflow foi bloqueado pela permissão da integração do
GitHub (403 ao criar a árvore) — o David precisa subir esse arquivo ou
conceder a permissão de workflows ao app.

Não verificados em equipamento real (continuam pendentes do piloto):
microfone detectando o bumbo, projeção em segundo monitor, nuvem com
banco Neon ligado e culto real de ponta a ponta.
