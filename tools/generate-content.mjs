#!/usr/bin/env node
// Content generation pipeline. Produces deterministic JSON data files from
// authoritative tables. Run: node tools/generate-content.mjs
import fs from 'node:fs';
import path from 'node:path';
import { mulberry32, hashString } from '../src/core/rng.js';

const P = (id, name, nation, type, lat, lon, wealth, defense, size, style, specialty, tagline) =>
  ({ id, name, nation, type, lat, lon, wealth, defense, size, style, specialty, tagline });

const ports = [
  // English
  P('antigua', 'Antigua', 'England', 'port', 17.12, -61.85, 3, 3, 3, 'english', 'sugar', 'A sugar island ringed by a hundred hiding coves.'),
  P('barbados', 'Barbados', 'England', 'port', 13.10, -59.62, 4, 3, 4, 'english', 'rum', 'The richest sugar colony in the English Main.'),
  P('eleuthera', 'Eleuthera', 'England', 'port', 25.15, -76.15, 2, 1, 1, 'english', 'salt', 'A thin green ribbon of an island and a sleepy harbour.'),
  P('grand_bahama', 'Grand Bahama', 'England', 'port', 26.53, -78.70, 2, 1, 1, 'english', 'lumber', 'Wreckers, turtlers and honest fishermen live here. Mostly.'),
  P('montserrat', 'Montserrat', 'England', 'port', 16.79, -62.19, 2, 2, 2, 'english', 'tobacco', 'The Emerald Isle of the Caribbean, half-settled by Irishmen.'),
  P('nassau', 'Nassau', 'England', 'port', 25.06, -77.35, 3, 2, 3, 'english', 'spices', 'A lawless harbour where the King\u2019s writ stops at the reef.'),
  P('nevis', 'Nevis', 'England', 'port', 17.15, -62.62, 3, 2, 2, 'english', 'sugar', 'A green cone of a volcano, sweet with cane and gossip.'),
  P('port_royale', 'Port Royale', 'England', 'port', 17.94, -76.84, 4, 4, 4, 'english', 'silver', 'The wickedest city in Christendom, built on a sand spit.'),
  P('st_kitts', 'St. Kitts', 'England', 'port', 17.30, -62.73, 3, 2, 3, 'english', 'tobacco', 'The mother colony of the English Leeward Islands.'),
  // French
  P('florida_keys', 'Florida Keys', 'France', 'port', 24.66, -81.35, 1, 1, 1, 'french', 'fish', 'A chain of mangrove keys and wreckers\u2019 fires.'),
  P('guadeloupe', 'Guadeloupe', 'France', 'port', 16.24, -61.53, 3, 2, 3, 'french', 'sugar', 'Butterfly island of cane fields and coffee hills.'),
  P('martinique', 'Martinique', 'France', 'port', 14.60, -61.07, 4, 3, 4, 'french', 'coffee', 'The Paris of the Antilles, all balconies and perfume.'),
  P('petit_goave', 'Petit-Goave', 'France', 'port', 18.43, -72.87, 2, 1, 2, 'french', 'cocoa', 'A smuggling village that pretends very hard to be a port.'),
  P('port_de_paix', 'Port-de-Paix', 'France', 'port', 19.94, -72.83, 2, 2, 2, 'french', 'tobacco', 'The French door into Hispaniola, half fort and half tavern.'),
  P('tortuga', 'Tortuga', 'France', 'port', 19.93, -72.77, 3, 2, 3, 'french', 'rum', 'The Brethren\u2019s own island: no laws, no questions, no mercy.'),
  // Spanish
  P('campeche', 'Campeche', 'Spain', 'port', 19.84, -90.53, 3, 3, 3, 'spanish', 'logwood', 'A walled city of pastel houses behind coral-stone ramparts.'),
  P('caracas', 'Caracas', 'Spain', 'port', 10.48, -66.90, 2, 2, 2, 'spanish', 'cocoa', 'A valley of cocoa fortunes beneath the Ávila.'),
  P('cartagena', 'Cartagena', 'Spain', 'port', 10.39, -75.53, 4, 4, 4, 'spanish', 'silver', 'The treasure gate of the Indies, ringed by cannon.'),
  P('coro', 'Coro', 'Spain', 'port', 11.40, -69.68, 2, 2, 2, 'spanish', 'goats', 'A dry, wind-scoured colonial town of ochre walls.'),
  P('cumana', 'Cumana', 'Spain', 'port', 10.46, -64.17, 2, 2, 2, 'spanish', 'salt', 'The oldest Spanish town on the Main, and the sleepiest.'),
  P('gibraltar', 'Gibraltar', 'Spain', 'port', 9.43, -70.90, 2, 1, 1, 'spanish', 'cocoa', 'A lake port at the foot of the Andes, ripe for smuggling.'),
  P('havana', 'Havana', 'Spain', 'port', 23.11, -82.37, 4, 4, 4, 'spanish', 'silver', 'The great harbour of the treasure fleets, gilded and guarded.'),
  P('maracaibo', 'Maracaibo', 'Spain', 'port', 10.65, -71.65, 3, 3, 2, 'spanish', 'hides', 'A hot, rich port on a brackish lake, famous for its lightning.'),
  P('margarita', 'Margarita', 'Spain', 'port', 11.00, -63.95, 2, 2, 2, 'spanish', 'pearls', 'Pearl divers and salt pans under a fierce sun.'),
  P('nombre_de_dios', 'Nombre de Dios', 'Spain', 'port', 9.58, -79.47, 2, 2, 2, 'spanish', 'gold', 'A fever-ridden treasure road\u2019s end, all warehouses and graves.'),
  P('puerto_bello', 'Puerto Bello', 'Spain', 'port', 9.55, -79.65, 3, 3, 2, 'spanish', 'silver', 'The fortified fair town where the silver fleet assembles.'),
  P('puerto_cabello', 'Puerto Cabello', 'Spain', 'port', 10.47, -68.01, 3, 2, 3, 'spanish', 'hides', 'A fine deep harbour and a rotten road to the interior.'),
  P('rio_de_la_hacha', 'Rio de la Hacha', 'Spain', 'port', 11.54, -72.91, 1, 1, 1, 'spanish', 'pearls', 'A sun-bleached pearling village at the edge of the world.'),
  P('san_juan', 'San Juan', 'Spain', 'port', 18.47, -66.11, 4, 4, 4, 'spanish', 'sugar', 'The stronghold of the Indies, its Morro watching the sea.'),
  P('santa_catalina', 'Santa Catalina', 'Spain', 'port', 13.39, -81.37, 2, 2, 1, 'spanish', 'coconuts', 'A tiny island garrison off the Mosquito Coast.'),
  P('santa_marta', 'Santa Marta', 'Spain', 'port', 11.24, -74.20, 3, 2, 3, 'spanish', 'bananas', 'The oldest city in Colombia, humid and full of parrots.'),
  P('santiago', 'Santiago', 'Spain', 'port', 19.99, -75.85, 3, 3, 3, 'spanish', 'copper', 'A copper-mining town above a deep blue bay.'),
  P('santo_domingo', 'Santo Domingo', 'Spain', 'port', 18.47, -69.90, 4, 3, 4, 'spanish', 'sugar', 'The first city of the New World, proud and crumbling.'),
  P('st_augustine', 'St. Augustine', 'Spain', 'port', 29.89, -81.31, 2, 3, 2, 'spanish', 'oranges', 'A coquina fortress town on the edge of Spanish Florida.'),
  P('trinidad', 'Trinidad', 'Spain', 'port', 10.65, -61.51, 2, 2, 2, 'spanish', 'sugar', 'A pretty, lazy town beneath green mountains.'),
  P('vera_cruz', 'Vera Cruz', 'Spain', 'port', 19.20, -96.13, 4, 4, 4, 'spanish', 'silver', 'The only gate of New Spain, and the richest in the world.'),
  P('villa_hermosa', 'Villa Hermosa', 'Spain', 'port', 17.99, -92.93, 2, 2, 2, 'spanish', 'cacao', 'A river town of cacao barons and mosquitoes.'),
  // Dutch
  P('curacao', 'Curacao', 'Netherlands', 'port', 12.17, -68.99, 4, 3, 4, 'dutch', 'salt', 'A free port of stepped gables, painted yellow and blue.'),
  P('st_eustatius', 'St. Eustatius', 'Netherlands', 'port', 17.49, -62.98, 2, 1, 1, 'dutch', 'guns', 'A rock with a warehouse: everything is for sale here.'),
  P('st_martin', 'St. Martin', 'Netherlands', 'port', 18.07, -63.05, 2, 2, 2, 'dutch', 'salt', 'Half-Dutch, half-French, wholly devoted to trade.'),
  // Native villages
  P('yucatan_village', 'Yucatán Village', 'Native', 'village', 20.30, -88.60, 1, 1, 1, 'native', 'maize', 'Thatched houses around a cenote, far from any road.'),
  P('mosquito_village', 'Mosquito Coast Village', 'Native', 'village', 13.40, -83.50, 1, 1, 1, 'native', 'cacao', 'Miskito fishermen who know every reef and every tide.'),
  P('darien_village', 'Darien Village', 'Native', 'village', 8.90, -77.70, 1, 1, 1, 'native', 'gold', 'A rainforest village at the end of a river of gold.'),
  P('orinoco_village', 'Orinoco Village', 'Native', 'village', 8.60, -62.00, 1, 1, 1, 'native', 'fish', 'Warao stilt houses above a brown and endless river.'),
  P('sierra_village', 'Sierra Maestra Village', 'Native', 'village', 20.00, -76.50, 1, 1, 1, 'native', 'coffee', 'Mountain farmers who remember the old Taíno names.'),
  P('pearl_village', 'Pearl Coast Village', 'Native', 'village', 11.60, -85.80, 1, 1, 1, 'native', 'pearls', 'A village of divers on a wind-scoured shore.'),
  // Jesuit missions
  P('mission_san_luis', 'Mission San Luis', 'Spain', 'mission', 27.50, -82.50, 1, 1, 1, 'mission', 'oranges', 'A stone mission and orange grove among the Florida pines.'),
  P('mission_santa_cruz', 'Mission Santa Cruz', 'Spain', 'mission', 21.20, -87.00, 1, 1, 1, 'mission', 'maize', 'A whitewashed church and a school for the Maya.'),
  P('mission_san_miguel', 'Mission San Miguel', 'Spain', 'mission', 13.20, -87.20, 1, 1, 1, 'mission', 'cattle', 'A cattle mission on the Honduran frontier.'),
  P('mission_san_xavier', 'Mission San Xavier', 'Spain', 'mission', 30.50, -84.00, 1, 1, 1, 'mission', 'grain', 'The last mission before the wilderness begins.'),
  // Havens (Tortuga and Nassau double as ports; harbour law is special)
  P('ile_a_vache', 'Île-à-Vache', 'Pirate', 'haven', 18.07, -73.64, 2, 1, 2, 'haven', 'rum', 'A cow island turned pirate anchorage, with a black market and no law.'),
  P('roatan_haven', 'Roatán Haven', 'Pirate', 'haven', 16.30, -86.50, 2, 1, 2, 'haven', 'guns', 'A hidden bay on the Bay Islands where prizes are careened.'),
  P('nassau_haven', 'Nassau Haven', 'Pirate', 'haven', 25.08, -77.40, 2, 1, 2, 'haven', 'spices', 'The back beach of Nassau: no questions, no flags, no law.'),
];

const governors = {
  England: ['Sir Thomas Warner', 'Governor Willoughby', 'Colonel Benjamin Bennett', 'Sir Henry Morgan', 'Governor Stede Bonnet'],
  France: ['Comte de Blénac', 'Governor du Casse', 'Marquis de Feuquières', 'Sieur de Poincy'],
  Spain: ['Don Pedro de Córdoba', 'Don Juan de Villalobos', 'Don Alonso de Sotomayor', 'Don Francisco de Bobadilla'],
  Netherlands: ['Pieter Stuyvesant', 'Jan Claesen', 'Jacob van den Broucke'],
  Native: ['Cacique Arawak', 'Cacique Taino', 'Elder Naguabo'],
  Pirate: ['Captain Morgan', 'Captain L\u2019Ollonais', 'Quartermaster Vane'],
};

const daughters = [
  { id: 'isabella', name: 'Isabella', port: 'barbados', personality: 'Witty', likes: 'perfume', color: '#e7c56b', hair: '#4a2f1f' },
  { id: 'marguerite', name: 'Marguerite', port: 'martinique', personality: 'Romantic', likes: 'silk', color: '#c65b6a', hair: '#1b1715' },
  { id: 'ysabel', name: 'Ysabel', port: 'havana', personality: 'Proud', likes: 'jewels', color: '#b03a48', hair: '#231a14' },
  { id: 'anne', name: 'Anne', port: 'port_royale', personality: 'Adventurous', likes: 'pistols', color: '#4e8ea1', hair: '#8a5a2b' },
  { id: 'catalina', name: 'Catalina', port: 'cartagena', personality: 'Devout', likes: 'relics', color: '#d9c9a3', hair: '#2a1c13' },
  { id: 'marie', name: 'Marie', port: 'tortuga', personality: 'Bold', likes: 'rum', color: '#a66a4b', hair: '#2a2119' },
  { id: 'elena', name: 'Elena', port: 'san_juan', personality: 'Musical', likes: 'lute', color: '#7b9d6b', hair: '#3a2418' },
  { id: 'charlotte', name: 'Charlotte', port: 'antigua', personality: 'Practical', likes: 'spices', color: '#c9a86a', hair: '#c4a46a' },
  { id: 'beatriz', name: 'Beatriz', port: 'santo_domingo', personality: 'Haughty', likes: 'pearls', color: '#8a5b8f', hair: '#1f1712' },
  { id: 'soledad', name: 'Soledad', port: 'vera_cruz', personality: 'Melancholy', likes: 'poetry', color: '#5a6f8a', hair: '#241a15' },
  { id: 'luciana', name: 'Luciana', port: 'maracaibo', personality: 'Fiery', likes: 'chocolate', color: '#b0503a', hair: '#33221a' },
  { id: 'colette', name: 'Colette', port: 'petit_goave', personality: 'Shy', likes: 'flowers', color: '#c9a0b4', hair: '#5a3a24' },
  { id: 'amara', name: 'Amara', port: 'curacao', personality: 'Clever', likes: 'maps', color: '#4f8f8b', hair: '#191411' },
  { id: 'ines', name: 'Inés', port: 'campeche', personality: 'Pious', likes: 'rosaries', color: '#cbb98f', hair: '#2f1f16' },
  { id: 'grace', name: 'Grace', port: 'nassau', personality: 'Roguish', likes: 'daggers', color: '#6c8a5e', hair: '#b08048' },
  { id: 'rosalind', name: 'Rosalind', port: 'nevis', personality: 'Bookish', likes: 'books', color: '#9a8ab0', hair: '#3b2a1d' },
  { id: 'theresa', name: 'Theresa', port: 'st_augustine', personality: 'Stern', likes: 'lace', color: '#8f8a7a', hair: '#4a3a2a' },
  { id: 'jolie', name: 'Jolie', port: 'guadeloupe', personality: 'Playful', likes: 'sweets', color: '#d6a15a', hair: '#2c1e16' },
  { id: 'constance', name: 'Constance', port: 'st_kitts', personality: 'Loyal', likes: 'tea', color: '#7d9aa8', hair: '#5a4a32' },
  { id: 'bianca', name: 'Bianca', port: 'puerto_cabello', personality: 'Artistic', likes: 'paintings', color: '#b8768a', hair: '#1e1712' },
];

const out = { version: 1, world: { latMin: 7, latMax: 32, lonMin: -98, lonMax: -58, scale: 0.35 }, ports: [] };
for (let i = 0; i < ports.length; i++) {
  const p = ports[i];
  const govList = governors[p.nation] || governors.Spain;
  const rng = mulberry32(hashString(p.id));
  const daughter = daughters.find((d) => d.port === p.id);
  out.ports.push({
    ...p,
    governor: govList[Math.floor(rng() * govList.length)],
    daughterId: daughter ? daughter.id : null,
    tavern: ['The Salty Mermaid', 'The Blind Crow', 'The Gilded Rooster', 'The Drowned Sailor', 'The Broken Compass', 'The Widow\u2019s Arms', 'The Jolly Tar', 'The Powder Monkey'][Math.floor(rng() * 8)],
    marketBias: p.specialty,
    garrison: 20 + p.defense * 35 + p.wealth * 10,
    fortLevel: p.defense,
    warehouseCost: 1200 + p.wealth * 400,
    isHaven: p.id === 'tortuga' || p.id === 'nassau' || p.type === 'haven',
    isPort: p.type === 'port',
    eraClosed: p.id === 'nassau_haven' ? ['1600', '1615'] : [],
    coords: {
      x: +((p.lon + 100) * 0.35).toFixed(3),
      z: +((32 - p.lat) * 0.35).toFixed(3),
    },
    island: { rx: 180 + p.size * 45, rz: 140 + p.size * 40, height: 8 + p.size * 4 },
  });
}

// ---- Lost cities & treasure ----
const cities = [
  { id: 'xibalba', name: 'Xibalba, the Place of Fear', culture: 'Maya', lat: 17.6, lon: -89.9, danger: 3,
    desc: 'A limestone city swallowed by jungle, its stairways descending into water and worse.',
    treasure: { gold: 9000, item: 'jade_mask' }, theme: '#4f7d5e' },
  { id: 'templo_sol', name: 'Templo del Sol', culture: 'Aztec', lat: 20.4, lon: -87.6, danger: 4,
    desc: 'A pyramid of black stone above the treeline, still warm at noon and always hungry.',
    treasure: { gold: 12000, item: 'lost_artifact' }, theme: '#8a5a32' },
  { id: 'ciudad_oro', name: 'Ciudad de Oro', culture: 'Maya', lat: 14.8, lon: -91.2, danger: 4,
    desc: 'The city the conquistadors never found, because the river hides its only road.',
    treasure: { gold: 15000, item: 'jewels' }, theme: '#6a7d3f' },
  { id: 'templo_luna', name: 'Templo de la Luna', culture: 'Inca', lat: 9.6, lon: -79.0, danger: 5,
    desc: 'A moon temple carried stone by stone into the isthmus by a people running from the sea.',
    treasure: { gold: 18000, item: 'lost_artifact' }, theme: '#4a5f8a' },
];
for (const c of cities) c.coords = { x: +((c.lon + 100) * 0.35).toFixed(3), z: +((32 - c.lat) * 0.35).toFixed(3) };

const treasureNames = ['The Widow\u2019s Dowry', 'The Silver Bell', 'Morgan\u2019s Last Chest', 'The Drowned Altar', 'The Captain\u2019s Confession',
  'The Pearl of Cartagena', 'The False Bottom', 'The Bishop\u2019s Sin', 'The Green Flash', 'The Iron Crown',
  'The Merchant\u2019s Regret', 'A Sailor\u2019s Promise', 'The Cane Cutters\u2019 Hoard', 'The Broken Compass',
  'The Governor\u2019s Bribe', 'The Last Pay Chest', 'The Sisters\u2019 Dowry', 'The Lighthouse Keeper', 'The Silent Bell',
  'The Captain\u2019s Widow'];
const clueLandmarks = ['the third palm on the crescent beach', 'the black rock that looks like a sleeping dog',
  'where the reef breaks white at dusk', 'the cannon buried muzzle-up in the sand', 'the freshwater spring behind the dunes',
  'the skeleton of the whale', 'the old careening posts', 'the cave that breathes at low tide'];
const treasures = [];
const trng = mulberry32(0x5eed);
for (let i = 0; i < 20; i++) {
  const anchor = ports[Math.floor(trng() * ports.length)];
  const bearing = trng() * Math.PI * 2;
  const radius = 0.0025 + trng() * 0.006;
  const lat = +(anchor.lat + Math.cos(bearing) * radius * 2).toFixed(3);
  const lon = +(anchor.lon + Math.sin(bearing) * radius * 2).toFixed(3);
  const item = ['gold', 'jewels', 'silver', 'lost_artifact', 'pearls'][Math.floor(trng() * 5)];
  treasures.push({
    id: `treasure_${i + 1}`, name: treasureNames[i],
    lat, lon, coords: { x: +((lon + 100) * 0.35).toFixed(3), z: +((32 - lat) * 0.35).toFixed(3) },
    clue: `Bury your spade ${clueLandmarks[Math.floor(trng() * clueLandmarks.length)]}, within sight of ${anchor.name}.`,
    nearPort: anchor.id, gold: 800 + Math.floor(trng() * 4000), item,
    depth: trng() < 0.3 ? 2 : 1, found: false,
  });
}
const fragments = [];
const chainNames = ['The Feathered Serpent', 'The Sun Stone', 'The Moon Road', 'The Jaguar Throne', 'The Drowned Step',
  'The Smoking Mirror', 'The Quetzal Feather', 'The Obsidian Knife', 'The Golden Corn', 'The Serpent\u2019s Tail',
  'The Priest\u2019s Vision', 'The Last Procession'];
for (let chain = 0; chain < 12; chain++) {
  const city = cities[chain % cities.length];
  for (let part = 0; part < 3; part++) {
    fragments.push({
      id: `fragment_${chain + 1}_${part + 1}`, chain: chain + 1, part: part + 1, city: city.id,
      name: `${chainNames[chain]} — part ${['I', 'II', 'III'][part]}`,
      clue: [
        `The first mark is cut into the harbour wall at ${ports[(chain * 7) % ports.length].name}.`,
        `The second lies with a dying man in ${ports[(chain * 11 + 3) % ports.length].name}.`,
        `The last is kept by the ${['governor', 'tavern keeper', 'mission priest', 'harbour master'][chain % 4]} of ${ports[(chain * 5 + 9) % ports.length].name}.`,
      ][part],
      coords: { x: +((city.lon + 100) * 0.35).toFixed(3), z: +((32 - city.lat) * 0.35).toFixed(3) },
    });
  }
}
fs.writeFileSync(path.join(import.meta.dirname, '../src/data/treasure.json'), JSON.stringify({ version: 1, cities, treasures, fragments }, null, 2));

fs.writeFileSync(path.join(import.meta.dirname, '../src/data/ports.json'), JSON.stringify(out, null, 2));
fs.writeFileSync(path.join(import.meta.dirname, '../src/data/daughters.json'), JSON.stringify({ version: 1, daughters }, null, 2));
console.log(`Wrote ${out.ports.length} ports, ${daughters.length} governors' daughters, ${treasures.length} treasures, ${fragments.length} fragments, ${cities.length} lost cities.`);
