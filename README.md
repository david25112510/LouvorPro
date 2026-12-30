# LouvorPro

![LouvorPro](public/brand/logo-escura.svg)

Projeção de letras de louvor para igrejas: frases completas com avanço manual,
temas editáveis, entrada opcional do slide e fundo que pulsa com a batida da banda.

## O que é

Um aplicativo para o telão da igreja com visual de conferência, sem o
voluntário precisar montar slides: cadastra a música colando a letra, monta o
plano do culto, abre a janela de projeção no segundo monitor e avança as
frases com a barra de espaço. A frase aparece inteira, sem atraso; a entrada
do slide pode ser animada se desejado. O fundo reage ao som (microfone ou mesa).

Pensado para a realidade da igreja brasileira: voluntário sem treinamento,
computador modesto, projetor/TV comum e internet instável.

## Baixar para Windows

**LouvorPro 0.2.1** — programa instalável para Windows 10/11.

1. Acesse a [release oficial v0.2.1](https://github.com/david25112510/LouvorPro/releases/tag/v0.2.1).
2. Em **Assets**, escolha o instalador NSIS (.exe) ou MSI (.msi).
3. Antes de atualizar uma instalação existente, exporte o backup pelo
   painel de conta/sincronização. Instale e abra o LouvorPro pelo menu Iniciar.
4. Monte o plano e abra a projeção no segundo monitor. Não precisa instalar
   Node.js, iniciar servidor nem criar conta para usar o programa offline.

Os instaladores ainda não têm assinatura de código; o Windows pode exibir
um aviso SmartScreen. Baixe somente da release oficial, confira a origem
e, se sua política de segurança não permitir, não prossiga. A compilação
automatizada não substitui homologação no PC/projetor da igreja:
siga o [guia Windows](docs/DESKTOP.md) e o [piloto](docs/PILOT.md).

## Funcionalidades em destaque

- **Mesa de operação clara e compacta:** repertório/plano, seleção de
  frases e prévia/ao vivo lado a lado, comandos fixos e ferramentas em abas.
- **Cifras:** ChordPro e transposição apenas para os músicos, no retorno
  de palco e, se ativado, no celular; nunca na projeção da congregação.
- **QR Pix e eventos:** oferta/campanha com Pix estático e meta informada
  manualmente; QR de evento para agenda, gerados localmente. Confira a
  chave com a tesouraria e teste com o banco antes do culto.
- **Rede local integrada:** controle remoto pareado e leitura no celular
  pela mesma rede privada da igreja, sem nuvem ou internet. Veja [LAN](docs/LAN.md).
- **Importação e edição:** OpenLyrics, PowerPoint com texto extraível,
  PDF com texto extraível, ChordPro; slides automáticos revisáveis.
- **Checagem pré-culto:** o botão "Verificar culto" aponta problemas de
  conteúdo e mídia, sem bloquear a operação.
- **Bíblia:** Bíblia Livre offline e traduções próprias/licenciadas
  importadas localmente; leitura não altera o telão até projetar.

## Desenvolvimento local (código-fonte)

Pré-requisito: Node.js 20 ou mais novo.

```bash
npm install
npm run dev
```

Abra <http://localhost:3000>. O app já vem com uma música de exemplo
(texto original) no plano do culto para testar o fluxo inteiro: avance as frases
com a barra de espaço, troque o tema com a tecla **T**, ligue a **Batida
demo** para ver o fundo pulsar e clique em **Abrir projeção** para abrir a
janela do telão (arraste para o projetor/TV e clique nela para tela cheia).

Outros comandos:

```bash
npm test        # testes unitários (letras, referência bíblica, sincronização)
npm run lint    # ESLint
npm run typecheck
npm run build   # build de produção
npm start       # serve o build de produção
```

## Desenvolvimento do aplicativo Windows (Tauri)

O mesmo front-end como programa instalável offline no Windows 10/11
(Fase 20, decisão D29 — guia completo em `docs/DESKTOP.md`, incluindo
instalação na igreja, limites e checklist de homologação em Windows
real):

```bash
npm run desktop:front   # front estático em out/ (sem servidor local)
npm run desktop:dev     # janela nativa apontando para o dev server
npm run desktop:build   # ícones + instaladores NSIS/MSI (exige Rust + MSVC no Windows)
```

## O que já funciona (Fase 1 — núcleo do culto)

- **Biblioteca de músicas** — cadastrar colando a letra (cada linha vira uma
  frase; `[Verso]`, `[Refrão]` marcam as seções), edição/reordenação/exclusão
  de frases, busca por título ou trecho, exclusão de música.
- **Plano do culto** — cultos nomeados/datados, modelos e histórico, com
  itens além de música (versículo, aviso, contagem, relógio, mídia por
  referência, tela preta, logo), blocos, duração total, exportação e
  impressão; o setlist antigo vira um culto sem data, sem perda.
- **Tela do operador** — prévia ao vivo, frase atual/próxima, lista de frases
  clicável, atalhos (espaço avança, ← volta, **T** tema, **E** emergência),
  animação opcional da entrada da frase completa.
- **Saídas de projeção** — telão (`/projecao`), retorno do palco
  (`/projecao/palco`), transmissão (`/projecao/transmissao`, lower-third
  transparente/chroma) e celular (`/projecao/celular`), sincronizadas com o
  operador em tempo real (BroadcastChannel + localStorage), sem controles,
  clique para tela cheia, posição da janela lembrada e configuração por
  saída (proporção, área segura, escala de fonte). Também dá para projetar
  na própria tela.
- **5 temas originais** — verde-azulado, laranja queimado, roxo índigo, rosa
  vinho e dourado, com troca instantânea.
- **Fundo que pulsa** — batida demo no BPM escolhido ou microfone/entrada da
  mesa com detecção do grave do bumbo (40–150 Hz, Web Audio API) e
  sensibilidade ajustável.

## Visual do telão (redesign aprovado em 12/12/2026)

O telão ganhou profundidade de conferência, mantendo toda a funcionalidade:
cada tema tem duas matizes, duas camadas de névoa luminosa derivando, três
feixes de luz balançando do topo, anéis de halo atrás da letra, partículas
de poeira luminosa subindo (canvas leve, algumas douradas), brilho no chão,
grão cinematográfico e vinheta. A tipografia é **Archivo** pesada e grande
(embutida no build via `next/font`, sem CDN em tempo de culto), com a
frase completa visível assim que o operador avança. A entrada do slide
inteiro é opcional (fade, subir ou zoom, com duração ajustável); a
"Próxima" mantém os filetes dourados. O pulso da batida tem ataque instantâneo e decaimento suave,
mexendo em brilho, escala, névoa, feixes e partículas, com acento maior no
tempo 1. Na projeção nesta tela, o botão de sair esmaece sozinho após
alguns segundos e volta ao mover o mouse ou tocar; a janela de projeção
segue sem controles. O visual vale também para a prévia do operador
(reduzido) e para a tela de versículo. Animações leves
(transform/opacity/canvas com partículas limitadas) e respeito a
`prefers-reduced-motion`.

## Identidade visual e design system (Fase 3 da evolução)

A identidade nasce da linguagem do telão: símbolo original de três feixes
de luz convergindo sob um halo (o feixe central é o dourado da palavra
atual), paleta derivada dos 5 temas com o dourado como cor de ação e
tipografia **Archivo** para títulos e interface (embutida no build,
offline). Logo clara/escura/mono e símbolo em `public/brand/`, favicon em
`app/icon.svg` e ícones do PWA em SVG. O operador usa o mesmo sistema em
versão discreta — componentes reutilizáveis em `components/ui/`, tokens em
`lib/design-tokens.ts`, contraste AA e foco de teclado visível.

- **Vitrine viva:** abra `/design-system` no app rodando — catálogo de
  identidade, paleta, tipografia, tokens e componentes com variantes e
  estados.
- **Guia:** [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) (regras de
  uso da marca, paleta, componentes e UX da operação).

## Painel profissional do operador (Fase 4 da evolução)

Mesa compacta na aba Operador — repertório/plano, conteúdo e
pré-visualização/ao vivo — com indicadores de conexão da
projeção (ack/heartbeat), áudio com nível, online/offline e sync. Dois
modos salvos: **direto** (padrão; espaço avança e vai ao vivo, fluxo do
voluntário) e **prévia** (prepara sem a igreja ver; o telão muda no
"Enviar ao vivo"). Comandos imediatos nos dois modos: emergência (**E**),
tela preta (**P**), logo da igreja (**L**, upload local até 1,5 MB),
ocultar letras (**O**), congelar (**F**), pausar animações (**A**),
transições, seleção direta de seções e histórico exibido. Atalhos
personalizáveis com validação de conflito e modo simplificado do
voluntário. Guia completo em [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md).

## Biblioteca profissional de louvores (Fase 5 da evolução)

Cadastro completo da música (compositores, álbum, ano, idioma, tom,
BPM, compasso, duração, etiquetas, categorias, observações,
CCLI/direitos/fonte quando informados), seções nomeadas (verso,
pré-refrão, refrão, ponte, coro final, instrumental, espontâneo),
slides personalizados e **ordem de execução** repetível
(`Verso 1, Refrão, Verso 2, Refrão, Ponte, Refrão`) respeitada pela
projeção. Busca instantânea sem acento (título, trecho, autor,
etiqueta), filtros combináveis, favoritos, recentes, mais utilizadas,
arquivar, lixeira com restauração, duplicar e histórico de alterações;
última utilização e contagem registram ao projetar. Importação de
texto colado e arquivos `.txt`/`.json` com prévia e duplicadas
sinalizadas (nunca sobrescreve) e exportação em JSON versionado e
texto legível — só conteúdo fornecido pela igreja, nada é baixado de
sites. Guia em [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md).

## Motor de projeção profissional (Fase 7 da evolução)

Quatro saídas com papéis em janelas próprias recebendo o mesmo conteúdo
ao vivo — telão principal (visual aprovado), retorno do palco com a
próxima frase em destaque, transmissão em lower-third com fundo
transparente ou chroma e visualização enxuta de celular. Cada saída tem
configuração salva (proporção automática/16:9/4:3/21:9/personalizada sem
corte, área segura, escala de fonte, alinhamento, espelho), posição da
janela lembrada neste computador, detecção de telas quando o navegador
permite e presença acompanhada: saída fechada é detectada e reaberta num
clique, reconectando sozinha ao conteúdo atual. Guia em
[`docs/USER_GUIDE.md`](docs/USER_GUIDE.md).

## Estúdio de temas e fundos (Fase 8 da evolução)

O visual do telão é da igreja: 10 temas embutidos (os 5 originais
aprovados, intactos e restauráveis, + dourado clássico, azul
profundo, vinho conferência, verde esmeralda e monocromático) e um
**estúdio visual** — no operador e na aba Músicas — com prévia de
verdade para editar diretamente qualquer tema, restaurar o visual de fábrica
ou criar cópias: fundo
gradiente, cor sólida, imagem ou vídeo local em loop (limites
declarados, só neste navegador) ou URL https, escurecimento para
legibilidade, cores, névoa, feixes, partículas, halo, grão, vinheta,
fonte, brilho da frase completa, pulso e entrada opcional do slide, com aviso de
contraste. Tema por música, por culto e por item do plano, com
prioridade item > música > culto > padrão global, aplicado sem
reiniciar a projeção; exportar/importar tema em JSON com prévia e
duplicado sinalizado. Guia em [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md).

## Áudio reativo e sincronização musical (Fase 9 da evolução)

O fundo pulsa com o bumbo de verdade: detector refinado (faixas de
graves/médios/agudos, limiar adaptativo ao ambiente, rejeição de voz
por dominância de graves, BPM ao vivo com confiança) ouvindo
**microfone** (com seleção de dispositivo), **linha da mesa**,
**metrônomo/demo** ou **tap tempo** — com calibração assistida
("toque o bumbo algumas vezes"), medidor por faixas e contador de
batidas no painel do operador. A reação é combinável por modo (pulso
de luz, expansão do halo, partículas, feixes, brilho da frase) no
operador e por tema, plena só no telão (retorno discreto com
BPM/compasso, transmissão/celular desligados por padrão); emergência
nunca pulsa e sem microfone tudo continua. O BPM/compasso cadastrados
da música são a referência do metrônomo, e o avanço automático de
frases por compassos exige ativação explícita em cada sessão,
sem restaurar opções antigas, e é cancelado por qualquer ação manual. Guia em [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md).

## Bíblia profissional (Fase 10 da evolução)

Na tela do operador, o painel **Bíblia na tela** projeta qualquer
trecho dos 66 livros — atalho **B** ou **Ctrl+K** foca a busca rápida:

- Referência como a pessoa fala, com ou sem acento: `joao 3 16`,
  `sl 23` (capítulo inteiro), `sl 23-24`, `1co 13 4-7`,
  `gn 1:31-2:3` (atravessa capítulos), `jd 5`, e listas
  (`Jo 3:16,18-20; Rm 8:28`). Busca por **palavra-chave** tolerante a
  acentos (frase entre aspas, destaque, contexto, teclado nos
  resultados) e **capítulo navegável** para leitura.
- Projetar em blocos, versículo a versículo ou **leitura responsiva**
  dirigente/congregação; referência sempre no telão, fonte adaptativa
  e atual/próximo no retorno do palco/celular.
- Favoritos, histórico de projetadas/lidas, marcadores, anotações,
  listas e planos de leitura; passagem direto para o plano do culto;
  versículo do dia configurável na tela de espera/logo.
- Multi-tradução com comparação na prévia e importação pelo usuário
  (formato documentado no guia, com aviso de direitos); embutida só a
  Bíblia Livre, com crédito sempre visível.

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

## Monitor de retorno do palco (Fase 11 da evolução)

A saída **/projecao/palco** é o monitor da banda — alto contraste e
fonte enorme para ler de longe, no escuro, sem distrair a
congregação:

- Frase atual grande e próxima frase em destaque, seção
  atual/próxima, próximo item/música do plano, tom e BPM, referência
  bíblica atual/próxima, relógio, cronômetro do culto e do item (com
  estimativas do plano) e contagem regressiva.
- **Avisos exclusivos do palco**: mensagens prontas editáveis de um
  toque (“repete o refrão”, “última vez”, “prepara a ceia”, “sobe o
  tom”, “encerra suave”) ou texto livre, com expiração configurável
  e botão de limpar — aparecem **só no retorno**, nunca no telão, na
  transmissão ou no celular (isolamento testado).
- Quatro layouts salvos (letra grande; letra + relógio; só
  relógio/cronômetro; grade de informações), cronômetro do culto
  iniciar/pausar/zerar com alerta discreto de estouro só no
  retorno/operador, emergência com instrução calma e reconexão
  automática restaurando frase, aviso e tempos.

## Offline-first e sincronização (Fase 14 da evolução)

O culto **não depende da internet**: depois do preparo (abrir o app
com internet e clicar em **Preparar para offline**), biblioteca,
plano, Bíblia, temas, projeção nas quatro saídas, retorno,
transmissão local e controle na mesma máquina funcionam sem nenhuma
rede. PWA instalável com cache versionado e **atualização segura**
(versão nova espera confirmação do operador; nunca reload forçado no
culto). Dados grandes têm cópia durável no IndexedDB com migração
sem perda; uso de espaço visível no painel.

Logado, alterações entram numa **fila persistida** com ordem,
idempotência (reenvio não duplica) e retry com espera crescente —
fechar o navegador não perde nada, e ao reconectar sincroniza
sozinho (ou pelo botão **Sincronizar agora**). Edição simultânea em
dois aparelhos/abas **mescla item a item**; mesmo item dos dois lados
pede escolha em pt-BR, sem sobrescrita silenciosa. O painel distingue
**online, offline, servidor inacessível e nuvem desligada**, mostra
última sincronização, pendências e histórico em linguagem simples, e
o **modo culto** trava atualização e avisos intrusivos durante o uso
ao vivo. Guia completo em `docs/USER_GUIDE.md` ("Offline e
sincronização"); decisão D23. A sincronização real depende da nuvem
ligada (Neon/Vercel, abaixo).

## Transmissão e streaming (Fase 13 da evolução)

A saída **/projecao/transmissao** é a tela da live, capturada pelo
OBS Studio ou vMix (captura de janela/navegador — sem plugin, sem
serviço pago, sem chave de transmissão guardada no LouvorPro). O
operador alterna os modos num toque, sem afetar telão nem retorno:
**lower-third** configurável sobre o vídeo (posição, largura/altura,
fundo sólido/transparente/chroma verde/magenta/azul, opacidade,
borda/sombra, fonte própria, créditos da música e referência
bíblica), **letra + fundo do tema** em tela cheia, **versículo em
destaque**, **aviso/contagem** e **tela de espera** com logo,
relógio e contagem. Áreas seguras para YouTube/Shorts/Instagram/
TikTok (16:9 e 9:16) com guias e prévia simulando a live só no
painel do operador. Mensagem do palco, histórico e controles nunca
aparecem na transmissão; emergência/tela preta limpam a live. Guia
de captura passo a passo (OBS/vMix) em `docs/USER_GUIDE.md`; decisão
D22.

## Controle remoto (Fase 12 da evolução)

O celular do voluntário/ministro controla a projeção em **/remoto**
pelo servidor do próprio app (polling curto, sem serviço pago) —
no Windows instalado, pelo servidor LAN embutido [documentado aqui](docs/LAN.md);
na nuvem, com login na conta da igreja, ou em **servidor local na
rede da igreja** sem internet (`npx next start -H 0.0.0.0 -p 3000`
no computador da cabine e o celular no mesmo Wi-Fi). Sem servidor
acessível, o painel declara o limite e o controle segue na mesma
máquina.

- **Pareamento seguro:** código temporário de uso único gerado pelo
  operador (expira em 5 minutos) + aprovação explícita com papel
  (**operador completo**, **só avançar/voltar**, **só mensagens do
  palco** ou **somente leitura**) + sessão com expiração e
  **revogação imediata**. Nasce desligado; sem código e sem
  aprovação, nenhum comando é aceito.
- **Interface do celular:** frase atual/próxima grandes,
  avançar/voltar enormes, itens do plano, emergência, tela preta/
  logo/ocultar, enviar ao vivo e mensagem do palco — conforme o
  papel, com confirmação de aplicação e reconexão automática.
- **Confiabilidade:** só o operador principal aplica comandos (pelos
  mesmos caminhos do teclado; prévia/congelado/emergência locais
  mandam), idempotência/sequência contra avanço em dobro, comando
  expira na fila sem disparar atrasado, auditoria quem/quando/o quê
  no painel. Guia completo em `docs/USER_GUIDE.md` (“Controle
  remoto”); decisão D21.

## Letra no celular (decisão D31, 2026-12-17)

A congregação acompanha a letra do telão no próprio celular em
**/acompanhar** — página pública somente leitura, sem conta e sem
instalar, pelo Wi-Fi privado da igreja (servidor LAN embutido no Windows
ou servidor web local com opt-in) ou pela
nuvem com login. O operador liga no painel **“Letra no celular”**
(nasce desligado; desligar corta a leitura na hora), mostra o QR
code gerado localmente (sem serviço externo) e pode exigir um código
curto de 6 dígitos; QR no telão entre músicas é opcional e desligado
por padrão. Frase atual destacada, próxima visível, fonte ajustável
e reconexão automática com estado honesto no Wi-Fi instável.
Mensagem do palco, plano e biblioteca nunca entram no estado
público (lista branca provada por teste); nenhum dado pessoal do
público é coletado. Guia em `docs/USER_GUIDE.md` (“Letra no
celular”); homologação com dezenas de celulares reais é o bloco 10
de `docs/PILOT.md`, ainda não executado.

## Conta, nuvem e offline (Fases 3, 14, 15 e 16)

- **Modo local (sem conta):** tudo continua salvo no navegador
  (localStorage), como nas fases anteriores. Sem banco configurado, o app
  abre normalmente e só a conta fica indisponível.
- **Com conta:** cadastro/login por e-mail e senha (bcrypt; sessão em
  cookie httpOnly de 30 dias, token guardado no banco só como SHA-256).
  Músicas, cultos e preferências sincronizam com a nuvem (PostgreSQL/Neon
  via Prisma) e carregam em qualquer computador. No primeiro login com a
  conta vazia, o app oferece **importar os dados locais**.
- **Conflito:** desde a Fase 14, mesclagem **item a item** contra a
  base comum da última sincronização; mesmo item editado em dois
  aparelhos pede escolha do operador, sem sobrescrita silenciosa
  ("última escrita vence" é só a reserva para cliente antigo).
- **Offline (PWA):** ver "Offline-first e sincronização (Fase 14)"
  acima — preparo offline, fila persistida idempotente, atualização
  segura e modo culto.
- **Isolamento:** toda consulta da API carrega o usuário da sessão; uma
  conta nunca acessa dados de outra.
- **Conta completa e equipe (Fase 16):** confirmação de e-mail,
  recuperação de senha, troca de senha/e-mail com reverificação e
  sessões revogáveis por aparelho; igreja/equipe com papéis
  (administrador/operador/editor de biblioteca/somente leitura),
  convites de uso único e permissões conferidas no servidor —
  biblioteca/plano compartilhados isolados da conta pessoal e de
  outras igrejas. O e-mail sai só pelo provedor que o mantenedor
  configurar por variáveis de ambiente (Resend/webhook); sem
  provedor, o limite é declarado e nada trava. Contas antigas
  nascem verificadas. Guia em `docs/USER_GUIDE.md` ("Conta e
  equipe"); decisão D25.

### Ligando a nuvem (Neon + Vercel)

Passo a passo completo em [`docs/DATABASE.md`](docs/DATABASE.md)
(Fase 15): criar o banco gratuito no Neon, copiar as connection
strings com **pooler** (`DATABASE_URL`, runtime) e **direta**
(`DIRECT_URL`, migrations/backup), preencher o `.env` a partir do
`.env.example`, rodar `npm run db:migrate` + `npm run db:check`,
cadastrar as variáveis na Vercel e conferir `/api/health`. O guia
também cobre ambientes de teste, seed só de desenvolvimento, backup
e restauração do banco e problemas comuns. **Nunca commite o `.env`
nem cole credencial em chat/issue/print.**

## Estrutura de pastas

```
app/                  Rotas (App Router)
  page.tsx            Tela principal (operador/biblioteca/plano do culto)
  projecao/           Saídas: telão, palco, transmissão, celular
  plano/imprimir/     Plano do culto imprimível
  api/                Conta e dados na nuvem (auth, state, songs, setlist, settings)
components/
  LouvorApp.tsx       Operador, biblioteca e plano do culto
  AccountPanel.tsx    Conta, sincronização e indicador online/offline
  Stage.tsx           A tela que a igreja vê (frase completa + fundo pulsante)
  ServiceWorker.tsx   Registro do PWA (offline)
lib/
  types.ts            Tipos do domínio
  lyrics.ts           Quebra da letra em frases/seções (lógica pura, testada)
  bible.ts            Livros, parser de referência e busca do trecho (testado)
  sync.ts             Conflito/fila offline/isolamento (lógica pura, testada)
  themes.ts           Os 5 temas originais
  repository.ts       Persistência local + snapshot/fila offline
  projection.ts       Sincronização operador → projeção
  useBeat.ts          Batida demo e detecção do bumbo pelo microfone
  server/             Banco (Prisma), autenticação, dados isolados por usuário
prisma/               Schema e migrations (PostgreSQL/Neon)
public/biblia/        Texto da Bíblia Livre, um JSON por livro (CC BY 3.0 BR)
public/sw.js          Service worker do PWA
public/manifest.webmanifest
scripts/
  gerar-biblia.mjs    Gera public/biblia/ dos arquivos-fonte oficiais
  db-check.ts         Verificação do banco, somente leitura (npm run db:check)
  seed-dev.ts         Seed somente de desenvolvimento, com travas
  db-dump.sh          Backup PostgreSQL (npm run db:dump)
tests/                Testes unitários (node:test via tsx)
docs/plano-mvp.md     Plano completo do MVP
```

## Estado do projeto

- ✅ **Fase 0 — Protótipo visual:** letra animada, 5 temas, fundo pulsando com
  batida demo/microfone, tela de emergência.
- ✅ **Fase 1 — Núcleo do culto:** biblioteca, setlist, operador e projeção
  sincronizada (este código).
- ✅ **Fase 2 — Bíblia na tela:** busca por referência digitada, projeção do
  versículo com crédito da Bíblia Livre, navegação e histórico.
- ✅ **Fase 3 — Conta, nuvem e offline:** cadastro/login, sincronização com
  PostgreSQL/Neon (última escrita vence), importação dos dados locais, PWA
  offline com fila de alterações. Mergeada; falta o banco Neon configurado
  para ligar a nuvem (passo a passo acima).
- ✅ **Redesign do telão:** profundidade visual nos 5 temas, tipografia
  Archivo embutida e pulso musical (seção própria acima). Mergeado junto
  com as Fases 1–3 do MVP via PRs #1–#4 em 12/12/2026.
- ⏳ **Piloto:** uso num culto real e coleta de feedback (ainda não feito).
- ✅ **Evolução — Fase 1 (auditoria e correção):** os 15 problemas
  corrigidos e mergeados (PR #5); registro em
  [`docs/AUDITORIA-FASE-1.md`](docs/AUDITORIA-FASE-1.md).
- ✅ **Evolução — Fase 2 (refatoração):** arquitetura modular sem mudar
  comportamento, mergeada (PR #6).
- ✅ **Evolução — Fase 3 (identidade visual e design system):** mergeada
  (PR #7).
- ✅ **Evolução — Fase 4 (painel profissional do operador):** mergeada
  (PR #8).
- ✅ **Evolução — Fase 5 (biblioteca profissional de louvores):**
  mergeada (PR #9).
- ✅ **Evolução — Fase 6 (plano do culto profissional):** mergeada
  (PR #10).
- ✅ **Evolução — Fase 7 (motor de projeção profissional):** mergeada
  (PR #11).
- ✅ **Evolução — Fase 8 (estúdio de temas e fundos):** mergeada
  (PR #12).
- ✅ **Evolução — Fase 9 (áudio reativo e sincronização musical):**
  mergeada (PR #13).
- ✅ **Evolução — Fase 10 (Bíblia profissional):** mergeada
  (PR #14).
- ✅ **Evolução — Fase 11 (monitor de retorno do palco):** mergeada
  (PR #15).
- ✅ **Evolução — Fase 12 (controle remoto):** mergeada (PR #16).
- ✅ **Evolução — Fase 13 (transmissão e streaming):** mergeada
  (PR #17).
- ✅ **Evolução — Fase 14 (offline-first e sincronização):**
  mergeada (PR #18).
- ✅ **Evolução — Fases 15 a 20:** banco profissional (PR #19), contas e
  permissões (PR #20), segurança/LGPD (PR #21), performance e
  acessibilidade (PR #22), backup e recuperação (PR #23) e aplicativo
  Windows com Tauri (PR #24), mergeadas. A nuvem continua desligada até
  o passo a passo de [`docs/DATABASE.md`](docs/DATABASE.md) ser
  executado pelo David.
- ✅ **Evolução — Fase 21 (testes e homologação):** mergeada (PR #25).
  Auditoria da suíte, culto completo simulado e robustez (453 testes)
  e o roteiro de piloto real em [`docs/PILOT.md`](docs/PILOT.md) —
  nenhum bloco do piloto foi executado ainda; teste verde não é
  homologação.
- 🛠️ **Operação Saneamento + consolidação (2026-12-14):** remoto,
  isolamento por conta/igreja, sync atômico com idempotência e
  tombstones, `effect` corrigido, offline confirmado arquivo a
  arquivo, OWASP + MFA TOTP opt-in, backup com teto anti-abuso
  (495 testes). Relatório final em
  [`docs/AUDITORIA-FINAL-LOUVORPRO.md`](docs/AUDITORIA-FINAL-LOUVORPRO.md);
  CI completo foi ativado em 30/12 e corrigido no [PR #48](https://github.com/david25112510/LouvorPro/pull/48)
  ([`docs/CI.md`](docs/CI.md)); as entregas #49–#51 incorporaram os
  novos recursos, a mesa compacta e o visual claro da versão 0.2.1.
  A Fase 22 (SaaS) segue interrompida
  até o piloto real.

Plano completo do MVP em [`docs/plano-mvp.md`](docs/plano-mvp.md).

## Documentação

- [`ROADMAP.md`](ROADMAP.md) — as 22 fases da evolução, critérios de aceite
  e estado de cada uma.
- [`CHANGELOG.md`](CHANGELOG.md) — histórico de mudanças (Keep a Changelog).
- [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) — guia do operador do culto
  (modos direto/prévia, comandos, atalhos, indicadores).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arquitetura atual e a
  direção modular da refatoração.
- [`docs/DATABASE.md`](docs/DATABASE.md) — banco de dados: ligar a
  nuvem (Neon/Vercel), migrations, verificação, backup/restauração.
- [`docs/BACKUP.md`](docs/BACKUP.md) — backup completo/parcial,
  pontos de restauração, lembrete e recuperação de desastre.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — decisões estruturais e o porquê.
- [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) — identidade visual,
  tokens, componentes e regras de UX (vitrine em `/design-system`).
- [`docs/TESTING.md`](docs/TESTING.md) — como rodar os testes, auditoria
  da suíte e estratégia de qualidade.
- [`docs/PILOT.md`](docs/PILOT.md) — roteiro de homologação real na
  igreja (projetor, bumbo, remoto, OBS, offline 2h, Windows, nuvem),
  critérios de aceite e folha de registro de problemas.
- [`docs/AUDITORIA-FASE-1.md`](docs/AUDITORIA-FASE-1.md) — auditoria inicial
  do MVP e backlog priorizado.
- [`SECURITY.md`](SECURITY.md) — práticas, limites conhecidos e como
  reportar uma vulnerabilidade.
- [`docs/PRIVACY.md`](docs/PRIVACY.md) — privacidade/LGPD: inventário
  de dados, exportação/exclusão e checklist pré-lançamento (página
  pública em `/privacidade`).
- [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md) — números antes/depois,
  modo de desempenho para computador fraco e como medir de novo.
- [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md) — alvo WCAG 2.2 AA,
  atalhos, contraste e checklist de homologação manual.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — fluxo branch/PR, verificação
  obrigatória e convenções.

## Decisões

- **Web primeiro, Windows depois:** validar no navegador e empacotar o mesmo
  código como aplicativo Windows com Tauri para entregar na igreja (offline de
  verdade, áudio da mesa, segundo monitor controlado).
- **Do zero, sem fork:** alternativas open source (FreeShow, OpenLP, Quelea)
  foram estudadas; o FreeShow é GPL, e um fork obrigaria abrir o código do
  produto inteiro. Temas e artes são 100% originais.
- **Stack:** Next.js + React + TypeScript + Tailwind + PostgreSQL/Neon +
  Prisma — a mesma do FinanceOps.

## Como contribuir

Trabalhamos com branch separada e pull request para revisão, sem commit direto
na `main`.

## Direitos autorais

O LouvorPro não distribui letras de músicas: cada igreja cadastra as letras
que já utiliza. Os textos de exemplo do projeto são originais.
