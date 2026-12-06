# BiaCraft

*Construa o seu mundo, bloco por bloco* — jogo de blocos (voxel) em primeira pessoa com visual realista, feito com Three.js.

## Como rodar

```bash
npm install
npm run dev
```

Abra o endereço mostrado (ex.: http://localhost:5173) no Chrome ou Firefox.

## Controles

| Tecla | Ação |
|---|---|
| W A S D | mover |
| Espaço | pular / nadar |
| Shift | correr (voando: descer) |
| F | ligar/desligar voo |
| Clique esquerdo (segurar) | quebrar bloco |
| Clique direito | colocar bloco / abrir a mesa de trabalho / comer (segurar) |
| Clique do meio | copiar o bloco mirado |
| 1–9 / roda do mouse | escolher bloco |
| E | abrir/fechar inventário |
| V | trocar câmera: primeira pessoa → por trás → de frente |
| T | avançar a hora · P pausar o tempo (só sozinho) |
| M | minimapa: pequeno → grande → escondido |
| J | lista de missões · H esconde o painel de missões |
| B | marcar este lugar no mapa (perto de um marcador: apaga) |
| G | acenar |
| Enter ou / | chat e comandos (`/ajuda`) |
| F3 | informações (FPS, posição) |
| Esc | menu e opções |

## Tablet e celular (toque)

Em telas de toque o jogo liga sozinho os controles na tela (no computador, para testar com o mouse, abra com `?touch=1`
no endereço). Ao tocar em **Jogar** ele entra em tela cheia.

| Controle | Ação |
|---|---|
| Arrastar na metade esquerda | joystick: andar (pouco = devagar) |
| Arrastar no resto da tela | olhar em volta |
| ⛏️ (segurar) | quebrar bloco / bater em animal |
| 🧱 (tocar ou segurar) | colocar bloco / abrir mesa, fornalha, baú / comer (segurar) |
| ⬆️ | pular / nadar / subir voando · ⬇️ descer voando |
| Barra de baixo | tocar para escolher o bloco |
| ☰ 🎒 🕊️ 🏃 🎥 💬 | menu, inventário, voar, correr, câmera, chat |

No tablet o jogo começa mais leve (sem sombras e sem brilho, distância menor); dá para ligar no menu.

## Estrutura

- `src/textures.js` — texturas PBR procedurais (cor, normal map, rugosidade)
- `src/world.js` — geração do terreno, cavernas, árvores, chunks e malhas com oclusão de ambiente
- `src/sky.js` — céu com nuvens, ciclo dia/noite, sol, lua, estrelas, sombras e neblina
- `src/player.js` — física e controles em primeira pessoa
- `src/materials.js` — materiais (água animada, folhas balançando ao vento)
- `src/audio.js` — sons sintetizados (passos por tipo de chão, quebrar, colocar, água, vento, pássaros)
- `src/inventory.js` — inventário (36 espaços, pilhas de 64, modo criativo), receitas e fabricação
- `src/items.js` — itens e ferramentas, tempo de mineração
- `src/icons.js` — ícones dos blocos e itens
- `src/hand.js` — mão em primeira pessoa
- `src/character.js` — corpo do jogador (visão em terceira pessoa)
- `src/mobs.js` — animais: modelos, IA, física e sons
- `src/touch.js` — controles de toque (joystick, olhar, botões)
- `src/main.js` — renderização, pós-processamento, HUD e interação

## Vida e fome

Acima da barra rápida ficam os corações (vida) e as coxinhas (fome). Andar, correr, pular, minerar e bater gastam fome;
correr gasta bem mais. Com a fome alta a vida se regenera; com a fome zerada você perde vida até sobrar meio coração.
Com 3 coxinhas ou menos não dá para correr. Para comer, segure o botão direito com **carne crua** na mão (recupera 2 coxinhas).
No modo criativo não há fome.

## Tipos de mundo

No menu (Esc) escolha **Tipo de mundo**: Normal, Planície com natureza (plana, bosques e flores), Deserto plano
(dunas, cactos, oásis) ou Montanhas. Cada tipo tem seu próprio save.

## Rio de Janeiro (relevo real)

No tipo de mundo **"Rio de Janeiro (relevo real)"** o terreno é o relevo de verdade da cidade, em escala **1:14** (1 metro do jogo
= 14 metros reais, igual na horizontal e na vertical). Lá estão os maciços da Tijuca, da Pedra Branca e do Gericinó, o Pão de Açúcar, o Corcovado
com uma estátua de braços abertos no alto, a Pedra da Gávea, as praias, a Lagoa e a Baía de Guanabara com a Ilha do Governador e Niterói.
Você nasce na areia de Copacabana, e os pontos conhecidos já vêm marcados no mapa. Digite **`/ir Cristo Redentor`**, **`/ir Pão de Açúcar`**
etc. para ir direto (o `/ir` vai a qualquer lugar marcado). Dica: aumente a distância de visão nas opções para ver mais longe.

O relevo vem dos *Terrain Tiles* (dados abertos na AWS: SRTM/NASA, GMTED, ETOPO1 — ~30 m de detalhe). Para gerar o mapa de novo:
`node scripts/bake-map.mjs` (cria `src/maps/rio.png` e `rio.json`). O SRTM arredonda os picos estreitos (o Pão de Açúcar fica com
~300 m em vez de 396 m).

**Prédios:** os ~350 mil prédios do OpenStreetMap estão no mapa (torres na orla, Centro mais alto, casas de telhado no subúrbio,
o anel do Maracanã e o Sambódromo). Como em 1:14 um prédio de 35 m teria só 2,5 m, as alturas são exageradas (×2,5 até 40 m
reais, ×1,3 acima disso) para a cidade ser reconhecível. Para gerar de novo: `node scripts/bake-buildings.mjs` (baixa do
Overpass, guarda em `scripts/.tiles/`; `ONLY_CACHED=1` usa só o que já foi baixado) → `src/maps/rio-buildings.bin`. Sem esse
arquivo o mundo abre normalmente, só sem prédios. Ruas não aparecem.

## Capitais do Brasil (relevo real)

No menu, em **"Cidades do Brasil (relevo real)"**, há também Cuiabá e as outras capitais: Aracaju, Belém, Belo Horizonte,
Boa Vista, Brasília, Campo Grande, Curitiba, Florianópolis, Fortaleza, Goiânia, João Pessoa, Macapá, Maceió, Manaus,
Natal, Palmas, Porto Alegre, Porto Velho, Recife, Rio Branco, Salvador, São Luís, São Paulo, Teresina e Vitória. Cada uma
é o centro da cidade (uns 15–20 km), em escala 1:5, com relevo, rios, mar, prédios, ruas e lugares conhecidos marcados.
Você nasce numa praça ou ponto famoso do centro. Só aparecem no menu as cidades cujo mapa já foi gerado.

Tudo de cada cidade fica em `src/maps/regions.json` (nome, origem, área, escala, marcadores). Para gerar (ou acrescentar
uma cidade nova): `node scripts/bake-map.mjs <id>`, depois `bake-buildings.mjs <id>` e `bake-roads.mjs <id>`.

## Gravidade e água

Areia e cascalho caem quando ficam sem apoio. A água corre: quebrando um bloco que a segura ela escorre, cai por
buracos e se espalha por alguns blocos; tirando a fonte, ela seca. Faça um **balde** (3 barras de ferro em "V" na mesa)
para pegar e despejar água.

## Animais

Vacas, porcos, ovelhas e galinhas aparecem em grupos sobre a grama. Eles andam, pastam, olham para você quando
chega perto e fogem quando atingidos. Ao morrer deixam: vaca — couro e carne; porco — carne; ovelha — lã; galinha — pena.
Machado e picareta batem mais forte que a mão.

## Fabricação e ferramentas

No inventário (E) há uma grade 2×2. Clicando com o botão direito numa **mesa de trabalho** abre-se a grade 3×3.
A lista de receitas tem um **campo de pesquisa** (ex.: "tocha", "ferro", "carne"): passe o mouse numa receita para ver o
formato na grade; clique para fabricar com o que está no inventário (Shift: o máximo).

Principais receitas: tábuas, gravetos, mesa de trabalho, **fornalha** (8 pedregulhos em anel), **baú** (8 tábuas em anel),
**tochas** (carvão + graveto), tijolos de pedra, arenito, estante (tábuas + couro), bloco de ferro, e picareta, machado,
pá e **espada** de madeira, pedra e ferro.

**Fornalha**: clique direito para abrir; em cima o que assar, embaixo o combustível (carvão, madeira, gravetos…).
Ela continua trabalhando com a janela fechada e acende enquanto queima. Assa: carne crua → **carne assada**
(mata bem mais a fome), areia → vidro, pedregulho → pedra, tronco → carvão vegetal, minério de ferro → barra de ferro.

**Minérios**: carvão e ferro aparecem em veios na pedra (penhascos e cavernas). Ferro precisa de picareta de pedra ou melhor.

Quebrar blocos leva tempo; a ferramenta certa acelera (picareta: pedra/minérios; machado: madeira; pá: terra/areia).
As ferramentas se desgastam (madeira 60 usos, pedra 132, ferro 250). Tochas iluminam à noite.

## Objetos para construir

- **10 cores** de lã, concreto e (6 cores de) vidro. Os tingidores são flores e plantas (vermelha, amarela, azul,
  rosa, grama, cacto, carvão…). Lã + tingidor; areia + cascalho + tingidor = 2 concretos; vidro + tingidor.
- Tábuas escuras (tábuas + carvão) e claras (tábuas + flor branca), mármore, telhado (3 tijolos), pedra polida (fornalha).
- **Lâmpada** (vidro em volta de uma tocha) e **abóbora iluminada** (abóbora + tocha) brilham no escuro.
- **Bloco saltitante** (pena + lã + cacto): pula alto. **Bloco musical** (tábuas em volta de barra de ferro):
  clique direito toca uma nota; o bloco de baixo muda o som.
- Xadrez, arco-íris, feno, gelo (4 neves ou neve na fornalha), bloco de ouro.
- No mundo aparecem flores novas (azul, rosa, branca), cogumelos, abóboras, melancias e **minério de ouro** fundo na pedra
  (fornalha → barra de ouro).
- Comidas: fatia de melancia, torta de abóbora, ensopado de cogumelos e **maçã dourada** (8 barras de ouro em volta de
  uma maçã — recupera toda a vida).

## Armas

- **Arco** (3 gravetos + 1 lã, na mesa) e **besta** (gravetos + lã + barra de ferro): com o arco ou a besta na mão,
  o botão direito (no tablet, *colocar*) atira uma flecha para onde a mira aponta. A flecha cai com a distância,
  acerta animais e monstros (arco: 6 de dano; besta: 9, mais rápida e mais lenta para recarregar) e crava nos blocos.
  Depois de 3 segundos cravada, quase sempre vira item no chão para pegar de volta (no criativo não gasta flecha).
- **Flecha** (pedregulho + graveto + pena, em coluna → 4).
- **Lança** (2 gravetos + barra de ferro, na diagonal): bate 7, mais que a espada de ferro.

As flechas ficam em `src/arrows.js`. No multijogador o dano vale para todos, mas só quem atirou vê a flecha voando.

## Pincel, bichos de estimação e aventuras

- **Pincel** (lã + 2 gravetos, em coluna): botão direito num bloco pinta com a cor escolhida; mirando o céu, abre a
  paleta de cores. Lã, concreto, vidro, tapete e sofá trocam de cor; os outros blocos cheios viram concreto da cor.
- **Cachorro e gato** aparecem soltos pelo mundo. Dê carne (crua ou assada) até ele confiar: aí ele ganha um nome e
  vira seu bicho de estimação — segue você (e aparece do seu lado se ficar longe), senta/levanta com o botão direito,
  ganha carinho com o esquerdo e não se machuca. O cachorro defende você dos monstros. Ficam salvos com o mundo.
- **Mapa do tesouro** (pena + lã): botão direito marca um X a 40–100 m. Uma seta no alto da tela mostra o caminho;
  cave embaixo do X e abra o baú (ouro, cristal, maçã dourada, flechas… e às vezes outro mapa).
- **Alvo** (palha + 4 lãs vermelhas): flechas no alvo valem 1 a 10 pontos (na mosca!).
- **Barco** (5 tábuas em U): botão direito na água coloca; botão direito no barco sobe. Ele vai para onde você olha;
  para a frente acelera, pular desce.
- **Trilho** (ferro + graveto → 16) e **carrinho** (5 barras de ferro): os trilhos se ligam sozinhos (retas, curvas e
  rampas de um bloco). Coloque o carrinho no trilho e suba: para a frente acelera, para trás freia (e dá ré).
- **Clima**: depois da chuva aparece um arco-íris; chovendo, a plantação cresce duas vezes mais rápido e o balde
  vazio, mirando o céu ao ar livre, enche com água da chuva; quando neva (no alto das montanhas), a neve vai se
  acumulando no chão.

Barcos, carrinhos, bichos de estimação e o tesouro ficam salvos por mundo (só no jogo de um jogador; no multijogador
cada um vê só os seus veículos).

## Casa e móveis

Peças com formato próprio (shapes.js). Ficam viradas para quem coloca, e os móveis têm tamanho real em metros
(com blocos de 50 cm a cama ocupa 2×4 células, a mesa 2×2, o guarda-roupa 2×1×4).

**Girar** (tecla **R** ou botão 🔄 no tablet): mirando uma escada, painel, janela ou móvel, gira a peça 90° (o móvel
só gira se couber). Sem peça na mira, gira as próximas peças que você colocar.

Com o menu aberto (Esc) o jogo fica **pausado**: bichos, monstros, fome, plantas e a hora do dia param
(no multijogador o mundo continua para os outros).

- **Escadas** de madeira, pedregulho, tijolo e tijolos de pedra (6 blocos em degrau → 4). Sobem-se andando.
- **Lajes** (meio bloco) de madeira, pedregulho, tijolos de pedra e pedra polida (3 em linha → 6).
- **Porta** (6 tábuas, 2×3): coloca uma porta de 1 m × 2 m; clique direito abre e fecha (a folha inteira gira na dobradiça, para o lado oposto de quem abre).
- **Escada de mão** (gravetos em H): encosta na parede clicada e sobe até 3 m; ande para a frente ou pule para subir, Shift desce. Na escada o boneco fica mais fino e vai para o meio dela, então passa por um buraco de 1 bloco no teto; no topo ainda sobe um pouco para alcançar o piso de cima.
- **Cama** (como antes, agora com colchão, cobertor e travesseiro), **cadeira**, **mesa**, **guarda-roupa** (6 tábuas escuras)
  e **sofá** em 4 cores (lã colorida + tábuas). Clique direito na cadeira ou no sofá para **sentar**; ande ou pule para levantar.
- **Tapetes** em 11 cores (2 lãs da mesma cor → 3).
- **Cercas** de madeira clara e escura (tábuas + gravetos `#|#` em 2 linhas → 3) e **muros** de pedregulho e de tijolo
  (6 blocos → 6). Têm 1 m de altura, ligam-se sozinhos entre si, aos portões e às paredes, e não dá para pular por cima.
- **Portão** (gravetos + tábuas `|#|` em 2 linhas): 1 m × 1 m, abre em duas folhas com o clique direito.
- **Tocha**: fica no que você clicar — em pé no chão (ou em cima de cerca, mesa…), de cabeça para baixo no teto
  e inclinada na parede. Se o bloco que a segura quebrar, ela cai junto.
- **Janela** (graveto + vidro + graveto → 2): vidro com moldura; janelas vizinhas se juntam numa janela maior.
- **Painel** de madeira, mármore ou ferro (3 em coluna → 6): placa fina. Clicando numa parede fica paralelo a ela e
  encosta; no chão fica atravessado na sua frente, como divisória ou placa.
- **Telhado** (6 telhas em degrau → 8): rampa de telha que se vira sozinha. Monte em fileiras subindo para o meio:
  cada peça sobe para o lado onde há telhado mais alto (ou parede), e no topo, com telhado descendo dos dois lados,
  vira cumeeira. A **Telha (bloco)** continua sendo o bloco cheio.
- **Pilar** de pedra polida, mármore ou tronco (5 em cruz → 4): coluna fina com base e capitel; pilares empilhados
  viram uma coluna só.

Os ids 160–254 e 97–99 (pilares) são dessas peças (100–159 ficam para itens); só sobra o id 255. Cada direção é um id; o móvel guarda o modelo na
célula âncora e preenche o resto com `PART` (invisível e sólido). Quebrar qualquer parte remove o móvel inteiro.

## Onde o jogo fica salvo

Tudo é salvo sozinho no aparelho (IndexedDB do navegador; saves antigos do localStorage são migrados na primeira vez).
O jogo pede ao navegador para não apagar esses dados quando faltar espaço, e grava na hora quando o app vai para o fundo.
Se uma gravação falhar, aparece um aviso no alto da tela.

**Cópia de segurança** (menu → *Seu mundo*):
- **💾 Salvar cópia do mundo** baixa um arquivo `mundo-da-bia-AAAA-MM-DD_HHhMM.biacraft` (na pasta Downloads).
- **📤 Enviar cópia** (tablet/celular) manda o arquivo para o Drive, WhatsApp, e-mail…
- **📂 Carregar cópia** troca os mundos deste aparelho pelos da cópia. Serve também para levar o mundo do PC para o tablet.

O menu mostra há quantos dias foi a última cópia (fica amarelo depois de 7 dias).

## Contas, teste grátis e pagamento

Para jogar é preciso **criar uma conta** (nome, e-mail e senha) ou **entrar** numa que já existe.
Cada conta nova joga **30 minutos grátis** (só conta o tempo com o jogo aberto, fora do menu). Quando o tempo acaba, o jogo pausa e
aparece o **pagamento único de R$ 10,90** por cartão, pelo Checkout Transparente do Mercado Pago (o número do cartão vai direto para o
Mercado Pago; o servidor só recebe um token). Pago ou liberado pelo admin, joga para sempre — inclusive sem internet no mesmo aparelho.

**Cada conta tem o próprio mundo:** mundos, inventário, personagem e configurações ficam separados por conta no aparelho
(um banco IndexedDB por conta e chaves com o prefixo da conta). Os saves de antes das contas são copiados para a primeira conta que
entrar no aparelho; os originais continuam guardados. O mundo do multijogador continua sendo um só, compartilhado por quem entra no servidor.

**Mundo na nuvem:** em "Seu mundo" no menu, **☁️ Salvar na nuvem** guarda uma cópia de todos os mundos da conta no servidor
(`server/data/cloud/`, uma cópia por conta, máximo 30 MB, ajustável com `CLOUD_MAX_MB`) e **⬇️ Baixar da nuvem** traz de volta.
Ao entrar na conta, se houver mundo na nuvem, o jogo pergunta se quer **baixar e jogar o da nuvem** ou **jogar o deste aparelho**.
Ao sair da conta, o jogo oferece salvar na nuvem antes.

**Configurar:** copie `.env.example` para `.env` e preencha:

| Variável | O que é |
|---|---|
| `ADMIN_EMAIL` | e-mail da conta de administrador (cadastre-se no jogo com ele) |
| `MP_PUBLIC_KEY` / `MP_ACCESS_TOKEN` | credenciais do Mercado Pago (comece pelas de **teste**) |
| `PUBLIC_URL` | endereço https público do servidor (o Mercado Pago avisa ali pagamentos que ficaram em análise) |
| `MP_WEBHOOK_SECRET` | (opcional) assinatura secreta das notificações do Mercado Pago |
| `TRIAL_MINUTES`, `PRICE` | tempo de teste (30) e preço (10.90) |

Depois `npm start`. As contas ficam em `server/data/accounts.json` (as senhas são guardadas com hash *scrypt*).

**Painel do admin:** abra `/admin.html` (ou o link "painel" no menu do jogo, entrando com a conta admin). Lá dá para ver usuários,
tempo jogado e pagamentos; **liberar para jogar sem pagar**, tirar a liberação, zerar o teste, bloquear, apagar, tornar admin e conferir
no Mercado Pago um pagamento que ficou em análise.

**Online:** o servidor precisa estar num endereço **https** (o Mercado Pago exige). Para usar o jogo do GitHub Pages com esse servidor,
crie a variável `API_URL` no repositório (Settings → Secrets and variables → Actions → Variables) com o endereço do servidor e coloque o
endereço do site em `CORS_ORIGINS` (o GitHub Pages do projeto já é aceito). No `npm run dev`, as chamadas `/api` vão para o `npm run server`.

O multijogador também exige conta com acesso (`REQUIRE_LOGIN=0` desliga isso, para jogar só na rede de casa).

## Instalar no tablet (funciona sem internet)

O jogo é um app instalável (PWA). Ele precisa estar num endereço **https** (ex.: Netlify ou GitHub Pages):
1. `npm run build` e publique a pasta `dist/`.
2. No tablet, abra o endereço no Chrome uma vez e toque em **⋮ → Instalar app** (ou "Adicionar à tela inicial").
3. Pronto: o ícone do BiaCraft abre em tela cheia, mesmo sem internet. Com internet, ele se atualiza sozinho.

## Multijogador

1. Quem hospeda roda `npm start` (compila o jogo e liga o servidor na porta 8787) e abre `http://localhost:8787`.
2. No menu, **Multijogador → Hospedar** mostra o endereço para passar aos amigos (ex.: `http://192.168.0.15:8787`)
   e o botão **Começar a hospedar**.
3. Os amigos na mesma rede abrem esse endereço, vão em **Entrar num jogo** (o IP já vem preenchido) e clicam em Entrar.
4. **Enter** abre o chat.

Por baixo, a conexão é um WebSocket (`ws://IP:8787/ws`, um canal aberto entre o navegador e o servidor),
mas o jogo monta esse endereço sozinho a partir do IP.

O que é compartilhado: blocos, horário, **baús e fornalhas** (o mesmo conteúdo para todos) e **animais**
(todos veem os mesmos bichos; quem mata ganha os itens). O jogador conectado há mais tempo é o *anfitrião*:
o computador dele simula os animais e o fogo das fornalhas. Se ele sair, o próximo assume sozinho.
O **inventário é um só para todos**: o que um pega, os outros veem; se dois pegam itens ao mesmo tempo, os dois
ficam. Vida, fome e posição são de cada jogador e ficam salvos no servidor pelo nome: ao voltar com o mesmo nome,
de qualquer computador, tudo está como antes. A vida de cada um aparece numa barra sob o nome.
Tudo fica em `server/data/world.json` (ou na pasta indicada em `DATA_DIR=...`, para ter vários mundos).

## Minimapa

No canto de cima: terreno visto de cima, girando junto com você (a seta branca no centro; o **N** marca o norte).
Os outros jogadores aparecem como pontos coloridos com o nome; quem está longe fica na borda com a distância.
**M** alterna entre mapa pequeno, grande e escondido.

## Tela inicial e mundos

Ao abrir, a câmera gira mostrando o mundo. Pelos botões:

- **Mundos**: o *Mundo principal* (o de sempre; tipo e tamanho vêm das Opções) e quantos mundos novos quiser, cada um
  com nome, tipo, tamanho de bloco e **semente** (a mesma semente gera sempre o mesmo mundo). Cada mundo tem seus
  próprios saves; dá para apagar os criados.
- **Personagem**: cor da camisa e da calça, tom de pele, cor e estilo do cabelo, chapéu (boné, palha, coroa, flor).
  Os outros jogadores veem essa aparência.
- **Opções**: além das de antes, volume da **música** e **Monstros à noite** (Sim / Não = modo pacífico).

O tipo **Variado** mistura deserto, planície, colinas e montanhas no mesmo mundo, com passagens suaves.

## Missões

Um painel no canto mostra a próxima tarefa (madeira → mesa → picareta → pedra → fornalha → carvão → tochas → cama →
fazenda → ferro → armadura → cavernas → tesouro → cristal → espada de cristal), com recompensas. Todas contam ao mesmo
tempo; **J** mostra a lista inteira.

## Noite, monstros e desmaio

- No escuro (à noite, em cavernas ou numa tempestade) aparecem a **Sombra** (vulto de olhos brilhantes, que se desfaz
  ao sol) e o **Lodo** (bolha de lama que pula). Eles não nascem a menos de ~9 m de uma **tocha** ou fornalha acesa.
- Dano: monstros, queda alta (mais de ~3,5 m) e ficar sem ar embaixo d'água (as bolhas mostram o ar).
- Com a vida zerada você **desmaia** e acorda na sua cama (ou no começo do mundo). Os itens ficam com você.
- **Cama** (3 lãs + 3 tábuas): clique direito marca onde você acorda; à noite, dorme até amanhecer. No multijogador
  amanhece quando todos estão deitados.
- **Armaduras** de couro, ferro ou cristal (8 do material em forma de colete): clique direito com ela na mão para vestir
  (protege 25 % / 50 % / 70 % do dano). `/tirar` tira.

## Cavernas, cristal e tesouros

As cavernas ficaram mais largas e há salões grandes no fundo. Abaixo de ~26 m existe **minério de cristal** (brilha no
escuro; precisa de picareta de ferro), com o qual se faz ferramentas, espada e armadura de cristal. Em chãos de caverna
há **baús de tesouro** perto de pedras com musgo, com itens sorteados.

## Fazenda e filhotes

Capim às vezes solta **sementes**. Com a **enxada** (2 tábuas ou pedregulhos + 2 gravetos), a grama vira terra arada;
plante as sementes e o trigo cresce em 4 fases (~3 min). Trigo maduro dá trigo e sementes; 3 trigos fazem **pão**.
Folhas às vezes soltam **maçã**. Dê trigo a duas vacas ou ovelhas (sementes às galinhas, trigo ou maçã aos porcos):
aparecem corações e nasce um **filhote**, que cresce em uns 5 minutos.

## Itens no chão

Blocos quebrados, bichos e baús desmontados soltam os itens no chão: eles quicam, giram e vêm até você quando chega
perto. Somem depois de 5 minutos.

## Clima e música

O tempo muda sozinho: céu limpo, chuva ou tempestade com relâmpagos e trovões (no multijogador todos veem o mesmo).
A chuva não entra embaixo de teto, vira neve nas montanhas altas e não cai no deserto. Uma música calma toca de vez
em quando, alegre de dia e mais misteriosa à noite.

## Placas, marcadores, comandos e PvP

- **Placa** (6 tábuas + 1 graveto, dá 3): ao colocar, você escreve o texto.
- **Marcadores**: **B** marca o lugar com um nome; aparece como bandeirinha no mundo e no minimapa (compartilhado no
  multijogador).
- **Comandos** no chat: `/ajuda`, `/ir Nome` (vai até um amigo), `/acenar`, `/dancar`, `/marcar Nome`,
  `/desmarcar Nome`, `/tirar`, `/pvp` (liga/desliga bater em outros jogadores; vem desligado).

## Jogar pela internet

Em **Multijogador → Hospedar**, com o servidor ligado, o botão **Criar link para a internet** abre um túnel gratuito da
Cloudflare (sem conta) e mostra um link `https://….trycloudflare.com` para copiar ou mandar no WhatsApp. Quem abrir o
link já cai em "Entrar num jogo". Na primeira vez o servidor baixa o programa oficial `cloudflared` para `server/bin`.
O link muda a cada vez e para de funcionar quando o servidor fecha. Só o próprio computador do anfitrião consegue ligar
ou desligar o link.

## Publicar num servidor seu

O script `scripts/publicar-servidor.sh` instala (ou atualiza) o jogo num servidor Ubuntu/Debian, na porta **8787**:

```bash
curl -fsSL https://raw.githubusercontent.com/danielsmatos2021/biacraft/main/scripts/publicar-servidor.sh -o publicar.sh
sudo bash publicar.sh                            # só http://IP:8787
sudo DOMINIO=jogo.exemplo.com bash publicar.sh   # também https (Caddy, certificado grátis)
```

Ele instala o Node 22, baixa o código em `/opt/biacraft`, monta o jogo e cria o serviço `biacraft`, que liga sozinho
com o servidor e reinicia se cair. Na primeira vez cria `/opt/biacraft/.env` a partir do `.env.example`: preencha
(admin, Mercado Pago, `PUBLIC_URL`) e rode o script de novo. Contas, pagamentos e mundos ficam em `/var/lib/biacraft`
(faça backup dessa pasta). Para atualizar depois de um push, rode o mesmo comando. Logs: `journalctl -u biacraft -f`.
Para instalar nos tablets e jogar sem internet é preciso https (use `DOMINIO`).
