# Design system e identidade visual — LouvorPro

Fase 3 da evolução. Este guia é a referência para qualquer tela nova
(operador, palco, remoto, transmissão): a linguagem é uma só, do telão
ao painel de controle.

- **Vitrine viva:** rota [`/design-system`](../app/design-system/page.tsx)
  — catálogo de identidade, tokens e componentes com variantes e estados.
- **Tokens:** [`lib/design-tokens.ts`](../lib/design-tokens.ts) (fonte da
  verdade) espelhados em [`app/globals.css`](../app/globals.css) (`@theme`
  do Tailwind). Mudou um, muda o outro no mesmo PR.
- **Componentes:** [`components/ui/`](../components/ui/index.ts) —
  importe de `@/components/ui`, nunca monte botão/campo/cartão na mão.
- **Marca:** [`components/brand/Logo.tsx`](../components/brand/Logo.tsx)
  na interface; arquivos vetoriais em `public/brand/` e `public/icons/`.

## Identidade

Arte 100% original, derivada da linguagem do telão aprovado em
12/12/2026 (névoa luminosa, feixes, halo, partículas, grão, Archivo
pesada, palavra atual dourada). Nome **LouvorPro** é provisório e não
muda nesta fase.

**Símbolo:** três feixes de luz convergindo sob um halo, com partículas
de poeira luminosa; o feixe central é o dourado da palavra atual. Lê-se
como luz de palco e como o momento em que a letra acende.

| Arquivo | Uso |
| --- | --- |
| `public/brand/logo-escura.svg` | Logo completa para fundos escuros (uso principal) |
| `public/brand/logo-clara.svg` | Logo completa para fundos claros (documentos, impressão) |
| `public/brand/logo-mono.svg` / `logo-mono-branca.svg` | Uma cor só (carimbo, gravação, marca d'água) |
| `public/brand/simbolo.svg` (+ `-mono`, `-mono-branco`) | Só o símbolo (avatares, selos, espaços apertados) |
| `app/icon.svg` | Favicon (convenção do Next) |
| `public/icons/icon.svg` / `icon-maskable.svg` | Ícones do PWA no manifest (SVG, `any` + `maskable`) |

Regras rápidas:

- Wordmark: "Louvor" na cor do texto + "Pro" em dourado (escuro sobre
  fundo claro, para contraste). Nos SVG o wordmark é texto em Archivo —
  onde a fonte não existir, o sistema cai para a sans-serif local; na
  interface use o componente `Logo`, que usa a Archivo embutida.
- Respiro mínimo ao redor da logo: a altura do símbolo dividida por 2.
- Não distorcer, não trocar as cores dos feixes, não colocar a versão
  escura sobre fundo claro (nem o contrário).
- Ícones PNG do PWA (reforço para navegadores que exigem raster):
  `node scripts/gerar-icones-png.mjs` com `rsvg-convert`, `inkscape` ou
  ImageMagick no PATH. Os PNG são binários e entram por commit git comum.

## Paleta oficial

Derivada dos temas originais do telão (`lib/themes.ts` — 5 aprovados
+ 5 variações de conferência da Fase 8, personalizáveis no estúdio
de temas sem alterar os tokens da interface) e do dourado da palavra
atual. O tema escuro é o padrão de operação (cabine de som/projeção é
escura; o operador não pode brilhar mais que o telão). Tema claro do
operador não faz sentido agora — a versão clara da marca existe para
documentos.

| Token | Valor | Papel |
| --- | --- | --- |
| `noite` | `#0a0a12` | Fundo da aplicação |
| `noite-profunda` | `#07051c` | Gradientes de ambiente |
| `superficie` | `#15151f` | Painéis e cartões |
| `superficie-alta` | `#1c1c2a` | Hover, itens elevados |
| `superficie-fundo` | `#0e0e18` | Campos, listas internas |
| `linha` / `linha-forte` | `#2a2a3e` / `#3d3d57` | Bordas |
| `texto` | `#f5f3ec` | Texto principal (branco quente) |
| `texto-secundario` | `#c9c7d6` | Texto de apoio |
| `texto-suave` | `#a3a1b5` | Legendas (ainda AA) |
| `placeholder` | `#8e8ca3` | Placeholder de campos (AA) |
| `dourado` | `#f59e0b` | Ação primária, foco, palavra atual |
| `dourado-luminoso` | `#fde68a` | Foco visível, destaques |
| `dourado-escuro` | `#b45309` | Dourado sobre fundo claro |
| `sobre-dourado` | `#331a02` | Texto sobre o dourado |
| `nevoa` / `violeta-luz` / `rosa-luz` / `laranja-luz` | `#2dd4bf` / `#a78bfa` / `#f472b6` / `#fb923c` | Acentos dos temas |
| `sucesso` / `alerta` / `perigo` / `info` (+ `-texto`) | — | Estados |

**Contraste (WCAG):** todas as duplas texto/fundo da interface passam
em AA para texto normal; a menor razão medida é 5,87:1 (placeholder
sobre campo) e o texto principal passa de 15:1. Dourado é cor de ação e
destaque — texto corrido nunca vai em dourado sobre a noite sem ser
título/rótulo curto.

## Tipografia

**Archivo para tudo** — títulos pesados como no telão (700–900) e texto
de interface legível na mesma família (400–600), embutida no build via
`next/font` (offline no culto, sem CDN). Uma família só mantém o
carregamento leve em computador modesto e a identidade coesa.

Escala: legenda 0,75rem · pequeno 0,875rem · base 1rem · grande 1,125rem
· título 1,5rem · título grande 1,875rem · display 3rem (telão usa
escala própria em `components/Stage.tsx`).

## Tokens de forma e movimento

- **Espaçamento:** base 4px (`xs` 0,25rem … `3xl` 3rem), mesma régua do
  Tailwind.
- **Raios:** `campo` 0,75rem · `cartao` 1rem · `pilula` 999px (botões de
  operação são pílulas — alvo fácil para o voluntário).
- **Sombras:** `cartao` (profundidade discreta), `elevado` (sobreposição)
  e `brilho` (halo dourado da ação principal/seleção).
- **Movimento:** 120/200/350ms com `cubic-bezier(0.22, 1, 0.36, 1)`;
  microinterações são transform/opacity e respeitam
  `prefers-reduced-motion`. Nada anima durante a projeção além do telão.

## Componentes (`components/ui/`)

| Componente | Para quê |
| --- | --- |
| `Button` | Variantes `primary` (dourado, só a ação principal), `secondary`, `ghost`, `danger`; tamanhos `sm/md/lg`; `loading` com spinner e `aria-busy` |
| `Input` / `Textarea` / `Select` | Campos com label, dica e erro acessíveis (`Field`) |
| `Card` / `CardTitle` | Painéis do operador; título com filete dourado |
| `Tabs` | Navegação principal; setas/Home/End no teclado (WAI-ARIA) |
| `Modal` | Diálogo sobre `<dialog>` nativo: Esc e clique no fundo fecham, foco preso e devolvido |
| `Alert` / `Toast` / `ToastViewport` | Avisos fixos e flutuantes nos 4 tons de estado |
| `Tooltip` | Dica curta no hover e no foco (`aria-describedby`) |
| `Badge` / `StatusBadge` | Etiquetas e indicadores ao vivo (online, projetando, batida) |
| `EmptyState` / `LoadingState` / `ErrorState` | Estados de tela com próximo passo claro |

Receitas de classes internas ficam em `components/ui/styles.ts` — as
telas usam os componentes, nunca as strings soltas (os nomes antigos
`btn`/`btnPrimary`/`btnSmall`/`input` seguem exportados como
compatibilidade depreciada).

## Regras de UX da operação

1. **Cara de operação audiovisual:** prévia rotulada ("Prévia do telão",
   "Emergência no telão", "No telão"), indicadores ao vivo, atalhos em
   `<kbd>`, ambiente com a névoa do telão em versão discreta. Nada de
   dashboard genérico.
2. **Um dourado por decisão:** a ação principal da tela é a única em
   dourado cheio; seleção ativa também pode usar dourado (aba, tema,
   frase atual) porque é estado, não outra ação.
3. **Acessibilidade:** contraste AA nas áreas administrativas, foco de
   teclado sempre visível (dourado luminoso), label em todo campo,
   `aria-pressed`/`aria-selected`/`aria-current` nos estados,
   `role="alert"` só para erro/atenção de verdade.
4. **Responsivo:** painéis empilham no celular; controles de avanço
   continuam grandes e alcançáveis. O telão não muda com esta fase.
5. **Sem comportamento novo disfarçado de visual:** redesign não muda
   fluxo, atalho nem dado salvo. Confirmações destrutivas continuam como
   estavam até uma fase de UX decidir trocá-las pelo `Modal`.

## Como estender

Tela nova nasce com `Card` + `CardTitle`, ações com `Button`, campos com
`Input`/`Textarea`/`Select`, listas com `EmptyState`/`LoadingState`/
`ErrorState` e avisos com `Alert`. Cor nova só entra como token (com
contraste medido) — nada de hex solto em componente. Antes de mergear,
confira a tela ao lado da vitrine `/design-system`.
