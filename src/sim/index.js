import race from './race.js';
import collect from './collect.js';
import tank from './tank.js';
import sumo from './sumo.js';
import snake from './snake.js';
import fps from './fps.js';

export const GAMES = { race, fps, tank, collect, sumo, snake };
export const CUP = [10, 7, 5, 3, 1];
export const MAX = 5;
export const BOT_NAMES = ['Pati', 'Zıpzıp', 'Karabaş', 'Fındık'];

/** Seçilen bot sayısını oyunun kurallarına ve boş yerlere göre düzeltir. */
export function botCount(id, humans, wanted) {
  const g = GAMES[id];
  let n = Math.min(wanted, MAX - humans);
  if (humans + n < g.minPlayers) n = g.minPlayers - humans;
  if (id === 'fps' && humans === 1) n = Math.max(n, 3);
  return n;
}
