# Arquitetura — LouvorPro

Como o sistema é **hoje** (MVP, Fases 0–3 + redesign do telão, mergeado em
2026-12-12) e a direção da refatoração da Fase 2 da evolução. Se este documento
divergir do código, o código vence — e o documento deve ser corrigido no
mesmo PR.

## Visão geral

Aplicação web única (Next.js App Router) que roda em duas janelas do mesmo
navegador/computador da igreja: a tela do **operador** e a janela de
**projeção** do telão. O navegador é a fonte imediata dos dados (o culto não
depende de internet); logado, um snapshot sincroniza com PostgreSQL na nuvem.
Sem conta ou sem banco configurado, tudo funciona em modo local.

```mermaid
flowchart LR
    subgraph Navegador["Navegador da igreja (mesmo computador)"]
        OP["Operador<br/>app/page.tsx → LouvorApp"]
        PJ["Projeção /projecao<br/>Stage"]
        LS[("localStorage<br/>músicas, setlist,<br/>preferências, fila")]
        SW["Service worker<br/>PWA offline"]
        MIC["Microfone / mesa<br/>Web Audio API"]
        OP -- "BroadcastChannel<br/>+ localStorage (reserva)" --> PJ
        OP <--> LS
        MIC --> OP
        SW -. "cache do app e<br/>livros da Bíblia" .-> OP
        SW -.-> PJ
    end
    subgraph Servidor["Next.js (Vercel)"]
        API["Rotas /api/*<br/>auth, state, songs,<br/>setlist, settings"]
        DB[("PostgreSQL / Neon<br/>via Prisma")]
        API --> DB
    end
    OP -- "snapshot (última escrita vence)<br/>só logado e online" --> API
```

## Stack

| Camada | Escolha | Observação |
| --- | --- | --- |
| Front + API | Next.js 16.5 (App Router) + React 19 + TypeScript estrito | Uma aplicação só; rotas de API em `app/api/` |
| Estilo | Tailwind CSS 4 | Fonte Archivo embutida no build via `next/font` (sem CDN no culto) |
| Banco | PostgreSQL (Neon) + Prisma 7.10 | Nuvem ainda não ligada; modo local é o padrão atual |
| Autenticação | Própria: bcryptjs (12 rounds) + sessão httpOnly | Token no banco só como SHA-256; ver `SECURITY.md` |
| Validação | zod nas rotas da API | Schemas em `lib/server/validation.ts` |
| Tempo real local | BroadcastChannel + localStorage | Operador e projeção no mesmo navegador; zero infraestrutura |
| Áudio | Web Audio API (AnalyserNode, FFT) | Energia grave 40–150 Hz = bumbo |
| Offline | PWA: `public/sw.js` + manifest | `/api/*` nunca é cacheado |
| Bíblia | Bíblia Livre (BLIVRE, CC BY 3.0 BR) em JSON por livro | `public/biblia/*.json`, 66 arquivos, carregados sob demanda |
| Testes | `node:test` via `tsx` | Lógica pura; ver `docs/TESTING.md` |

## Estrutura de pastas (real, hoje)

```
app/
  layout.tsx            Layout raiz, fonte Archivo, registro do PWA
  page.tsx              Tela principal (operador/biblioteca/setlist)
  projecao/page.tsx     Janela do telão
  globals.css           Estilos globais e animações
  api/
    auth/               register, login, logout, me
    state/              GET/PUT do snapshot completo (sync)
    songs/              CRUD de músicas (e songs/[id])
    setlist/            Setlist do usuário
    settings/           Preferências do usuário
components/
  LouvorApp.tsx         Operador + biblioteca + setlist + Bíblia (1308 linhas — ver Fase 2)
  AccountPanel.tsx      Conta, sincronização, indicador online/offline
  Stage.tsx             A tela que a igreja vê (letra animada + fundo pulsante)
  ServiceWorker.tsx     Registro do service worker
lib/
  types.ts              Tipos do domínio (Song, Phrase, Settings, ProjectionState…)
  lyrics.ts             Quebra da letra em frases/seções (puro, testado)
  bible.ts              Livros, parser de referência, paginação (puro, testado)
  sync.ts               Conflito/fila offline/isolamento (puro, testado)
  themes.ts             Os 5 temas originais
  repository.ts         Persistência local + snapshot + fila offline
  projection.ts         Publicação/assinatura operador → projeção
  useBeat.ts            Batida demo e detecção do bumbo pelo microfone
  server/
    auth.ts             Senha, sessão, rate limit
    data.ts             Leitura/escrita isoladas por usuário (Prisma)
    db.ts               Cliente Prisma / banco configurado?
    http.ts             Erros JSON, "banco indisponível"
    validation.ts       Schemas zod
prisma/                 Schema e migrations (PostgreSQL)
public/
  biblia/               Texto da Bíblia Livre, um JSON por livro
  sw.js                 Service worker
  manifest.webmanifest  Manifest do PWA
scripts/gerar-biblia.mjs  Gera public/biblia/ dos fontes oficiais da BLIVRE
tests/                  lyrics, bible, sync (21 testes)
docs/                   Plano do MVP e documentação da evolução
```

## Fluxos principais

### Operador → projeção

O operador monta um `ProjectionState` (frase, próxima frase, título, seção,
tema, velocidade da animação, emergência, `phraseKey` que reinicia a animação
e, quando é versículo, o bloco `bible`) e publica com `publishProjection`
(`lib/projection.ts`):

1. Grava o estado em `localStorage` (`louvorpro.projection-state.v1`) — a
   janela de projeção lê o último estado ao abrir, mesmo abrindo depois.
2. Envia pelo `BroadcastChannel` (`louvorpro-projecao`) para entrega em tempo
   real; pulsos de batida vão como mensagem separada (`type: "pulse"`).
3. A projeção assina o canal e também o evento `storage` (reserva para
   navegador sem BroadcastChannel) e renderiza o `Stage`.

Limites atuais, conhecidos: não há confirmação de entrega nem heartbeat — o
operador não sabe se a janela de projeção está viva; o estado não tem versão
nem validação ao ser lido (é um cast direto do JSON); cada publicação cria e
fecha um canal novo. A Fase 7 (motor de projeção) trata disso.

### Persistência local e sincronização com a nuvem

- **Local (sempre):** `lib/repository.ts` guarda músicas, setlist,
  preferências e histórico da Bíblia em `localStorage` (chaves
  `louvorpro.*.v1`), mais a marca `updatedAt` do snapshot e a fila offline.
  Falha de escrita (armazenamento cheio/indisponível) é engolida para o culto
  não travar — o dado vive em memória na sessão.
- **Nuvem (logado e online):** o `AccountPanel` compara o snapshot local com
  o da nuvem (`GET /api/state`) e aplica "última escrita vence" sobre o
  estado inteiro (`lib/sync.ts`, lógica pura testada). Alterações offline
  ficam na fila (só o snapshot mais recente) e sobem ao reconectar
  (`PUT /api/state`). Conta nova com dados locais oferece importação.
- **Servidor:** `lib/server/data.ts` lê/escreve sempre filtrando pelo
  `userId` da sessão. Modelo Prisma: `User`, `Session`, `Song` + `Phrase`,
  `Setlist` + `SetlistItem`, `UserSettings`, `SyncState` (marca da última
  escrita). Ids gerados no navegador (`clientId`) são preservados no banco
  para o setlist e a sincronização continuarem apontando para a mesma música.
- **Sem banco configurado:** as rotas de conta respondem 503 explicado e o
  app segue em modo local. É o estado atual de produção.

### PWA / offline

`public/sw.js` (cache `louvorpro-v1`): shell (`/`, `/projecao`, manifest,
ícone) em cache na instalação; `/_next/static`, `/biblia/*.json` e `/icons`
cache-first; navegação rede-primeiro com cache de reserva; `/api/*` nunca
cacheado. Depois do primeiro carregamento, o culto roda sem internet; livros
da Bíblia já abertos ficam disponíveis offline.

### Bíblia

`lib/bible.ts` conhece os 66 livros (nome, abreviações, nº de capítulos),
interpreta a referência como a pessoa fala (com/sem acento, `joao 3 16`,
`sl 23`, `1co 13 4-7`, livro de um capítulo) e pagina trechos longos em telas
sem cortar versículo. O texto vem de `public/biblia/<codigo>.json` sob
demanda. Crédito da licença (CC BY 3.0 BR) é exibido na tela de projeção.

### Áudio reativo

`lib/useBeat.ts`: no modo demo, pulsa no BPM escolhido; no modo microfone,
captura `getUserMedia`, analisa o FFT e dispara pulso quando a energia na
faixa de 40–150 Hz (bumbo) passa da linha de base adaptativa, com
sensibilidade ajustável. O pulso vai para o `Stage` (operador e projeção) e
mexe em brilho, escala, névoa, feixes e partículas. Ainda não homologado com
equipamento real de igreja (Fase 9).

## Direção modular da Fase 2 (refatoração)

Objetivo: mesma comportamento, fronteiras claras. A ordem abaixo é a
sugerida; cada passo é um PR pequeno com os testes verdes.

1. **Extrair do `LouvorApp.tsx`** (hoje 1308 linhas com operador, biblioteca,
   editor de frases, setlist e painel da Bíblia no mesmo arquivo) componentes
   e hooks por responsabilidade — por exemplo `components/operator/`,
   `components/library/`, `components/bible/` e hooks de estado do culto —
   mantendo `Stage.tsx` como apresentação pura da projeção.
2. **Contrato de projeção versionado e validado:** `ProjectionState` com
   campo de versão e validação na leitura (zod ou guarda manual), preparando
   o heartbeat/reconexão da Fase 7 e as saídas da Fase 11/13.
3. **Persistência atrás de uma interface:** `repository.ts` vira a
   implementação local de um contrato único (hoje `localStorage`; Fase 14
   pode trocar por armazenamento estruturado sem tocar nas telas), com
   validação de schema na leitura em vez de cast direto.
4. **Domínio puro ampliado e testado:** regras que hoje vivem dentro de
   componentes (avanço de frases, fila do culto, emergência) descem para
   `lib/` com testes, no padrão de `lyrics`/`bible`/`sync`.
5. **Servidor em camadas explícitas:** rotas finas (validar → autenticar →
   chamar serviço), serviços em `lib/server/` sem depender de `Request`/
   `Response`, preparando permissões (Fase 16) e testes de integração
   (Fase 21).

Critérios e limites dessa fase estão no `ROADMAP.md` (Fase 2). Refatoração
não muda comportamento percebido; se mudar, é outro PR, declarado.
