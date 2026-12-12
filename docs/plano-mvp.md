# Plano de MVP — Projeção de louvor animada para igrejas

**Data:** 12/12/2026 · **Autor:** David + Muse
**Nome provisório:** LouvorPro (a definir)
**Referência de mercado:** Lyric Pro (R$ 47/mês em promoção; planos internacionais US$ 29–97/mês)
**Alternativas open source estudadas:** FreeShow, OpenLP, Quelea, Cloud of Worship, Holyrics (gratuito, código fechado)

---

## 1. Problema e oportunidade

Igrejas brasileiras projetam letras com PowerPoint ou programas clássicos (Holyrics, OpenLP): texto estático sobre fundo parado, slides montados à mão pelo voluntário. O Lyric Pro provou que há demanda por visual de conferência — letra animada no tempo da música, temas prontos, fundo que reage à banda — cobrando assinatura mensal.

**Tese do produto:** entregar essa experiência em português, pensada para a realidade da igreja brasileira (voluntário sem treinamento, internet instável, computador modesto, projetor/TV comum), começando pela igreja do David como piloto.

**Regra de ouro jurídica:** funcionalidades podem ser inspiradas; temas, artes, textos de marketing e código do Lyric Pro **não** podem ser copiados. Tudo que for visual será criado do zero.

---

## 2. Escopo do MVP

### Dentro (o culto inteiro funciona com isso)

1. **Biblioteca de músicas** — cadastrar colando a letra; o sistema quebra em frases automaticamente (uma frase por tela), com edição manual da quebra. Busca por título ou trecho.
2. **Plano de culto (setlist)** — lista ordenada de músicas da noite, montada em minutos.
3. **Tela do operador** — frase atual, próxima frase, lista de frases clicável, avanço com **espaço/setas**, tecla de emergência (fundo calmo com logo), correção rápida de palavra antes de exibir.
4. **Tela de projeção** — janela separada para o projetor/TV (segundo monitor), letra grande e legível do fundo da igreja, qualquer proporção de tela sem distorcer.
5. **Letra animada palavra por palavra** — cada palavra entra com timing ajustável (velocidade por música/frase), com destaque da palavra atual. Modo manual (operador avança) e automático (tempo por frase).
6. **5 temas originais** — gradientes animados + tipografia pensada para leitura à distância. Troca de tema com um clique, sem reiniciar a música.
7. **Fundo que reage ao som** — captura de áudio (microfone ou entrada da mesa de som), detecção de batida grave (bumbo) via Web Audio API, fundo pulsa/flasha no ritmo. Liga/desliga e sensibilidade ajustáveis. Se não houver áudio, o tema anima sozinho.
8. **Bíblia na tela** — digitar a referência (ex.: "joao 3 16") e projetar o versículo com referência e versão. Começar com uma versão de domínio público ou API gratuita com licença compatível (validar antes).
9. **Funciona offline no culto** — depois de carregado, o app opera sem internet (PWA/cache local das músicas e temas). Internet da igreja caindo não pode derrubar o louvor.
10. **Conta e sincronização simples** — login, músicas e setlists salvos na nuvem, acessíveis de qualquer computador da igreja.

### Fora do MVP (roadmap, não agora)

- Tela de palco (stage display) para a banda
- Controle remoto pelo celular
- Lower third para OBS/transmissão, NDI
- QR code de dízimo/oferta, avisos, contagem regressiva, vídeos no plano
- Busca de letras na web / importação de outros programas (Holyrics, OpenLP)
- Editor de temas, fundos gerados por IA
- Multi-igreja, planos pagos, cobrança
- App desktop instalável no MVP — **decisão do David (12/12/2026): web primeiro para validar, depois empacotar o mesmo código como aplicativo Windows com Tauri** para entregar na igreja (offline de verdade, áudio da mesa, segundo monitor controlado)

---

## 3. Arquitetura proposta

Mesma stack que o David já domina no FinanceOps, para reaproveitar conhecimento e infraestrutura:

| Camada | Escolha | Por quê |
|---|---|---|
| Front + API | Next.js (App Router) + React + TypeScript + Tailwind | Stack conhecida; deploy simples |
| Banco | PostgreSQL (Neon) + Prisma | Igual ao FinanceOps |
| Hospedagem | Vercel | Igual ao FinanceOps; custo inicial ~zero |
| Tempo real operador ↔ projeção | BroadcastChannel + localStorage (mesmo navegador) no MVP | Zero infraestrutura; as duas janelas estão no mesmo computador |
| Animação da letra | CSS transitions/animations + requestAnimationFrame | Leve, roda em computador modesto |
| Áudio reativo | Web Audio API (AnalyserNode, FFT) | Nativo do navegador, sem dependência |
| Offline | PWA com service worker + cache de músicas/temas | Culto não depende da internet |
| Autenticação | Sessão própria (padrão FinanceOps) ou Auth.js | Reaproveitar padrão conhecido |

**Decisão importante — não fazer fork do FreeShow:** ele é GPL-3.0; um fork obrigaria abrir o código do produto inteiro e custaria mais tempo entendendo código alheio do que construindo o diferencial. Construir do zero mantém liberdade comercial futura.

### Modelo de dados (mínimo)

- `User` / `Church` (igreja dona dos dados; no MVP, 1 usuário = 1 igreja)
- `Song` — título, artista (opcional), letra bruta
- `SongSection`/`Phrase` — frases ordenadas geradas da letra, editáveis
- `Setlist` + `SetlistItem` — plano do culto ordenado
- `Theme` — definição do tema (cores, fonte, animação) — os 5 do MVP podem ser código, não banco
- Preferências: tema padrão, velocidade da animação, sensibilidade do áudio

### Como as peças conversam

1. Operador abre o setlist e clica em "Projetar" → abre a janela de projeção (segundo monitor).
2. Operador avança com espaço → BroadcastChannel envia a frase atual + tema + estado da animação → projeção anima palavra por palavra.
3. Áudio entra pelo microfone/entrada de linha → FFT detecta energia grave → fundo pulsa na batida (só na janela de projeção).
4. Sem internet: service worker serve o app; músicas vêm do cache local; sincroniza quando a conexão voltar.

---

## 4. Fases e entregas

Estimativas assumindo desenvolvimento com Muse programando junto, em sessões curtas como no FinanceOps. Cada fase termina com algo testável.

### Fase 0 — Protótipo visual (1 sessão)
- Uma página de projeção com 1 tema, letra animada palavra por palavra e fundo pulsando com áudio do microfone.
- **Critério de sucesso:** David vê a letra entrando no tempo e o fundo reagindo à bateria (palma/batida) e diz "é isso".

### Fase 1 — Núcleo do culto (2–4 sessões)
- Cadastro de música colando letra + quebra automática em frases + edição.
- Setlist, tela do operador, janela de projeção sincronizada, avanço no espaço, tecla de emergência.
- **Critério:** rodar um louvor inteiro no computador, do início ao fim, sem travar.

### Fase 2 — Temas e Bíblia (2–3 sessões)
- 5 temas originais, troca instantânea, ajuste de velocidade da animação.
- Bíblia por referência digitada.
- **Critério:** pastor pede um versículo no meio e ele aparece em segundos.
- **Estado (12/12/2026): implementada, aguardando merge.** Texto da Bíblia
  Livre (BLIVRE, CC BY 3.0 Brasil, com crédito na tela), dados embutidos por
  livro em `public/biblia/` gerados dos arquivos-fonte oficiais, busca
  tolerante (`joao 3 16`, `sl 23`, `1co 13 4-7`), navegação de
  versículos/telas e histórico recente.

### Fase 3 — Conta, nuvem e offline (2–3 sessões) — implementada, aguardando merge
- Login, salvar músicas/setlists na nuvem, PWA com cache offline.
- Entregue: cadastro/login (bcrypt + sessão httpOnly), Prisma/PostgreSQL
  com isolamento por usuário, sincronização "última escrita vence",
  importação dos dados locais no primeiro login, PWA offline com fila de
  alterações. Falta o David criar o banco Neon e configurar as variáveis
  para ligar a nuvem (passo a passo no README).
- **Critério:** desligar o Wi-Fi no meio do teste e o culto continuar.

### Design do telão — aprovado e portado, aguardando merge
- Redesign aprovado pelo David no protótipo em 12/12/2026 ("Bom") e portado
  para o projeto após a Fase 3: 5 temas com profundidade (névoa luminosa,
  feixes de luz, halo, partículas douradas subindo, brilho no chão, grão
  cinematográfico, vinheta), tipografia Archivo pesada embutida via
  `next/font`, palavra atual em dourado luminoso, "Próxima" com filetes
  dourados, pulso musical com acento no tempo 1 e controles que esmaecem
  sozinhos na projeção nesta tela. Vale para janela de projeção, prévia do
  operador e tela de versículo, sem mudar funcionalidade.

### Fase 4 — Piloto na igreja (1 culto real)
- Usar num culto de verdade com o voluntário operando, David na bateria.
- Coletar: o voluntário operou sem treinamento? A letra acompanhou? O fundo reagiu bem com o som real da sala? Legibilidade do fundo da igreja?
- **Critério:** culto inteiro projetado sem voltar pro programa antigo.

**Total estimado até o piloto: ~8–12 sessões de trabalho.**

---

## 5. Riscos e cuidados

| Risco | Mitigação |
|---|---|
| Copiar visual/temas do concorrente | Temas 100% originais; só a funcionalidade é inspirada |
| Direitos autorais das letras | A igreja projeta letras que já usa; o produto não distribui letras. Não embutir biblioteca de letras protegidas no MVP |
| Versão da Bíblia com direitos | Usar versão de domínio público ou API com licença clara; validar antes de codar |
| Computador da igreja fraco | Animação leve (CSS/transform), testar em hardware modesto; modo "sem animação" de reserva |
| Áudio da sala com eco/atraso | Sensibilidade ajustável, suavização da batida, opção de entrada direta da mesa |
| Voluntário travando no culto | Tecla de emergência, avanço só no espaço, ensaio guiado na primeira vez |
| Internet instável | Offline-first no culto (Fase 3) |
| Escopo crescer demais | Lista "fora do MVP" é lei até o piloto rodar |

---

## 6. Custos

- **MVP/piloto:** praticamente zero — Vercel + Neon nos planos gratuitos, domínio opcional (~R$ 40/ano).
- **Se virar produto:** hospedagem escala com igrejas; cobrança via Pix/cartão (Mercado Pago/Stripe) só depois de validar demanda fora da igreja do David.

---

## 7. Depois do piloto (roadmap se validar)

1. Tela de palco para a banda (frase atual + próxima + relógio).
2. Controle remoto pelo celular do operador/líder.
3. Importação do Holyrics/OpenLP (migração fácil = adoção fácil).
4. Mais temas + editor simples de tema (cor/fonte/logo da igreja).
5. Avisos, QR code, contagem regressiva, vídeos no plano.
6. Lower third para transmissão (OBS).
7. Planos: gratuito (limitado) e pago por igreja — preço de referência abaixo dos R$ 47 do concorrente ou com diferencial claro.

---

## 8. Próxima decisão

Aprovar este plano e começar pela **Fase 0 (protótipo visual)** — uma sessão para ver a letra animada com fundo pulsando antes de investir nas fases seguintes.
