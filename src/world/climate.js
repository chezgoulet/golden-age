// Calendar, day/night, seasons, trade winds and weather. Deterministic in
// campaign time so saves and forecasts stay consistent.
import { clamp, lerp, smoothstep } from '../core/rng.js';

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export class Calendar {
  constructor(year = 1680, month = 0, day = 0, hour = 8) {
    this.startYear = year;
    this.startMonth = month;
    this.startDay = day;
    this.startHour = hour;
    this.t = 0; // game seconds since 1 Jan year, 00:00
    this.reset();
  }
  reset() {
    this.t = ((this.startMonth * 30 + this.startDay) * 86400) + this.startHour * 3600;
  }
  advance(gameSeconds) { this.t += gameSeconds; }
  get year() { return this.startYear + Math.floor(this.totalDays / 365); }
  get totalDays() { return this.t / 86400; }
  get dayOfYear() { return Math.floor(this.t / 86400) % 365; }
  get month() { return this.monthDay.month; }
  get day() { return this.monthDay.day; }
  get hour() { return (this.t / 3600) % 24; }
  get monthDay() {
    let d = this.dayOfYear;
    for (let m = 0; m < 12; m++) {
      const len = DAYS_IN_MONTH[m] + (m === 1 && this.isLeap ? 1 : 0);
      if (d < len) return { month: m, day: d };
      d -= len;
    }
    return { month: 11, day: 30 };
  }
  get isLeap() { return this.year % 4 === 0; }
  get season() {
    const m = this.month;
    if (m <= 1 || m === 11) return 'winter';
    if (m <= 4) return 'spring';
    if (m <= 7) return 'summer';
    return 'autumn';
  }
  get isHurricaneSeason() { return this.month >= 5 && this.month <= 10; }
  get daylight() {
    // 0 at midnight, 1 at noon; approximate tropics
    const h = this.hour;
    return clamp(Math.sin(((h - 6) / 12) * Math.PI), 0, 1);
  }
  get phase() {
    const h = this.hour;
    if (h < 5) return 'Night';
    if (h < 7) return 'Dawn';
    if (h < 11) return 'Morning';
    if (h < 14) return 'Midday';
    if (h < 18) return 'Afternoon';
    if (h < 20) return 'Dusk';
    return 'Night';
  }
  get label() { return `${this.day + 1} ${MONTHS[this.month]} ${this.year}`; }
  get shortLabel() { return `${this.day + 1} ${MONTHS[this.month].slice(0, 3)} ${this.year}`; }
  get clockLabel() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  get iso() { return `${this.year}-${String(this.month + 1).padStart(2, '0')}-${String(this.day + 1).padStart(2, '0')}`; }
  serialize() { return { t: this.t, startYear: this.startYear, startMonth: this.startMonth, startDay: this.startDay, startHour: this.startHour }; }
  static deserialize(d) { const c = new Calendar(d.startYear, d.startMonth, d.startDay, d.startHour); c.t = d.t; return c; }
}

function noise1(x, seed) {
  const s = Math.sin(x * 12.9898 + seed * 78.233) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise(x, seed) {
  const i = Math.floor(x), f = x - i;
  const a = noise1(i, seed), b = noise1(i + 1, seed);
  return lerp(a, b, smoothstep(f));
}

export class Climate {
  constructor(seed = 1) {
    this.seed = seed;
    this.baseDir = 60 + (seed % 50); // trade winds NE
    this.windDir = this.baseDir;
    this.windSpeed = 12; // knots
    this.storm = 0;
    this.rain = 0;
    this.fog = 0;
    this.lightning = 0;
    this.gust = 0;
    this._lightningCooldown = 0;
    this.hurricane = false;
  }
  sample(calendar, elapsed) {
    const m = calendar.month;
    const hurricaneSeason = calendar.isHurricaneSeason ? 1 : 0.25;
    // Synoptic weather: slow noise fronts
    const slow = elapsed / 2400; // 40-minute weather cycles
    const n = valueNoise(slow, this.seed) * 0.65 + valueNoise(slow * 3.7 + 11, this.seed + 9) * 0.35;
    const stormBias = hurricaneSeason * (calendar.season === 'summer' ? 0.22 : 0.12);
    this.storm = clamp((n - 0.58) * 2.6 + stormBias, 0, 1);
    if (this.storm > 0.72 && hurricaneSeason > 0.5 && n > 0.9) this.storm = 1;
    this.hurricane = this.storm > 0.9;
    this.rain = clamp((this.storm - 0.3) * 1.8 + valueNoise(slow * 5 + 3, this.seed + 2) * 0.15, 0, 1);
    this.fog = clamp((this.storm - 0.45) * 1.2 + (calendar.hour < 7 ? 0.25 : 0) - 0.1, 0, 0.8);
    // Wind veers in a storm
    this.windDir = this.baseDir + Math.sin(elapsed / 900) * 14 + this.storm * Math.sin(elapsed / 60) * 55 + valueNoise(slow * 2, this.seed + 4) * 20 - 10;
    this.windSpeed = clamp(10 + Math.sin(elapsed / 1200) * 4 + this.storm * 26 + valueNoise(slow * 4, this.seed + 5) * 6, 0, 48);
    this.gust = 0.6 + valueNoise(elapsed / 7, this.seed + 7) * 1.7;
    // Lightning events
    this._lightningCooldown -= 1;
    if (this.storm > 0.55 && this._lightningCooldown <= 0) {
      this.lightning = 1;
      this._lightningCooldown = 80 + Math.random() * 240;
    } else {
      this.lightning = Math.max(0, this.lightning - 0.08);
    }
    return this;
  }
  get windRad() { return (this.windDir * Math.PI) / 180; }
  get windVec() { return { x: Math.sin(this.windRad), z: -Math.cos(this.windRad) }; }
  get label() {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const idx = Math.round(((this.windDir % 360) + 360) % 360 / 45) % 8;
    return `${dirs[idx]} ${Math.round(this.windSpeed)}kn`;
  }
  get description() {
    if (this.storm > 0.85) return this.hurricane ? 'HURRICANE' : 'Violent storm';
    if (this.storm > 0.55) return 'Squalls';
    if (this.storm > 0.3) return 'Fresh breeze';
    if (this.windSpeed < 4) return 'Becalmed';
    return this.rain > 0.4 ? 'Rain showers' : 'Fair skies';
  }
  serialize() { return { windDir: this.windDir, windSpeed: this.windSpeed, storm: this.storm, rain: this.rain, fog: this.fog, hurricane: this.hurricane }; }
  load(d) { Object.assign(this, d); }
}
