// Content registry. All authoritative game data lives in src/data/*.json so
// mods can override it at runtime (see MODDING.md). Modules import this
// registry rather than the JSON files directly.
import portsJson from '../data/ports.json';
import shipsJson from '../data/ships.json';
import itemsJson from '../data/items.json';
import skillsJson from '../data/skills.json';
import erasJson from '../data/eras.json';
import nemesesJson from '../data/nemeses.json';
import daughtersJson from '../data/daughters.json';
import treasureJson from '../data/treasure.json';
import questsJson from '../data/quests.json';
import codexJson from '../data/codex.json';

export const PORTS = portsJson.ports;
export const PORT_BY_ID = new Map(PORTS.map((p) => [p.id, p]));
export const SHIPS = shipsJson.ships;
export const SHIP_BY_ID = new Map(SHIPS.map((s) => [s.id, s]));
export const GOODS = itemsJson.goods;
export const GOOD_BY_ID = new Map(GOODS.map((g) => [g.id, g]));
export const ITEMS = itemsJson.items;
export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
export const SKILL_TREES = skillsJson.trees;
export const SKILL_NODES = new Map(Object.values(SKILL_TREES).flatMap((t) => t.nodes).map((n) => [n.id, n]));
export const ERAS = erasJson.eras;
export const ERA_BY_ID = new Map(ERAS.map((e) => [e.id, e]));
export const NATIONS = erasJson.nations;
export const NEMESES = nemesesJson.nemeses;
export const NEMESIS_BY_ID = new Map(NEMESES.map((n) => [n.id, n]));
export const LEGENDS = nemesesJson.legends;
export const FAMILY = nemesesJson.family;
export const DAUGHTERS = daughtersJson.daughters;
export const DAUGHTER_BY_ID = new Map(DAUGHTERS.map((d) => [d.id, d]));
export const CITIES = treasureJson.cities;
export const TREASURES = treasureJson.treasures;
export const FRAGMENTS = treasureJson.fragments;
export const QUEST_TEMPLATES = questsJson.templates;
export const CODEX = codexJson.entries;
export const CODEX_BY_ID = new Map(CODEX.map((c) => [c.id, c]));

export function portsOfType(type) { return PORTS.filter((p) => p.type === type); }
export function portsOfNation(nation) { return PORTS.filter((p) => p.nation === nation); }
export function shipClassesForEra(eraId) {
  const year = ERA_BY_ID.get(eraId)?.startYear ?? 1680;
  return SHIPS.filter((s) => s.eraMin <= year);
}
export function daughterForPort(portId) { return DAUGHTERS.find((d) => d.port === portId) || null; }
export function shipClass(id) { return SHIP_BY_ID.get(id) || SHIPS[0]; }
export function item(id) { return ITEM_BY_ID.get(id) || null; }
export function good(id) { return GOOD_BY_ID.get(id) || null; }

// Mod support: replace data at runtime. Validation lives in validateContent().
export const registry = {
  ports: PORT_BY_ID,
  ships: SHIP_BY_ID,
  goods: GOOD_BY_ID,
  items: ITEM_BY_ID,
  skillNodes: SKILL_NODES,
};

export function registerContent(kind, entries) {
  const map = registry[kind];
  if (!map) throw new Error(`Unknown content kind "${kind}"`);
  for (const entry of entries) {
    if (!entry?.id) throw new Error(`Content entry in "${kind}" is missing an id`);
    map.set(entry.id, entry);
  }
}

export function validateContent() {
  const errors = [];
  if (PORTS.length < 30) errors.push(`Only ${PORTS.length} ports; 30+ required`);
  if (SHIPS.length < 27) errors.push(`Only ${SHIPS.length} ship classes; 27+ required`);
  if (DAUGHTERS.length < 20) errors.push(`Only ${DAUGHTERS.length} daughters; 20+ required`);
  if (NEMESES.length < 4) errors.push(`Only ${NEMESES.length} nemeses; 4+ required`);
  if (LEGENDS.length < 6) errors.push(`Only ${LEGENDS.length} legends; 6+ required`);
  if (CITIES.length < 4) errors.push(`Only ${CITIES.length} lost cities; 4+ required`);
  if (TREASURES.length < 20) errors.push(`Only ${TREASURES.length} treasures; 20+ required`);
  if (FRAGMENTS.filter((f) => f.part === 1).length < 12) errors.push('Fewer than 12 map-fragment chains');
  if (QUEST_TEMPLATES.length < 5) errors.push('Missing quest templates');
  for (const p of PORTS) {
    if (!p.coords || !Number.isFinite(p.coords.x)) errors.push(`Port ${p.id} missing coords`);
    if (!p.governor) errors.push(`Port ${p.id} missing governor`);
  }
  for (const s of SHIPS) {
    if (!(s.maxGuns >= 0) || !(s.maxCrew > 0) || !(s.speed > 0)) errors.push(`Ship ${s.id} has invalid stats`);
  }
  for (const era of ERAS) {
    if (!era.strength || Object.keys(era.strength).length < 4) errors.push(`Era ${era.id} missing nation strengths`);
    if (!era.wars) errors.push(`Era ${era.id} missing wars`);
  }
  return errors;
}
