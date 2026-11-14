// Courtship: a baroque dance in three movements with dialogue and gifts
// between them. Rhythm accuracy builds grace; choices and gifts build
// affection. Success yields court gossip that points at villains, cities and
// treasure. Pure state, driven by the 3D ballroom scene.
import { clamp } from '../core/rng.js';

const DIRECTIONS = ['up', 'down', 'left', 'right'];
const PATTERNS = [
  ['up', 'left', 'down', 'right', 'up', 'right', 'down', 'left'],
  ['left', 'left', 'up', 'right', 'down', 'down', 'right', 'up'],
  ['up', 'down', 'up', 'left', 'right', 'down', 'left', 'up', 'right', 'down', 'up', 'left'],
  ['right', 'up', 'right', 'down', 'left', 'up', 'left', 'down', 'right', 'right', 'up', 'down'],
];

const PERSONALITY_DIALOGUE = {
  Witty: [
    { text: '"They say a captain\u2019s wit is measured in guns. How many do you carry, sir?"', delta: 8, reply: 'Enough to keep the conversation lively.' },
    { text: '"You have the look of a man who has never lost an argument at sea."', delta: 5, reply: 'Only the ones I started sober.' },
    { text: '"Do you dance as well as you talk, or is the talk the entire performance?"', delta: 7, reply: 'You shall have to judge for yourself.' },
  ],
  Romantic: [
    { text: '"The moon is very fine tonight. Do you ever sail by it alone?"', delta: 8, reply: 'Only when the stars are poor company.' },
    { text: '"I have read every poem written about the sea and none of them mention the smell."', delta: 6, reply: 'The poets never scrubbed a deck.' },
    { text: '"Do you believe a man can love a harbour and a horizon at once?"', delta: 7, reply: 'I believe he can try.' },
  ],
  Proud: [
    { text: '"My father says captains are either fortunate or dead. Which are you?"', delta: 7, reply: 'Fortunate enough to be standing here.' },
    { text: '"You wear that sword as if you have used it."', delta: 8, reply: 'Only on Wednesdays.' },
    { text: '"Do not flatter me, captain. I am immune to it. Almost."', delta: 6, reply: 'Then I shall have to be sincere.' },
  ],
  Adventurous: [
    { text: '"Take me to sea. I should like to see a storm from the deck, not the window."', delta: 9, reply: 'The deck is wetter and louder than you imagine.' },
    { text: '"I have heard you fought a ship of the line with a sloop. Is that true?"', delta: 7, reply: 'It was a small ship of the line.' },
    { text: '"What is the furthest place you have ever been?"', delta: 6, reply: 'Further than the map admits.' },
  ],
  Devout: [
    { text: '"Do you give thanks after a victory, captain?"', delta: 7, reply: 'I give thanks before one. It seems more useful.' },
    { text: '"The sea is God\u2019s largest argument against pride."', delta: 6, reply: 'And the best argument for humility.' },
    { text: '"Will you swear you have done no murder for gold?"', delta: 5, reply: 'I will swear I have done no murder for pleasure.' },
  ],
  Bold: [
    { text: '"I am told you are dangerous. I hope so."', delta: 9, reply: 'Only to people who ask me to dance.' },
    { text: '"If I asked you to steal the governor\u2019s silver, would you?"', delta: 7, reply: 'Only if he asked me to dinner first.' },
    { text: '"Do you always smile when you are lying?"', delta: 6, reply: 'Only when I am enjoying it.' },
  ],
  Musical: [
    { text: '"You keep time well. Do you play?"', delta: 8, reply: 'A little. Mostly the crew complains.' },
    { text: '"The fiddler is sharp tonight. Do you notice?"', delta: 7, reply: 'I notice everything in this room but the music.' },
    { text: '"Hum something for me, captain. Quietly."', delta: 6, reply: 'A shanty, I warn you. Nothing courtly.' },
  ],
  Practical: [
    { text: '"How many tons does your ship carry? I ask for reasons of my own."', delta: 7, reply: 'Enough for a modest fortune and a large argument.' },
    { text: '"Have you ever been shipwrecked?"', delta: 6, reply: 'Twice. I have opinions about reefs.' },
    { text: '"Do you keep accounts, captain? A man who does not is a beggar in waiting."', delta: 8, reply: 'I keep them in my head. It saves ink.' },
  ],
  Haughty: [
    { text: '"You are not what I expected of a pirate."', delta: 6, reply: 'Nor you of a governor\u2019s daughter.' },
    { text: '"Do you know who my father is?"', delta: 5, reply: 'I know who everyone\u2019s father is. It is a failing.' },
    { text: '"You may kiss my hand. Once."', delta: 9, reply: 'I shall make it count.' },
  ],
  Melancholy: [
    { text: '"Do you ever tire of leaving?"', delta: 8, reply: 'Every time. That is why I keep doing it.' },
    { text: '"The sea takes everything eventually, does it not?"', delta: 6, reply: 'Only what we are careless enough to give it.' },
    { text: '"Sit with me a moment. You need not speak."', delta: 9, reply: 'Then I shall be excellent company.' },
  ],
  Fiery: [
    { text: '"I would rather be ruined than bored."', delta: 9, reply: 'Then we shall get along.' },
    { text: '"My father says you are a scoundrel. I say that is a start."', delta: 7, reply: 'I have been called worse by better.' },
    { text: '"Do not be careful with me, captain."', delta: 6, reply: 'I am never careful. It is my only rule.' },
  ],
  Shy: [
    { text: '"I am not very good at these things. The dancing, I mean."', delta: 8, reply: 'Neither am I. We shall be bad together.' },
    { text: '"You need not talk to me if you would rather dance with someone else."', delta: 5, reply: 'There is no one else in the room.' },
    { text: '"Do you like flowers? I know it is a foolish question."', delta: 9, reply: 'It is the least foolish question I have been asked all week.' },
  ],
  Clever: [
    { text: '"You are not from Barcelona. Your accent is wrong at the edges."', delta: 9, reply: 'And you are not merely pretty. I am disappointed.' },
    { text: '"If I told you where the silver fleet anchors, what would you give me?"', delta: 6, reply: 'A dance? I am told I am expensive.' },
    { text: '"Do you play chess, or only cards?"', delta: 7, reply: 'I play people. It pays better.' },
  ],
  Pious: [
    { text: '"Have you made your peace with God, captain?"', delta: 6, reply: 'I am still negotiating terms.' },
    { text: '"Do you fast before a battle?"', delta: 5, reply: 'I prefer a good breakfast and a clean conscience.' },
    { text: '"The poor of this town say you gave them bread."', delta: 9, reply: 'I did. Do not tell the governor.' },
  ],
  Roguish: [
    { text: '"I like a man with a bad reputation. It saves introductions."', delta: 9, reply: 'Mine is entirely undeserved. Mostly.' },
    { text: '"If I helped you steal my father\u2019s best brandy, would you be shocked?"', delta: 7, reply: 'Delighted, not shocked.' },
    { text: '"Do you cheat at cards?"', delta: 6, reply: 'Only when the other fellow deserves it.' },
  ],
  Bookish: [
    { text: '"I have read a book about you. It was mostly lies, I hope."', delta: 8, reply: 'Mostly. The parts about the hat are true.' },
    { text: '"Do you keep a log? I should love to read it."', delta: 7, reply: 'It is not fit for a lady. Or a court.' },
    { text: '"What is the strangest thing you have seen at sea?"', delta: 6, reply: 'A ship sailing backwards. Ask me later, when you are sitting down.' },
  ],
  Stern: [
    { text: '"Do you drill your crew, or merely frighten them?"', delta: 8, reply: 'Both. In that order.' },
    { text: '"I do not smile for captains. I find it encourages them."', delta: 6, reply: 'Then I shall stand perfectly still.' },
    { text: '"There is a war coming. Will you profit from it?"', delta: 7, reply: 'I will try to end it with the right people standing.' },
  ],
  Playful: [
    { text: '"Catch me if you can, captain."', delta: 9, reply: 'I have chased faster ships than you. None prettier.' },
    { text: '"Do you know any jokes?"', delta: 5, reply: 'One. It involves a bishop, a cannon and a very long apology.' },
    { text: '"I shall give you one guess as to what I am thinking."', delta: 7, reply: 'I would rather not. I have a ship to take out of harbour.' },
  ],
  Loyal: [
    { text: '"They say you never abandon your people."', delta: 8, reply: 'I have abandoned a great many things. Never people.' },
    { text: '"Would you do all this again? The voyage, the fighting?"', delta: 6, reply: 'For the right cause, yes.' },
    { text: '"I should like to sail with you one day."', delta: 7, reply: 'The sea is no place for someone who matters to the shore.' },
  ],
  Artistic: [
    { text: '"You carry yourself like a painting. Who painted you?"', delta: 8, reply: 'The Spanish navy. In broad strokes.' },
    { text: '"Do you notice the colours in the harbour at dawn?"', delta: 7, reply: 'I notice the reef more. But yes.' },
    { text: '"I would paint you, if you could sit still long enough."', delta: 9, reply: 'For you, I shall pretend to.' },
  ],
};

const GIFTS = {
  perfume: 'perfume', silk: 'silk', jewels: 'jewels', pistols: 'a pair of duelling pistols',
  relics: 'an old saint\u2019s medal', rum: 'a bottle of good rum', lute: 'a lute',
  spices: 'spices from the East', pearls: 'a string of pearls', poetry: 'a book of poems',
  chocolate: 'a box of chocolate', flowers: 'a bouquet of wild flowers', maps: 'a chart of the Main',
  rosaries: 'a silver rosary', daggers: 'a silver-mounted dagger', books: 'a history of the Indies',
  lace: 'a length of lace', sweets: 'a tin of sweets', tea: 'a chest of tea',
  paintings: 'a small painting of the bay',
};

export class DanceState {
  constructor({
    daughter = { name: 'Isabella', personality: 'Witty', likes: 'perfume' },
    charm = 1, modifiers = {}, difficulty = 1, rng = Math.random,
    gifts = [], player = null, hasLute = false,
  } = {}) {
    this.rng = typeof rng === 'function' ? { next: rng, float: (a, b) => a + rng() * (b - a), pick: (arr) => arr[Math.floor(rng() * arr.length)] } : rng;
    this.daughter = daughter;
    this.charm = charm + (modifiers.charm || 0);
    this.danceBonus = modifiers.dance || 0;
    this.difficulty = difficulty;
    this.gifts = gifts;
    this.player = player;
    this.lute = hasLute;
    this.phase = 'intro'; // intro -> dancing -> dialogue -> dancing -> dialogue -> dancing -> finish
    this.movement = 0;
    this.time = 0;
    this.beat = 0.55;
    this.notes = [];
    this.nextNote = 0;
    this.grace = 60;
    this.affection = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.hits = { perfect: 0, good: 0, miss: 0 };
    this.choices = [];
    this.dialogueStage = 0;
    this.log = [];
    this.pendingDialogue = null;
    this.outcome = null;
    this.info = [];
    this.giftOffered = null;
  }

  get title() { return `Dance with ${this.daughter.name}`; }

  dialogueOptions() {
    const pool = PERSONALITY_DIALOGUE[this.daughter.personality] || PERSONALITY_DIALOGUE.Witty;
    const opts = pool.slice();
    if (this.lute) opts.push({ text: '"Shall I play for you?"', delta: 7, reply: 'The fiddler will be furious. Please do.', special: 'lute' });
    return opts;
  }

  beginMovement() {
    this.movement++;
    if (this.movement > 3) { this.finish(); return; }
    this.phase = 'dancing';
    this.notes = [];
    this.nextNote = 0;
    const pattern = PATTERNS[(this.movement - 1 + (this.daughter.personality?.length || 0)) % PATTERNS.length];
    const repeats = 2 + this.movement;
    const speed = Math.max(0.32, 0.5 - this.movement * 0.045 - this.difficulty * 0.02);
    let t = 1.5;
    for (let r = 0; r < repeats; r++) {
      for (const dir of pattern) {
        this.notes.push({ time: t, dir, hit: false, judged: false, result: null });
        t += speed;
      }
      t += speed * 0.6;
    }
    this.movementEnd = t + 0.8;
    this.movementClock = 0;
    this.emit('movement', { n: this.movement, notes: this.notes.length });
  }

  start() {
    this.phase = 'dancing';
    this.movement = 1;
    const pattern = PATTERNS[(1 + (this.daughter.personality?.length || 0)) % PATTERNS.length];
    this.notes = [];
    let t = 1.5;
    for (let r = 0; r < 3; r++) {
      for (const dir of pattern) {
        this.notes.push({ time: t, dir, hit: false, judged: false, result: null });
        t += 0.5;
      }
      t += 0.3;
    }
    this.movementEnd = t + 0.8;
    this.movementClock = 0;
    this.emit('movement', { n: 1, notes: this.notes.length });
  }

  emit(type, data = {}) {
    this.lastEvent = { type, ...data };
    return this.lastEvent;
  }

  update(dt) {
    if (this.phase !== 'dancing') { this.time += dt; return; }
    this.time += dt;
    this.movementClock += dt;
    // Miss notes that have fallen past the window.
    for (const n of this.notes) {
      if (!n.judged && this.time > n.time + 0.26) {
        n.judged = true;
        n.result = 'miss';
        this.hits.miss++;
        this.grace = clamp(this.grace - 7, 0, 100);
        this.combo = 0;
        this.emit('miss', { dir: n.dir });
      }
    }
    if (this.time >= this.movementEnd) {
      if (this.movement < 3) {
        this.phase = 'dialogue';
        this.pendingDialogue = this.dialogueOptions();
      } else {
        this.finish();
      }
    }
  }

  hit(dir, atTime = this.time) {
    if (this.phase !== 'dancing') return { result: 'wrong-phase' };
    let best = null, bestDiff = Infinity;
    for (const n of this.notes) {
      if (n.judged || n.dir !== dir) continue;
      const diff = Math.abs(n.time - atTime);
      if (diff < bestDiff) { bestDiff = diff; best = n; }
    }
    if (!best || bestDiff > 0.3) {
      this.combo = 0;
      this.grace = clamp(this.grace - 3, 0, 100);
      this.emit('wrong', { dir });
      return { result: 'wrong' };
    }
    best.judged = true;
    let result;
    if (bestDiff <= 0.09) {
      result = 'perfect'; this.hits.perfect++; this.grace = clamp(this.grace + 4, 0, 100);
    } else if (bestDiff <= 0.18) {
      result = 'good'; this.hits.good++; this.grace = clamp(this.grace + 2, 0, 100);
    } else {
      result = 'late'; this.hits.good++; this.grace = clamp(this.grace - 1, 0, 100);
    }
    best.result = result;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (this.combo % 8 === 0) this.affection += 2;
    this.emit('hit', { dir, result, combo: this.combo, grace: this.grace });
    return { result, timing: bestDiff, grace: this.grace };
  }

  chooseOption(index) {
    if (this.phase !== 'dialogue' || !this.pendingDialogue) return null;
    const opt = this.pendingDialogue[index];
    if (!opt) return null;
    const personalityFit = 1;
    const charm = 1 + this.charm * 0.04;
    const delta = Math.round(opt.delta * charm * personalityFit * (this.difficulty > 1 ? 1.1 : 1));
    this.affection = clamp(this.affection + delta, 0, 100);
    this.log.push({ choice: opt.text, delta, reply: opt.reply });
    this.dialogueStage++;
    // Court gossip: the third movement pays out information.
    if (this.dialogueStage === 1 && this.rng.next() < 0.75) {
      this.info.push({ kind: 'rumor', text: opt.special === 'lute' ? 'She tells you the fiddler knows where the Marquis keeps his letters.' : 'She lets slip that a Spanish captain sails with a chest of map fragments.' });
    } else if (this.dialogueStage === 2 && this.rng.next() < 0.7) {
      this.info.push({ kind: 'treasure', text: 'She draws a little map on the back of her fan: a crescent beach, a black rock, a buried chest.' });
    } else if (this.dialogueStage >= 2 && this.rng.next() < 0.5) {
      this.info.push({ kind: 'city', text: 'Her grandmother spoke of a city of jade beyond the limestone hills.' });
    }
    this.pendingDialogue = null;
    this.phase = 'interlude';
    this.emit('dialogueResult', { delta, affection: this.affection, reply: opt.reply });
    return { delta, affection: this.affection };
  }

  nextMovement() {
    if (this.phase !== 'interlude') return false;
    this.beginMovement();
    return true;
  }

  giveGift(itemId) {
    if (this.giftOffered) return { ok: false, reason: 'One gift an evening is enough.' };
    const liked = itemId === this.daughter.likes;
    let delta = liked ? 18 : 6;
    if (this.lute && itemId === 'lute') delta += 4;
    delta = Math.round(delta * (1 + this.charm * 0.05));
    this.affection = clamp(this.affection + delta, 0, 100);
    this.giftOffered = itemId;
    this.emit('gift', { itemId, delta, liked });
    return { ok: true, delta, liked, name: GIFTS[itemId] || itemId };
  }

  finish() {
    this.phase = 'done';
    const graceTarget = 45 + this.difficulty * 15;
    const success = this.grace >= graceTarget && this.affection >= 15;
    const info = this.info.slice();
    if (success && info.length === 0) info.push({ kind: 'rumor', text: 'She tells you a nemesis sails for Port Royale to refit.' });
    this.outcome = {
      success,
      grace: Math.round(this.grace),
      affection: Math.round(this.affection),
      bestCombo: this.bestCombo,
      hits: { ...this.hits },
      info,
      daughter: this.daughter,
      summary: success
        ? `${this.daughter.name} laughs and lets you keep her hand a moment too long. You are invited to call again.`
        : `${this.daughter.name} smiles politely and is suddenly needed elsewhere.`,
    };
    this.emit('finish', this.outcome);
    return this.outcome;
  }
}

// Romance progression is tracked on world.relations keyed by daughter id.
export function applyDanceResult(world, daughterId, outcome) {
  const rel = world.relations[daughterId] || (world.relations[daughterId] = { affection: 0, met: false, danced: 0, gifted: [], married: false, info: [] });
  rel.met = true;
  rel.danced += 1;
  rel.affection = clamp(rel.affection + (outcome.success ? 25 + outcome.affection * 0.25 : 8), 0, 100);
  for (const i of outcome.info) rel.info.push(i);
  if (rel.affection >= 80 && !world.player.marriedTo) {
    rel.marriageReady = true;
  }
  world.events?.emit?.('romance', { daughterId, affection: rel.affection, success: outcome.success });
  return rel;
}

export function canMarry(world, daughterId) {
  const rel = world.relations[daughterId];
  const d = world.daughterById?.(daughterId);
  if (!rel) return { ok: false, reason: 'You have not met her' };
  if (world.player.marriedTo) return { ok: false, reason: 'You are already married' };
  const threshold = 70;
  if (rel.affection < threshold) return { ok: false, reason: `She is not yet fond enough (${Math.round(rel.affection)}/${threshold})` };
  return { ok: true };
}

export function marry(world, daughterId) {
  const check = canMarry(world, daughterId);
  if (!check.ok) return check;
  const daughter = world.portDaughters?.(daughterId) || null;
  world.player.marriedTo = daughter?.name || 'the governor\u2019s daughter';
  world.relations[daughterId].married = true;
  world.awardFame(6, 'Married into the colonial gentry');
  world.log(`You married ${world.player.marriedTo}.`, 'romance');
  world.events?.emit?.('married', { daughterId });
  return { ok: true, name: world.player.marriedTo };
}
