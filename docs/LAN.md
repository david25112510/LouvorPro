# Rede local no aplicativo Windows

## Como usar

1. Abra o LouvorPro instalado no computador da igreja. Conecte-o à mesma
   rede Wi-Fi/lan privada dos celulares; **internet não é necessária**.
2. No operador, em **Controle remoto**, clique em **Ativar rede local —
   controle remoto**. O LouvorPro inicia o servidor interno e mostra o
   endereço HTTP e o QR. Aponte a câmera do celular para o QR, gere um
   código de pareamento (uso único), digite-o no celular e aprove o aparelho
   no operador, escolhendo o papel.
3. Em **Letra no celular**, clique em **Ativar rede local — letra no
   celular**. Mostre o QR à congregação. Pode exigir código curto, exibir
   cifra da frase atual e mostrar o QR no telão entre músicas. Esse painel
   é exclusivamente leitura: nunca concede controle remoto.
4. Desligue os painéis quando terminar. Desligar o remoto revoga todos os
   aparelhos imediatamente; desligar a letra corta a leitura. Se ambos
   estiverem desligados, fecha a porta. Fechar a janela principal também
   encerra o servidor. Na próxima abertura o pareamento/código é novo.

Se o Windows Firewall perguntar, permita o **LouvorPro apenas em redes
privadas**, nunca em redes públicas. Não há alteração automática do
firewall, UPnP, abertura de roteador, transmissão externa ou serviço na
nuvem. A conta/sincronização web são independentes da LAN.

Se um celular não conectar, confira se está usando o mesmo Wi-Fi (redes
de convidados podem isolar dispositivos), se o PC está acordado, se o
firewall local permite o LouvorPro na rede privada e se o endereço QR
ainda é o atual. Em ambiente com múltiplos adaptadores/VPN, use a rede
local principal do computador e refaça a ativação se o IP mudar. A
conexão LAN utiliza IPv4 privado; a porta padrão é 49231 e uma livre será
selecionada automaticamente caso a padrão esteja em uso.

## Arquitetura e limites

- HTTP local (sem TLS): sessões são pareadas, temporárias, de privilégio
  mínimo, revogáveis; cookies HttpOnly/SameSite Strict e token aleatório
  não estão no QR/URL. **A rede deve ser confiável**, pois HTTP em rede
  local não protege contra alguém que consiga interceptar tráfego.
- O servidor Rust somente se vincula a uma interface IPv4 privada,
  verifica subrede, Host e Origin dos pedidos escritos, limita tamanho,
  concorrência e espera; serve exclusivamente páginas móveis/arquivos
  estáticos e rotas públicas de leitura/pareamento/comando. Não existe
  rota HTTP administrativa (aprovação, geração de códigos, configuração).
- Operador usa IPC exclusivamente na janela principal. A sessão local
  vive em memória do WebView, com os mesmos schemas e regras da web
  (papéis, dedup/sequência, validade, fila, revogação, rate limit,
  auditoria efêmera). O estado refletido é publicado pelo operador; só
  ele aplica o comando pelos mesmos caminhos dos botões. A letra pública
  só contém os campos permitidos pela lista branca, sem biblioteca,
  plano, conta, mensagem de palco ou arquivo de mídia.
- Perda do heartbeat torna o estado indisponível; o listener expira
  sozinho. Nenhuma sessão anterior é reutilizada no próximo culto.
  O app/saídas locais continuam funcionando sem a rede.
- Navegadores de celular em HTTP privado nem sempre oferecem wake lock,
  service worker ou crypto.randomUUID. O fluxo não depende desses
  recursos; as páginas móveis usam polling da própria origem e fallback
  de ID já existente, sem confundir offline desktop e nuvem.

## Homologação física

Em um Windows com o instalador atualizado, usar dois celulares na
mesma Wi-Fi com dados móveis desligados. Verificar: QR e página abre,
pareamento pendente não comanda, aprovação permite só as ações do
papel, avanço/volta repercute no telão, letra acompanha a frase, mudança
de código revoga leitores, revogação e desligar cortam acesso, fechar a
main encerra o listener, reiniciar não herda pareamento, rede visitante
separada não alcança. Confirmar também projeção/retorno local com a
rede desconectada. Registrar resultado e a política de firewall do PC.
