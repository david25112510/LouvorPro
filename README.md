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
npm test        # testes unitários (letras e referência bíblica)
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

## Bíblia na tela (Fase 2)

Na tela do operador, o painel **Bíblia na tela** projeta versículo por
referência digitada — atalho **B** ou **Ctrl+K** foca a busca:

- Aceita a referência como a pessoa fala, com ou sem acento, nome por
  extenso ou abreviação dos 66 livros: `joao 3 16`, `João 3:16`, `sl 23`
  (capítulo inteiro), `1co 13 4-7`, `gn 1 1-3`, `Jó 1 21`, `jd 5` (livro de
  um capítulo: o número é o versículo). `jo` sem acento é João.
- Prévia do trecho antes de projetar, botão **Projetar versículo**,
  versículo anterior/próximo dentro do capítulo, trechos longos quebrados
  em telas navegáveis (espaço/setas com a Bíblia no telão) e **Voltar ao
  louvor** retomando a música de onde parou.
- Histórico dos trechos projetados recentemente, salvo no navegador.
- No telão: texto grande e legível, referência em destaque, versão e
  crédito da licença discretos, no tema atual e com o fundo pulsando se
  estiver ligado.

O texto é o da **Bíblia Livre (BLIVRE)** — atualização em português do
Brasil da tradução de 1819 de João Ferreira de Almeida — sob licença
**Creative Commons Atribuição 3.0 Brasil** (uso inclusive comercial, desde
que o crédito seja mostrado). Crédito: *Bíblia Livre (BLIVRE), Copyright ©
Diego Santos, Mario Sérgio e Marco Teles. Licença Creative Commons
Atribuição 3.0 Brasil.* Nenhuma tradução moderna protegida (NVI, ARA, ARC,
NAA, NTLH, NVT etc.) é embutida ou baixada.

Os dados ficam em `public/biblia/<codigo>.json` (um arquivo por livro,
~3,8 MiB no total), gerados por `scripts/gerar-biblia.mjs` a partir dos
arquivos-fonte oficiais do projeto Bíblia Livre
(<https://github.com/blivre/BibliaLivre>, diretório `textos/f4/tr`) e
carregados sob demanda — depois que um livro é aberto uma vez, ele fica em
cache no navegador e a busca não depende de API externa no culto.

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
  bible.ts            Livros, parser de referência e busca do trecho (testado)
  themes.ts           Os 5 temas originais
  repository.ts       Persistência local (troca por API na Fase 3)
  projection.ts       Sincronização operador → projeção
  useBeat.ts          Batida demo e detecção do bumbo pelo microfone
public/biblia/        Texto da Bíblia Livre, um JSON por livro (CC BY 3.0 BR)
scripts/
  gerar-biblia.mjs    Gera public/biblia/ dos arquivos-fonte oficiais
tests/                Testes unitários (node:test via tsx)
docs/plano-mvp.md     Plano completo do MVP
```

## Estado do projeto

- ✅ **Fase 0 — Protótipo visual:** letra animada, 5 temas, fundo pulsando com
  batida demo/microfone, tela de emergência.
- ✅ **Fase 1 — Núcleo do culto:** biblioteca, setlist, operador e projeção
  sincronizada (este código).
- ✅ **Fase 2 — Bíblia na tela:** busca por referência digitada, projeção do
  versículo com crédito da Bíblia Livre, navegação e histórico (aguardando
  merge do PR da fase).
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
