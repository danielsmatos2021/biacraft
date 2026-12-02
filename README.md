# BiaCraft

*O mundo da Beatriz* — jogo de blocos (voxel) em primeira pessoa com visual realista, feito com Three.js.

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

## Onde o jogo fica salvo

Tudo é salvo sozinho no aparelho (IndexedDB do navegador; saves antigos do localStorage são migrados na primeira vez).
O jogo pede ao navegador para não apagar esses dados quando faltar espaço, e grava na hora quando o app vai para o fundo.
Se uma gravação falhar, aparece um aviso no alto da tela.

**Cópia de segurança** (menu → *Seu mundo*):
- **💾 Salvar cópia do mundo** baixa um arquivo `mundo-da-bia-AAAA-MM-DD_HHhMM.biacraft` (na pasta Downloads).
- **📤 Enviar cópia** (tablet/celular) manda o arquivo para o Drive, WhatsApp, e-mail…
- **📂 Carregar cópia** troca os mundos deste aparelho pelos da cópia. Serve também para levar o mundo do PC para o tablet.

O menu mostra há quantos dias foi a última cópia (fica amarelo depois de 7 dias).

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
