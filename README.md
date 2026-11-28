# Chamada com os amigos

Voz, câmera e compartilhamento de tela com som, direto no navegador (WebRTC).
Funciona no computador e no celular.

## GitHub Pages (site no ar 24 horas)

O GitHub Pages só hospeda **arquivos de site**: ele não roda o servidor (contas, chamadas, chat). Por isso
o projeto tem duas partes, e as duas ficam no ar sem você fazer nada depois de configurar:

1. **O site** (pasta `docs`): vai para o GitHub Pages, que fica no ar 24 horas, de graça.
2. **O servidor** (`server.js`): continua no Render (seção abaixo). É ele que faz as chamadas funcionarem.

**Passo a passo**

1. Suba tudo para o GitHub (o repositório precisa ser **público** para o Pages ser grátis). Se ainda houver
   uma pasta `public` antiga no repositório, apague.
2. Coloque o servidor no Render e conecte o banco de dados (veja as seções abaixo). Anote o endereço do
   Render, por exemplo `https://chamada-amigos.onrender.com`.
3. No GitHub, abra o arquivo `docs/config.js`, clique em editar e troque `backend: ''` pelo endereço do
   Render: `backend: 'https://chamada-amigos.onrender.com'` (sem barra no final). Salve (Commit).
4. No GitHub: **Settings**, **Pages**, em **Source** escolha **Deploy from a branch**, branch **main**,
   pasta **/docs**, e salve. Em um ou dois minutos o site abre em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

**Manter o servidor acordado:** o Render gratuito dorme quando ninguém usa e leva cerca de 1 minuto para
acordar. Para ele ficar sempre acordado, crie um monitor gratuito (por exemplo no UptimeRobot ou no
cron-job.org) que abra `https://SEU-APP.onrender.com/healthz` a cada 5 minutos. Confira as regras atuais do
plano gratuito do Render. O site no Render continua funcionando também, é só abrir o endereço dele.

## Colocar no ar (GitHub + Render, grátis)

### 1. Enviar para o GitHub

1. Descompacte o zip no seu computador.
2. Crie uma conta em github.com e clique em **New repository**. Dê um nome
   (ex.: chamada-amigos) e crie.
3. Na página do repositório, clique em **uploading an existing file**.
4. Abra a pasta descompactada e arraste o CONTEÚDO dela (server.js,
   package.json, render.yaml, .gitignore, README.md e a pasta docs) para a página.
   Importante: o server.js precisa ficar na raiz do repositório, não dentro
   de uma subpasta.
5. Clique em **Commit changes**.

### 2. Publicar no Render

1. Crie uma conta em render.com (pode entrar com o GitHub).
2. Clique em **New → Blueprint** e selecione o repositório.
3. Confirme. O Render lê o render.yaml e configura tudo sozinho.
4. Em alguns minutos aparece o endereço do site, algo como
   https://chamada-amigos.onrender.com (já com HTTPS).
5. Abra no celular ou no computador, escolha um código de sala e envie o link
   para os amigos.

Se o Blueprint não aparecer, use **New → Web Service**, escolha o repositório e
preencha: Runtime Node, Build Command `npm install`, Start Command `npm start`,
plano Free.

## Transmitir o jogo com som (computador)

Ao clicar em **Compartilhar tela**, escolha:

- **Só a janela do jogo:** transmite o som só desse programa, então a **voz do Discord não vai junto**.
  Precisa do Chrome ou Edge **141 ou mais novo**, no computador. Escolha a janela do jogo e marque
  "Compartilhar áudio".
- **Tela inteira:** transmite todo o som do computador, inclusive o Discord. Marque "Compartilhar áudio do
  sistema". Se quiser tirar o Discord assim mesmo, nas configurações de voz do Discord escolha uma
  **saída de áudio diferente** da que o jogo usa.

A voz de quem está na chamada **deste site** nunca vai junto na transmissão. Jogos em "tela cheia exclusiva"
podem aparecer pretos: use "tela cheia sem bordas" (borderless) ou janela. Qualidade: até 1080p e 60 fps,
cerca de 4 Mbps por amigo.

## Supressão de ruído

Na tela de entrada e em **Perfil** (dentro da sala) há duas opções:

- **Padrão (do navegador):** o filtro de ruído que o próprio navegador oferece. Natural e leve.
- **Forte (corta ruído de fundo):** além do filtro do navegador, corta graves e agudos e fecha o microfone
  quando você não está falando (ventilador, teclado, fundo). Se cortar o começo das suas frases, volte para o Padrão.

A escolha fica guardada no aparelho e dá para trocar no meio da chamada.

## Microfone: escolher o certo

Na tela de entrada (e em **Perfil**, dentro da sala) há uma lista **Microfone** para escolher qual usar. A
barra verde mostra o som. Se passar uns 7 segundos sem som, aparece um aviso. No Windows, confira também em
Configurações, Privacidade e segurança, Microfone, se o navegador tem permissão.

## Anfitrião e remover pessoas

- Quem entra primeiro na sala é o **anfitrião**. Se ele sair, o próximo da fila assume.
- O anfitrião vê o botão **Remover da chamada** em cima do vídeo de cada pessoa.
- Quem foi removido não consegue voltar na mesma sala enquanto ela estiver aberta.
  Isso vale para o aparelho/navegador dele. Se a sala esvaziar, o bloqueio some.
- Para uma sala mais fechada, use um código difícil de adivinhar.

## Microfone: o que cada pessoa vê

Na tela de entrada há um quadro "Microfone" com o estado atual (Não liberado, Liberado,
Bloqueado, Não encontrado, Em uso) e um botão **Permitir microfone**. Ao tocar, o
navegador abre a janela de permissão: é só tocar em **Permitir**. Depois, uma barra
mostra o som da voz, então dá para confirmar que está funcionando antes de entrar.

Se alguém não consegue liberar:

- **Aviso "Abra no navegador":** o link foi aberto dentro do Instagram, Facebook, TikTok
  etc. Esses apps bloqueiam o microfone. A pessoa deve abrir no Chrome (Android) ou
  no Safari (iPhone). Há um botão para copiar o link.
- **Estado "Bloqueado":** a pessoa tocou em "Bloquear" antes. O quadro mostra os passos
  certos para o aparelho dela (iPhone, Android ou computador) para liberar de novo.
- **Estado "Endereço inseguro":** o site precisa abrir com https://.
- **Dentro da sala:** quem entrou sem microfone vê um aviso e o botão **Liberar
  microfone**, sem precisar sair e entrar de novo.

## Menu de cada pessoa (todos usam)

Clique com o **botão direito** no quadro de alguém (no celular, **segure o dedo**) para:
ajustar o volume do microfone dela (0 a 200%), silenciar ou ativar o som dela, e, se você
for o anfitrião, remover da chamada. No quadro de uma tela compartilhada, o menu controla
o volume do som da tela. Volume e silenciar valem só para quem fez (cada um ouve do seu jeito).
Quem é removido some na hora do quadro de todos.

## Remover, expulsar, perfil e chat

- **Remover da chamada:** a pessoa sai e pode entrar de novo.
- **Expulsar:** a pessoa não consegue mais entrar naquela sala (bloqueio pelo aparelho e pela
  rede). O bloqueio dura enquanto a sala existir: se todo mundo sair e a sala esvaziar, ele some.
- **Meu perfil:** foto e biografia ficam guardadas no próprio aparelho, sem cadastro. Aparecem
  no lugar da inicial quando a câmera está desligada. Botão direito (ou segurar) em alguém: Ver perfil.
- **Chat:** o botão Chat tem a conversa aberta da sala (os últimos 50 recados ficam para quem entra
  depois) e conversas privadas com cada pessoa, que não ficam guardadas.

## Tela inicial

À esquerda ficam sua conta, os **grupos** (com contador de mensagens novas), os pedidos de amizade e os
**amigos** (com bolinha verde quando estão online). À direita, o chat do grupo escolhido ou o formulário
para entrar em uma chamada. No celular, a lista ocupa a tela e abrir um grupo ou a chamada leva para uma
tela cheia, com botão de voltar.

## Contas, amigos e grupos (banco de dados)

Quem usa cria uma conta só com **nome de usuário único e senha**. O **e-mail é opcional** e não há código
de verificação: se a pessoa informar o e-mail, ela também pode entrar com ele no lugar do usuário. Como o
e-mail não é confirmado, o site não envia nada e não dá para recuperar a senha por ele. A conta guarda
perfil (nome, foto, biografia), amigos, grupos e o histórico de mensagens, e funciona de qualquer celular
ou computador.

- **Amigos:** adicione pelo nome de usuário (botão +) ou na chamada (botão direito, ou segurar o dedo,
  "Adicionar como amigo"). O outro aceita na lista. Amigos online aparecem com a bolinha verde e dá para
  **convidar** para a sala em que você está.
- **Grupos de mensagens:** crie um grupo (botão +), toque nele para conversar. É um chat de texto
  permanente, que funciona fora da chamada. Dentro do chat você adiciona amigos e vê quem é membro e quem
  está online. O botão **Chamada do grupo** abre a chamada de voz e vídeo do grupo, e o chat da chamada é
  o mesmo. **Copiar convite** (na chamada, em Amigos) manda o link para quem ainda não está no grupo.
- **Expulsar** vale para a conta da pessoa, para o aparelho e para a rede dela.

### 1. Ligar o banco de dados (Postgres gratuito)

Sem banco, o site funciona, mas contas e grupos somem toda vez que o servidor reinicia (é por isso que o
cadastro "não salva"). A tela de entrada avisa quando o banco não está conectado.

1. Crie uma conta em neon.tech, crie um projeto e copie o **endereço de conexão** (começa com `postgresql://`).
   No Supabase, use o endereço do "Session pooler", que funciona no Render.
2. No Render: seu serviço, **Environment**, **Add Environment Variable**: nome `DATABASE_URL`, valor o endereço.
3. Salve. O Render reinicia sozinho e o site cria as tabelas na primeira vez. No **Logs** deve aparecer
   "Banco: Postgres".

## iPhone

No iPhone (Safari, Brave e outros) o som dos outros toca por elementos de áudio. Lá o controle de volume
por pessoa não funciona (limite do iOS); o Silenciar funciona.

## Quem está falando

Cada quadro tem uma **barra verde** na parte de baixo que cresce com o volume da voz, e uma borda verde
quando a pessoa está falando. Quem está com o microfone silenciado não mostra a barra.
Cada pessoa mede o próprio microfone e avisa a sala, então todos veem a barra de todos, em qualquer navegador.

## Música da sala

Quando alguém coloca um vídeo ou música, abre na chamada um **quadro grande com o vídeo**, igual ao da
transmissão de tela, para todos que estão ouvindo (botão de tela cheia no canto). O painel Música
continua servindo para a fila e os controles.

O botão **Música** abre o painel. Qualquer pessoa cola um link do YouTube (música ou playlist),
pausa, toca, troca de faixa ou tira da fila, e todos veem a mesma fila. A música e os vídeos tocam automaticamente para todos na sala (cada aparelho toca a sua cópia).
Quem quiser pode clicar em **Parar de ouvir** só para si. O volume é individual.
Também aceita links do **Spotify** (música, álbum ou playlist). O Spotify toca em um player
dele dentro do painel: quem está logado no Spotify nesse navegador ouve a música inteira; sem
login, o Spotify limita a prévias de 30 segundos. O volume do Spotify é o do aparelho. Dentro de uma playlist do YouTube, cada
aparelho avança sozinho para a próxima faixa.

## Dicas

- No plano grátis o Render "dorme" quando ninguém usa. O primeiro acesso do dia
  pode levar cerca de um minuto.
- Microfone, câmera e tela só funcionam em HTTPS. O Render já entrega isso.
- Compartilhar tela só funciona no computador (Chrome ou Edge). Na janela de
  escolha, marque "Compartilhar áudio".
- Celular: use o Chrome (Android) ou o Safari (iPhone) e toque em "Permitir"
  quando pedir o microfone. Evite abrir o link dentro do Instagram ou do WhatsApp.
- Limite de 8 pessoas por sala (MAX_PEOPLE no server.js).
- Se alguém não conseguir conectar (rede muito restrita), adicione um servidor
  TURN na lista ICE do docs/index.html.

## Testar no seu computador antes

    npm install
    npm start

Abra http://localhost:3000 em duas abas.
