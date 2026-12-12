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

## Estado do projeto

- ✅ **Fase 0 — Protótipo visual:** letra animada, 5 temas, fundo pulsando com
  batida demo/microfone, tela de emergência.
- ✅ **Fase 1 — Núcleo do culto:** biblioteca de músicas (colar a letra, quebra
  automática em frases), setlist, tela do operador e janela de projeção
  sincronizada em tempo real.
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
- **Stack:** Next.js + React + TypeScript + Tailwind, PostgreSQL (Neon) +
  Prisma, hospedagem na Vercel — a mesma do FinanceOps.

## Como contribuir

Trabalhamos com branch separada e pull request para revisão, sem commit direto
na `main`.

## Direitos autorais

O LouvorPro não distribui letras de músicas: cada igreja cadastra as letras
que já utiliza. Os textos de exemplo do projeto são originais.
