# Contribuindo com o LouvorPro

O LouvorPro é o app de projeção de louvor da igreja do David, construído para
virar produto. O fluxo abaixo vale para qualquer pessoa (ou agente) mexendo no
código — inclusive para o próprio David.

## Fluxo de trabalho

1. **Nunca commitar direto na `main`.** Crie uma branch a partir da `main`
   com nome descritivo: `feature/...`, `fix/...`, `docs/...`, `refactor/...`.
2. Faça a mudança em commits pequenos e revisáveis, com mensagem em português
   dizendo o que muda e por quê.
3. Abra um **pull request** descrevendo: o que foi feito, como foi verificado
   (comandos rodados e resultado), riscos e o que ficou de fora.
4. **Merge só com aprovação do David.** Sem aprovação explícita, o PR espera.
5. Nada de despesa, deploy em produção ou alteração em banco real sem
   autorização explícita para aquela ação.
6. Atualize o `CHANGELOG.md` (seção "Não publicado") em toda mudança que o
   usuário percebe, e a documentação afetada no mesmo PR.

## Verificação obrigatória antes do PR

```bash
npm test           # testes unitários (node:test via tsx)
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run build      # build de produção (roda prisma generate)
```

Os quatro precisam passar. Se a mudança corrige um bug, inclua um teste de
regressão que falha sem a correção (ver `docs/TESTING.md`). Se algo não pôde
ser verificado (ex.: microfone real, segundo monitor), declare isso no PR em
vez de afirmar que funciona.

## Convenções

- **Idioma:** interface, mensagens ao usuário, documentação e comentários em
  português brasileiro. Nomes de código podem ser em inglês quando já for o
  padrão do arquivo; consistência local vence preferência pessoal.
- **TypeScript estrito:** sem `any` novo sem justificativa no PR; tipos do
  domínio em `lib/types.ts` (e, após a Fase 2, nos módulos de domínio).
- **Lógica pura separada da tela:** regra de negócio em `lib/` com teste;
  componente cuida de apresentação e interação. É o padrão de `lib/lyrics.ts`,
  `lib/bible.ts` e `lib/sync.ts` — siga-o.
- **Validação na borda:** toda entrada da API passa por schema zod em
  `lib/server/validation.ts`; toda consulta de dados filtra pelo usuário da
  sessão.
- **Offline é requisito:** nenhuma funcionalidade do culto pode depender de
  internet para funcionar na hora. Se precisa de rede, precisa de reserva
  local e de estado visível para o operador.
- **Computador modesto é requisito:** animação leve (transform/opacity),
  respeito a `prefers-reduced-motion`, nada de biblioteca pesada sem
  justificativa.
- **Acessibilidade:** controles operáveis por teclado, foco visível, rótulos
  (`aria-label`) em botões só com ícone.

## Segredos e dados

- **Nunca commitar `.env`** nem qualquer segredo, token ou connection string
  real. O repositório só tem `.env.example` com valores fictícios; se um
  segredo vazar num commit, avise o David na hora para rotacionar — apagar o
  arquivo depois não basta.
- Não commitar dados reais de igreja (letras cadastradas, contas, backups)
  nem dumps de banco.

## Direitos autorais — regra inegociável

- **Não copiar concorrentes:** funcionalidades podem ser inspiradas em
  produtos como Lyric Pro, Holyrics ou FreeShow; código, temas, artes, textos
  de marketing e identidade visual, não. Temas e artes do LouvorPro são
  originais. Nada de fork de código GPL (ex.: FreeShow) — obrigaria abrir o
  código do produto inteiro (ver `docs/DECISIONS.md`).
- **Não embutir letras protegidas:** o produto não distribui letras de
  músicas; cada igreja cadastra as que já utiliza. Exemplos no código e nos
  testes são textos originais.
- **Bíblia só com licença compatível:** o texto embutido é o da Bíblia Livre
  (BLIVRE, CC BY 3.0 BR) e o crédito precisa continuar visível na tela.
  Traduções modernas protegidas (NVI, ARA, ARC, NAA, NTLH, NVT etc.) não são
  embutidas nem baixadas.

## Rodando localmente

Pré-requisito: Node.js 20 ou mais novo.

```bash
npm install
npm run dev   # http://localhost:3000 — modo local, sem banco
```

Para testar conta/nuvem, copie `.env.example` para `.env`, preencha
`DATABASE_URL`, `DIRECT_URL` e `SESSION_SECRET` e rode `npm run db:migrate`
(passo a passo completo no README). Nunca aponte o `.env` local para o banco
de produção sem autorização explícita.

## Documentação do projeto

- `ROADMAP.md` — as 22 fases da evolução e critérios de aceite.
- `docs/ARCHITECTURE.md` — como o sistema é hoje e para onde vai.
- `docs/DECISIONS.md` — decisões estruturais e o porquê.
- `docs/TESTING.md` — testes atuais e estratégia.
- `docs/AUDITORIA-FASE-1.md` — auditoria inicial e backlog priorizado.
- `SECURITY.md` — práticas e limites de segurança; como reportar falha.
