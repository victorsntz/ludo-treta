# Ludo Treta

Ludo online com cartas de poder. Até 4 pessoas, cada uma no seu celular.

## Como jogar

1. Abra o link do jogo e crie uma sala.
2. Mande o link da sala no grupo. Quem abrir já entra nela.
3. O anfitrião escolhe quantas peças cada um tem e começa a partida.

Parou numa casa preta com interrogação, tirou carta. Capturou um rival, tirou carta também. Dá pra segurar 3 e usar 1 por vez, sempre antes de jogar o dado.

## Como funciona por dentro

- `index.html` tem a tela e o visual.
- `engine.js` tem as regras do jogo, sem nada de tela. Dá pra rodar em Node.
- `app.js` desenha o tabuleiro e sincroniza a sala.

A partida inteira é um JSON guardado em uma linha da tabela `ludo_rooms` no Supabase. Quem joga grava a nova versão e os outros celulares buscam a cada segundo. Não tem servidor próprio nem build: é só publicar os três arquivos.

Para testar sem internet, abra `index.html?local=1`. A sala fica guardada no próprio navegador. Use `&eu=1`, `&eu=2` em abas diferentes para simular vários jogadores.
