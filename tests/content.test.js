import { describe, it, expect } from 'vitest';
import {
  PORTS, SHIPS, ITEMS, GOODS, DAUGHTERS, NEMESES, LEGENDS, FAMILY, ERAS, CITIES,
  TREASURES, FRAGMENTS, QUEST_TEMPLATES, SKILL_TREES, SKILL_NODES, CODEX,
  validateContent, PORT_BY_ID, SHIP_BY_ID, ITEM_BY_ID, DAUGHTER_BY_ID,
} from '../src/sim/content.js';
import { QUEST_TEMPLATES as QT } from '../src/sim/content.js';

describe('content volume (GOAL 6.1 minimums)', () => {
  it('passes the built-in validator', () => {
    expect(validateContent()).toEqual([]);
  });

  it('has 30+ named ports including every required city', () => {
    expect(PORTS.length).toBeGreaterThanOrEqual(30);
    const required = [
      'Antigua', 'Barbados', 'Eleuthera', 'Grand Bahama', 'Montserrat', 'Nassau', 'Nevis', 'Port Royale', 'St. Kitts',
      'Florida Keys', 'Guadeloupe', 'Martinique', 'Petit-Goave', 'Port-de-Paix', 'Tortuga',
      'Campeche', 'Caracas', 'Cartagena', 'Coro', 'Cumana', 'Gibraltar', 'Havana', 'Maracaibo', 'Margarita',
      'Nombre de Dios', 'Puerto Bello', 'Puerto Cabello', 'Rio de la Hacha', 'San Juan', 'Santa Catalina',
      'Santa Marta', 'Santiago', 'Santo Domingo', 'St. Augustine', 'Trinidad', 'Vera Cruz', 'Villa Hermosa',
      'Curacao', 'St. Eustatius', 'St. Martin',
    ];
    const names = PORTS.map((p) => p.name);
    for (const name of required) expect(names, `missing port ${name}`).toContain(name);
  });

  it('has 6 native villages, 4 missions and 3 pirate havens', () => {
    expect(PORTS.filter((p) => p.type === 'village').length).toBeGreaterThanOrEqual(6);
    expect(PORTS.filter((p) => p.type === 'mission').length).toBeGreaterThanOrEqual(4);
    expect(PORTS.filter((p) => p.type === 'haven').length).toBeGreaterThanOrEqual(3);
  });

  it('has 27+ sailable ship classes from War Canoe to Ship of the Line', () => {
    expect(SHIPS.length).toBeGreaterThanOrEqual(27);
    const names = SHIPS.map((s) => s.name);
    expect(names).toContain('War Canoe');
    expect(names).toContain('Ship of the Line');
    for (const s of SHIPS) {
      expect(s.maxCrew).toBeGreaterThan(0);
      expect(s.cargo).toBeGreaterThan(0);
      expect(s.speed).toBeGreaterThan(0);
      expect(s.hull).toBeGreaterThan(0);
      expect(s.eraMin).toBeGreaterThanOrEqual(1600);
    }
  });

  it('has 20+ governors daughters with personality and preferences', () => {
    expect(DAUGHTERS.length).toBeGreaterThanOrEqual(20);
    for (const d of DAUGHTERS) {
      expect(d.name).toBeTruthy();
      expect(d.personality).toBeTruthy();
      expect(d.likes).toBeTruthy();
      expect(PORT_BY_ID.has(d.port)).toBe(true);
    }
  });

  it('has 4 nemeses and 6+ legendary pirates', () => {
    expect(NEMESES.length).toBeGreaterThanOrEqual(4);
    expect(LEGENDS.length).toBeGreaterThanOrEqual(6);
    expect(NEMESES.map((n) => n.id)).toEqual(expect.arrayContaining(['montalban', 'raymondo', 'mendoza']));
    for (const n of NEMESES) expect(SHIP_BY_ID.has(n.flagship)).toBe(true);
  });

  it('has four lost cities, 20 treasures and 12+ fragment chains', () => {
    expect(CITIES.length).toBeGreaterThanOrEqual(4);
    expect(TREASURES.length).toBeGreaterThanOrEqual(20);
    const chains = new Set(FRAGMENTS.map((f) => f.chain));
    expect(chains.size).toBeGreaterThanOrEqual(12);
    for (const chain of chains) {
      expect(FRAGMENTS.filter((f) => f.chain === chain).length).toBe(3);
    }
  });

  it('has 10+ quest templates covering every promised quest type', () => {
    expect(QUEST_TEMPLATES.length).toBeGreaterThanOrEqual(10);
    const types = new Set(QUEST_TEMPLATES.map((q) => q.type));
    for (const t of ['escort', 'intercept', 'rescue', 'smuggle', 'bounty', 'treasure']) expect(types).toContain(t);
  });

  it('has all six historical eras with four-empire politics', () => {
    expect(ERAS.length).toBe(6);
    for (const era of ERAS) {
      expect(era.startYear).toBeGreaterThanOrEqual(1600);
      expect(era.startYear).toBeLessThanOrEqual(1680);
      for (const nation of ['England', 'France', 'Spain', 'Netherlands']) expect(era.strength[nation]).toBeGreaterThan(0);
    }
  });

  it('has five skill trees with 10+ nodes each', () => {
    expect(Object.keys(SKILL_TREES)).toHaveLength(5);
    for (const [name, tree] of Object.entries(SKILL_TREES)) {
      expect(tree.nodes.length, name).toBeGreaterThanOrEqual(10);
      for (const n of tree.nodes) expect(SKILL_NODES.has(n.id)).toBe(true);
    }
  });

  it('has the full item roster, goods and codex', () => {
    const ids = ITEMS.map((i) => i.id);
    for (const required of ['balanced_sword', 'brace_pistols', 'fine_clothes', 'disguise_moustache', 'violin', 'lute', 'drum',
      'treasure_map', 'map_fragment', 'lost_artifact', 'copper_plating', 'cotton_sails', 'bronze_cannons', 'iron_scuppers', 'triple_hammocks']) {
      expect(ids).toContain(required);
    }
    expect(GOODS.length).toBeGreaterThanOrEqual(14);
    expect(CODEX.length).toBeGreaterThanOrEqual(10);
  });

  it('every daughter belongs to a port and every port has a governor', () => {
    for (const d of DAUGHTERS) expect(DAUGHTER_BY_ID.get(d.id).port).toBeTruthy();
    for (const p of PORTS) {
      expect(p.governor).toBeTruthy();
      expect(p.coords.x).toBeGreaterThan(0);
      expect(p.coords.z).toBeGreaterThan(0);
    }
  });

  it('exposes the pirate legends and family members', () => {
    expect(FAMILY.map((f) => f.id)).toEqual(['father', 'mother', 'sister', 'brother']);
    for (const l of LEGENDS) {
      expect(l.name).toBeTruthy();
      expect(l.lines.length).toBeGreaterThanOrEqual(2);
      expect(SHIP_BY_ID.has(l.ship)).toBe(true);
    }
    for (const i of ITEMS) expect(ITEM_BY_ID.has(i.id)).toBe(true);
  });
});
