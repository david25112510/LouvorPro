# Acessibilidade — LouvorPro

Fase 18 da evolução (decisão D27). Alvo: **WCAG 2.2 AA** na
interface do operador e do remoto; no telão, texto grande AA
(3:1) com folga — a letra projetada passa de 12:1 em todos os
temas embutidos.

## O que foi feito

### Teclado

- **Skip link** "Pular para o conteúdo" como primeiro Tab do
  operador e do remoto.
- **Foco visível** consistente (dourado luminoso, 2px + respiro;
  3px `Highlight` em cores forçadas do Windows).
- **Abas** com padrão WAI-ARIA: setas/Home/End, `tablist`/`tab`/
  `tabpanel` ligados por id nas seções do operador.
- **Atalhos sem conflito** (guarda pura em `lib/accessibility.ts`,
  testada): digitando em campo nenhum atalho dispara;
  Espaço/Enter com botão/link/summary focado é do controle, não
  do atalho; setas dentro das abas são das abas (antes, ← numa
  aba voltava a frase **e** trocava de aba). Botões principais
  carregam `aria-keyshortcuts`.
- Painéis abaixo da dobra montam pelo botão "Abrir painel" —
  nada exige rolagem para ser alcançável por teclado.

### Leitor de tela

- Região `aria-live` discreta no operador anuncia a **troca** do
  telão (frase nova, emergência, tela preta, logo, Bíblia) uma
  vez por mudança — nunca palavra por palavra.
- Remoto anuncia frase atual/próxima (`aria-live` atômico) e tem
  título `h1` próprio.
- Contagens de lista ("N músicas — mostrando 60") anunciadas;
  alertas já usavam `role="alert"/"status"`; campos já tinham
  label/dica/erro ligados por id. Papéis/regiões nomeadas nas
  quatro áreas do operador foram mantidos.

### Contraste (calculado e testado)

- Todos os pares frente/fundo da interface (tokens) ≥ AA para
  texto normal (4,5:1) — o pior par é o placeholder, 5,87:1.
  Trocar um token para pior quebra `tests/performance-accessibility.test.ts`.
- Temas embutidos: letra ≥15:1 e palavra atual ≥12:1 sobre o
  fundo representativo (conta em `lib/theme-studio.ts`).
- Textos translúcidos do telão/transmissão/palco que estavam
  abaixo do AA subiram de opacidade (crédito da Bíblia 30%→60%,
  versão 45%→70%, próxima frase 50%→72%, versículos fora da
  página 55%→75%) sem mudar o visual aprovado de forma
  perceptível.

### Toque, zoom e movimento

- Alvos ≥44px: botões (inclusive o pequeno), abas, campos,
  sliders, caixas de seleção e `summary`. No remoto, avançar/
  voltar já tinham 112px e comandos 80px — mantidos.
- Zoom 200%: sem rolagem horizontal da página; em tela estreita
  a prévia com avançar/voltar vem primeiro no operador (função
  crítica sem rolar tudo). Telão já usava tipografia fluida com
  `clamp` + unidades de container e teto por altura (720p a 4K,
  proporções variadas sem cortar letra) — verificado, sem
  mudança.
- `prefers-reduced-motion`: telão cala (névoa/feixes/halo/
  partículas/palavra/transições) e a interface inteira troca
  transições por troca instantânea. Modo de desempenho "leve"
  também reduz movimento para quem não configurou o sistema.
- Letra no celular (D31): fonte ajustável pela pessoa (A−/A+,
  salva no aparelho), frase atual anunciada via `aria-live`
  educado, alvos de toque ≥44px, rolagem automática que respeita
  o dedo e o reduced-motion, contraste AA dos tokens auditado em
  teste (`tests/follow-along.test.ts`).

## Atalhos (padrão, personalizáveis em Ajustes)

| Tecla | Ação |
| --- | --- |
| Espaço | Próxima frase/item |
| ← | Frase/item anterior |
| Enter | Enviar prévia ao vivo |
| E | Emergência |
| P | Tela preta |
| L | Logo |
| O | Ocultar letras |
| F | Congelar |
| A | Pausar animações |
| T | Trocar tema |
| B ou Ctrl+K | Buscar na Bíblia |

Atalhos valem fora de campos de texto; com botão focado,
Espaço/Enter clicam o botão. Detalhes no guia do operador.

## Checklist de homologação manual (piloto)

Automatizado não é homologação. Antes de considerar a fase
validada em uso real, conferir com pessoas/equipamento de
verdade:

- [ ] Operar um culto inteiro só com teclado (Tab/Shift+Tab,
      setas nas abas, atalhos, emergência) sem mouse.
- [ ] NVDA ou JAWS (Windows) e/ou VoiceOver: abrir o operador,
      avançar frases e ouvir o anúncio da troca; abrir um painel
      abaixo da dobra pelo botão; usar o remoto no celular.
- [ ] Zoom 200% no navegador do operador: avançar, emergência e
      busca alcançáveis sem rolagem horizontal.
- [ ] Computador fraco real da igreja: tema completo em
      automático/equilibrado/leve — letra fluida, sem travar ao
      trocar de frase; vídeo de fundo no leve vira cor de reserva.
- [ ] Telão real 720p/1080p (e 4K se houver): letra sem corte em
      frase longa, Bíblia longa e aviso; retorno do palco legível
      da posição da banda.
- [ ] `prefers-reduced-motion` ligado no sistema: telão calmo,
      letra inteira visível.
- [ ] Preparar para offline, desligar a rede e abrir cada painel
      (Bíblia, temas, transmissão, equipe) sem erro.
- [ ] Toque no celular do remoto com a mão ocupada: avançar sem
      acertar o botão vizinho.
- [ ] Letra no celular (`/acompanhar`) com pessoa de baixa visão:
      fonte A+ legível sem zoom da página, contraste no banco com
      a igreja acesa/apagada, leitor de tela do celular anunciando
      a frase sem atropelar, código de acesso digitável com uma mão.

## Limites honestos

- Sem leitor de tela real nem hardware de igreja neste ambiente:
  o que está provado é contraste calculado, guarda de atalhos,
  presença de rótulos/regiões por análise estática e a lógica
  pura — o checklist acima é o que falta.
- Tema personalizado com fundo de imagem/vídeo: o contraste é
  estimativa sobre a cor de reserva (o estúdio já avisa); confira
  na prévia com a mídia real.
- O telão é conteúdo projetado para a congregação, não interface:
  ele não recebe foco nem skip link de propósito.
