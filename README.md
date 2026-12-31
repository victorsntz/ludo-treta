# Ludo Treta

Ludo online com cartas de poder. Até 4 pessoas, cada uma no seu celular.

## Como jogar

1. Abra o link do jogo e crie uma sala.
2. Mande o link da sala no grupo. Quem abrir já entra nela.
3. O anfitrião escolhe quantas peças cada um tem e começa a partida.

Parou numa casa preta com interrogação, tirou carta. Capturou um rival, tirou carta também e joga de novo. Dá pra segurar 3 e usar 1 por vez, sempre antes de jogar o dado.

Quem leva todas as peças pro centro primeiro vence, e o jogo continua até definir todos os lugares.

Na partida também tem reação em emoji, chat de texto e voz. A voz vai direto de um celular para o outro (WebRTC); o banco só carrega os recados para eles se acharem.

## Como funciona por dentro

- `index.html` tem a tela e o visual.
- `engine.js` tem as regras do jogo, sem nada de tela. Dá pra rodar em Node.
- `app.js` desenha o tabuleiro e sincroniza a sala.

A partida inteira é um JSON guardado em uma linha da tabela `ludo_rooms` no Supabase. Reações e chat ficam em uma coluna separada da mesma linha, e a tabela `ludo_signal` guarda por 15 minutos os recados da chamada de voz. Quem joga grava a nova versão e os outros celulares buscam a cada segundo. Não tem servidor próprio nem build: é só publicar os três arquivos.

Para testar sem internet, abra `index.html?local=1`. A sala fica guardada no próprio navegador. Use `&eu=1`, `&eu=2` em abas diferentes para simular vários jogadores.

## Domínio Treta

Na pasta `dominio/` mora um segundo jogo: conquista de território pra 2 a 6 pessoas, feito pra jogar no computador. No modo Rápido, teto de rodadas, limites da largada, metas das cartas e valor da troca mudam com o tamanho da mesa. Tropas, batalha no dado, cartas que viram tropas e um objetivo secreto pra cada um.

O tabuleiro é o mapa-múndi real: 46 territórios feitos de países de verdade, em 6 continentes, com uma capital por continente. A divisão em territórios, as cartas e os objetivos são próprios do jogo.

- `dominio/engine.js` tem as regras e os dois tipos de partida. A Clássica não tem teto. A Rápida tem teto de rodadas (11, 14 ou 20, conforme a mesa) e vence por pontos se ninguém cumprir o objetivo; ninguém vence antes da rodada 4; na rodada 2 quem joga antes conquista menos; e o baralho de objetivos é próprio, com a carta de derrubar no lugar da de eliminar. Esses números saíram de simulação com robôs: o roteiro e os resultados não ficam no repositório.
- O mapa pode começar de dois jeitos, à escolha do anfitrião: os jogadores escolhem um território livre por vez até fechar (o objetivo secreto só sai depois), ou o jogo sorteia.
- `dominio/world.js` é o mapa, gerado. Não edite na mão.
- `dominio/tools/build-world.js` gera o mapa a partir do Natural Earth 1:110m (domínio público): agrupa os países em territórios, parte os países gigantes por meridiano, projeta, suaviza o contorno e descobre quem faz fronteira com quem. Para rodar: `npm install world-atlas topojson-client` e `node build-world.js ../world.js`.
- `dominio/app.js` desenha o mapa e cuida da sala. A parte de sala, som, reações, chat e voz é a mesma do Ludo.
- Usa as mesmas tabelas do Supabase. Cada sala guarda de qual jogo ela é.
- Ao publicar mudança em `dominio/engine.js` ou `dominio/app.js`, aumente o número em `?v=` nas tags de script do `dominio/index.html`. Sem isso o navegador de alguém pode juntar arquivo novo com arquivo antigo.
