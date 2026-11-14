// Naval battle recorder and playback data model. Frames are sampled at 4 Hz
// while a battle runs; events are timestamped on the same clock. The renderer's
// theatre mode interpolates frames and replays the fight in 3D.
export class BattleReplay {
  constructor({ playerName = 'Your ship', enemyName = 'Enemy', playerClass = 'sloop', enemyClass = 'sloop' } = {}) {
    this.playerName = playerName;
    this.enemyName = enemyName;
    this.playerClass = playerClass;
    this.enemyClass = enemyClass;
    this.frames = [];
    this.events = [];
    this.time = 0;
    this.sampleClock = 0;
    this.interval = 0.25;
    this.started = Date.now();
  }

  sample(dt, { player, enemy, fleet = [] }) {
    this.time += dt;
    this.sampleClock += dt;
    if (this.sampleClock < this.interval && this.frames.length) return;
    this.sampleClock = 0;
    this.frames.push({
      t: +this.time.toFixed(3),
      player: this._ship(player),
      enemy: this._ship(enemy),
      fleet: fleet.slice(0, 4).map((s) => ({ name: s.name, hull: s.hull, hullMax: s.hullMax })),
    });
    if (this.frames.length > 600) this.frames.shift();
  }

  _ship(s) {
    if (!s) return null;
    return {
      x: +s.x.toFixed(2), z: +s.z.toFixed(2), y: +(s.y || 0).toFixed(2),
      heading: +(s.heading || 0).toFixed(3),
      hull: Math.round(s.hull ?? 0), hullMax: Math.round(s.hullMax ?? 1),
      sails: +(s.sails ?? 1).toFixed(2), crew: Math.round(s.crew ?? 0),
      name: s.name,
    };
  }

  event(type, text) {
    this.events.push({ t: +this.time.toFixed(3), type, text });
    if (this.events.length > 200) this.events.shift();
  }

  get duration() { return this.frames.length ? this.frames[this.frames.length - 1].t : this.time; }
  get ok() { return this.frames.length >= 2; }

  // Linear interpolation between samples.
  at(time) {
    const f = this.frames;
    if (!f.length) return null;
    if (time <= f[0].t) return f[0];
    if (time >= f[f.length - 1].t) return f[f.length - 1];
    let lo = 0, hi = f.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (f[mid].t <= time) lo = mid; else hi = mid;
    }
    const a = f[lo], b = f[hi];
    const k = (time - a.t) / Math.max(1e-6, b.t - a.t);
    const lerpShip = (p, q) => p && q ? {
      ...p,
      x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, y: p.y + (q.y - p.y) * k,
      heading: p.heading + wrap(q.heading - p.heading) * k,
      hull: p.hull + (q.hull - p.hull) * k, sails: p.sails + (q.sails - p.sails) * k,
      crew: p.crew + (q.crew - p.crew) * k,
    } : (p || q);
    return { t: time, player: lerpShip(a.player, b.player), enemy: lerpShip(a.enemy, b.enemy) };
  }

  eventsNear(time, window = 2.5) {
    return this.events.filter((e) => e.t >= time - window && e.t <= time + 0.05);
  }

  serialize() {
    return { playerName: this.playerName, enemyName: this.enemyName, playerClass: this.playerClass, enemyClass: this.enemyClass, duration: this.duration, frames: this.frames, events: this.events };
  }

  static deserialize(data) {
    const r = new BattleReplay({ playerName: data.playerName, enemyName: data.enemyName, playerClass: data.playerClass, enemyClass: data.enemyClass });
    r.frames = data.frames || [];
    r.events = data.events || [];
    r.time = data.duration || 0;
    return r;
  }
}

function wrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
