# Privacidade e LGPD — LouvorPro

Guia de privacidade do produto (Fase 17 da evolução, decisão D26).
A página pública é **`/privacidade`** no app; o inventário abaixo é
gerado da mesma fonte única (`lib/privacy.ts`,
`PERSONAL_DATA_INVENTORY`) que alimenta a página — se divergirem, o
código é a verdade e este documento deve ser corrigido.

> **Honestidade de escopo:** isto é engenharia de privacidade feita
> pelo agente, **não é parecer jurídico**. Antes de lançamento
> comercial, o mantenedor (David) precisa fechar o checklist do
> final deste documento com decisão jurídica própria.

## Princípios aplicados

- **Modo local primeiro:** sem conta, nenhum dado pessoal sai do
  navegador. A nuvem é opt-in e só guarda o necessário para
  sincronizar e trabalhar em equipe.
- **Minimização:** sessão e dispositivo remoto guardam só rótulo
  grosseiro do aparelho — sem IP, sem user-agent cru. Rate limit
  guarda hash da chave, nunca IP/e-mail em claro. Auditoria guarda
  metadados saneados, nunca senha/token/hash.
- **Sem rastreamento:** nenhum analytics, anúncio ou script de
  terceiros. A única chamada a terceiro é a busca de música online
  (D32): quando o operador busca, o termo digitado e o IP da máquina
  dele vão para a fonte escolhida — Vagalume (api.vagalume.com.br,
  padrão; vai também a chave de API pessoal dele, guardada só neste
  aparelho, fora de backup/sincronização/exportação) ou LRCLIB
  (lrclib.net). São os dois únicos hosts nomeados no `connect-src`
  administrativo/desktop, declarados no inventário.
- **Direitos sem intermediário:** exportar e excluir a conta pelo
  painel, sem pedir para ninguém.
- **Exclusão nunca imediata:** prazo de graça de 30 dias,
  cancelável, com os outros aparelhos encerrados na hora.

## Inventário de dados pessoais (registro das operações, art. 37)

| Categoria | Dados | Finalidade | Base legal | Retenção |
| --- | --- | --- | --- | --- |
| Conta | Nome opcional, e-mail, senha só como hash bcrypt | Conta, login e sincronização | Contrato (7º, V) | Enquanto a conta existir; exclusão com 30 dias de graça |
| Sessões | Hash do token, rótulo grosseiro do aparelho, datas | Login, listar/revogar aparelhos | Contrato e segurança (7º, V/IX) | 30 dias de validade, 14 de inatividade |
| Conteúdo da conta | Músicas, planos, preferências, temas, dados bíblicos pessoais (**podem revelar convicção religiosa — dado sensível**) | Projeção e sincronização | Contrato (7º, V); sensível cadastrado pela própria pessoa (11, II) | Enquanto a conta existir |
| Igreja e equipe | Nome da igreja, papel, nome/e-mail visíveis aos membros | Equipe com permissões | Contrato e legítimo interesse (7º, V/IX) | Enquanto o vínculo existir |
| Convites | E-mail alvo opcional, papel, validade, hash do código | Convidar para a equipe | Legítimo interesse (7º, IX) | Vale até 30 dias; histórico limpo após 180 dias |
| Controle remoto | Nome do aparelho, papel, hash do token, comandos quem/quando/o quê | Voluntários comandarem com aprovação | Contrato e legítimo interesse (7º, V/IX) | Sessão 1–12h; comandos 7 dias |
| Letra no celular | **Nenhum dado pessoal:** id efêmero de aba em memória (contagem/teto), preferência de fonte só no aparelho, cookie de sessão do código sem identificação | Congregação acompanhar a letra sem conta | Legítimo interesse (7º, IX) — sem identificação | Id expira em segundos sem leitura; nada persistido do público |
| Auditoria | Eventos de conta/equipe, metadados saneados | Investigar abuso e incidente | Obrigação legal e legítimo interesse (7º, II/IX) | 365 dias; metadados apagados na exclusão |
| Rate limit | Hash da chave (IP/e-mail) e contagem | Frear força bruta | Legítimo interesse — segurança (7º, IX) | Janelas de minutos; limpeza em até 2 dias |
| E-mails da conta | Endereço e link de uso único | Confirmar/recuperar/trocar e-mail | Contrato (7º, V) | Link de 1–48h; retenção do provedor é a dele |
| Só no navegador | Biblioteca, planos, fila offline, mídia local de tema, mídia da biblioteca de mídia local — imagem/vídeo (D33, isolada por conta/igreja), chave de API do Vagalume | Funcionar sem conta/internet; buscar no Vagalume | Serviço no próprio aparelho (7º, V) | Até limpar os dados do site ou remover a chave no painel |
| Mídia externa | IP da máquina de projeção visto pelo host da mídia | Carregar fundo/mídia da URL informada | Legítimo interesse de quem informou (7º, IX) | A do host da mídia |
| Busca de música online | Nome da música/artista digitados e IP da máquina do operador, vistos pela fonte escolhida (Vagalume ou LRCLIB); no Vagalume, também a chave de API pessoal do operador, guardada só neste aparelho | Encontrar a letra para importar e revisar | Legítimo interesse do operador que buscou (7º, IX) | A da fonte escolhida; no LouvorPro só a música importada e revisada, com fonte e link registrados, e a chave até o operador removê-la |

Compartilhamento: provedor de banco de dados e de e-mail que o
**mantenedor configurar** por variáveis de ambiente (ex.: Neon,
Resend ou webhook próprio) e hospedagem (ex.: Vercel). Nenhum
serviço é contratado pelo app. Membros da mesma igreja veem
nome/e-mail uns dos outros — declarado na página e no convite.

## Direitos do titular (art. 18) — como exercer

- **Acesso e portabilidade:** painel da conta → *Exportar meus
  dados (JSON)* (`GET /api/conta/exportar`): perfil, igrejas e
  papéis, conteúdo pessoal completo, sessões, dispositivos
  remotos, convites criados e auditoria (até 1.000 eventos, com
  truncamento declarado no arquivo). Senha/token/código nunca
  saem — só existem como hash. Dados só do navegador vão pelo
  backup local do app (o arquivo declara isso).
- **Eliminação:** painel da conta → *Excluir a conta* (senha +
  digitar `EXCLUIR`). Agenda para 30 dias, encerra os outros
  aparelhos e pode ser cancelada entrando na conta. Vencido o
  prazo, a purga acontece no próximo login/sessão (sem processo
  agendado pago): conteúdo pessoal, sessões, tokens, vínculos e
  remoto são apagados; conteúdo compartilhado cadastrado pela
  pessoa passa para uma administração da igreja; igreja sem mais
  ninguém é apagada junto; auditoria perde metadados e vínculo.
  Única administração de igreja com equipe precisa transferir a
  administração antes — a igreja não fica trancada.
- **Correção:** nome/e-mail/senha pelo painel (troca de e-mail com
  reverificação no endereço novo).
- **Revogar consentimento / sair:** sair da equipe, revogar
  sessões e, no modo local, limpar os dados do site.
- **Canal do encarregado:** configurável por ambiente —
  `PRIVACY_DPO_EMAIL` e `PRIVACY_CONTROLLER_NAME` (`.env.example`).
  Sem configurar, a página `/privacidade` declara o limite em vez
  de inventar um canal.

## Consentimento e versão da política

- Cadastro novo registra aceite com data e versão
  (`PRIVACY_POLICY_VERSION` em `lib/privacy.ts`); cliente antigo
  sem o campo não quebra.
- Conta antiga ou política atualizada: o painel pede o aceite sem
  travar o uso (`POST /api/conta/consentimento`).
- A base principal do tratamento é execução de contrato; o aceite
  registra ciência da política, não é a única base legal.

## Retenção e limpeza (sem processo agendado)

Limpeza oportunista na criação de sessão e no uso: sessões
vencidas/inativas, tokens de conta vencidos (7 dias), convites
velhos (180 dias), auditoria antiga da conta (365 dias), baldes de
rate limit vencidos (até 2 dias) e comandos remotos (7 dias, Fase
12). Conta que nunca mais entra mantém os dados até a exclusão ser
pedida ou o mantenedor rodar a limpeza — declarado, não escondido.
`npm run db:check` aponta exclusões vencidas aguardando purga.

## Checklist de revisão LGPD pré-lançamento comercial

Depende de **decisão jurídica do David** (o agente não decide):

- [ ] Definir o **controlador** (pessoa física, igreja ou empresa)
      e preencher `PRIVACY_CONTROLLER_NAME`.
- [ ] Nomear o **encarregado (DPO)** e o canal oficial
      (`PRIVACY_DPO_EMAIL`); definir prazo interno de resposta.
- [ ] Validar as **bases legais** da tabela acima, em especial o
      **dado sensível** (anotações/favoritos bíblicos podem revelar
      convicção religiosa — art. 11) e se é preciso consentimento
      específico destacado para esse cadastro.
- [ ] Contratos com **operadores** (Neon, Vercel, Resend/webhook):
      DPA, região dos dados e **transferência internacional**
      (art. 33) conforme a região escolhida ao ligar a nuvem.
- [ ] **Menores** na equipe (voluntários adolescentes): política de
      idade/consentimento dos responsáveis (art. 14).
- [ ] **Termos de uso**: se um dia houver oferta comercial, termos
      com revisão jurídica, responsabilidade pelo conteúdo
      cadastrado e direitos autorais das letras — CCLI e afins.
- [ ] Plano de **resposta a incidente** com comunicação à ANPD e
      aos titulares (art. 48) — esboço operacional em SECURITY.md.
- [ ] Revisão jurídica final da página `/privacidade` e deste
      inventário antes de cobrar de qualquer igreja.
