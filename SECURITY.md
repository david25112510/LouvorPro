# Segurança — LouvorPro

## Como reportar uma vulnerabilidade

Não abra issue pública com detalhes de uma vulnerabilidade ainda não
corrigida.

- Fale diretamente com o mantenedor (David, dono do repositório
  `david25112510/LouvorPro`) pelo canal privado que vocês já usam, ou use o
  recurso de relato privado de vulnerabilidades do GitHub
  (*Security → Report a vulnerability*), se estiver habilitado no repositório.
- Inclua: o que você encontrou, como reproduzir, impacto provável e, se
  tiver, uma sugestão de correção. Não acesse dados de outras contas nem
  derrube o serviço para provar o problema.
- Você recebe confirmação de recebimento e, depois da correção publicada, o
  crédito no changelog se quiser.

## Práticas atuais (verificadas no código do MVP)

- **Senha:** hash bcrypt com 12 rounds (`lib/server/auth.ts`); senha mínima de
  8 e máxima de 72 caracteres (limite do bcrypt, validado no schema).
- **Sessão:** token aleatório de 32 bytes em cookie `httpOnly`,
  `sameSite=lax`, `secure` em produção, validade de 30 dias. No banco fica
  só o SHA-256 do token combinado com o `SESSION_SECRET` (mínimo de 32
  caracteres, exigido em tempo de execução) — vazamento do banco não expõe
  tokens utilizáveis.
- **Isolamento por usuário:** toda rota de dados exige a sessão e filtra por
  `userId` da sessão; uma conta não acessa músicas, setlist ou preferências
  de outra. A regra tem função pura testada (`lib/sync.ts`).
- **Validação de entrada:** todas as rotas da API validam o corpo com zod
  (`lib/server/validation.ts`), com limites de tamanho para textos, frases,
  músicas e configurações.
- **Login sem vazar existência de conta:** e-mail inexistente compara contra
  um hash descartável, para o tempo de resposta não revelar se a conta
  existe; a mensagem de erro é a mesma nos dois casos.
- **Rate limit:** tentativas de login e cadastro limitadas por e-mail
  (10 a cada 15 minutos) — ver limites abaixo.
- **Segredos fora do código:** `DATABASE_URL`, `DIRECT_URL` e
  `SESSION_SECRET` só por variável de ambiente; `.env` está no `.gitignore`
  e o repositório traz apenas `.env.example` com valores de exemplo.
- **Sem injeção óbvia:** consultas via Prisma (parametrizadas); nenhum
  `dangerouslySetInnerHTML` nem `eval` no código; letras e versículos são
  renderizados como texto pelo React.
- **API fora do cache offline:** o service worker nunca cacheia `/api/*`;
  conta e sincronização são sempre rede.
- **Offline/sincronização (Fase 14):** fila pendente, histórico,
  metadados de sync e modo culto são só do aparelho do operador —
  nunca sobem para nuvem nem entram no backup (restaurar em outro
  computador não finge que pendência já subiu). Cada operação de sync
  tem id único e o servidor confirma reenvio sem reaplicar; base
  desatualizada de outro aparelho responde conflito em vez de
  sobrescrever. Atualização do PWA só com confirmação do operador e
  limpeza de caches restrita aos caches antigos do próprio app —
  dados do usuário (localStorage/IndexedDB) nunca são apagados pela
  atualização. Sem credencial no código nem serviço pago novo.
- **Sem banco, sem conta:** sem `DATABASE_URL`, as rotas de conta respondem
  503 explicado e o app segue em modo local — nada de conta "meio ligada".
- **Banco de dados (Fase 15):** isolamento por conta em todas as
  consultas, com o dono repetido no filtro das escritas por id
  interno; erro de banco traduzido para pt-BR sem vazar host/SQL/
  credencial (detalhe só no log do servidor); `/api/health` não expõe
  dado nem contagem; auditoria (`AuditLog`) com metadados saneados
  (nunca senha/token/hash) e melhor esforço; seed somente de
  desenvolvimento com travas que recusam produção e banco não-local;
  dump de backup nunca sobrescreve, não imprime a URL e a pasta é
  ignorada pelo git. Preparação multi-igreja (`Church`/`ChurchMember`)
  não ativa acesso novo: isolamento continua por conta até a Fase 16.
  Guia e limites em `docs/DATABASE.md`.
- **Controle remoto (Fase 12):** nasce desligado (opt-in). Pareamento em
  três trancas — código temporário de 8 caracteres sem ambíguos
  (≈40 bits, expira em 5 min, uso único, um ativo por vez, rate limit
  por IP), aprovação explícita do operador principal com papel
  (completo/avançar/mensagens/leitura, padrão de menor privilégio) e
  sessão com expiração (1–12h) e revogação imediata. Token do
  dispositivo e código só como SHA-256 com segredo; cookie httpOnly
  `sameSite=lax` (`secure` sob HTTPS), checagem de origem nas
  mutações, todo comando validado por schema e conferido contra
  sessão/papel, idempotência + sequência contra avanço em dobro,
  comando expira em 20s na fila, estado refletido recortado pelo
  papel e auditoria quem/quando/o quê com retenção de 7 dias (sem
  IP/user-agent — LGPD mínima). Na nuvem, isolado por conta com login
  obrigatório; no servidor local sem banco, memória do processo com
  posse do operador por cookie (reiniciar revoga tudo). Sem código e
  sem aprovação, nenhum comando é aceito nem a frase é vista.
- **Transmissão (Fase 13):** a integração com OBS/vMix é por captura
  de janela/navegador na máquina da igreja — o LouvorPro **não guarda
  chave de transmissão** nem credencial de plataforma, e não fala com
  YouTube/Instagram/TikTok. A saída da live recebe um modelo isolado
  (mensagem do palco, histórico e resumo do remoto não têm campo para
  vazar; emergência/tela preta limpam a live), e guias de área segura
  e fundo de exemplo existem só na prévia do operador.

## Limites conhecidos (declarados, com fase para resolver)

| Limite | Risco | Fase |
| --- | --- | --- |
| Sem confirmação de e-mail | Conta criada com e-mail de outra pessoa | 16 |
| Sem recuperação de senha | Usuário trancado fora da conta; suporte manual | 16 |
| Rate limit em memória do processo, só por e-mail (o comentário no código diz IP+e-mail, mas a chave é só o e-mail) | Não vale entre instâncias; não freia ataque distribuído nem enumeração por IP | 1 (corrigir chave/comentário) e 17 (distribuído) |
| Cadastro responde 409 "já existe conta com este e-mail" | Permite enumerar e-mails cadastrados (o login não vaza, o cadastro vaza) | 16/17 |
| Sem headers de segurança (`next.config.ts` vazio: sem CSP, `X-Content-Type-Options`, `Referrer-Policy`, proteção contra iframe) | Endurecimento do navegador ausente | 1/17 |
| Sem token CSRF dedicado (mitigado por `sameSite=lax`) | Defesa em profundidade menor em requisições cross-site | 17 |
| Sessões expiradas não são limpas e não há tela de sessões ativas/revogação | Tokens mortos acumulam; usuário não revoga um aparelho perdido | 16 |
| Nuvem ainda não ligada | As práticas acima valem para o código; produção real ainda não foi exercitada | 15 |
| Sem CI nem auditoria automática de dependências | Vulnerabilidade em dependência pode passar despercebida | 21 (CI antecipado) e 17 |
| Dados locais em `localStorage` sem criptografia | Quem tem acesso ao navegador/computador lê músicas e preferências locais | Aceito no modo local; rever na 14/17 |
| Servidor local do remoto em HTTP na rede da igreja (cookie sem `secure`, posse por primeiro navegador que liga) | Quem está na rede local pode tentar parear (precisa do código vigente + aprovação) ou reivindicar a posse se ligar antes do operador | Aceito para rede local confiável, declarado no guia; nunca expor o servidor local na internet; HTTPS/proxy e endurecimento na 17 |
| Rate limit do remoto em memória do processo (pareamento/comandos) | Não vale entre instâncias serverless; adivinhação distribuída do código é freada pela entropia + expiração + aprovação, não só pelo limite | 17 (distribuído) |

## Direção

A Fase 17 do roadmap (`ROADMAP.md`) é a revisão completa OWASP/LGPD: headers
e CSP, rate limit distribuído, política de privacidade, exportação e exclusão
de dados, auditoria de dependências. Até lá, este documento é a fonte da
verdade sobre o que já existe e o que ainda não existe — sem inflar.
