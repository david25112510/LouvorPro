# Performance — LouvorPro no computador da igreja

Fase 18 da evolução (decisão D27). Objetivo: abrir rápido e animar
sem travar em hardware modesto, com Wi-Fi instável, sem perder o
visual aprovado do telão em computador bom.

## Números medidos (antes × depois)

Ambiente: build de produção local (`npx next build`, Next 16.5 —
esta versão não imprime First Load JS por rota, então os tamanhos
foram somados dos chunks referenciados pelo HTML pré-renderizado
de cada rota + o chunk dinâmico da página, quando existe; gzip
calculado localmente). Lighthouse não está disponível neste
ambiente — declarado, sem número inventado.

### Pacotes (bundles)

| Medida | Antes | Depois | Variação |
| --- | ---: | ---: | ---: |
| Operador `/` (shell + chunk do app), bruto | 849.624 B | 696.759 B | **−18%** |
| Operador `/`, gzip | 253.102 B | 215.154 B | **−15%** |
| Chunk do app do operador, bruto | 255.506 B | 102.360 B | **−60%** |
| Chunk do app do operador, gzip | 69.319 B | 31.272 B | **−55%** |
| Projeção `/projecao`, bruto | 895.903 B | 900.452 B | +0,5% |
| Projeção `/projecao`, gzip | 274.899 B | 279.644 B | +1,7% |
| JS total de todos os chunks, bruto | 1.366.851 B | 1.508.600 B | +10% |
| CSS, bruto | 62.906 B | 63.848 B | +1,5% |

Leitura honesta: o **caminho crítico do operador** (abrir, ver
prévia/ao vivo, avançar, emergência) ficou bem mais leve porque
Bíblia, biblioteca, plano, estúdio de temas, transmissão, palco,
remoto, saídas, ajustes e equipe viraram chunks sob demanda. O
**total** subiu ~10% porque módulos compartilhados se repetem
entre chunks sob demanda — é o preço do code splitting; esses
pedaços só baixam quando o painel abre (ou no preparo offline) e
ficam em cache. A projeção quase não mudou: o telão continua com
tudo que precisa num carregamento só, de propósito (é a tela que
não pode falhar).

Painéis abaixo da dobra do operador (palco, remoto, transmissão,
saídas, ajustes) nem montam na abertura: montam ao rolar perto ou
pelo botão "Abrir painel" (teclado). Pedido de pareamento do
remoto força a montagem — aprovação nunca fica escondida.

### Busca na biblioteca (massa sintética)

2.000 músicas × 12 frases (3,2 MB de dados), mesma máquina,
`filterSongs` da lógica pura:

| Busca | Antes | Depois (índice quente) |
| --- | ---: | ---: |
| "graça" (2.000 resultados) | ~110 ms | ~0,6 ms |
| "exaltai gratidão" | ~91 ms | ~0,8 ms |
| termo inexistente | ~62 ms | ~1,4 ms |
| sem busca (só ordenar) | ~60 ms | ~0,4 ms |

O que mudou: texto buscável memoizado por música (WeakMap —
música editada é objeto novo e ganha índice novo), termos/facetas
dobrados uma vez por busca, um único `Intl.Collator` e título
dobrado memoizado na ordenação. A montagem do índice inteiro
(~160 ms com 2.000 músicas) acontece em fatias em tempo ocioso
após abrir o app, não na primeira tecla. Com 5.000 músicas a
busca quente ficou em ~1,7 ms. A busca bíblica por palavra-chave
ganhou o mesmo tratamento (versículos dobrados por livro
carregado; ela já cedia o controle entre livros).

Listas grandes renderizam em lotes de 60 com "Mostrar mais"
(biblioteca e lista do operador) — sem virtualização complexa e
sem perder a ordem do teclado.

### Renderização do telão/operador (análise de código)

- O pulso da batida já escrevia direto no DOM (variáveis CSS),
  sem re-render por frame; o `requestAnimationFrame` só roda
  enquanto há pulso para decair. Mantido.
- Custo caro identificado: `filter: brightness/saturate` no fundo
  inteiro a cada frame do pulso, blur de 30/44px na névoa, grão
  com `mix-blend-mode`, sombra de 70–90px do halo, blur por
  palavra entrando e canvas de partículas em DPR até 1,5. É isso
  que o perfil de desempenho corta (abaixo).
- A prévia compacta do operador nunca passa de "equilibrado":
  são duas instâncias do telão na mesma tela (prévia + ao vivo).
- Aba oculta pausa animações CSS do telão, o vídeo de fundo e o
  decaimento do pulso — janela esquecida atrás não gasta GPU.

## Modo de desempenho

Seletor na barra do operador: **Automático** (padrão),
**Completo**, **Equilibrado**, **Leve**. A escolha fica só neste
computador (`louvorpro.performance-mode.v1`, fora de conta/backup
— desempenho é do hardware, não da igreja) e o nível resolvido
viaja no estado da projeção v11 como comando imediato: trocar no
operador muda o telão na hora, mesmo em modo prévia/congelado.

Automático: ≤2 núcleos ou ≤2 GB de memória aproximada → leve;
≤4 núcleos, ≤4 GB ou economia de dados → equilibrado; sem sinal
de fraqueza → completo (visual aprovado intacto).

| Efeito | Completo | Equilibrado | Leve |
| --- | --- | --- | --- |
| Partículas | 100% (DPR ≤1,5) | 40% (DPR ≤1) | nenhuma |
| Blur da névoa | 30/44px | 14/21px | sem blur, sem decoração |
| Feixes/halo/chão | sim | sim, sem sombra gigante | não (fundo do tema fica) |
| Grão cinematográfico | sim | não | não |
| Fundo reativo com filter | sim | só transform + luz | só transform + luz |
| Blur da palavra entrando | sim | não | não |
| Vídeo de fundo do tema | toca | toca | cor de reserva |

`prefers-reduced-motion` continua mandando por cima de qualquer
nível (acessibilidade não é preferência de desempenho).

## Offline com chunks sob demanda

- Chunk baixado fica no cache do service worker (cache-first em
  `/_next/static`), cache `louvorpro-v9`.
- **"Preparar para offline"** pré-carrega todos os painéis sob
  demanda e o service worker guarda também os estáticos
  referenciados pelo HTML de cada rota do shell (projeção nas
  quatro saídas, remoto, plano imprimível) + os 66 livros.
- Painel aberto offline sem nunca ter baixado mostra mensagem
  clara com "tentar de novo"; operador e telão seguem vivos.
- Regra da Fase 17 intacta: URL com `?token=`/`?codigo=` e
  `/api/*` nunca entram no cache (núcleo puro `shouldCacheUrl` +
  espelho no `public/sw.js`, conferidos por teste).

## Como medir de novo

1. `npx next build` e somar os chunks do HTML de cada rota em
   `.next/server/app/*.html` (+ chunk dinâmico da página quando a
   rota usa `dynamic(..., { ssr: false })`).
2. Busca: massa sintética com `createSong` + `filterSongs`
   (o teste `tests/performance-accessibility.test.ts` já faz com
   teto generoso; para número fino, medir fora do teste).
3. Telão: abrir `/projecao` com tema completo e alternar o modo
   de desempenho no operador — `data-performance` no elemento do
   telão mostra o nível aplicado.

## Limites honestos

- Sem hardware real de igreja nem Lighthouse neste ambiente:
  fluidez em GPU fraca de verdade só o piloto confirma (checklist
  em `docs/ACCESSIBILITY.md`, seção de homologação).
- Sinais do automático (`hardwareConcurrency`, `deviceMemory`)
  são aproximados e nem todo navegador expõe memória; por isso a
  escolha manual sempre existe e vence.
- O total de JS subiu com o code splitting (acima); se um dia o
  total importar mais que a abertura, rever a divisão de chunks.

## Saneamento P2-12 — medição de 2026-12-14

Ambiente: Node 24, x86_64, sem navegador/GPU real. Culto simulado
de 2h continua sendo homologação real (piloto, `docs/PILOT.md`) —
nada aqui simula aprovação física.

| Item | Resultado |
| --- | --- |
| Busca na biblioteca (2.500 músicas, sem acento) | ~1,26 ms/busca (lógica pura, 50 buscas em 63 ms) |
| Estáticos do build web (`.next/static`) | 1,8 MB no total; maior chunk ~230 KB |
| Bíblia embutida (66 livros, sob demanda) | 4,0 MB no total; preparo offline confirmado arquivo a arquivo (P1-5) |
| Suíte unitária | 488 testes em ~14 s |
| Build web | verde, rotas intactas |

Sem medição de animação em GPU fraca, segundo monitor,
WebView2/Windows ou leitor de tela neste ambiente — prova no
piloto (projetor, offline 2h, computador fraco).
