# Aplicativo Windows (Tauri) — LouvorPro

Fase 20 da evolução, decisão **D29** (`docs/DECISIONS.md`). O
LouvorPro como programa instalável no Windows da igreja: o **mesmo**
front-end da web dentro de uma casca nativa leve (Tauri v2 +
WebView2), **modo local completo e offline** — biblioteca, plano do
culto, Bíblia, temas, saídas de projeção e backup funcionam sem
internet e sem servidor.

> Estado honesto: implementado e validado no que dá para validar sem
> Windows (exportação estática provada, testes, ícones gerados). O
> instalador, o WebView2, múltiplos monitores e o desempenho **ainda
> não foram homologados num Windows real** — o checklist está no fim
> deste guia e é o critério de aceite da fase. O código Rust foi
> escrito pela API do Tauri v2, sem compilar neste ambiente (sem
> cargo/rustc aqui).

## Arquitetura

```
┌─ Aplicativo Windows (Tauri v2) ──────────────────────────────┐
│  Janela do operador (label "main")                           │
│    └─ front estático (out/) no WebView2                      │
│  Janelas das saídas (label "projecao-main|stage|stream|      │
│    mobile") — /projecao[/palco|/transmissao|/celular]        │
│  Canal operador ↔ saídas: eventos do Tauri + BroadcastChannel│
│    + localStorage (reserva), mensagens validadas e com seq   │
│  Dados locais: perfil do WebView2 (localStorage/IndexedDB)   │
│  Nativo mínimo: janelas/monitores, diálogo de arquivo,       │
│    atalhos globais opt-in, instância única                   │
└──────────────────────────────────────────────────────────────┘
        │ (só quando a nuvem existir e for configurada)
        ▼  NEXT_PUBLIC_LOUVORPRO_API_BASE → /api/* remotas
   Conta · sincronização · equipe · controle remoto
```

- **Um código só.** `LOUVORPRO_DESKTOP=1` no `next.config.ts` troca
  o build para exportação estática (`output: "export"`,
  `trailingSlash`, imagens sem otimizador). Sem a variável, o build
  web é idêntico ao de sempre — servidor, headers de segurança e
  rotas `/api/*` intactos. A web não regride para o desktop existir.
- **Sem servidor local.** `scripts/desktop-front.mjs`
  (`npm run desktop:front`) monta uma cópia temporária do fonte
  **excluindo `app/api/**` e `proxy.ts`**, reaproveita o
  `node_modules`, roda o build estático e entrega `out/` (o
  `frontendDist` do Tauri). Nada é apagado no repositório; a cópia
  (`.desktop-front/`) é limpa ao final e ignorada pelo git. Único
  ajuste dentro da cópia: `/privacidade` perde o `force-dynamic`
  (sem servidor, o canal do encarregado é declarado não
  configurado, como já acontece sem as variáveis). Página nova com
  `force-dynamic` faz o script falhar alto, em vez de gerar desktop
  quebrado em silêncio.
- **Adaptador de plataforma** (`lib/platform/desktop.ts`, lógica
  pura em `lib/desktop.ts`): detecção da casca
  (`__TAURI_INTERNALS__`), janelas nativas das saídas, monitores,
  diálogos de arquivo e atalhos globais — tudo com import dinâmico.
  Na web nenhum código do Tauri é carregado e o comportamento atual
  (window.open, download pelo navegador, input de arquivo) continua
  exatamente como era.
- **Canal entre janelas.** BroadcastChannel entre WebViews
  separados não é garantia da plataforma, então no desktop o
  adaptador de canal (`lib/platform/channel.ts`) publica/assina
  **também** por eventos do Tauri, que atravessam janelas por
  construção. Os dois transportes juntos são seguros: as mensagens
  são validadas e deduplicadas por `seq`/sessão/`originId`, e a
  reserva por `localStorage` continua. Confirmar no Windows real é
  o item nº 1 da homologação.
- **Service worker desligado no desktop**: os arquivos já moram no
  computador e a atualização é do instalador; SW só serviria versão
  velha depois de atualizar o app.
- **Instância única**: abrir o LouvorPro de novo foca o operador já
  aberto (dois operadores brigariam pela projeção).
- **Sem comando nativo customizado**: a casca Rust
  (`src-tauri/src/lib.rs`) só registra os plugins oficiais
  (single-instance, dialog, fs, global-shortcut). Nenhuma regra de
  negócio mora no Rust.

## Janelas, monitores e projeção

- Cada saída é uma **janela nativa** própria (telão, palco,
  transmissão, celular), com o mesmo conteúdo ao vivo da web.
- **Detectar telas** no painel de saídas lista os monitores nativos
  (sem permissão de navegador). "Abrir telão nesta tela" posiciona a
  janela naquele monitor e entra em **tela cheia** nele.
- Abrir uma saída sem escolher tela: com monitor secundário
  (projetor/TV), abre em tela cheia nele; com um monitor só, abre em
  janela comum sem esconder o operador. Posição/tamanho lembrados
  continuam valendo.
- **Fechar** uma saída (botão no painel ou fechar a janela) nunca
  derruba o operador; reabrir volta ao conteúdo atual sozinho
  (handshake/presença das Fases 4/7).
- Atalhos globais **opcionais, desligados por padrão** (ajustes do
  operador → "Atalhos globais do aplicativo Windows"): Ctrl+Alt+→/←
  avançar/voltar, Ctrl+Alt+P tela preta, Ctrl+Alt+E emergência —
  funcionam com outra janela em foco e não conflitam com os atalhos
  do operador (teclas sem modificador; Ctrl+K segue da Bíblia).
  Ligar é opt-in porque atalho global toma a combinação dos outros
  programas enquanto o LouvorPro estiver aberto.

## Backup e arquivos

- **Exportar/importar backup** (e as exportações parciais do painel
  de backup) usam o diálogo nativo **Salvar como / Abrir** do
  Windows. O acesso ao disco é o mínimo possível: só o arquivo que
  o operador escolheu no diálogo pode ser lido/escrito (o plugin de
  diálogo concede o escopo daquele caminho; não há acesso livre ao
  disco — ver permissões abaixo).
- As demais exportações/importações (biblioteca, plano, temas,
  Bíblia, logo) seguem pelo caminho web dentro do aplicativo por
  enquanto; ligar o diálogo nativo nelas é o mesmo adaptador, fica
  como refinamento declarado, não como promessa escondida.

## Conta, sincronização, equipe e remoto no desktop

O desktop é **modo local declarado** quando a nuvem não está
configurada. A conta da nuvem sincroniza dados entre computadores,
mas não é necessária para usar o app. O painel mostra o estado
"Neste computador", oferece backup e explica a diferença.
O controle remoto e a leitura de letras no celular usam um servidor
local integrado, ativado pela interface do operador, independente
de internet ou nuvem. Veja [Rede local no Windows](LAN.md).

O caminho quando a nuvem existir:

1. Compilar o front desktop com
   `NEXT_PUBLIC_LOUVORPRO_API_BASE=https://<endereço-da-nuvem>`
   (endereço público, sem segredo; ver `.env.example`). Todas as
   chamadas `/api/*` do cliente já passam por `lib/platform/api.ts`.
2. Adicionar **a origem exata** dessa API ao `connect-src` de
   `src-tauri/tauri.conf.json` (hoje só `'self'` + `ipc:` — nenhuma
   rede arbitrária). O script de build avisa quando a base está
   definida.
3. **Desenhar a sessão cross-origin** (o limite real): a sessão da
   web é cookie httpOnly `sameSite=lax` pensado para a mesma
   origem; ela **não atravessa automaticamente** para o desktop.
   As opções honestas são CORS restrito à origem do aplicativo com
   cookie `SameSite=None; Secure` (e revisão de CSRF) ou token de
   dispositivo próprio do desktop. Isso é decisão de segurança para
   quando a nuvem ligar — não foi improvisado nesta fase.

## Onde moram os dados no Windows

- **Dados do app** (músicas, cultos, temas, preferências, Bíblia,
  pontos de restauração, fila offline): perfil do WebView2 em
  `%LOCALAPPDATA%\app.louvorpro.desktop\` (localStorage/IndexedDB da
  origem do aplicativo). Atualizar o programa **não apaga** esses
  dados; desinstalar pelo Windows pode remover a pasta conforme a
  opção do desinstalador — exporte backup antes de trocar de
  computador, como na web.
- **Identifier** `app.louvorpro.desktop` (reverse-DNS, em
  `tauri.conf.json`): é a identidade do aplicativo e a chave da
  pasta de dados. **Trocar depois orfana os dados locais** das
  instalações existentes — por isso ele nasce estável e documentado.
- **Backup** continua sendo o arquivo JSON da Fase 19, guardado onde
  o operador escolher (pendrive/nuvem pessoal). É ele que atravessa
  computador, navegador e aplicativo.

## Segurança e permissões

Permissões nativas mínimas por janela (`src-tauri/capabilities/`,
conferidas por teste):

| Janela | Pode | Não pode |
| --- | --- | --- |
| Operador (`main`) | criar/focar/fechar saídas, listar monitores, diálogo abrir/salvar, ler/escrever **texto** no arquivo escolhido, atalhos globais opt-in, canal de eventos | shell, acesso livre ao disco, rede arbitrária |
| Projeção (`projecao-*`) | só o canal de eventos com o operador | diálogo, arquivos, atalhos, criar janela — a tela da congregação não tem poder sobre o computador |

- **CSP** restritiva em `tauri.conf.json`, espelhando a da web
  (Fase 17): scripts/estilos do próprio app, mídia http(s)
  informada pelo operador (fundo de tema/plano), `connect-src`
  `'self'` + `ipc:` + `https://api.vagalume.com.br` e
  `https://lrclib.net` nomeados (busca de música online, D32 —
  únicas APIs remotas; chave do Vagalume só no aparelho),
  `object-src 'none'`, sem `unsafe-eval`. A `devCsp` mais aberta
  vale só para o `desktop:dev` com HMR local.
- Nenhuma credencial no código, nenhum endpoint inventado, nenhum
  serviço contratado. `npm audit` segue 403 neste ambiente
  (declarado desde as fases anteriores).

## Instalar na igreja (operador)

Requisitos: **Windows 10 ou 11** (64 bits). O WebView2 (motor do
Edge) já vem no Windows 11 e na maioria dos Windows 10 atualizados;
se faltar, o instalador baixa o componente oficial da Microsoft —
**essa primeira instalação pode precisar de internet**. Depois de
instalado, o culto roda 100% offline.

1. Receba o instalador (`LouvorPro_<versão>_x64-setup.exe`, NSIS) ou
   o `.msi` de quem compilou (passo a passo abaixo).
2. Execute. A instalação é **por usuário** (sem pedir senha de
   administrador) e o instalador fala português (pt-BR).
3. Sem assinatura digital (ver abaixo), o Windows SmartScreen pode
   mostrar "O Windows protegeu o computador": **Mais informações →
   Executar assim mesmo**. Só faça isso com o instalador recebido
   de fonte confiável (o David/a equipe), nunca de link aleatório.
4. Abra o LouvorPro, conecte o projetor/TV como segunda tela
   (Win+P → Estender), no painel de saídas use **Detectar telas** e
   abra o telão no monitor do projetor.
5. Traga os dados de outro computador pelo **backup** (Músicas →
   Backup e recuperação → Importar backup…), conferindo a
   pré-visualização antes de mesclar.

## Compilar o instalador (David)

Pré-requisitos na máquina Windows de build:

- Node.js 20+ e o repositório com `npm install`;
- **Rust stable** (rustup, toolchain MSVC) e **Microsoft C++ Build
  Tools** (workload "Desenvolvimento para desktop com C++");
- WebView2 Runtime (para rodar/testar; o instalador cuida do resto).

```powershell
npm install
npm run desktop:build
```

Isso encadeia: ícones gerados da marca (`tauri icon
public/icons/icon.svg` → `src-tauri/icons/`, fora do git) → front
estático (`desktop:front`, via `beforeBuildCommand`) → `tauri
build`. Saída em `src-tauri/target/release/bundle/`:

- `nsis/LouvorPro_<versão>_x64-setup.exe` — instalador recomendado
  para a igreja (por usuário, pt-BR);
- `msi/LouvorPro_<versão>_x64_pt-BR.msi` — alternativa para
  instalação gerenciada.

Para desenvolver a casca: `npm run desktop:dev` (sobe o Next em
`localhost:3000` e abre a janela nativa apontando para ele; as
rotas de API existem nesse modo de desenvolvimento, diferente do
instalador). Só o front estático, sem Rust: `npm run desktop:front`
(gera `out/`, servível por qualquer servidor de arquivos para
conferir rotas).

Versão do aplicativo: `package.json`, `tauri.conf.json` e
`Cargo.toml` andam juntas (teste reprova divergência). Subir a
versão é editar os três no mesmo PR.

### WebView2 no instalador: o trade-off

Configurado `downloadBootstrapper`: instalador pequeno, baixa o
WebView2 da Microsoft na instalação se ele faltar (precisa de
internet nesse momento). Alternativas declaradas, sem custo de
licença: `embedBootstrapper` (embute o instalador do WebView2,
~2 MB a mais, ainda baixa o runtime) e `offlineInstaller` (embute
o runtime inteiro, instalador ~150 MB maior, instala sem internet —
o caminho para pendrive em igreja sem rede, se um dia fizer
sentido). Trocar é uma linha em `tauri.conf.json`
(`bundle.windows.webviewInstallMode`).

## Atualização e assinatura (futuro, com custo declarado)

- **Sem updater publicado e sem endpoint inventado.** Atualizar hoje
  é instalar a versão nova por cima (dados preservados — conferir
  na homologação). O desenho futuro do atualizador do Tauri exige:
  endpoint de atualização hospedado, artefatos assinados com chave
  do projeto, verificação de assinatura no cliente e **consentimento
  do operador fora do culto** (nunca atualizar no meio do serviço,
  mesmo princípio do PWA na Fase 14).
- **Assinatura de código (Authenticode)** é o que tira o aviso do
  SmartScreen e o "editor desconhecido". Certificado de assinatura
  é **despesa recorrente** (autoridade certificadora) — decisão do
  David, não tomada nesta fase. Sem assinatura o app funciona; o
  custo é o atrito do aviso na primeira instalação.
- Loja (Microsoft Store) também não foi contratada nem prometida.

## CI Windows futuro

Quando houver permissão de workflows no GitHub (hoje o
`.github/workflows/ci.yml` existe local e não sobe), o job Windows
seria, em `windows-latest`: checkout → Node 20 → Rust stable MSVC →
`npm ci` → `npm test`/`lint`/`typecheck` → `npm run desktop:build`
→ publicar os artefatos NSIS/MSI do job para download/conferência.
Nenhum arquivo de workflow novo foi criado nesta fase; este
parágrafo é o desenho, não a automação.

## Limites declarados desta fase

- Sem Windows/Rust no ambiente de implementação: instalador,
  WebView2, múltiplos monitores, tela cheia real, áudio da mesa no
  aplicativo, desempenho e assinatura **não validados**. Rust
  escrito pela API do Tauri v2, sem compilar.
- Conta/sync/equipe/remoto no desktop dependem da nuvem + desenho
  de sessão cross-origin (acima). Hoje, modo local declarado.
- Diálogo nativo ligado no caminho de backup; demais
  importações/exportações seguem pelo caminho web no aplicativo.
- Sem updater, sem assinatura, sem loja (custos/decisões do David).
- `npm audit` 403 neste ambiente; dependências novas são os pacotes
  oficiais `@tauri-apps/*` (api, cli, dialog, fs, global-shortcut).

## Checklist de homologação em Windows real

Critério de aceite da fase — rodar num Windows comum da igreja,
antes de considerar a Fase 20 concluída:

- [ ] Compilar com `npm run desktop:build` (anotar erros de Rust/
      permissão se houver — capabilities são validadas na
      compilação) e guardar os instaladores gerados.
- [ ] Instalar o NSIS num usuário comum (sem admin), com e sem
      WebView2 prévio; anotar o comportamento do SmartScreen.
- [ ] Abrir o app: operador carrega offline (desligar o Wi-Fi),
      biblioteca/culto/Bíblia/temas presentes, aviso de modo local
      no painel de conta, nenhum erro de rede na tela.
- [ ] **Sincronização operador ↔ projeção** (item crítico): abrir o
      telão, avançar frases, trocar tema, emergência/preta/logo,
      versículo — tudo reflete na hora; fechar e reabrir a projeção
      volta ao conteúdo atual; indicador de conexão honesto.
- [ ] Segundo monitor/projetor real: Detectar telas lista os
      monitores, telão abre em tela cheia no projetor, operador
      continua utilizável, escala do Windows em 125%/150% não corta
      a letra.
- [ ] Saídas palco/transmissão/celular abrem e fecham sem derrubar
      o operador; fechar o operador fecha o aplicativo inteiro.
- [ ] Backup: exportar pelo diálogo nativo (pendrive), importar de
      volta conferindo a pré-visualização; cancelar o diálogo não
      mostra erro.
- [ ] Áudio da mesa/microfone: detector de batida reage no
      aplicativo como no navegador (permissão de microfone do
      WebView2 incluída).
- [ ] Atalhos globais: ligar nos ajustes, avançar com outra janela
      em foco; desligar e confirmar que a combinação volta aos
      outros programas.
- [ ] **Culto simulado de 2h offline**: operar o plano inteiro sem
      internet, sem travar, sem vazamento visível de memória, letra
      fluida no computador modesto.
- [ ] Atualizar por cima com versão nova: dados, preferências e
      pontos de restauração preservados; backup exportado antes,
      por segurança.
- [ ] Abrir o LouvorPro uma segunda vez com ele já aberto: foca o
      operador existente, não abre outro.
