# LouvorPro

Projeção de letras de louvor para igrejas: letra animada palavra por palavra,
temas prontos e fundo que pulsa com a batida da banda.

## O que é

Um aplicativo para o telão da igreja com visual de conferência, sem o
voluntário precisar montar slides: cadastra a música colando a letra, monta o
setlist do culto, abre a janela de projeção no segundo monitor e avança as
frases com a barra de espaço. A letra entra animada no tempo do louvor e o
fundo reage ao som (microfone ou mesa), pulsando no bumbo.

Pensado para a realidade da igreja brasileira: voluntário sem treinamento,
computador modesto, projetor/TV comum e internet instável.

## Como rodar localmente

Pré-requisito: Node.js 20 ou mais novo.

```bash
npm install
npm run dev
```

Abra <http://localhost:3000>. O app já vem com uma música de exemplo
(texto original) no setlist para testar o fluxo inteiro: avance as frases
com a barra de espaço, troque o tema com a tecla **T**, ligue a **Batida
demo** para ver o fundo pulsar e clique em **Abrir projeção** para abrir a
janela do telão (arraste para o projetor/TV e clique nela para tela cheia).

Outros comandos:

```bash
npm test        # testes unitários da lógica de letras
npm run lint    # ESLint
npm run typecheck
npm run build   # build de produção
npm start       # serve o build de produção
```

## O que já funciona (Fase 1 — núcleo do culto)

- **Biblioteca de músicas** — cadastrar colando a letra (cada linha vira uma
  frase; `[Verso]`, `[Refrão]` marcam as seções), edição/reordenação/exclusão
  de frases, busca por título ou trecho, exclusão de música.
- **Setlist do culto** — ordem das músicas, reordenável e salva.
- **Tela do operador** — prévia ao vivo, frase atual/próxima, lista de frases
  clicável, atalhos (espaço avança, ← volta, **T** tema, **E** emergência),
  velocidade da animação palavra por palavra.
- **Janela de projeção** (`/projecao`) — sincronizada com o operador em tempo
  real (BroadcastChannel + localStorage), sem controles, clique para tela
  cheia. Também dá para projetar na própria tela.
- **5 temas originais** — verde-azulado, laranja queimado, roxo índigo, rosa
  vinho e dourado, com troca instantânea.
- **Fundo que pulsa** — batida demo no BPM escolhido ou microfone/entrada da
  mesa com detecção do grave do bumbo (40–150 Hz, Web Audio API) e
  sensibilidade ajustável.

Nesta fase os dados ficam salvos **no navegador** (localStorage), atrás de
uma camada de repositório (`lib/repository.ts`) pronta para trocar por API +
banco na Fase 3 sem mudar as telas.

## Estrutura de pastas

```
app/                  Rotas (App Router)
  page.tsx            Tela principal (operador/biblioteca/setlist)
  projecao/page.tsx   Janela do telão
components/
  LouvorApp.tsx       Operador, biblioteca e setlist
  Stage.tsx           A tela que a igreja vê (letra animada + fundo pulsante)
lib/
  types.ts            Tipos do domínio
  lyrics.ts           Quebra da letra em frases/seções (lógica pura, testada)
  themes.ts           Os 5 temas originais
  repository.ts       Persistência local (troca por API na Fase 3)
  projection.ts       Sincronização operador → projeção
  useBeat.ts          Batida demo e detecção do bumbo pelo microfone
tests/                Testes unitários (node:test via tsx)
docs/plano-mvp.md     Plano completo do MVP
```

## Estado do projeto

- ✅ **Fase 0 — Protótipo visual:** letra animada, 5 temas, fundo pulsando com
  batida demo/microfone, tela de emergência.
- ✅ **Fase 1 — Núcleo do culto:** biblioteca, setlist, operador e projeção
  sincronizada (este código).
- ⏳ **Fase 2 — Temas e Bíblia:** Bíblia na tela por referência digitada.
- ⏳ **Fase 3 — Conta, nuvem e offline:** login, sincronização e funcionamento
  sem internet durante o culto.
- ⏳ **Fase 4 — Piloto:** uso num culto real e coleta de feedback.

Plano completo do MVP em [`docs/plano-mvp.md`](docs/plano-mvp.md).

## Decisões

- **Web primeiro, Windows depois:** validar no navegador e empacotar o mesmo
  código como aplicativo Windows com Tauri para entregar na igreja (offline de
  verdade, áudio da mesa, segundo monitor controlado).
- **Do zero, sem fork:** alternativas open source (FreeShow, OpenLP, Quelea)
  foram estudadas; o FreeShow é GPL, e um fork obrigaria abrir o código do
  produto inteiro. Temas e artes são 100% originais.
- **Stack:** Next.js + React + TypeScript + Tailwind — a mesma do FinanceOps.
  Banco (PostgreSQL/Neon + Prisma) entra na Fase 3, com conta e nuvem.

## Como contribuir

Trabalhamos com branch separada e pull request para revisão, sem commit direto
na `main`.

## Direitos autorais

O LouvorPro não distribui letras de músicas: cada igreja cadastra as letras
que já utiliza. Os textos de exemplo do projeto são originais.
