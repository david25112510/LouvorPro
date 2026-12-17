# Backup, exportação e recuperação — LouvorPro

Guia completo de backup do LouvorPro, escrito na Fase 19 da evolução
(decisão D28). A ideia é simples: **nenhum culto perdido** por falha
de disco, navegador limpo, conta nova ou atualização — e nenhuma
restauração que apague dado sem caminho de volta.

> **Resumo de bolso:** exporte o backup completo de vez em quando
> (o app lembra) e guarde o arquivo **fora** do computador da
> igreja — pendrive, sua nuvem pessoal, e-mail para você mesmo.
> Ponto de restauração local protege contra engano; backup
> exportado protege contra o computador. São coisas diferentes e
> você precisa dos dois.

## 1. As três camadas (não confundir)

| Camada | O que é | Protege contra | Onde fica |
| --- | --- | --- | --- |
| **Backup completo exportado** | Arquivo JSON que você baixa no painel **Músicas → Backup e recuperação** | Disco quebrado, computador novo, navegador limpo, engano grande | Onde **você** guardar (pendrive/nuvem pessoal) |
| **Ponto de restauração local** | Cópia automática do estado, criada antes de importar/restaurar, excluir de vez ou atualizar o app | Engano: importou errado, esvaziou a lixeira, excluiu o culto | Só neste navegador (com espelho no armazenamento durável) |
| **Nuvem da conta** (quando ligada) | Sincronização da conta/equipe no PostgreSQL | Trocar de computador logado na mesma conta | Servidor configurado pelo mantenedor (`docs/DATABASE.md`) |

Nenhuma camada envia dado a serviço pago ou terceiro por conta
própria. Exportar é sempre ação sua, e o arquivo fica onde você
guardar. Backup automático para nuvem externa (Drive, Dropbox etc.)
**não existe** nesta fase: depende de um serviço que o mantenedor
escolha e configure no futuro — até lá, o lembrete configurável é
quem cobra a exportação manual.

## 2. Backup completo: exportar

Em **Músicas → Backup e recuperação → Exportar backup completo**
(um clique; o lembrete no topo do operador também tem o botão).

O arquivo se chama `louvorpro-backup-AAAA-MM-DD.json` e contém:

- biblioteca inteira (inclusive arquivadas e lixeira, com cadastro
  completo, arranjo e histórico);
- cultos, modelos e histórico de realizados, com o culto ativo;
- temas personalizados e seleções de tema (padrão/música/culto/item);
- preferências do operador (saídas, áudio, retorno do palco,
  controle remoto, transmissão, sincronização, lembrete de backup);
- dados pessoais da Bíblia: favoritos, histórico, marcadores,
  anotações, listas e planos de leitura, versículo do dia e o
  cadastro das traduções importadas.

**Não** contém, de propósito:

- senha, token, código de pareamento ou dispositivo remoto
  (segurança — pareie de novo no computador novo);
- fila/histórico de sincronização e modo culto (são deste aparelho;
  restaurar não pode fingir que alteração pendente já subiu);
- último backup exportado, pontos de restauração e sessão do
  operador (deste aparelho — ver seção 5);
- arquivo de fundo local de tema e texto de tradução bíblica
  importada (ficam só no computador de origem; o backup guarda o
  nome/cadastro e a tela avisa para enviar/importar de novo);
- logo da igreja e posição das janelas (deste computador);
- mídia da biblioteca de mídia local (D33: imagem fixa/em movimento
  e vídeo): só a referência do plano viaja, o arquivo fica neste
  computador/conta — a exportação e a pré-visualização da importação
  avisam; restaurar aqui mantém a biblioteca, em outro computador
  envie a mídia de novo na aba Mídia.

### Lembrete configurável

No mesmo painel: ligar/desligar, intervalo (7–90 dias; padrão 30) e
quantos pontos locais guardar (3/5/10; padrão 5). O lembrete aparece
no topo do operador e no painel quando vence — **nunca durante o
modo culto** — com **Exportar backup agora** e **Lembrar depois**
(adia 3 dias). A data do último backup é deste computador: restaurar
um backup antigo não apaga nem inventa essa data.

## 3. Formato do arquivo (aberto e documentado)

JSON legível, sem compressão nem formato proprietário — qualquer
pessoa pode abrir num editor de texto e conferir. Campos do topo:

```json
{
  "app": "louvorpro",
  "kind": "backup-completo",
  "version": 11,
  "exportedAt": "2026-12-14T09:00:00.000Z",
  "origin": "exportacao-manual",
  "songs": [ "..." ],
  "setlist": ["ids do culto ativo (espelho legado)"],
  "settings": { "...": "preferências, temas, Bíblia pessoal" },
  "services": [ "..." ],
  "activeServiceId": "culto-domingo",
  "checksum": "0123456789abcdef"
}
```

- `version`: versão do formato. A atual é **11**; backups **v1–v10**
  continuam importáveis (campos novos ganham padrões seguros; o
  setlist antigo vira culto sem data). Arquivo de versão futura é
  recusado com aviso para atualizar o app.
- `exportedAt`: quando foi exportado (ISO, UTC).
- `origin`: de onde saiu — `exportacao-manual` ou o motivo do ponto
  de restauração (`manual`, `antes-de-restaurar`,
  `antes-de-importar`, `antes-de-excluir`, `antes-de-atualizar`).
- `checksum`: soma de verificação FNV-1a de 64 bits sobre o arquivo
  inteiro sem esse campo (JSON canônico, chaves ordenadas). Serve
  para detectar arquivo truncado, editado sem querer ou corrompido
  no pendrive/nuvem pessoal: soma que não confere = **arquivo
  recusado, nada é alterado**. Não é assinatura digital nem prova
  de quem gerou — quem edita de propósito consegue recalcular.
  Guarde o backup em lugar seguro, como qualquer arquivo da igreja.
  Backup antigo (v1–v10) não tinha soma: importa com aviso na
  pré-visualização.
- O conteúdo interno (`songs`, `services`, `settings`) segue os
  mesmos schemas validados do app (`lib/schemas.ts`): dado quebrado
  dentro do arquivo é recusado/saneado na leitura, nunca derruba o
  culto.

## 4. Restaurar: pré-visualização, mesclar × substituir

Em **Músicas → Backup e recuperação → Importar backup…**, escolha o
arquivo. **Nada muda ainda**: a tela mostra a pré-visualização —

- de quando é, versão do formato, origem e se a soma confere;
- quantas músicas (arquivadas/lixeira), cultos (modelos/realizados),
  temas, favoritos/notas/listas da Bíblia;
- o que existe hoje neste computador, para comparar;
- avisos honestos (fundo local para reenviar, tradução para
  reimportar, dispositivo de áudio de outro computador, backup
  antigo sem soma).

Aí você escolhe como aplicar:

- **Mesclar sem duplicar** (recomendado): música/culto/tema novo
  entra; mesmo item dos dois lados fica com a **versão mais nova**;
  empate ou versão local mais nova mantém a local (nunca sobrescreve
  em silêncio); música com outro id mas mesmo título+intérprete não
  entra de novo (itens de culto são remapeados para a existente).
  Favoritos, notas e listas da Bíblia unem sem duplicar.
  Preferências deste computador continuam valendo. A pré-visualização
  mostra os números exatos da mesclagem antes de confirmar.
- **Substituir tudo**: o backup vira o estado (músicas, cultos, temas
  e preferências). Área ausente em backup antigo (ex.: Bíblia em
  backup v5) preserva a atual em vez de apagar.

Nos dois casos, **antes de aplicar** o app cria um ponto de
restauração local do estado atual. Se o armazenamento estiver cheio
e o ponto não couber, a tela pergunta antes de seguir sem rede de
segurança. Arquivo corrompido/incompatível é recusado na
pré-visualização, sem tocar nos dados atuais.

## 5. Pontos de restauração locais

Cópias do estado guardadas **só neste navegador**, listadas no
painel de backup com data, motivo e tamanho. Nascem automaticamente:

- antes de **importar/mesclar** e antes de **restaurar** um backup
  ou outro ponto;
- antes de **exclusão definitiva**: esvaziar a lixeira e excluir um
  culto;
- antes de **atualizar o app** (botão "Atualizar agora");
- quando você clica em **Criar ponto agora**.

Retenção: até o limite configurado (padrão 5) **e** teto de tamanho
total (~3 MB), sempre mantendo o mais novo — ponto não pode encher o
navegador a ponto de o culto não salvar. Estado idêntico ao ponto
mais recente não duplica. **Restaurar…** passa pela mesma
pré-visualização/mesclar/substituir do arquivo (e cria ponto do
estado atual antes). **Excluir** remove só aquela cópia.

Limite honesto: ponto local mora no mesmo disco/navegador. Limpar os
dados do site, trocar de navegador ou perder o disco leva os pontos
junto — por isso o backup exportado fora daqui continua necessário.

### Fechou no meio do culto?

O operador guarda localmente onde parou (culto ativo, item, música e
frase). Se o navegador fechar de repente (energia, travamento) e
reabrir em até 12 horas, o app volta ao mesmo item/frase e avisa,
com botão **Voltar ao início**. Sessão velha ou de culto/música que
não existe mais é ignorada e o app abre como sempre. Essa sessão
nunca sai deste navegador (não entra em backup/nuvem).

## 6. Exportações parciais (portabilidade)

Para levar só uma parte ou compartilhar com a equipe — cada arquivo
é JSON aberto, versionado e com soma de verificação (arquivo antigo
sem soma continua importável; soma errada é recusada):

| Exportação | Onde exportar | Onde volta | Regra |
| --- | --- | --- | --- |
| Só a biblioteca (`kind: "biblioteca"`, sem lixeira) | Painel de backup ou Biblioteca | Importar músicas | Prévia com duplicadas; nunca sobrescreve |
| Só um culto (`kind: "plano-culto"`) | Painel de backup (escolha o culto) ou Plano do culto | Importar na aba Plano | Entra como culto novo, ids remapeados |
| Só os temas (`kind: "temas"`) | Painel de backup | **Importar temas…** no painel | Mesmo nome/id entra como cópia "(importado)" |
| Um tema (`kind: "tema"`) | Estúdio de temas | Estúdio de temas | Idem, com prévia e contraste |
| Uma música (JSON/texto) | Biblioteca | Importar músicas | Texto legível também volta |

Exportação parcial escolhida no importador de backup completo é
recusada com a indicação do caminho certo — e vice-versa, backup
completo não entra como se fosse parcial.

## 7. Recuperação de desastre (passo a passo)

### Computador novo (ou navegador limpo)

1. Abra o LouvorPro no computador/navegador novo. Sem conta, ele
   abre em modo local com a música de exemplo.
2. **Músicas → Backup e recuperação → Importar backup…** e escolha
   seu arquivo `louvorpro-backup-*.json`.
3. Confira a pré-visualização (data, quantidades, soma confere) e
   escolha **Substituir tudo** (computador novo) ou **Mesclar**
   (já tem coisas aqui que você quer manter).
4. Reenvie o arquivo de fundo dos temas que pedirem (o nome fica
   guardado no tema), reimporte o texto de tradução bíblica se
   usar, reenvie o logo da igreja e pareie o controle remoto de
   novo. Confira o dispositivo de áudio se usar microfone/mesa.
5. Exporte um backup novo deste computador e guarde fora daqui —
   o lembrete recomeça a contar daqui.

### Conta nova / nuvem ligada depois

1. Crie a conta e entre. Se a conta estiver vazia e houver dados
   locais, o app oferece importar os dados locais para a nuvem.
2. Se a conta já tiver dados de outro computador, a sincronização
   mescla item a item e só pede decisão no que mudou dos dois lados
   (nunca sobrescreve em silêncio) — ver `docs/USER_GUIDE.md`.
3. Backup exportado continua valendo como cópia sua, independente
   da conta: restaurar um backup com conta logada sincroniza o
   resultado como qualquer alteração.

### Banco da nuvem restaurado (mantenedor)

Backup do app, exportação LGPD e dump do banco são camadas
diferentes e não se substituem:

- **Backup do app** (este guia): dados do operador, restaurável
  pela tela, sem servidor.
- **Exportação LGPD** (Conta → Exportar meus dados): tudo que a
  nuvem guarda sobre a conta, para o titular conferir/levar —
  não é formato de restauração do app e nunca traz senha/token.
- **Dump PostgreSQL** (`npm run db:dump`) e histórico do Neon:
  cópia do banco inteiro para o mantenedor restaurar o servidor —
  procedimento, retenção e restauração em banco de teste em
  `docs/DATABASE.md` (seção 6). Contém hashes de senha/sessão:
  acesso restrito, fora do repositório.

Se o banco for restaurado de um dump, confira com
`npm run db:check` antes de apontar o app para ele, e avise a
equipe: sessões/pareamentos podem precisar de login novo.

### Arquivo recusado ("soma não confere" / corrompido)

1. Nada foi alterado — seus dados atuais estão intactos.
2. Tente outra cópia do backup (pendrive, nuvem pessoal, e-mail).
3. Se só existe essa cópia, abra o JSON num editor: arquivo
   truncado (corta no meio) não tem conserto seguro; não edite a
   soma para "forçar" — ela existe justamente para não restaurar
   dado adulterado sem saber.
4. Sem cópia íntegra, restam os pontos de restauração locais deste
   navegador e, se houver conta, os dados sincronizados na nuvem.

## 8. Retenção sugerida

- **Backup exportado:** guarde pelo menos as 3 cópias mais recentes,
  em dois lugares (ex.: pendrive na igreja + nuvem pessoal de quem
  cuida da mídia). Exporte antes de conferência, troca de computador
  e depois de cadastrar muita música nova.
- **Pontos locais:** automáticos, com o limite do painel — não
  precisam de cuidado manual.
- **Dump do banco:** retenção definida pelo mantenedor em
  `docs/DATABASE.md`; teste a restauração num banco de teste ao
  ligar a nuvem (backup não testado não é backup).

## 9. Limites honestos

- Sem backup automático para nuvem externa nesta fase (depende de
  serviço que o mantenedor escolha/configure; nenhuma despesa ou
  conta foi criada).
- A soma detecta corrupção/adulteração acidental; não é assinatura
  nem criptografia. O arquivo contém letras, notas e dados bíblicos
  pessoais em texto legível: guarde com o mesmo cuidado de um
  documento da igreja (LGPD: quem tem o arquivo lê o conteúdo).
- Ponto de restauração e sessão interrompida são locais: não
  sobrevivem a limpar os dados do site nem a trocar de disco.
- Nuvem desligada neste ambiente: migration da preferência de
  backup sem teste contra PostgreSQL real, como as anteriores —
  validar com `prisma migrate deploy` + `npm run db:check` ao ligar
  o Neon (`docs/DATABASE.md`).
