// Static content library. All gameplay content is data-driven and can be
// extended by JSON mods dropped into /public/mods.
import shipsData from '../data/ships.json';
import portsData from '../data/ports.json';
import daughtersData from '../data/daughters.json';
import itemsData from '../data/items.json';
import erasData from '../data/eras.json';
import skillsData from '../data/skills.json';
import nemesesData from '../data/nemeses.json';
import treasureData from '../data/treasure.json';

export const SHIP_DEFS = Object.fromEntries(shipsData.ships.map((s) => [s.id, s]));
export const SHIP_LIST = shipsData.ships;
export const PORT_DEFS = Object.fromEntries(portsData.ports.map((p) => [p.id, p]));
export const PORT_LIST = portsData.ports;
export const DAUGHTERS = Object.fromEntries(daughtersData.daughters.map((d) => [d.id, d]));
export const DAUGHTER_LIST = daughtersData.daughters;
export const GOODS = itemsData.goods;
export const GOODS_BY_ID = Object.fromEntries(GOODS.map((g) => [g.id, g]));
export const ITEMS = itemsData.items;
export const ITEMS_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const ERAS = erasData.eras;
export const ERAS_BY_ID = Object.fromEntries(ERAS.map((e) => [e.id, e]));
export const NATIONS = erasData.nations;
export const SKILL_TREES = skillsData.trees;
export const SKILL_NODES = Object.fromEntries(Object.entries(skillsData.trees).flatMap(([tree, t]) => t.nodes.map((n) => [n.id, { ...n, tree }])));
export const NEMESES = nemesesData.nemeses;
export const LEGENDS = nemesesData.legends;
export const FAMILY = nemesesData.family;
export const LOST_CITIES = treasureData.cities;
export const TREASURES = treasureData.treasures;
export const FRAGMENTS = treasureData.fragments;
export const SHIP_CLASSES = [...new Set(SHIP_LIST.map((s) => s.class))];
export const SPECIALISTS = [
  { id: 'cooper', name: 'Cooper', cost: 400, desc: 'Halves food spoilage and keeps the casks sound.', effect: 'Spoilage −50%' },
  { id: 'cook', name: 'Cook', cost: 300, desc: 'Makes the same rations go further and lifts morale.', effect: 'Food efficiency +20%, morale +5' },
  { id: 'surgeon', name: 'Surgeon', cost: 800, desc: 'Treats wounds and disease between actions.', effect: 'Healing +50%, casualties −20%' },
  { id: 'gunner', name: 'Gunner', cost: 700, desc: 'Drills the gun crews and sights the pieces.', effect: 'Reload +10%, accuracy +10%' },
  { id: 'navigator', name: 'Navigator', cost: 600, desc: 'Finds the wind and the shoals before you do.', effect: 'Speed +8%, storm damage −20%' },
  { id: 'carpenter', name: 'Carpenter', cost: 500, desc: 'Can patch a hull at sea with spare timber.', effect: 'Emergency hull repairs' },
  { id: 'quartermaster', name: 'Quartermaster', cost: 550, desc: 'Keeps the shares honest and the crew calm.', effect: 'Morale +8, wages −10%' },
  { id: 'musician', name: 'Musician', cost: 350, desc: 'A fiddle and a good voice work wonders at sea.', effect: 'Morale +10, dance +5%' },
];

export const RANKS = [
  { min: 0, name: 'Landlubber' }, { min: 8, name: 'Powder Monkey' }, { min: 18, name: 'Sailor' },
  { min: 30, name: 'Buccaneer' }, { min: 44, name: 'Captain' }, { min: 58, name: 'Sea Wolf' },
  { min: 72, name: 'Commodore' }, { min: 86, name: 'Pirate Lord' }, { min: 100, name: 'Legend of the Main' },
  { min: 118, name: 'Immortal' },
];

export const DIFFICULTY = {
  easy: { label: 'Easy', enemyStrength: 0.72, playerDamage: 1.3, economy: 1.25, ageRate: 0.7, mutiny: 0.6 },
  normal: { label: 'Normal', enemyStrength: 1, playerDamage: 1, economy: 1, ageRate: 1, mutiny: 1 },
  hard: { label: 'Hard', enemyStrength: 1.35, playerDamage: 0.8, economy: 0.82, ageRate: 1.35, mutiny: 1.5 },
};

export function rankFor(fame) {
  let r = RANKS[0];
  for (const rank of RANKS) if (fame >= rank.min) r = rank;
  return r.name;
}

export function godsons(state) { return state; }

export async function loadMods() {
  const mods = [];
  const candidates = ['/mods/example-mod.json'];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const data = await res.json();
      if (!data || !data.version) continue;
      mods.push(data);
      if (Array.isArray(data.ships)) for (const s of data.ships) { SHIP_DEFS[s.id] = s; SHIP_LIST.push(s); }
      if (Array.isArray(data.ports)) for (const p of data.ports) { PORT_DEFS[p.id] = p; PORT_LIST.push(p); }
      if (Array.isArray(data.items)) for (const i of data.items) { ITEMS_BY_ID[i.id] = i; ITEMS.push(i); }
      console.info(`[mod] loaded ${data.name || url}`);
    } catch (e) { console.warn('[mod] failed', url, e); }
  }
  return mods;
}
