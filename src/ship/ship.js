// Ship definitions, runtime physics (momentum, rudder response, sail trim,
// wind shadow), buoyancy sampled from the FFT ocean, and fleet helpers.
import { clamp, lerp, wrapAngle, damp } from '../core/rng.js';

export const KNOT = 0.514444;
const WORLD_COMPRESSION = 3.4; // gameplay scale: Caribbean is compressed

export class ShipRuntime {
  constructor(def, state = {}, ocean = null) {
    this.def = def;
    this.state = state;
    this.ocean = ocean;
    this.x = state.x ?? 0; // km
    this.z = state.z ?? 0;
    this.heading = state.heading ?? 0;
    this.speed = 0; // m/s along heading
    this.yawRate = 0;
    this.sail = state.sail ?? 0.6;
    this.sailTarget = this.sail;
    this.brace = state.brace ?? 0; // -1..1 yards
    this.rudder = 0;
    this.y = 0; // metres above sea level
    this.vy = 0;
    this.pitch = 0; this.roll = 0;
    this.pitchV = 0; this.rollV = 0;
    this.buoy = 0;
    this.reload = { port: 0, starboard: 0 };
    this.aimTarget = null;
    this.lastSpeed = 0;
    this.collisionCooldown = 0;
    this.fireFlash = 0;
    this.stormRoll = 0;
  }
  get length() { return this.def.length; }
  get beam() { return this.def.beam; }
  get maxSpeedKnots() { return this.def.speed * (1 + this.bonus('speed')); }
  get crewCap() { return Math.round(this.def.maxCrew * (1 + this.bonus('crewCap'))); }
  get cargoCap() { return this.def.cargo; }
  get maxGuns() { return this.def.maxGuns; }
  get reloadTime() { return (8 + (this.def.maxGuns || 4) * 0.25) * (1 - this.bonus('reload')) * (this.state.crew < this.def.maxCrew * 0.4 ? 1.5 : 1); }
  bonus(kind) {
    let b = 0;
    for (const id of this.state.upgrades || []) {
      if (id === 'copper_plating' && kind === 'speed') b += 0.15;
      if (id === 'cotton_sails' && kind === 'speed') b += 0.1;
      if (id === 'bronze_cannons' && kind === 'reload') b += 0.15;
      if (id === 'triple_hammocks' && kind === 'crewCap') b += 0.2;
      if (id === 'iron_scuppers' && kind === 'flooding') b += 0.2;
      if (id === 'powder_keg' && kind === 'damage') b += 0.1;
    }
    return b;
  }
  get hullPct() { return this.state.hull / this.def.hull; }
  get sailPct() { return this.state.sails / 100; }
  update(dt, controls, env) {
    // controls: {throttle, rudder, sailTarget, brace}
    if (!this.def) return;
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    const def = this.def;
    const crewRatio = clamp(this.state.crew / Math.max(1, def.maxCrew), 0, 1.2);
    this.sailTarget = clamp(controls.sailTarget ?? this.sail, 0, 1);
    const raiseRate = (this.sailTarget > this.sail ? 0.55 : 0.8) * (1 + (env.riggingBonus || 0));
    this.sail = clamp(this.sail + Math.sign(this.sailTarget - this.sail) * raiseRate * dt, 0, 1);
    this.brace = damp(this.brace, controls.brace ?? 0, 1.5, dt);
    this.rudder = damp(this.rudder, controls.rudder ?? 0, 3.2, dt);
    const wind = env.wind || { speed: 10, dir: 0 };
    const forward = { x: Math.sin(this.heading), z: -Math.cos(this.heading) };
    const windToward = { x: Math.sin(wind.dir), z: -Math.cos(wind.dir) };
    const dot = forward.x * windToward.x + forward.z * windToward.z;
    // Point of sail: 1 running, 0.5 reaching, 0.1 close-hauled, -0.3 in irons
    let pointOfSail;
    if (dot > 0.75) pointOfSail = 1.0;
    else if (dot > 0.25) pointOfSail = 0.85;
    else if (dot > -0.1) pointOfSail = 0.62;
    else if (dot > -0.55) pointOfSail = 0.32;
    else pointOfSail = 0.08;
    const braceBonus = 1 + Math.abs(this.brace) * 0.05 * Math.sign(dot || 1);
    const windFactor = clamp(wind.speed / 14, 0.15, 2.1);
    const stormPenalty = 1 - (env.storm || 0) * 0.42;
    const hullDrag = clamp(this.hullPct, 0.2, 1);
    const sailIntegrity = clamp(this.state.sails / 100, 0.15, 1);
    const navBonus = 1 + (env.navigationBonus || 0);
    const targetSpeed = def.speed * KNOT * WORLD_COMPRESSION * this.sail * pointOfSail * braceBonus *
      windFactor * stormPenalty * hullDrag * sailIntegrity * (0.55 + 0.45 * crewRatio) * navBonus;
    const accel = targetSpeed > this.speed ? (1.0 + (env.sailingBonus || 0)) * 0.9 : 2.2;
    this.speed = damp(this.speed, targetSpeed, accel, dt);
    const speedRatio = clamp(Math.abs(this.speed) / (def.speed * KNOT * WORLD_COMPRESSION + 0.01), 0, 1.4);
    const turnRate = def.turn * 0.28 * (0.22 + speedRatio * 0.9) * (1 + (env.turnBonus || 0));
    this.yawRate = this.rudder * turnRate * (this.sail > 0.05 ? 1 : 0.22) * (1 - (env.storm || 0) * 0.25);
    this.heading = wrapAngle(this.heading + this.yawRate * dt);
    // Wind shadow / squall gusts
    const gust = 1 + Math.sin(env.time * 0.7 + this.x * 3) * 0.04;
    const move = this.speed * gust * dt;
    this.x += Math.sin(this.heading) * move / 1000;
    this.z += -Math.cos(this.heading) * move / 1000;
    // Current drift
    if (env.current) { this.x += env.current.x * dt / 1000; this.z += env.current.z * dt / 1000; }
    this.updateBuoyancy(dt, env, wind);
    this.reload.port = Math.max(0, this.reload.port - dt);
    this.reload.starboard = Math.max(0, this.reload.starboard - dt);
    this.fireFlash = Math.max(0, this.fireFlash - dt * 4);
    // Sail wear in storms
    if ((env.storm || 0) > 0.75 && Math.random() < dt * 0.05) {
      this.state.sails = Math.max(5, this.state.sails - (env.storm > 0.9 ? 8 : 3));
    }
  }
  updateBuoyancy(dt, env, wind) {
    if (!this.ocean) return;
    const L = this.def.length, B = this.def.beam;
    const fwd = { x: Math.sin(this.heading), z: -Math.cos(this.heading) };
    const right = { x: Math.cos(this.heading), z: Math.sin(this.heading) };
    const h = (fx, rx) => this.ocean.heightAtMeters((this.x * 1000) + fwd.x * fx + right.x * rx, (this.z * 1000) + fwd.z * fx + right.z * rx);
    const bow = h(L * 0.42, 0), stern = h(-L * 0.42, 0);
    const port = h(0, -B * 0.45), starboard = h(0, B * 0.45);
    const mean = (bow + stern + port + starboard) / 4;
    // Heave spring-damper (buoyancy vs gravity)
    const spring = 14, damping = 4.2;
    this.vy += (mean - this.y) * spring * dt;
    this.vy *= Math.exp(-damping * dt);
    this.y += this.vy * dt;
    this.buoy = mean;
    // Pitch & roll from hull sampling
    const targetPitch = Math.atan2(stern - bow, L * 0.84);
    const heelWind = clamp(wind.speed / 30, 0, 0.6) * 0.35 * (this.sail || 0.2) * Math.sign(Math.sin(this.heading) * Math.cos(wind.dir) - Math.cos(this.heading) * Math.sin(wind.dir) || 1);
    const targetRoll = Math.atan2(port - starboard, B * 0.9) + heelWind + (env.storm || 0) * Math.sin(env.time * 1.7 + this.x) * 0.12;
    this.pitchV += (targetPitch - this.pitch) * 9 * dt; this.pitchV *= Math.exp(-3.4 * dt); this.pitch += this.pitchV * dt;
    this.rollV += (targetRoll - this.roll) * 7 * dt; this.rollV *= Math.exp(-3.0 * dt); this.roll += this.rollV * dt;
    this.pitch = clamp(this.pitch, -0.35, 0.35);
    this.roll = clamp(this.roll, -0.6, 0.6);
  }
  /** Fire a broadside. side: 'port'|'starboard' */
  canFire(side) { return this.reload[side] <= 0 && this.state.crew >= 4 && this.state.sails > 0; }
  fire(side) {
    if (!this.canFire(side)) return false;
    this.reload[side] = this.reloadTime;
    this.fireFlash = 1;
    this.state.gunpowder = Math.max(0, (this.state.gunpowder || 100) - 3);
    return true;
  }
  broadsideDirection(side) {
    const right = { x: Math.cos(this.heading), z: Math.sin(this.heading) };
    const s = side === 'starboard' ? 1 : -1;
    return { x: right.x * s, z: right.z * s };
  }
  damageHull(amount) {
    this.state.hull = clamp(this.state.hull - amount, 0, this.def.hull);
  }
  damageSails(amount) {
    this.state.sails = clamp(this.state.sails - amount, 0, 100);
  }
  killCrew(amount) {
    this.state.crew = Math.max(0, this.state.crew - amount);
  }
  repairAll() {
    this.state.hull = this.def.hull;
    this.state.sails = 100;
    this.state.crew = Math.min(this.crewCap, this.state.crew + Math.round(this.crewCap * 0.3));
  }
  sailSetter(v) { this.sailTarget = clamp(v, 0, 1); }
  serialize() {
    return { ...this.state, x: this.x, z: this.z, heading: this.heading, sail: this.sail, brace: this.brace };
  }
  static fromState(def, state, ocean) { return new ShipRuntime(def, state, ocean); }
}

export function createShipInstance(def, { name, nation, upgrades = [], crew, x = 0, z = 0, heading = 0 } = {}) {
  return {
    uid: `ship_${Math.random().toString(36).slice(2, 9)}`,
    defId: def.id,
    name: name || def.name,
    nation: nation || 'Pirate',
    hull: def.hull,
    hullMax: def.hull,
    sails: 100,
    crew: crew ?? Math.round(def.maxCrew * 0.5),
    gunpowder: 100,
    food: 0,
    cargo: {},
    upgrades: upgrades.slice(),
    x, z, heading,
    condition: 100,
    acquired: Date.now(),
  };
}

export function fleetStrength(ships, defs) {
  return ships.reduce((sum, s) => {
    const d = defs[s.defId];
    if (!d) return sum;
    return sum + (s.hull / d.hull) * 2 + (s.crew / 40) * 1.2 + d.maxGuns * 0.08 + d.speed * 0.04;
  }, 0);
}
