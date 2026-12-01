import './index.css';
import { VoxlSurvivalGame } from './game/gameEngine';
import { SurvivalHudUI } from './game/hudUI';

const root = document.getElementById('root');
if (root) {
  root.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'mc-shell';

  const viewportMount = document.createElement('div');
  viewportMount.className = 'mc-viewport-mount';
  shell.appendChild(viewportMount);

  const hudMount = document.createElement('div');
  hudMount.className = 'mc-hud-mount';
  shell.appendChild(hudMount);

  root.appendChild(shell);

  let hud: SurvivalHudUI | null = null;
  const game = new VoxlSurvivalGame(viewportMount, (snap) => {
    hud?.update(snap);
  });
  hud = new SurvivalHudUI(hudMount, game);
  hud.update(game.getHudSnapshot());

  // Clean disposal on page unload
  window.addEventListener('beforeunload', () => {
    void game.saveWorldNow(true);
    hud?.dispose();
    game.dispose();
  });
}
