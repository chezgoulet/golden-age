// Global tuning constants shared by simulation and presentation.
// All values are in world units (1 unit ≈ 1 metre) and simulated seconds unless
// noted otherwise.

export const SAVE_VERSION = 4;

export const WORLD = {
  // Map bounds in world units. The Caribbean is compressed to a playable sea.
  xMin: 0,
  xMax: 4200,
  zMin: 0,
  zMax: 2800,
  // Longitude/latitude -> world units.
  lonToX: (lon) => (lon + 100) * 100,
  latToZ: (lat) => (32 - lat) * 112,
  seaLevel: 0,
  edgeFade: 900,
};

export const TIME = {
  secondsPerDay: 240,      // one in-game day at 1× speed
  hoursPerDay: 24,
  daysPerMonth: 30,
  monthsPerYear: 12,
  daysPerYear: 360,
  startHour: 8,
  // Speed multipliers exposed to the player (1× / 3× / 10×).
  speeds: [1, 3, 10],
};

export const FAME = {
  max: 126,
  // Broad categories, used by the retirement screen to describe a career.
  tiers: [
    { at: 0, title: 'Unknown Sailor' },
    { at: 10, title: 'Promising Rogue' },
    { at: 20, title: 'Notorious Corsair' },
    { at: 35, title: 'Scourge of the Main' },
    { at: 50, title: 'Dread Captain' },
    { at: 70, title: 'Lord of the Caribbean' },
    { at: 90, title: 'Legend of the Golden Age' },
    { at: 110, title: 'Immortal of the Spanish Main' },
    { at: 126, title: 'The Golden Age Incarnate' },
  ],
  deeds: {
    sink_ship: 1,
    capture_ship: 2,
    win_duel: 2,
    take_port: 8,
    rescue_family: 12,
    defeat_nemesis: 10,
    discover_city: 10,
    find_treasure: 3,
    romance: 2,
    marriage: 6,
    governorship: 15,
    trade_profit: 1,       // per 10,000 gold of lifetime profit
    quest: 2,
    lose_ship: -2,
  },
};

export const SHIP = {
  knotsToUnits: 0.9,       // data speed * this = units/second at full sail
  buoyancySamples: 7,
  gravity: 9.81,
  reloadSeconds: 6,
  broadsideSpread: 0.045,
  cannonRange: 260,
  boardRange: 16,
  grappleRange: 30,
};

export const CREW = {
  foodPerCrewPerDay: 1 / (20 * 30), // 1 ton feeds 20 men for a month (30 days)
  spoilagePerDay: 0.012,
  wagesPerCrewPerMonth: 8,
  mutinyThreshold: 20,
  cacheGoldPerCrew: 1000,
  maxMorale: 100,
};

export const PLAYER = {
  startAge: 22,
  retirementAge: 46,
  maxAge: 60,
  // Ageing: a year passes every 45 simulated days (a compressed career clock).
  daysPerYear: 45,
  skillPointEveryFame: 12,
};

export const ECONOMY = {
  priceNoise: 0.12,
  stockPerWealth: 180,
  buyMarkup: 1.06,
  sellMarkdown: 0.94,
  warehouseCapacity: 400,
  contraband: ['guns', 'powder', 'slaves', 'rum'],
  blockadePriceShock: 1.8,
  warPriceShock: 1.35,
};

export const AI = {
  maxShips: 64,
  spawnRadius: 1400,
  despawnRadius: 2600,
  thinkInterval: 2.5,
};

export const DIFFICULTY = {
  easy: { id: 'easy', label: 'Merchant', damageTaken: 0.7, enemyAccuracy: 0.75, mutiny: 0.6, prices: 0.9, aiAggression: 0.7 },
  normal: { id: 'normal', label: 'Captain', damageTaken: 1, enemyAccuracy: 1, mutiny: 1, prices: 1, aiAggression: 1 },
  hard: { id: 'hard', label: 'Dread Pirate', damageTaken: 1.35, enemyAccuracy: 1.25, mutiny: 1.4, prices: 1.12, aiAggression: 1.35 },
};

export const NATIONS = ['England', 'France', 'Spain', 'Netherlands', 'Pirate', 'Native'];

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

export const startPoints = {
  // A small allowance of fame goes a long way toward starting skills.
  specialty: {
    Swordfighting: { sword: 2, stamina: 0.15 },
    Navigation: { speed: 0.12, turn: 0.12 },
    'Wit & Charm': { charm: 2, dance: 0.15 },
    Gunnery: { reload: 0.15, accuracy: 0.15 },
    Medicine: { heal: 0.3, morale: 10 },
  },
};

export function fameTitle(fame) {
  let out = FAME.tiers[0].title;
  for (const t of FAME.tiers) if (fame >= t.at) out = t.title;
  return out;
}

export function dateParts(world) {
  const { day, year } = world.time;
  const dayOfYear = (((day - 1) % TIME.daysPerYear) + TIME.daysPerYear) % TIME.daysPerYear;
  const month = Math.floor(dayOfYear / TIME.daysPerMonth) % 12;
  const dayOfMonth = (dayOfYear % TIME.daysPerMonth) + 1;
  return { day: dayOfMonth, month: MONTHS[month], year };
}
