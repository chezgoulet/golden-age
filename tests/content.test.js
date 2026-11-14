import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SHIP_LIST, SHIP_CLASSES, PORT_LIST, DAUGHTERS, NEMESES, LEGENDS, TREASURES, FRAGMENTS,
  LOST_CITIES, SKILL_TREES, ITEMS, GOODS, ERAS, SPECIALISTS,
} from '../src/game/data.js';

const root = path.resolve(import.meta.dirname, '..');
const ports = JSON.parse(fs.readFileSync(path.join(root, 'src/data/ports.json'))).ports;

describe('content volume (GOAL 6.1 / 6.2)', () => {
  it('has 27+ sailable ship classes', () => {
    expect(SHIP_LIST.length).toBeGreaterThanOrEqual(27);
    expect(SHIP_CLASSES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(SHIP_LIST.map((s) => s.id)).size).toBe(SHIP_LIST.length);
    for (const s of SHIP_LIST) {
      expect(s.maxCrew).toBeGreaterThan(0);
      expect(s.cargo).toBeGreaterThan(0);
      expect(s.speed).toBeGreaterThan(0);
      expect(s.hull).toBeGreaterThan(0);
    }
  });
  it('has all 40 named ports plus villages, missions and havens', () => {
    expect(PORT_LIST.filter((p) => p.type === 'port').length).toBeGreaterThanOrEqual(30);
    expect(PORT_LIST.filter((p) => p.type === 'village').length).toBeGreaterThanOrEqual(6);
    expect(PORT_LIST.filter((p) => p.type === 'mission').length).toBeGreaterThanOrEqual(4);
    expect(ports.filter((p) => p.isHaven).length).toBeGreaterThanOrEqual(3);
    const required = ['Antigua', 'Barbados', 'Eleuthera', 'Grand Bahama', 'Montserrat', 'Nassau', 'Nevis', 'Port Royale', 'St. Kitts',
      'Florida Keys', 'Guadeloupe', 'Martinique', 'Petit-Goave', 'Port-de-Paix', 'Tortuga', 'Campeche', 'Caracas', 'Cartagena',
      'Coro', 'Cumana', 'Gibraltar', 'Havana', 'Maracaibo', 'Margarita', 'Nombre de Dios', 'Puerto Bello', 'Puerto Cabello',
      'Rio de la Hacha', 'San Juan', 'Santa Catalina', 'Santa Marta', 'Santiago', 'Santo Domingo', 'St. Augustine', 'Trinidad',
      'Vera Cruz', 'Villa Hermosa', 'Curacao', 'St. Eustatius', 'St. Martin'];
    for (const name of required) expect(PORT_LIST.map((p) => p.name), name).toContain(name);
    for (const p of PORT_LIST) {
      expect(p.wealth).toBeGreaterThanOrEqual(1); expect(p.wealth).toBeLessThanOrEqual(4);
      expect(p.defense).toBeGreaterThanOrEqual(1); expect(p.defense).toBeLessThanOrEqual(4);
      expect(p.coords.x).toBeTypeOf('number'); expect(p.coords.z).toBeTypeOf('number');
    }
  });
  it('has 20 governors daughters and 4 nemeses', () => {
    expect(Object.keys(DAUGHTERS).length).toBeGreaterThanOrEqual(20);
    expect(NEMESES.length).toBeGreaterThanOrEqual(4);
    const names = NEMESES.map((n) => n.name).join(' ');
    expect(names).toContain('Montalban');
    expect(names).toContain('Raymondo');
    expect(names).toContain('Mendoza');
    for (const n of NEMESES) { expect(n.flagship).toBeTruthy(); expect(n.family).toBeTruthy(); }
  });
  it('has 6+ legends, 20 treasures, 12 fragment chains and 4 lost cities', () => {
    expect(LEGENDS.length).toBeGreaterThanOrEqual(6);
    expect(TREASURES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(FRAGMENTS.map((f) => f.chain)).size).toBeGreaterThanOrEqual(12);
    expect(FRAGMENTS.length).toBeGreaterThanOrEqual(36);
    expect(LOST_CITIES.length).toBeGreaterThanOrEqual(4);
  });
  it('has 5 skill trees with 10 nodes each and 8 specialists', () => {
    const trees = Object.values(SKILL_TREES);
    expect(trees.length).toBe(5);
    for (const t of trees) expect(t.nodes.length).toBeGreaterThanOrEqual(10);
    expect(SPECIALISTS.length).toBeGreaterThanOrEqual(8);
  });
  it('has the full item roster and 6 eras', () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(20);
    expect(GOODS.length).toBeGreaterThanOrEqual(12);
    expect(ERAS.length).toBe(6);
    const names = ITEMS.map((i) => i.name + ' ' + (i.desc || '')).join(' ').toLowerCase();
    for (const keyword of ['balanced sword', 'brace of pistols', 'violin', 'lute', 'drum', 'disguise', 'copper', 'cotton', 'treasure map', 'map fragment']) {
      expect(names, keyword).toContain(keyword);
    }
  });
  it('every era starts with a valid ship and politics', () => {
    for (const era of ERAS) {
      expect(SHIP_LIST.find((s) => s.id === era.ship)).toBeTruthy();
      expect(era.wars.length).toBeGreaterThan(0);
      expect(Object.keys(era.strength).length).toBe(4);
    }
  });
});
