import race from './race.js';
import collect from './collect.js';
import tank from './tank.js';
import sumo from './sumo.js';
import snake from './snake.js';
import fps from './fps.js';

export const GAMES = { fps, race, tank, collect, sumo, snake };
export const CUP = [10, 7, 5, 3, 1];
export const MAX = 5;                 // bir odadaki insan sayısı
export const BOT_NAMES = ['Pati', 'Zıpzıp', 'Karabaş', 'Fındık', 'Limon', 'Duman', 'Tarçın', 'Boncuk', 'Şimşek', 'Paşa'];

/** Seçilen bot sayısını oyunun kurallarına ve boş yerlere göre düzeltir. */
export function botCount(id, humans, sel) {
  if (id === 'fps') return Math.max(humans === 1 ? 1 : 0, sel.size * 2 - humans);
  let n = Math.min(sel.bots, MAX - humans);
  if (humans + n < GAMES[id].minPlayers) n = GAMES[id].minPlayers - humans;
  return n;
}
