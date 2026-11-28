// STUB — replaced by the UI agent.
export function init(game, root) {
  root.innerHTML = '<button id="stub-new" style="position:absolute;top:20px;left:20px;z-index:5">New Game</button>';
  root.querySelector('#stub-new').onclick = () => { game.newGame(); root.innerHTML = ''; };
}
