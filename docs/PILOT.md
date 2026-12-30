# Piloto real — roteiro de homologação do LouvorPro na igreja

Este é o roteiro para o David provar o LouvorPro com **equipamento de
verdade**: bumbo, projetor, retorno de palco, celular na rede da
igreja, OBS/vMix, culto offline de 2h, instalador Windows e nuvem em
banco de teste.

O CI agora verifica unitários, integração PostgreSQL, E2E Playwright e
compilação Windows; o PR #51 registra 652 testes unitários. Consulte
[Actions](https://github.com/david25112510/LouvorPro/actions) e `docs/TESTING.md`. **Teste verde não é
homologação.** Nenhum item deste roteiro foi executado ainda; ele
existe para ser executado, anotado e só então dado como provado.

## Como usar este roteiro

- Faça **um bloco por vez**, na ordem. Os primeiros são curtos e
  destravam os seguintes.
- Nunca estreie um bloco durante o culto de verdade. Primeiro ensaio
  ou culto simulado; culto real só com o bloco já aprovado e plano B
  combinado com a equipe.
- Para cada item, marque o checklist, anote o que observou e, se
  falhar, preencha a folha de registro no fim deste arquivo **na
  hora** (memória de domingo à noite não é confiável).
- Critério geral de aprovação de um bloco: passou **duas vezes** em
  dias/ensaios diferentes, sem gambiarra. Uma vez pode ser sorte.
- Se algo falhar no meio de um culto real: use o plano B do bloco,
  termine o culto, anote depois. Não depure na frente da igreja.

### Preparação geral (vale para todos os blocos)

- [ ] Backup completo exportado e guardado fora do computador da
      igreja (pendrive ou celular) — aba Músicas → Backup.
- [ ] Plano do culto montado com as músicas reais do dia.
- [ ] Computador na tomada, suspensão/hibernação desligada, tela sem
      bloqueio automático durante o culto.
- [ ] Atualizações do Windows/navegador adiadas para depois do culto.
- [ ] Um voluntário combinado para observar o telão e anotar.
- [ ] Plano B combinado: quem assume, com o quê (ex.: letra no
      celular do ministro, slide antigo, só voz e violão).

---

## Bloco 1 — Segundo monitor / projetor (o básico que sustenta tudo)

**Preparação:** computador da igreja ligado ao projetor/TV pelo cabo
que será usado no culto; LouvorPro aberto; plano com 2 músicas.

**Passos:**

1. Estender a tela (não duplicar) nas configurações de vídeo.
2. Abrir a saída telão e colocá-la em tela cheia no projetor.
3. Avançar frases de uma música inteira, trocar de música, voltar.
4. Testar tela preta, logo, ocultar e emergência; sair de cada um.
5. Fechar a janela do telão e reabrir; conferir se volta ao estado.
6. Desligar e religar o projetor (ou tirar e recolocar o cabo HDMI).

**Observar:** letra legível da última fileira; frase troca sem atraso
perceptível; indicador de projeção conectada; nada do painel do
operador vaza para o telão; ao reconectar o cabo, o telão volta
sozinho ou com um clique.

**Critério de sucesso:** culto inteiro operado sem o telão mostrar
área de trabalho, cursor ou janela errada; reconexão do cabo não
exige reiniciar o programa.

**Se falhar, anotar:** resolução do projetor, cabo/adaptador usado,
o que apareceu no telão, se o indicador dizia conectada.

**Plano B no culto:** duplicar a tela e operar em tela cheia no
próprio computador; ou letra impressa/celular para o ministro e
telão em logo até o fim.

## Bloco 2 — Retorno de palco

**Preparação:** segunda saída (monitor/TV virado para a banda) ou, se
só houver um projetor, testar com a janela do palco no computador.

**Passos:**

1. Abrir a saída palco no monitor da banda.
2. Projetar uma música e conferir frase atual/próxima e seção.
3. Enviar mensagem de palco ("repetir o refrão") e confirmar que
   **só** o palco vê — telão e transmissão não podem mostrar.
4. Esperar a mensagem expirar sozinha.
5. Iniciar o cronômetro do culto, trocar de item, pausar e zerar.

**Observar:** banda lê sem esforço da posição real de tocar;
mensagem não vaza para nenhuma outra saída (este é o teste mais
importante do bloco); cronômetro acompanha o relógio.

**Critério de sucesso:** mensagem aparece só no palco nas duas
tentativas; banda aprova tamanho/contraste da posição real.

**Se falhar, anotar:** qual saída mostrou a mensagem, layout usado,
distância/tamanho do monitor.

**Plano B no culto:** sinais combinados com a banda; mensagem de
palco desligada até corrigir — vazamento para o telão é falha grave,
não usar de novo antes de corrigir.

## Bloco 3 — Ensaio com bumbo de verdade (áudio reativo)

**Preparação:** bateria montada como no culto; microfone ou saída da
mesa ligada ao computador; fone para o operador conferir a entrada.

**Passos:**

1. Escolher a fonte (microfone ou linha da mesa) e permitir o acesso.
2. Rodar a calibração assistida com a banda em silêncio e depois só
   o bumbo, em ritmo de culto (não batida de teste fraca).
3. Tocar uma música inteira com a banda completa: observar se o
   fundo reage ao bumbo e **não** à caixa, ao chimbal ou à voz.
4. Testar música lenta e música rápida; anotar o BPM estimado × o
   real (metrônomo do celular do lado).
5. Desligar o microfone no meio: o culto tem que seguir sem travar e
   o indicador dizer que está sem acesso.

**Observar:** reação acompanha o bumbo sem atraso que incomode;
sem pulso fantasma no silêncio; indicador honesto quando a fonte
some.

**Critério de sucesso:** uma música inteira com reação estável e
sem disparo errado perceptível, em dois ensaios; BPM estimado perto
do real (±5) nas músicas testadas.

**Se falhar, anotar:** fonte usada (mic/linha), posição do mic,
ganho da mesa, o que disparava errado, BPM estimado × real.

**Plano B no culto:** áudio reativo desligado (fundo estático do
tema continua bonito) — nunca deixar pulso errado no telão.

## Bloco 4 — Celular como controle remoto na rede da igreja

**Pré-requisito:** no Windows instalado, ativar **Ativar rede local —
controle remoto** no painel Controle remoto (ver [LAN.md](LAN.md)).
PC e celulares na mesma rede privada confiável, dados móveis desligados.
Na versão web, usar servidor local ou nuvem configurada. Não exponha a
porta à internet nem libere o firewall em redes públicas.

**Preparação:** Wi-Fi da igreja no computador e no celular do
voluntário; voluntário combinado; papéis definidos (quem avança,
quem só lê).

**Passos:**

1. Gerar o código de pareamento no operador e parear o celular.
2. Aprovar o dispositivo com o papel certo; recusar um segundo
   pareamento de teste.
3. Avançar/voltar frases pelo celular da posição real (púlpito/
   bateria), com o operador de olho no telão.
4. Enviar mensagem de palco pelo celular (se o papel permitir).
5. Bloquear o celular por 5 minutos e voltar; trocar de rede
   (Wi-Fi → dados) e voltar.
6. Revogar o dispositivo e confirmar que ele perde o acesso na hora.

**Observar:** atraso entre toque e telão; reconexão sem parear de
novo dentro da validade; revogado não comanda mais; papel de
leitura não avança.

**Critério de sucesso:** culto simulado inteiro avançado pelo
celular sem avanço duplicado nem travamento; revogação imediata.

**Se falhar, anotar:** rede usada, distância do roteador, atraso
percebido, mensagem de erro literal.

**Plano B no culto:** operador no computador avança (o remoto é
conforto, nunca o único caminho); código novo a cada culto.

## Bloco 5 — Transmissão com OBS/vMix (live de teste, não pública)

**Preparação:** OBS ou vMix instalado; live **privada/de teste**;
cena montada conforme o passo a passo do `docs/USER_GUIDE.md`.

**Passos:**

1. Capturar a saída transmissão (lower-third) sobre o vídeo da
   câmera ou sobre uma imagem de teste.
2. Projetar música, versículo e aviso; conferir recorte, áreas
   seguras e legibilidade no celular (quem assiste assiste no
   celular).
3. Tela preta e emergência no operador: a live tem que limpar.
4. Mensagem de palco: **não** pode aparecer na live.
5. Gravar 10 minutos e assistir depois, com som, como espectador.

**Observar:** letra não corta nas bordas; fundo chaveado limpo
(sem halo); créditos corretos; nada interno vaza para a live.

**Critério de sucesso:** gravação assistida e aprovada; isolamento
da live confirmado (palco/remoto fora) nas duas tentativas.

**Se falhar, anotar:** programa e versão, método de captura, modo
da transmissão, onde cortou/vazou.

**Plano B no culto:** live sem letra (só câmera) ou cena de espera;
nunca deixar lower-third quebrado no ar.

## Bloco 6 — Culto simulado offline de 2h (o teste de resistência)

**Preparação:** plano completo de um culto real (contagem, músicas,
leitura, palavra, ceia/avisos, encerramento); internet desligada de
propósito (Wi-Fi desligado no computador); cronômetro.

**Passos:**

1. "Preparar para offline" antes, ainda com internet; depois
   desligar a rede.
2. Operar o culto inteiro no tempo real, sem acelerar: avançar
   frases, trocar itens, versículo, tela preta, mensagem de palco.
3. No meio: fechar o navegador/programa e reabrir — tem que voltar
   ao culto/item/frase onde parou.
4. No meio: editar uma música e montar o próximo culto (offline).
5. Ao fim das 2h: religar a internet e conferir a fila de
   sincronização (se a nuvem estiver ligada) ou exportar backup.

**Observar:** nenhum travamento ou lentidão crescente; Bíblia abre
offline; reabertura recupera a posição; alterações offline não se
perdem.

**Critério de sucesso:** 2h completas sem reiniciar por falha;
recuperação de sessão correta; dados íntegros ao final (conferir
biblioteca e plano).

**Se falhar, anotar:** em que minuto, o que estava fazendo, uso de
memória se souber ver, mensagem literal.

**Plano B no culto:** é justamente para isto que ele serve — culto
real sem internet é o cenário normal, não o de emergência. Se este
bloco falhar, o LouvorPro ainda não é o plano A da igreja.

## Bloco 7 — Instalador Windows

**Pré-requisito:** NSIS/MSI já compilam no CI Windows. Baixe a
[release oficial v0.2.1](https://github.com/david25112510/LouvorPro/releases/tag/v0.2.1)
quando publicada; confira versão e origem, e exporte backup antes de
atualizar. Checklist técnico em [DESKTOP.md](DESKTOP.md).

**Passos:**

1. Instalar num Windows comum da igreja (não o do desenvolvedor),
   anotando eventual aviso do SmartScreen (sem assinatura; confira a
   origem e respeite a política de segurança, não desative proteções).
2. Abrir, importar o backup real e conferir biblioteca/plano/Bíblia.
3. Repetir os Blocos 1 e 2 no programa instalado (janelas nativas,
   monitor certo, tela cheia).
4. Fechar e reabrir; reiniciar o Windows e abrir de novo.
5. Atualizar a instalação de teste para a versão vigente e conferir
   biblioteca/plano/temas, traduções locais e perfil preservados.
6. Desinstalar e reinstalar conferindo o que acontece com os dados
   (backup exportado antes, sempre).

**Observar:** tempo de abertura; dados preservados entre aberturas;
janela de projeção no monitor certo; nenhum erro de WebView2.

**Critério de sucesso:** culto simulado de 2h no programa instalado,
offline, sem regressão em relação ao navegador.

**Se falhar, anotar:** versão do Windows, mensagem literal, etapa
(instalação/abertura/projeção).

**Plano B no culto:** navegador com o LouvorPro web/PWA, como hoje.
Assinatura do instalador é despesa e decisão do David — sem ela, o
SmartScreen continua avisando, e isso é declarado, não escondido.

## Bloco 8 — Ligar a nuvem em banco de teste (passos do David)

**Pré-requisito:** contas Neon e Vercel do David; guia em
`docs/DATABASE.md`. Começar em **banco de teste**, nunca direto no
que valerá para a igreja.

**Passos:**

1. Criar o banco de teste no Neon e preencher as variáveis na
   Vercel (segredos só nos painéis, nunca no código nem em chat).
2. Rodar as migrations e o `npm run db:check` (somente leitura).
3. Criar conta, confirmar e-mail (exige provedor de e-mail
   configurado — decisão/custo do David), entrar e sincronizar.
4. Segundo aparelho: entrar com a mesma conta e conferir os dados.
5. Editar offline nos dois aparelhos, reconectar e conferir o
   conflito ser apresentado, não resolvido em silêncio.
6. Equipe da igreja: convidar um voluntário, testar os papéis.
7. Exportação e exclusão de dados (LGPD) numa conta descartável.

**Observar:** migrations sem erro em PostgreSQL real (primeira vez
que rodam de verdade); sincronização sem perda; isolamento entre
contas/igrejas.

**Critério de sucesso:** ida e volta completa entre dois aparelhos
sem perda nem vazamento; só então repetir no banco definitivo.

**Se falhar, anotar:** etapa, mensagem literal (sem colar segredo),
o que o `db:check` disse.

**Plano B:** modo local continua completo — nuvem é sincronização e
equipe, não requisito para o culto acontecer.

## Bloco 9 — Acessibilidade e computador fraco (com pessoas reais)

**Preparação:** o computador mais fraco que a igreja usaria;
voluntário que usa só teclado; se possível, alguém que use leitor
de tela. Checklist em `docs/ACCESSIBILITY.md`.

**Passos:**

1. Operar um culto simulado só com teclado (sem mouse).
2. Zoom de 200% no operador: nada essencial some ou sobrepõe.
3. Modo de desempenho leve no computador fraco: culto simulado
   inteiro, observando fluidez do telão.
4. Leitor de tela (NVDA/JAWS/VoiceOver) nas telas principais.

**Critério de sucesso:** voluntário opera sem mouse sem ficar preso;
telão fluido no modo leve; leitor de tela anuncia o essencial.

**Plano B no culto:** modo leve ligado e operador experiente de
reserva — acessibilidade não é enfeite, é quem consegue servir.

---

## Bloco 10 — Letra no celular com a congregação (dezenas de aparelhos)

**Preparação:** no Windows instalado, ativar **Ativar rede local — letra
no celular** conforme [LAN.md](LAN.md), numa rede privada confiável.
Na web, servidor local com opt-in `LOUVORPRO_ACOMPANHAR_LOCAL=1` ou
nuvem configurada. Use o QR/endereço exibido pelo painel e plano do
culto com música, leitura bíblica e aviso. Junte o máximo de
celulares reais que conseguir (meta: 20+; anote quantos foram, de
que marcas/idades e como estava o Wi-Fi). Um voluntário no fundo da
igreja observa; outro fica com um celular antigo/fraco.

**Passos:**

1. Ligar a letra no celular no painel e mostrar o QR (painel ou
   telão entre músicas, se for usar). Todos escaneiam ao mesmo
   tempo: anote quanto tempo até a letra abrir no mais lento.
2. Rodar uma música inteira avançando frases no ritmo do culto:
   frase atual e próxima conferem no telão e nos celulares, sem
   atraso perceptível; rolagem acompanha sem brigar com o dedo.
3. Fonte A−/A+ no celular fraco e no de quem enxerga mal: legível
   sem zoom da página; tema escuro confortável com a igreja acesa
   e apagada.
4. Leitura bíblica, aviso e contagem do plano no telão: celular
   acompanha; mídia do plano vira espera digna (nenhum arquivo).
5. Mensagem exclusiva do palco durante a música: **não** aparece em
   nenhum celular da congregação (conferir em 3 aparelhos).
6. Emergência e tela preta: celular mostra mensagem neutra/tela
   neutra, nunca a letra anterior; voltar ao normal retoma sozinho.
7. Código de acesso: ligar a exigência, entrar com código certo e
   errado, girar o código (quem entrou com o antigo cai), desligar
   a exigência.
8. Wi-Fi instável: desligar o Wi-Fi de 2 celulares por 30s no meio
   da música (reconectando esmaece; sem conexão esconde a letra) e
   religar — volta sozinho, na frase certa. Repetir afastando um
   celular até o sinal ficar fraco.
9. Desligar a letra no celular no painel: leitura corta na hora em
   todos, inclusive quem entrou com código. Religar: volta a abrir
   pelo mesmo QR.
10. Fechar a aba do operador por 1 minuto: celular mostra
    “aguardando o operador”, sem letra velha; reabrir retoma.
11. Observar o computador da mesa durante tudo: telão fluido, sem
    travada ao avançar frase com todos os celulares conectados.

**Critério de sucesso:** duas execuções (ensaios diferentes) com
20+ celulares simultâneos — ou o máximo realista da igreja,
registrado — sem atraso perceptível, sem vazamento do palco, com
reconexão sozinha e desligar cortando na hora; ninguém precisou de
ajuda além de escanear o QR (e digitar o código, se exigido).

**Registro de problema:** folha no fim deste arquivo, anotando
quantos celulares, modelo do que falhou, distância do roteador e o
que o painel mostrava (contagem de celulares, modo, avisos).

**Plano B no culto:** desligar a letra no celular e seguir só no
telão (o culto nunca depende dela); se o Wi-Fi da igreja não
aguentar, reduzir para código de acesso só para quem precisa
(baixa visão, fundo da igreja) ou adiar a estreia — não depurar
rede na frente da congregação.

---

## Bloco 11 — Busca de música online com as fontes reais (Vagalume + LRCLIB)

**Preparação:** computador da mesa (ou o do ensaio) com internet,
biblioteca com pelo menos uma música conhecida já cadastrada, uma
lista de 5 louvores que a igreja canta (anote título/artista como a
igreja conhece) e a conta gratuita do Vagalume do operador (para
criar a chave). Nada aqui é feito durante o culto — é ensaio. **Não
anotar a chave na folha de registro.**

**Passos:**

1. Aba Músicas → **Buscar música online**: conferir que o **Vagalume**
   abre como fonte padrão e que, sem chave, o painel mostra o passo a
   passo. Criar a chave gratuita pelo link
   (auth.vagalume.com.br/settings/api → Adicionar Credencial), colar,
   **Salvar chave** e buscar cada louvor da lista por **música +
   artista**. Anotar quantos foram encontrados (exact ou aproximado),
   quantos vieram com a letra certa para a versão da igreja e quanto
   tempo cada busca levou. Conferir **Ver no Vagalume** abrindo a
   página da música.
2. Abrir a **prévia** de um resultado e conferir frases/seções;
   **Importar para revisar**, corrigir o que precisar no editor,
   salvar e projetar a música num ensaio. Conferir na lista
   "Fonte: Vagalume (vagalume.com.br) — importada em … — link".
   Se algum resultado tiver **tradução**, abrir a prévia dela e, se
   fizer sentido para a igreja, importar a tradução para revisar
   (origem declara a tradução) — depois excluir se for só teste.
3. Trocar para a **LRCLIB** e repetir 2 buscas (uma só por termo):
   resultados, prévia e importação iguais; "Fonte: LRCLIB…" na lista.
4. Buscar a música que já está na biblioteca e importar: o aviso de
   duplicada aparece; testar **Abrir existente** e, repetindo,
   **Importar mesmo assim** (depois excluir a cópia). Cancelar uma
   importação no editor: nada entra na biblioteca.
5. **Remover chave** no painel: buscar no Vagalume mostra o estado
   sem chave orientando criar; a LRCLIB continua buscando. Colar a
   chave de novo e confirmar que volta a buscar. Exportar um backup
   completo e abrir o arquivo: a chave **não** pode aparecer nele.
6. Desligar a internet (Wi-Fi/cabo) e buscar nas duas fontes: aviso
   claro de sem internet, cadastro manual funcionando, música
   importada projetando offline. Religar e buscar de novo.
7. Buscar um nome inventado (com artista inventado, no Vagalume):
   "nenhuma música encontrada" sem erro feio. Buscar várias vezes
   seguidas trocando o termo: se o Vagalume pedir **verificação**
   (imagem com números), digitar os números e **Continuar busca**
   deve concluir a mesma busca; se a LRCLIB pedir pausa, a contagem
   aparece e a busca volta sozinha.
8. Teclado apenas: Tab até fonte/campos, Enter busca, Tab até
   prévia/importar; leitor de tela anuncia buscando/resultados.

**Critério de sucesso:** pelo menos 3 dos 5 louvores encontrados com
letra aproveitável após revisão rápida (somando as duas fontes);
chave criada/guardada/removida sem aparecer em backup nem na tela
depois de salva; duplicada, cancelamento e offline se comportando
como descrito; nenhum travamento do painel.

**Registro de problema:** folha no fim deste arquivo, anotando a
fonte, o termo buscado, o que a fonte devolveu e o estado mostrado
na tela (sem colar letra de terceiros nem a chave no registro — só
título/artista).

**Plano B no culto:** a busca é só cadastro — sem internet, sem
chave ou sem resultado, colar a letra manualmente como sempre; nunca
depender dela com a congregação esperando.

---

## Bloco 12 — Biblioteca de mídia local no telão (imagem fixa, em movimento e vídeo em loop)

**Objetivo:** provar no equipamento real que a mídia enviada do
computador projeta em tela cheia — imagem fixa congelada, imagem em
movimento e vídeo **repetindo em loop de verdade no projetor** —
sobrevive a fechar/reabrir, sem internet, sem travar o computador
da mesa e sem vazar para o celular da congregação.

**Preparação:** 2–3 imagens reais da igreja (arte em PNG/JPG, foto
vertical), 1 GIF/WebP animado real, 1–2 vídeos reais de fundo em
loop (MP4 curto de 1080p e, se houver, um pesado/4K para o teste de
desempenho); segundo monitor/projetor como no bloco 1; celular com
`/acompanhar` aberto (bloco 10) para conferir o isolamento.

**Roteiro:**

- [ ] Aba **Mídia**: enviar imagem, GIF/WebP animado e MP4/WebM
      (botão e arrastar-e-soltar); miniatura/poster, tipo, tamanho
      e duração certos; medidor de uso anda.
- [ ] Tentar enviar SVG, um arquivo renomeado (ex.: PDF como .png)
      e um MOV/MKV: recusa clara orientando converter, nada
      guardado.
- [ ] **Adicionar ao plano** e projetar cada tipo: tela cheia no
      projetor, prévia do operador idêntica, **sem controles**;
      testar preencher / caber (com cor de fundo) / esticar e a
      legenda.
- [ ] **Loop de verdade:** deixar o fundo em movimento rodando
      5 min no projetor — repete sem corte visível, sem som e sem
      sair sozinho; avançar troca na hora. Desligar **Repetir em
      loop**: vídeo fica no último quadro, animação volta ao
      quadro parado.
- [ ] **F** congela (movimento pausa no quadro; preparar outro item
      sem trocar o telão), **F** de novo retoma; **A** (pausar
      animações) mostra o quadro parado; emergência/preta/logo por
      cima da mídia em movimento e volta limpa.
- [ ] Som: item de vídeo com **Som do vídeo** ligado soa no culto;
      desligado é mudo. (Se o navegador bloquear, toca mudo — anotar.)
- [ ] **Desempenho:** com o vídeo pesado e desempenho leve, o telão
      mostra o quadro parado e o operador continua respondendo sem
      travar; no equilibrado/completo, anotar fluidez, ventoinha e
      qualquer engasgo do loop no computador da mesa.
- [ ] Fechar e reabrir a janela do telão: volta à mesma mídia
      rodando. Fechar e reabrir o navegador inteiro: biblioteca e
      plano continuam, mídia projeta de novo — tudo **sem internet**
      (Wi-Fi desligado).
- [ ] No celular (`/acompanhar`): só título/espera, nunca a mídia.
      Na transmissão (se usar): mídia em loop sem controles; retorno
      do palco só texto.
- [ ] Excluir uma mídia em uso: aviso lista onde está; item mostra
      “mídia não está neste computador” e o culto segue avançando.
- [ ] Exportar backup: aviso de que a mídia não vai no arquivo;
      restaurar neste computador mantém a biblioteca.
- [ ] Segundo voluntário, só com o guia: enviar um fundo em loop
      novo e colocá-lo no telão em menos de 3 minutos.

**Aprovado quando:** todos os itens acima sem problema visível para a
igreja, registrados na folha (inclusive desempenho do loop).
**Plano B no culto:** imagem fixa ou URL da mídia, item de
aviso/texto; nunca depender de mídia que só existe em outro
computador nem de vídeo pesado sem testar no computador da mesa.

---

## Bloco 13 — Cifras com a banda

**Preparação:** música própria/licenciada com cifras ChordPro por frase,
retorno de palco e dois celulares, um deles para acompanhar como músico.

1. Importar `.cho`/`.chordpro` ou editar cifras da música; revisar e salvar.
2. Projetar e avançar uma música inteira; conferir cifra e frase atual
   no retorno, além de legibilidade da posição dos músicos.
3. Transpor −/+ meio tom e verificar os acordes; abrir a música salva
   e confirmar que as cifras originais não foram alteradas.
4. Conferir que telão e transmissão não exibem cifras. Verificar a
   letra no celular sem e com a opção de cifras habilitada, que nasce desligada.
5. Desligar cifras no celular; conferir que voltam a aparecer somente no palco.

**Aprovado quando:** banda confirma legibilidade e transposição correta,
sem vazamento para telão/transmissão, em dois ensaios.
**Se falhar:** registrar trecho/posição, acordes esperados e exibidos,
versão do app e layout do palco, sem publicar letras de terceiros.
**Plano B:** cifra impressa ou no aparelho do músico, telão só com letra.

## Bloco 14 — QR Pix conferido no banco da igreja

**Preparação:** tesouraria da igreja confirma chave/dados do recebedor,
banco e valor sugerido; executar em ensaio, não no culto.

1. Em Configurações › Igreja / Pix, conferir a chave com a tesouraria.
2. Criar oferta/campanha no plano, testar valor sugerido e meta; projetar
   QR em tela cheia. Escanear no app bancário da igreja e conferir os
   dados do recebedor e o valor **antes de confirmar qualquer pagamento**.
3. Se a tesouraria desejar, ela própria autoriza e executa um pagamento
   de teste; a chave é estática e a arrecadação exibida é preenchida
   manualmente, não há confirmação automática.
4. Conferir QR sem valor fixo e com valor sugerido; testar ausência
   de chave (estado informativo, sem QR inválido).
5. Criar evento, escanear o QR da agenda em Android/iPhone e revisar
   data/horário antes de salvar.

**Aprovado quando:** QR legível do local real, recebedor e valor conferidos
pela tesouraria e agenda correta em dois ensaios.
**Se falhar:** registrar versão, câmera/distância, erro literal e
tipo de QR, sem gravar dados bancários sensíveis.
**Plano B:** chave Pix conferida informada pela tesouraria e aviso de
evento em texto; não exibir QR duvidoso.

## Bloco 15 — LAN embutida no Windows (remoto e letra juntos)

**Preparação:** programa instalado e atualizado, dois celulares na mesma
rede privada confiável, dados móveis e internet desligados sem desligar a
LAN. Seguir [LAN.md](LAN.md). Firewall somente em rede privada, se
solicitado; nunca publicar porta no roteador.

1. Ativar remoto, escanear QR e parear; confirmar que autorização
   pendente não comanda. Aprovar um celular com papel limitado,
   conferir que só o permitido funciona e revogar.
2. Ativar letra no celular ao mesmo tempo no segundo aparelho; testar
   atual/próxima, códigos certo/errado e isolamento da mensagem de palco.
3. Conferir avanço/volta sem duplicidade no telão. Girar código da letra e
   conferir corte do leitor anterior; revogar remoto e testar comandos.
4. Testar Wi-Fi visitante/isolado: não deve alcançar a rede privada.
   Simular perda de Wi-Fi e reconexão; operador e telão continuam locais.
5. Desativar ambos, verificar corte da leitura/controle e porta fechada.
   Reabrir e conferir que sessões antigas não são reaproveitadas;
   fechar a janela principal encerra o listener.
6. Repetir num segundo ensaio; verificar que nuvem não é necessária e
   a operação local não relata sincronização que não aconteceu.

**Aprovado quando:** dois celulares acessam pelo QR, permissões e revogação
funcionam, leitura não controla e a perda da rede não interrompe o telão
em duas execuções. Blocos 4 e 10 permanecem os testes de uso prolongado.
**Se falhar:** anotar Windows, versão, rede, política de firewall,
distância e mensagem literal, sem expor tokens/senhas.
**Plano B:** desativar LAN e operar no computador.

---

## Critérios de aceite consolidados

### "Pronto para uso real na igreja do David"

Todos estes, sem exceção:

- [ ] Blocos 1, 2 e 6 aprovados duas vezes (projetor, palco,
      offline 2h) — são o culto acontecendo.
- [ ] Backup exportado e **restauração testada** numa instalação
      limpa (outro navegador/perfil), conferindo os dados.
- [ ] Pelo menos um culto real operado com plano B combinado e sem
      incidente que aparecesse para a igreja.
- [ ] Um segundo voluntário consegue operar o básico sozinho
      (avançar, tela preta, emergência) depois de um ensaio.
- [ ] Folha de registro sem problema grave aberto.

Blocos 3, 4, 5, 7, 9–15 aprovam **o recurso**, não o uso básico:
áudio reativo, remoto, live, instalador, acessibilidade, letra no
celular, buscadores, mídia, cifras, Pix/eventos e LAN só entram no culto depois do bloco deles aprovado. Sem o
bloco, o recurso fica desligado — o culto não depende dele.

### "Pronto para outras igrejas"

Além de tudo acima:

- [ ] Bloco 8 aprovado em banco de teste e depois no definitivo
      (nuvem, contas, equipe, LGPD com dados reais).
- [ ] CI verde em todo PR (workflow ativo desde 30/12).
- [ ] Instalador Windows homologado (Bloco 7) e decisão sobre
      assinatura tomada.
- [ ] Provedor de e-mail configurado (confirmação/recuperação de
      conta funcionando de verdade).
- [ ] Uma igreja externa usando por algumas semanas com registro
      de problemas — piloto fora de casa, antes de qualquer
      cobrança (Fase 22 só depois disso).

### O que está provado, o que depende do piloto, o que depende do David

| Situação | Itens |
| --- | --- |
| **Provado por teste automatizado** (CI, ver `docs/TESTING.md`) | Regras de projeção/prévia/emergência, plano de culto, biblioteca/busca, Bíblia embutida, isolamento palco × telão × transmissão × celular da congregação, fila offline/conflitos, pareamento/permissões do remoto (lógica), letra no celular (estado público, código, desligar, teto de leitores, QR), contas/papéis (lógica), segurança/LGPD (lógica e auditoria estática), backup v1–v11 e recuperação, culto completo simulado sobre o estado |
| **Depende do piloto** (este roteiro) | Bumbo/áudio real, projetor e segundo monitor, retorno de palco físico, celular na rede da igreja, dezenas de celulares simultâneos na letra no celular, OBS/vMix, culto offline de 2h, instalador Windows, leitor de tela, GPU/computador fraco, restauração em instalação limpa, cifras com banda, QR Pix no banco da igreja, LAN embutida com celulares físicos |
| **Depende de decisão/passo do David** | Ligar a nuvem (Neon/Vercel), provedor de e-mail, assinatura do instalador (despesa), backup automático em nuvem externa (serviço a escolher), quando estrear cada recurso no culto real |

## Checklist geral do piloto (resumo marcável)

- [ ] Bloco 1 — Projetor/segundo monitor (2× aprovado)
- [ ] Bloco 2 — Retorno de palco + isolamento da mensagem (2×)
- [ ] Bloco 3 — Bumbo/áudio reativo (2 ensaios)
- [ ] Bloco 4 — Celular remoto na rede da igreja
- [ ] Bloco 5 — OBS/vMix em live de teste
- [ ] Bloco 6 — Culto simulado offline de 2h
- [ ] Bloco 7 — Instalador Windows
- [ ] Bloco 8 — Nuvem em banco de teste → definitivo
- [ ] Bloco 9 — Acessibilidade/computador fraco
- [ ] Bloco 10 — Letra no celular (dezenas de aparelhos, 2×)
- [ ] Bloco 11 — Busca de música online (fontes reais)
- [ ] Bloco 12 — Biblioteca de mídia local no telão (fixa, em movimento e vídeo em loop)
- [ ] Bloco 13 — Cifras com a banda
- [ ] Bloco 14 — QR Pix no banco da igreja e QR de eventos
- [ ] Bloco 15 — LAN embutida (remoto + letra no Wi-Fi privado)
- [ ] Restauração de backup em instalação limpa
- [ ] Primeiro culto real com plano B, sem incidente visível
- [ ] Segundo voluntário operando o básico sozinho

## Folha de registro de problemas

Copie a tabela para cada problema. Sem registro, o problema volta.

| Campo | Preencher |
| --- | --- |
| Data e bloco | |
| Equipamento (computador, projetor, rede, celular) | |
| O que eu estava fazendo (passo do roteiro) | |
| O que aconteceu (mensagem literal, se houver) | |
| Apareceu para a igreja/live? | sim / não |
| Plano B usado | |
| Gravidade | grave (vazou/travou o culto) · média (atrapalhou) · leve (incômodo) |
| Repetiu ao tentar de novo? | sim / não / não tentei |
| Foto/vídeo guardado? | |
| Correção/decisão e data | |
